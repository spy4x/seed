/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { Hono } from "hono"
import postgres from "postgres"
import { type PendingSignUp, type SignInMethodsResponse, UserMFAStatus } from "@domain/identity"
import { GOOGLE_TOKEN_ENDPOINT, GOOGLE_USERINFO_ENDPOINT } from "@spy4x/server/auth/oauth-google"
import { pkceChallenge } from "@spy4x/server/auth/oauth"
import { randomBase64Url } from "@spy4x/platform/tokens"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { AppDbBase } from "../../apps/api/services/db-base.ts"
import { createSignIn } from "../../apps/api/services/sign-in.ts"
import { enabledOAuthProviders } from "../../apps/api/services/oauth-providers.ts"
import { APP_SIGN_IN_EXPIRED, createOAuthRoute } from "../../apps/api/routes/auth-oauth.ts"
import { createMutationGuards } from "../../apps/api/middlewares/mutation-guards.ts"
import type { APIContext } from "../../apps/api/_types.ts"
import { apiError } from "../../apps/api/_testing/api-error.ts"
import { memoryAppHandOff } from "./app-hand-off.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * Google sign-in started in the Android app (#1420): the provider's pages run in the phone's
 * browser (a Custom Tab), the callback hands the cookies to the app through a code on the app link,
 * and the app redeems the code with its PKCE verifier. Real routes and sign-in against a real
 * Postgres; Google is a fake `fetch`, and the hand-off store keeps its codes in memory.
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`). It fails when
 * they are missing rather than skipping.
 */

// Test-only secrets, long enough for the package's 32-character minimum.
const PEPPER = "integration-test-only-pepper-0123456789"
const COOKIE_SECRET = "integration-test-only-cookie-secret-0123456789"
const PASSWORD = "Passw0rd!"
const ORIGIN = "https://app.example.test"

/** Runs `body` against a fresh database with every migration applied, and drops it after. */
async function withSchema(body: (sql: postgres.Sql) => Promise<void>): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const schema = `oauth_app_test_${uuidV7().replaceAll("-", "")}`
  const sql = postgres({
    ...settings,
    max: 10,
    transform: postgres.camel,
    database: schema,
    onnotice: () => {},
  })
  try {
    await createTestDatabase(admin, schema)
    await body(sql)
  } finally {
    await sql.end({ timeout: 5 })
    await dropTestDatabase(admin, schema)
    await admin.end({ timeout: 5 })
  }
}

/** Google's token and profile requests, answered for Ada: the authorization code `ada` names her. */
async function fakeGoogle(request: Request): Promise<Response> {
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
  const url = request.url.split("?")[0]
  if (url === GOOGLE_TOKEN_ENDPOINT) {
    const code = new URLSearchParams(await request.text()).get("code")
    return code === "ada"
      ? json({ access_token: "ada", token_type: "bearer" })
      : json({ error: "invalid_grant" }, 400)
  }
  if (url === GOOGLE_USERINFO_ENDPOINT) {
    return json({ sub: "1001", email: "ada@example.com", email_verified: true })
  }
  throw new Error(`the test reached for the network: ${request.url}`)
}

const pass = (_c: unknown, next: () => Promise<void>) => next()

/** The real provider routes and sign-in over `sql`, with fake Google and a clock to move. */
function buildApp(sql: postgres.Sql) {
  let now = Date.now()
  const clock = { now: () => now }
  const db = new AppDbBase({ sql })
  const signIn = createSignIn({
    db,
    pepper: PEPPER,
    cookieSecret: COOKIE_SECRET,
    secureCookie: false,
    sessionMinutes: 60,
    totpIssuer: "example.test",
    signUp: "open",
    invitationPlan: () => Promise.resolve({ maxMembers: null, memberRoles: true }),
    oauth: {
      providers: enabledOAuthProviders({
        google: { clientId: "test-client-id", clientSecret: "test-client-secret" },
      }),
      origin: ORIGIN,
      fetch: fakeGoogle,
      clock,
    },
  })
  const app = new Hono<APIContext>()
  app.use(signIn.auth.parseAuth)
  app.route(
    "/auth",
    createOAuthRoute({
      signIn,
      emit: () => {},
      mutationGuards: createMutationGuards(ORIGIN),
      rateLimits: { strictByIp: pass, strictByUser: pass, normal: pass },
      origin: ORIGIN,
      logError: () => {},
      appHandOff: memoryAppHandOff(clock),
    }),
  )
  app.post("/password/sign-up", async (c) => {
    const result = await signIn.signUp(c, (await c.req.json()).email, PASSWORD)
    return result ? c.json(result.user) : c.json({ error: "refused" }, 401)
  })
  return { app, db, advance: (ms: number) => now += ms }
}

type App = ReturnType<typeof buildApp>

/**
 * A browser, or the app's webview: it keeps the cookies the app sets and sends them back.
 * `lastSetCookies` is what the latest answer set or deleted.
 */
function browser({ app }: App) {
  const cookies = new Map<string, string>()
  const send = async (method: string, path: string, body?: unknown): Promise<Response> => {
    const response = await app.request(`http://local${path}`, {
      method,
      headers: {
        "content-type": "application/json",
        origin: ORIGIN,
        "sec-fetch-site": "same-origin",
        "user-agent": "Mozilla/5.0 (X11; Linux x86_64; rv:131.0) Gecko/20100101 Firefox/131.0",
        "x-real-ip": "203.0.113.42",
        cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join("; "),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    for (const line of response.headers.getSetCookie()) {
      const [pair, ...attributes] = line.split(";")
      const name = pair.slice(0, pair.indexOf("="))
      const value = pair.slice(pair.indexOf("=") + 1)
      const gone = value === "" || attributes.some((entry) => /^\s*max-age=0$/i.test(entry))
      if (gone) cookies.delete(name)
      else cookies.set(name, value)
    }
    return response
  }
  return {
    cookies,
    get: (path: string) => send("GET", path),
    post: (path: string, body: unknown = {}) => send("POST", path, body),
    /**
     * Runs a Google flow as the app starts it, `query` added to the start page, and comes back as
     * the person `code` names, or with `state` when given. Returns the callback's answer.
     */
    async through(query: string, code = "ada", state?: string): Promise<Response> {
      const at = (await send("GET", `/auth/google/start?${query}`)).headers.get("location")
      if (!at) throw new Error(`the Google flow did not start`)
      state ??= new URL(at).searchParams.get("state")!
      return await send("GET", `/auth/google/callback?code=${code}&state=${state}`)
    },
  }
}

