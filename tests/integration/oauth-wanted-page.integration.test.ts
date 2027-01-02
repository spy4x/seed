/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { Hono, type MiddlewareHandler } from "hono"
import type postgres from "postgres"
import {
  GITHUB_EMAILS_ENDPOINT,
  GITHUB_TOKEN_ENDPOINT,
  GITHUB_USER_ENDPOINT,
} from "@spy4x/server/auth/oauth-github"
import { GOOGLE_TOKEN_ENDPOINT, GOOGLE_USERINFO_ENDPOINT } from "@spy4x/server/auth/oauth-google"
import { AppDbBase } from "@server/db/db-base.ts"
import { createSignIn } from "../../apps/api/services/sign-in.ts"
import { enabledOAuthProviders } from "../../apps/api/services/oauth-providers.ts"
import { createOAuthRoute } from "../../apps/api/routes/auth-oauth.ts"
import { createMutationGuards } from "../../apps/api/middlewares/mutation-guards.ts"
import type { APIContext } from "../../apps/api/_types.ts"
import { memoryAppHandOff } from "./app-hand-off.ts"
import { browser, ORIGIN, PASSWORD, withSchema } from "./passkey-app.ts"

/**
 * The page a sign-in with Google or GitHub was started for: it survives a callback that
 * fails, and two sign-ins started in two tabs each keep their own. Real routes and sign-in against
 * a real Postgres; the providers are a fake `fetch`.
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`). It fails when
 * they are missing rather than skipping.
 */

/** Answers both providers' token and profile requests for Ada: the code `ada` names her. */
async function fakeProviders(request: Request): Promise<Response> {
  const url = request.url.split("?")[0]
  if (url === GOOGLE_TOKEN_ENDPOINT || url === GITHUB_TOKEN_ENDPOINT) {
    return new URLSearchParams(await request.text()).get("code") === "ada"
      ? Response.json({ access_token: "ada", token_type: "bearer" })
      : Response.json({ error: "invalid_grant" }, { status: 400 })
  }
  if (url === GOOGLE_USERINFO_ENDPOINT) {
    return Response.json({
      sub: "1001",
      email: "ada@example.com",
      email_verified: true,
      hd: "example.com",
    })
  }
  if (url === GITHUB_USER_ENDPOINT) return Response.json({ id: 1001 })
  if (url === GITHUB_EMAILS_ENDPOINT) {
    return Response.json([{ email: "ada@example.com", primary: true, verified: true }])
  }
  throw new Error(`the test reached for the network: ${request.url}`)
}

type Provider = "google" | "github"
type Limiter = MiddlewareHandler<APIContext>

const pass: Limiter = (_c, next) => next()
/** A spent rate limit. */
const spent: Limiter = () =>
  Promise.resolve(new Response(null, { status: 429, headers: { "retry-after": "42" } }))
/** A rate limit whose store is down. */
const down: Limiter = () => Promise.reject(new Error("store down"))

/**
 * The real provider routes over `sql` with the providers `on`. A test sets `callback.limiter` to
 * change the rate limit the callback meets.
 */
function buildApp(sql: postgres.Sql, on: Provider[] = ["google", "github"]) {
  const logged: string[] = []
  const callback = { limiter: pass }
  const db = new AppDbBase({ sql })
  const credentials = { clientId: "test-client-id", clientSecret: "test-client-secret" }
  const signIn = createSignIn({
    db,
    pepper: "integration-test-only-pepper-0123456789",
    cookieSecret: "integration-test-only-cookie-secret-0123456789",
    secureCookie: false,
    sessionMinutes: 60,
    totpIssuer: "example.test",
    oauth: {
      providers: enabledOAuthProviders(Object.fromEntries(on.map((id) => [id, credentials]))),
      origin: ORIGIN,
      fetch: fakeProviders,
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
      rateLimits: {
        strictByIp: (c, next) => callback.limiter(c, next),
        strictByUser: pass,
        normal: pass,
      },
      origin: ORIGIN,
      logError: (message) => void logged.push(message),
      appHandOff: memoryAppHandOff(),
    }),
  )
  app.post("/password/sign-up", async (c) => {
    const result = await signIn.signUp(c, (await c.req.json()).email, PASSWORD)
    return result ? c.json(result.user) : c.json({ error: "refused" }, 401)
  })
  return { app, db, sql, logged, callback }
}

type App = ReturnType<typeof buildApp>
type Browser = ReturnType<typeof browser>

/** Makes Ada's account, whose proven address both providers vouch for, so they sign her in. */
async function ada(app: App): Promise<void> {
  const { id } = await (await browser(app).post("/password/sign-up", { email: "ada@example.com" }))
    .json()
  const [key] = await app.db.authStore.listKeys(id)
  await app.db.authStore.proveKey(key.id, new Date())
}

/** Starts a sign-in on the way to `next`, as a tab does. Returns the flow's `state`. */
async function start(
  visitor: Browser,
  next: string,
  provider: Provider = "google",
): Promise<string> {
  const answer = await visitor.get(`/auth/${provider}/start?${new URLSearchParams({ next })}`)
  return new URL(answer.headers.get("location")!).searchParams.get("state")!
}

