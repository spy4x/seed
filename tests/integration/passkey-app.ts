import { expect } from "@std/expect"
import { Hono } from "hono"
import postgres from "postgres"
import type { AuthAuditEventType, SignInMethodsResponse } from "@domain/identity"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { AppDbBase } from "../../apps/api/services/db-base.ts"
import { createSignIn } from "../../apps/api/services/sign-in.ts"
import { createOAuthRoute } from "../../apps/api/routes/auth-oauth.ts"
import { createPasskeyRoute } from "../../apps/api/routes/auth-passkeys.ts"
import { createMutationGuards } from "../../apps/api/middlewares/mutation-guards.ts"
import { type AndroidApp, passkeyOrigins } from "../../apps/api/services/android-app.ts"
import type { APIContext } from "../../apps/api/_types.ts"
import { memoryAppHandOff } from "./app-hand-off.ts"
import { memoryFlowKv } from "./memory-flow-kv.ts"
import type { SoftPasskey } from "./soft-authenticator.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * The passkey tests' app over a real Postgres: the real routes and sign-in, a browser that keeps
 * its cookies, and the steps most of the tests share.
 */
// Test-only secrets, long enough for the package's 32-character minimum.
const PEPPER = "integration-test-only-pepper-0123456789"
const COOKIE_SECRET = "integration-test-only-cookie-secret-0123456789"
export const PASSWORD = "Passw0rd!"
export const ORIGIN = "https://app.example.test"
const FIREFOX = "Mozilla/5.0 (X11; Linux x86_64; rv:131.0) Gecko/20100101 Firefox/131.0"

/** Runs `body` against a fresh database with every migration applied, and drops it after. */
export async function withSchema(body: (sql: postgres.Sql) => Promise<void>): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const schema = `passkey_test_${uuidV7().replaceAll("-", "")}`
  const sql = postgres({
    ...settings,
    max: 10,
    transform: postgres.camel,
    database: schema,
    // Named after the database, so `waitUntilBlockedBy` sees this file's connections only.
    connection: { application_name: schema },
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

const pass = (_c: unknown, next: () => Promise<void>) => next()

/**
 * The real passkey and sign-in method routes over `sql`, with the password routes beside them.
 * `android` is the Android app whose WebView may sign in too, as `ANDROID_*` would set it.
 */
export function buildApp(sql: postgres.Sql, android: AndroidApp | null = null) {
  const logged: string[] = []
  const db = new AppDbBase({ sql })
  const url = new URL(ORIGIN)
  const kv = memoryFlowKv()
  const signIn = createSignIn({
    db,
    pepper: PEPPER,
    cookieSecret: COOKIE_SECRET,
    secureCookie: false,
    sessionMinutes: 60,
    totpIssuer: "example.test",
    passkeys: {
      rp: { id: url.hostname, name: "Example", origins: passkeyOrigins(ORIGIN, android) },
      kv,
      log: (message) => void logged.push(message),
    },
  })
  const rateLimits = { strictByIp: pass, strictByUser: pass, normal: pass }
  const mutationGuards = createMutationGuards(ORIGIN)
  const app = new Hono<APIContext>()
  app.use(signIn.auth.parseAuth)
  app.route("/auth", createPasskeyRoute({ signIn, mutationGuards, rateLimits }))
  app.route(
    "/auth",
    createOAuthRoute({
      signIn,
      emit: () => {},
      mutationGuards,
      rateLimits,
      origin: ORIGIN,
      logError: (message) => void logged.push(message),
      appHandOff: memoryAppHandOff(),
    }),
  )
  app.post("/guest", async (c) => {
    const started = await signIn.guests.start(c, c.get("auth") ?? null)
    return c.json({ id: "signedIn" in started ? started.signedIn.user.id : null })
  })
  app.post("/password/sign-up", async (c) => {
    const { email } = await c.req.json()
    const result = await signIn.signUp(c, email, PASSWORD)
    return result ? c.json(result.user) : c.json({ error: "refused" }, 401)
  })
  app.post("/password/sign-in", async (c) => {
    const { email } = await c.req.json()
    const result = await signIn.signIn(c, email, PASSWORD)
    return result ? c.json(result.user) : c.json({ error: "refused" }, 401)
  })
  return { app, db, sql, logged }
}

type App = ReturnType<typeof buildApp>

/** A browser: it keeps the cookies the app sets and sends them back. */
export function browser({ app }: App) {
  const cookies = new Map<string, string>()
  const send = async (method: string, path: string, body?: unknown): Promise<Response> => {
    const response = await app.request(`http://local${path}`, {
      method,
      headers: {
        "content-type": "application/json",
        origin: ORIGIN,
        "sec-fetch-site": "same-origin",
        "user-agent": FIREFOX,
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
    patch: (path: string, body: unknown) => send("PATCH", path, body),
    delete: (path: string, body: unknown = {}) => send("DELETE", path, body),
  }
}

type Browser = ReturnType<typeof browser>

/** A password account signed in on a new browser. */
export async function passwordAccount(
  app: App,
  email: string,
): Promise<{ id: number; visitor: Browser }> {
  const visitor = browser(app)
  const response = await visitor.post("/password/sign-up", { email })
  expect(response.status).toBe(200)
  return { id: (await response.json()).id, visitor }
}

/** Adds `passkey` to the account signed in on `visitor`, proven with the password. */
export async function addPasskey(visitor: Browser, passkey: SoftPasskey): Promise<Response> {
  const options = await visitor.post("/auth/passkeys/add/options", { password: PASSWORD })
  expect(options.status).toBe(200)
  return await visitor.post("/auth/passkeys", await passkey.create(await options.json()))
}

/** Signs in with `passkey` on `visitor`: the options, the device, the answer. */
export async function passkeySignIn(visitor: Browser, passkey: SoftPasskey): Promise<Response> {
  const options = await visitor.post("/auth/passkeys/sign-in/options")
  expect(options.status).toBe(200)
  return await visitor.post("/auth/passkeys/sign-in", await passkey.get(await options.json()))
}

export async function methodsOf(visitor: Browser): Promise<SignInMethodsResponse> {
  const response = await visitor.get("/auth/methods")
  expect(response.status).toBe(200)
  return await response.json()
}

/** The audit events of `userId`, oldest first, with what each names. */
export async function audit(
  sql: postgres.Sql,
  userId: number,
): Promise<[AuthAuditEventType, string][]> {
  const rows = await sql`
    SELECT event_type, identifier FROM auth_audits WHERE user_id = ${userId} ORDER BY id`
  return rows.map((row) => [row.eventType, row.identifier])
}