type Browser = ReturnType<typeof browser>

/** Where a redirect goes, without the origin. */
function target(response: Response): string {
  expect(response.status).toBe(302)
  return (response.headers.get("location") ?? "").replace(ORIGIN, "")
}

/** A PKCE pair as the app makes it. */
async function pkce(): Promise<{ verifier: string; challenge: string }> {
  const verifier = randomBase64Url(32)
  return { verifier, challenge: await pkceChallenge(verifier) }
}

/**
 * Runs the app's flow in `tab`, the phone's browser, and checks that it ends on the app link.
 * Returns the code and the verifier to redeem it with.
 */
async function appFlow(
  tab: Browser,
  options: { next?: string; state?: string } = {},
): Promise<{ code: string; verifier: string }> {
  const { verifier, challenge } = await pkce()
  const query = new URLSearchParams({ app: challenge, ...(options.next && { next: options.next }) })
  const link = new URL(target(await tab.through(`${query}`, "ada", options.state)), ORIGIN)
  expect(link.pathname).toBe("/app-sign-in")
  return { code: link.searchParams.get("code")!, verifier }
}

/** A password account for `email` with its address proven, signed in on `visitor`. */
async function provenPasswordAccount(app: App, visitor: Browser, email: string): Promise<number> {
  const { id } = await (await visitor.post("/password/sign-up", { email })).json()
  const [key] = await app.db.authStore.listKeys(id)
  await app.db.authStore.proveKey(key.id, new Date())
  return id
}

/** The address the signed-in account of `visitor` proves, or the status when none is let in. */
async function whoIs(visitor: Browser): Promise<string | number> {
  const response = await visitor.get("/auth/methods")
  if (response.status !== 200) return response.status
  const { methods }: SignInMethodsResponse = await response.json()
  return methods.find((method) => method.email)!.email!
}

Deno.test("a start page with a malformed app challenge goes to the sign-in page", async () => {
  await withSchema(async (sql) => {
    const tab = browser(buildApp(sql))

    expect(target(await tab.get("/auth/google/start?app=too-short"))).toBe("/sign-in?oauth=failed")
    expect([...tab.cookies.keys()]).toEqual([])
  })
})

Deno.test("an app sign-in leaves no cookie in the phone's browser and signs the app in", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    await provenPasswordAccount(app, browser(app), "ada@example.com")
    const tab = browser(app)
    const webview = browser(app)

    const { code, verifier } = await appFlow(tab, { next: "/notes" })

    expect([...tab.cookies.keys()]).toEqual([])
    expect(await whoIs(tab)).toBe(401)
    const redeemed = await webview.post("/auth/app-sign-in", { code, verifier })
    expect(redeemed.status).toBe(200)
    expect(await redeemed.json()).toEqual({ next: "/notes" })
    expect(await whoIs(webview)).toBe("ada@example.com")
  })
})

Deno.test("an app sign-in without a page to return to opens the home page", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    await provenPasswordAccount(app, browser(app), "ada@example.com")

    const { code, verifier } = await appFlow(browser(app))

    const redeemed = await browser(app).post("/auth/app-sign-in", { code, verifier })
    expect(await redeemed.json()).toEqual({ next: "/" })
  })
})