/** Comes back from the provider with `state`: as Ada, or with a `code` the provider refuses. */
const comeBack = (visitor: Browser, state: string, provider: Provider = "google", code = "ada") =>
  visitor.get(`/auth/${provider}/callback?${new URLSearchParams({ code, state })}`)

/** Where a redirect goes, without the origin. */
function target(response: Response): string {
  expect(response.status).toBe(302)
  return (response.headers.get("location") ?? "").replace(ORIGIN, "")
}

/** The sign-in page saying `notice`, on the way to `next`. */
const signInPage = (notice: string, next: string) =>
  `/sign-in?${new URLSearchParams({ oauth: notice, next })}`

/** The names of the started sign-ins' cookies in this browser, oldest first. */
const flowCookies = (visitor: Browser) =>
  [...visitor.cookies.keys()].filter((name) => name.startsWith("oauth_state_"))

const APPROVAL = "/authorize?client_id=https%3A%2F%2Fapp.example%2Fc.json&state=a%2Fb%2B%3D"

Deno.test("a callback over its rate limit keeps the wanted page, and a reload finishes the sign-in", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    await ada(app)
    const visitor = browser(app)
    const state = await start(visitor, APPROVAL)

    app.callback.limiter = spent
    const limited = await comeBack(visitor, state)

    expect(target(limited)).toBe(signInPage("busy", APPROVAL))
    expect(limited.headers.get("retry-after")).toBe("42")
    app.callback.limiter = pass
    expect(target(await comeBack(visitor, state))).toBe(APPROVAL)
  })
})

Deno.test("a callback whose rate limit cannot be counted keeps the wanted page", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const visitor = browser(app)
    const state = await start(visitor, APPROVAL)

    app.callback.limiter = down

    expect(target(await comeBack(visitor, state))).toBe(signInPage("failed", APPROVAL))
    expect(app.logged).toEqual(["error: provider sign-in could not count its rate limit"])
  })
})

Deno.test("a callback that breaks inside keeps the wanted page", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    await ada(app)
    const visitor = browser(app)
    const state = await start(visitor, APPROVAL)
    // The audit table is gone, so the sign-in cannot be recorded.
    await sql`ALTER TABLE auth_audits RENAME TO auth_audits_away`

    expect(target(await comeBack(visitor, state))).toBe(signInPage("failed", APPROVAL))
    expect(app.logged).toEqual(["error: provider sign-in failed"])
  })
})

Deno.test("a callback of a provider switched off since the start keeps the wanted page", async () => {
  await withSchema(async (sql) => {
    const before = browser(buildApp(sql))
    const state = await start(before, APPROVAL)
    const after = browser(buildApp(sql, ["github"]))
    for (const [name, value] of before.cookies) after.cookies.set(name, value)

    expect(target(await comeBack(after, state))).toBe(signInPage("failed", APPROVAL))
  })
})

Deno.test("a failed callback never carries a page of another site written into the cookie by hand", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    await ada(app)
    /** Comes back after `next` was written into the cookie of a sign-in started for a page. */
    const edited = async (next: string) => {
      const visitor = browser(app)
      const state = await start(visitor, "/notes")
      const [name] = flowCookies(visitor)
      const kept = JSON.parse(decodeURIComponent(visitor.cookies.get(name)!))
      visitor.cookies.set(name, encodeURIComponent(JSON.stringify({ ...kept, next })))
      return target(await comeBack(visitor, state))
    }
    const pages = ["//evil.example", "https://evil.example/", "/api/auth/sign-out"]

    app.callback.limiter = spent
    for (const next of pages) expect(await edited(next)).toBe("/sign-in?oauth=busy")
    // A page of the app written the same way is kept, so the loops prove the check.
    expect(await edited("/groups")).toBe(signInPage("busy", "/groups"))
    app.callback.limiter = down
    for (const next of pages) expect(await edited(next)).toBe("/sign-in?oauth=failed")
    app.callback.limiter = pass
    await sql`ALTER TABLE auth_audits RENAME TO auth_audits_away`
    for (const next of pages) expect(await edited(next)).toBe("/sign-in?oauth=failed")
  })
})

Deno.test("a callback whose state this browser never started takes no page and leaves the waiting sign-in alone", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    await ada(app)
    const visitor = browser(app)
    const state = await start(visitor, APPROVAL)
    const stranger = await start(browser(app), "/notes")
    const waiting = new Map(visitor.cookies)
    const query = (state: string) => `code=ada&state=${encodeURIComponent(state)}`
    const strange = [
      "code=ada",
      query(""),
      query(stranger),
      query("a".repeat(5_000)),
      query("(a; b=c, \r\nSet-Cookie: d=e"),
      query("__proto__"),
      query("é"),
      "code=ada&state=%E0%A4%A",
    ]

    for (const [limiter, notice] of [[pass, "failed"], [spent, "busy"]] as const) {
      app.callback.limiter = limiter
      for (const search of strange) {
        const answer = await visitor.get(`/auth/google/callback?${search}`)
        expect(target(answer)).toBe(`/sign-in?oauth=${notice}`)
        expect(answer.headers.getSetCookie()).toEqual([])
      }
    }

    expect(app.logged).toEqual([])
    expect(visitor.cookies).toEqual(waiting)
    app.callback.limiter = pass
    expect(target(await comeBack(visitor, state))).toBe(APPROVAL)
  })
})