Deno.test("an app sign-in to an account with two-factor on hands over the session that owes the code", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const ownerId = await provenPasswordAccount(app, browser(app), "ada@example.com")
    await sql`UPDATE users SET mfa = ${UserMFAStatus.CONFIGURED} WHERE id = ${ownerId}`
    const webview = browser(app)

    const { code, verifier } = await appFlow(browser(app), { next: "/notes" })

    const redeemed = await webview.post("/auth/app-sign-in", { code, verifier })
    expect(await redeemed.json()).toEqual({ next: "/totp?next=%2Fnotes" })
    expect(webview.cookies.size).toBeGreaterThan(0)
    // The session exists but is not let past the second factor.
    expect(await whoIs(webview)).toBe(401)
  })
})

Deno.test("an app sign-up hands the question's cookie to the app, not to the phone's browser", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const tab = browser(app)
    const webview = browser(app)

    const { code, verifier } = await appFlow(tab)

    expect([...tab.cookies.keys()]).toEqual([])
    const redeemed = await webview.post("/auth/app-sign-in", { code, verifier })
    expect(await redeemed.json()).toEqual({ next: "/sign-up/confirm" })
    const pending: PendingSignUp = (await (await webview.get("/auth/sign-up/pending")).json())
      .pending
    expect(pending.email).toBe("ada@example.com")
  })
})

Deno.test("an app flow that fails hands the app the sign-in page's notice and no cookie", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const webview = browser(app)

    const { code, verifier } = await appFlow(browser(app), { state: "not-the-flows-state" })

    const redeemed = await webview.post("/auth/app-sign-in", { code, verifier })
    expect(redeemed.headers.getSetCookie()).toEqual([])
    expect(await redeemed.json()).toEqual({ next: "/sign-in?oauth=failed" })
  })
})

Deno.test("an app sign-in leaves the phone browser's own session signed in and keeps it", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    await provenPasswordAccount(app, browser(app), "ada@example.com")
    const tab = browser(app)
    await provenPasswordAccount(app, tab, "bob@example.com")
    const bobsCookies = new Map(tab.cookies)
    const webview = browser(app)

    const { code, verifier } = await appFlow(tab)

    expect(await whoIs(tab)).toBe("bob@example.com")
    await webview.post("/auth/app-sign-in", { code, verifier })
    expect(await whoIs(webview)).toBe("ada@example.com")
    for (const [name, value] of bobsCookies) expect(webview.cookies.get(name)).not.toBe(value)
  })
})

Deno.test("a code signs the app in once: the second try is refused and sets no cookie", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    await provenPasswordAccount(app, browser(app), "ada@example.com")
    const { code, verifier } = await appFlow(browser(app))
    expect((await browser(app).post("/auth/app-sign-in", { code, verifier })).status).toBe(200)

    const again = await browser(app).post("/auth/app-sign-in", { code, verifier })

    expect(again.status).toBe(400)
    expect(again.headers.getSetCookie()).toEqual([])
    expect((await apiError(again)).message).toBe(APP_SIGN_IN_EXPIRED)
  })
})

Deno.test("a wrong verifier spends the code, so the right one is refused after it", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    await provenPasswordAccount(app, browser(app), "ada@example.com")
    const webview = browser(app)
    const { code, verifier } = await appFlow(browser(app))

    const wrong = await webview.post("/auth/app-sign-in", { code, verifier: randomBase64Url(32) })
    const right = await webview.post("/auth/app-sign-in", { code, verifier })

    expect([wrong.status, right.status]).toEqual([400, 400])
    expect(await whoIs(webview)).toBe(401)
  })
})

Deno.test("a code redeemed 61 seconds after the callback is refused", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    await provenPasswordAccount(app, browser(app), "ada@example.com")
    const webview = browser(app)
    const { code, verifier } = await appFlow(browser(app))

    app.advance(61_000)

    expect((await webview.post("/auth/app-sign-in", { code, verifier })).status).toBe(400)
    expect(await whoIs(webview)).toBe(401)
  })
})

Deno.test("an unknown code is refused, and a malformed body gets the validation answer", async () => {
  await withSchema(async (sql) => {
    const webview = browser(buildApp(sql))
    const { verifier } = await pkce()

    const unknown = await webview.post("/auth/app-sign-in", { code: randomBase64Url(32), verifier })
    const malformed = await webview.post("/auth/app-sign-in", { code: "short", verifier })

    expect(unknown.status).toBe(400)
    expect((await apiError(unknown)).message).toBe(APP_SIGN_IN_EXPIRED)
    expect(malformed.status).toBe(400)
    expect((await apiError(malformed)).reason).toBe("validation")
  })
})