Deno.test("a sign-in's cookie moved under another sign-in's name finishes neither", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    await ada(app)
    const visitor = browser(app)
    const state = await start(visitor, "/notes")
    const own = flowCookies(visitor)[0]
    const value = visitor.cookies.get(own)!
    const other = await start(browser(app), "/groups")
    visitor.cookies.delete(own)
    visitor.cookies.set(own.replace(state, other), value)

    expect(target(await comeBack(visitor, other))).toBe("/sign-in?oauth=failed")
    expect(target(await comeBack(visitor, state))).toBe("/sign-in?oauth=failed")
  })
})

Deno.test("a sign-in started with Google is nothing to GitHub's callback", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    await ada(app)
    const visitor = browser(app)
    const state = await start(visitor, APPROVAL)
    const waiting = new Map(visitor.cookies)

    expect(target(await comeBack(visitor, state, "github"))).toBe("/sign-in?oauth=failed")
    expect(visitor.cookies).toEqual(waiting)
  })
})

for (const order of ["first", "second"] as const) {
  Deno.test(`two tabs that sign in with one provider each open their own page, the ${order} tab finishing first`, async () => {
    await withSchema(async (sql) => {
      const app = buildApp(sql)
      await ada(app)
      const visitor = browser(app)
      const tabs = [
        { state: await start(visitor, APPROVAL), page: APPROVAL },
        { state: await start(visitor, "/notes"), page: "/notes" },
      ]
      if (order === "second") tabs.reverse()

      expect(target(await comeBack(visitor, tabs[0].state))).toBe(tabs[0].page)
      // Only the finished tab's cookie is gone, so its callback cannot be replayed.
      expect(flowCookies(visitor).length).toBe(1)
      expect(target(await comeBack(visitor, tabs[0].state))).toBe("/sign-in?oauth=failed")
      expect(target(await comeBack(visitor, tabs[1].state))).toBe(tabs[1].page)
      expect(flowCookies(visitor)).toEqual([])
    })
  })
}

Deno.test("a tab whose sign-in the provider refused keeps its page while another tab's waits", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    await ada(app)
    const visitor = browser(app)
    const refused = await start(visitor, APPROVAL)
    const waiting = await start(visitor, "/notes")

    expect(target(await comeBack(visitor, refused, "google", "nobody")))
      .toBe(signInPage("failed", APPROVAL))
    expect(target(await comeBack(visitor, waiting))).toBe("/notes")
  })
})

Deno.test("a tab with Google and a tab with GitHub each open their own page", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    await ada(app)
    const visitor = browser(app)
    const google = await start(visitor, APPROVAL)
    const github = await start(visitor, "/notes", "github")

    expect(target(await comeBack(visitor, google))).toBe(APPROVAL)
    expect(target(await comeBack(visitor, github, "github"))).toBe("/notes")
  })
})

/** The longest page a started sign-in keeps: it fills the cookie's 3,800 characters. */
async function longestPage(app: App, folder: string): Promise<string> {
  const visitor = browser(app)
  await start(visitor, folder)
  const used = visitor.cookies.get(flowCookies(visitor)[0])!.length
  return folder + "a".repeat(3_800 - used)
}

Deno.test("two sign-ins with the longest pages both finish, after any number were abandoned", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    await ada(app)
    const visitor = browser(app)
    for (let i = 0; i < 5; i++) await start(visitor, "/notes", i % 2 ? "github" : "google")
    const pages = [await longestPage(app, "/notes/"), await longestPage(app, "/groups/")]
    const first = await start(visitor, pages[0])
    const second = await start(visitor, pages[1])

    expect(target(await comeBack(visitor, first))).toBe(pages[0])
    expect(target(await comeBack(visitor, second))).toBe(pages[1])
  })
})

Deno.test("abandoned sign-ins never grow the cookies past two of the longest, and the newest finish", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    await ada(app)
    const visitor = browser(app)
    const longest = await longestPage(app, "/notes/")
    const header = () => [...visitor.cookies].map(([name, value]) => `${name}=${value}`).join("; ")

    // Many small ones, the longest ones, then small ones again, at both providers in turn.
    for (let i = 0; i < 90; i++) {
      const next = i >= 60 && i < 65 ? longest : "/notes"
      await start(visitor, next, i % 2 ? "github" : "google")
      expect(header().length).toBeLessThan(8_000)
    }
    const google = await start(visitor, APPROVAL)
    const github = await start(visitor, "/groups", "github")

    expect(target(await comeBack(visitor, google))).toBe(APPROVAL)
    expect(target(await comeBack(visitor, github, "github"))).toBe("/groups")
  })
})
