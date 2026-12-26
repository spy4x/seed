/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { Hono } from "hono"
import postgres from "postgres"
import { AuthAuditEventType, type SignInMethodsResponse, UserMFAStatus } from "@domain/identity"
import type { OAuthFlowKv } from "@spy4x/server/auth/oauth"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { SESSION_COOKIE_NAME } from "@spy4x/server/sign-in"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { AppDbBase } from "../../apps/api/services/db-base.ts"
import { createSignIn } from "../../apps/api/services/sign-in.ts"
import {
  createOAuthRoute,
  METHOD_IS_LAST,
  METHOD_NOT_FOUND,
} from "../../apps/api/routes/auth-oauth.ts"
import { memoryAppHandOff } from "./app-hand-off.ts"
import {
  createPasskeyRoute,
  PASSKEY_ALREADY_YOURS,
  PASSKEY_NAME_INVALID,
  PASSKEY_NOT_FOUND,
  PASSKEY_NOT_SAVED,
  PASSKEY_REFUSED,
  PASSKEY_UNKNOWN,
} from "../../apps/api/routes/auth-passkeys.ts"
import { createMutationGuards } from "../../apps/api/middlewares/mutation-guards.ts"
import {
  type AndroidApp,
  apkKeyHashOrigin,
  passkeyOrigins,
} from "../../apps/api/services/android-app.ts"
import type { APIContext } from "../../apps/api/_types.ts"
import { SoftPasskey } from "./soft-authenticator.ts"
import { apiError } from "../../apps/api/_testing/api-error.ts"
import { notified, sessionsOfRows, subscribeNewest } from "./push-rows.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"
import { blockAfterFirstCheck } from "./late-block.ts"

/**
 * Passkeys through the real routes and sign-in against a real Postgres: adding one, signing
 * in with it, renaming and removing it, and the refusals around each. The passkeys are made in
 * software (`soft-authenticator.ts`), so every check of `@spy4x/server/webauthn` runs. The KV is a
 * map whose `take` gets and deletes in one step, as Valkey's does.
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`). It fails when
 * they are missing rather than skipping.
 */

// Test-only secrets, long enough for the package's 32-character minimum.
const PEPPER = "integration-test-only-pepper-0123456789"
const COOKIE_SECRET = "integration-test-only-cookie-secret-0123456789"
const PASSWORD = "Passw0rd!"
const ORIGIN = "https://app.example.test"
const FIREFOX = "Mozilla/5.0 (X11; Linux x86_64; rv:131.0) Gecko/20100101 Firefox/131.0"

/** Runs `body` against a fresh database with every migration applied, and drops it after. */
async function withSchema(body: (sql: postgres.Sql) => Promise<void>): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const schema = `passkey_test_${uuidV7().replaceAll("-", "")}`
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

/** A KV whose `take` returns and deletes in one step. Expiry is left to the challenge itself. */
function memoryKv(): OAuthFlowKv {
  const values = new Map<string, string>()
  return {
    set: (key, value) => (values.set(key, value), Promise.resolve()),
    take: (key) => {
      const value = values.get(key) ?? null
      values.delete(key)
      return Promise.resolve(value)
    },
  }
}

const pass = (_c: unknown, next: () => Promise<void>) => next()

/**
 * The real passkey and sign-in method routes over `sql`, with the password routes beside them.
 * `android` is the Android app whose WebView may sign in too, as `ANDROID_*` would set it.
 */
function buildApp(sql: postgres.Sql, android: AndroidApp | null = null) {
  const logged: string[] = []
  const db = new AppDbBase({ sql })
  const url = new URL(ORIGIN)
  const kv = memoryKv()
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
function browser({ app }: App) {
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
async function passwordAccount(app: App, email: string): Promise<{ id: number; visitor: Browser }> {
  const visitor = browser(app)
  const response = await visitor.post("/password/sign-up", { email })
  expect(response.status).toBe(200)
  return { id: (await response.json()).id, visitor }
}

/** Adds `passkey` to the account signed in on `visitor`, proven with the password. */
async function addPasskey(visitor: Browser, passkey: SoftPasskey): Promise<Response> {
  const options = await visitor.post("/auth/passkeys/add/options", { password: PASSWORD })
  expect(options.status).toBe(200)
  return await visitor.post("/auth/passkeys", await passkey.create(await options.json()))
}

/** Signs in with `passkey` on `visitor`: the options, the device, the answer. */
async function passkeySignIn(visitor: Browser, passkey: SoftPasskey): Promise<Response> {
  const options = await visitor.post("/auth/passkeys/sign-in/options")
  expect(options.status).toBe(200)
  return await visitor.post("/auth/passkeys/sign-in", await passkey.get(await options.json()))
}

async function methodsOf(visitor: Browser): Promise<SignInMethodsResponse> {
  const response = await visitor.get("/auth/methods")
  expect(response.status).toBe(200)
  return await response.json()
}

/** The audit events of `userId`, oldest first, with what each names. */
async function audit(sql: postgres.Sql, userId: number): Promise<[AuthAuditEventType, string][]> {
  const rows = await sql`
    SELECT event_type, identifier FROM auth_audits WHERE user_id = ${userId} ORDER BY id`
  return rows.map((row) => [row.eventType, row.identifier])
}

Deno.test("a person adds a passkey, named after the browser, and signs in with it", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const { id, visitor } = await passwordAccount(app, "ada@example.com")
    const passkey = new SoftPasskey(ORIGIN)

    const added = await addPasskey(visitor, passkey)
    expect(added.status).toBe(201)
    const { keyId, name } = await added.json()
    expect(name).toBe("Firefox on Linux")
    const passkeyRow = (await methodsOf(visitor)).methods.find((method) => method.id === keyId)
    expect(passkeyRow).toMatchObject({
      kind: "passkey",
      email: null,
      current: false,
      canUnlink: true,
      passkey: { name: "Firefox on Linux", lastUsedAt: null },
    })
    // The credential is a key of method `passkey`, and the person is told by mail.
    const [key] = await sql`SELECT method, subject FROM auth_keys WHERE id = ${keyId}`
    expect(key).toEqual({ method: "passkey", subject: passkey.id })
    expect(await sql`SELECT method FROM sign_in_method_changes WHERE user_id = ${id}`)
      .toEqual([{ method: "passkey" }])

    const laptop = browser(app)
    const signedIn = await passkeySignIn(laptop, passkey)
    expect(signedIn.status).toBe(200)
    expect((await signedIn.json()).id).toBe(id)
    const used = (await methodsOf(laptop)).methods.find((method) => method.id === keyId)!
    expect(used.current).toBe(true)
    expect(used.passkey?.lastUsedAt).not.toBeNull()
    expect(await audit(sql, id)).toEqual(expect.arrayContaining([
      [AuthAuditEventType.SIGN_IN_METHOD_LINKED, "passkey name=Firefox on Linux"],
      [AuthAuditEventType.SIGNED_IN, "passkey name=Firefox on Linux"],
    ]))
  })
})

/** The Android app's release key and the debug key, as `ANDROID_CERT_FINGERPRINTS` names them. */
const RELEASE_KEY =
  "32:A2:FC:74:D7:31:10:58:59:E5:A8:5D:F1:6D:95:F1:02:D8:5B:22:09:9B:80:64:C5:D8:91:5C:61:DA:D1:E0"
const OTHER_KEY =
  "AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99"

Deno.test("a passkey made on the web signs in inside the Android app signed with a listed key", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql, { id: "com.example.app", fingerprints: [RELEASE_KEY] })
    const { id, visitor } = await passwordAccount(app, "ada@example.com")
    const passkey = new SoftPasskey(ORIGIN)
    expect((await addPasskey(visitor, passkey)).status).toBe(201)

    const phone = browser(app)
    const options = await phone.post("/auth/passkeys/sign-in/options")
    const assertion = await passkey.get(await options.json(), apkKeyHashOrigin(RELEASE_KEY))
    const signedIn = await phone.post("/auth/passkeys/sign-in", assertion)

    expect(signedIn.status).toBe(200)
    expect((await signedIn.json()).id).toBe(id)
  })
})

Deno.test("an app signed with a key that is not listed cannot sign in with the passkey", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql, { id: "com.example.app", fingerprints: [RELEASE_KEY] })
    const { visitor } = await passwordAccount(app, "ada@example.com")
    const passkey = new SoftPasskey(ORIGIN)
    expect((await addPasskey(visitor, passkey)).status).toBe(201)

    const phone = browser(app)
    const options = await phone.post("/auth/passkeys/sign-in/options")
    const assertion = await passkey.get(await options.json(), apkKeyHashOrigin(OTHER_KEY))
    const refused = await phone.post("/auth/passkeys/sign-in", assertion)

    expect(refused.status).toBe(400)
    expect(await apiError(refused)).toMatchObject({ message: PASSKEY_REFUSED })
    expect((await phone.get("/auth/methods")).status).toBe(401)
    expect(app.logged.join("\n")).toContain("wrong_origin")
  })
})

Deno.test("a guest's first passkey refuses the guest's old token and signs this browser in anew", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const guest = browser(app)
    const userId = (await (await guest.post("/guest")).json()).id as number
    const name = SESSION_COOKIE_NAME
    const guestToken = guest.cookies.get(name)!
    expect(guestToken).toBeDefined()
    // A copy of the guest's cookie, as a shared computer would leave behind.
    const copy = browser(app)
    copy.cookies.set(name, guestToken)
    expect((await copy.get("/auth/methods")).status).toBe(200)

    const options = await guest.post("/auth/passkeys/add/options")
    expect(options.status).toBe(200)
    const passkey = new SoftPasskey(ORIGIN)
    const added = await guest.post("/auth/passkeys", await passkey.create(await options.json()))
    expect(added.status).toBe(201)

    expect(guest.cookies.get(name)).not.toBe(guestToken)
    expect((await guest.get("/auth/methods")).status).toBe(200)
    expect((await copy.get("/auth/methods")).status).toBe(401)
    expect(await sql`SELECT guest_since FROM users WHERE id = ${userId}`)
      .toEqual([{ guestSince: null }])
  })
})

Deno.test("adding a passkey asks for the password first", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const { visitor } = await passwordAccount(app, "ada@example.com")

    const without = await visitor.post("/auth/passkeys/add/options", {})
    expect(without.status).toBe(400)
    const wrong = await visitor.post("/auth/passkeys/add/options", { password: "wrong" })
    expect(wrong.status).toBe(400)
    expect(await sql`SELECT 1 FROM auth_passkeys`).toHaveLength(0)
  })
})

Deno.test("a challenge answers once: a replayed sign-in or add is refused", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const { visitor } = await passwordAccount(app, "ada@example.com")
    const passkey = new SoftPasskey(ORIGIN)

    const options = await visitor.post("/auth/passkeys/add/options", { password: PASSWORD })
    const registration = await passkey.create(await options.json())
    expect((await visitor.post("/auth/passkeys", registration)).status).toBe(201)
    const again = await visitor.post("/auth/passkeys", registration)
    expect(again.status).toBe(400)
    expect(await apiError(again)).toMatchObject({ message: PASSKEY_NOT_SAVED })

    const laptop = browser(app)
    const signInOptions = await laptop.post("/auth/passkeys/sign-in/options")
    const assertion = await passkey.get(await signInOptions.json())
    expect((await laptop.post("/auth/passkeys/sign-in", assertion)).status).toBe(200)
    const thief = browser(app)
    const replayed = await thief.post("/auth/passkeys/sign-in", assertion)
    expect(replayed.status).toBe(400)
    expect(await apiError(replayed)).toMatchObject({ message: PASSKEY_REFUSED })
    expect((await thief.get("/auth/methods")).status).toBe(401)
  })
})

Deno.test("the same passkey cannot be added twice, to the same or another account", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const ada = await passwordAccount(app, "ada@example.com")
    const bob = await passwordAccount(app, "bob@example.com")
    const passkey = new SoftPasskey(ORIGIN)
    expect((await addPasskey(ada.visitor, passkey)).status).toBe(201)

    const twice = await addPasskey(ada.visitor, passkey)
    expect(twice.status).toBe(409)
    expect(await apiError(twice)).toMatchObject({ message: PASSKEY_ALREADY_YOURS })
    const taken = await addPasskey(bob.visitor, passkey)
    expect(taken.status).toBe(400)
    expect(await apiError(taken)).toMatchObject({ message: PASSKEY_NOT_SAVED })
    expect(await sql`SELECT user_id FROM auth_passkeys`).toEqual([{ userId: ada.id }])
  })
})

Deno.test("a passkey is renamed by its owner only, to a name of 1 to 64 characters, and the trail says so", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const ada = await passwordAccount(app, "ada@example.com")
    const bob = await passwordAccount(app, "bob@example.com")
    const { keyId } = await (await addPasskey(ada.visitor, new SoftPasskey(ORIGIN))).json()

    const renamed = await ada.visitor.patch(`/auth/passkeys/${keyId}`, { name: "  Work laptop " })
    expect(renamed.status).toBe(200)
    expect(await renamed.json()).toEqual({ name: "Work laptop" })
    for (const name of ["", " ", "x".repeat(65), "line\nbreak", 7]) {
      const refused = await ada.visitor.patch(`/auth/passkeys/${keyId}`, { name })
      expect(refused.status).toBe(400)
      expect(await apiError(refused)).toMatchObject({ message: PASSKEY_NAME_INVALID })
    }
    const other = await bob.visitor.patch(`/auth/passkeys/${keyId}`, { name: "Mine now" })
    expect(other.status).toBe(404)
    expect(await apiError(other)).toMatchObject({ message: PASSKEY_NOT_FOUND })
    expect(await sql`SELECT name FROM auth_passkeys`).toEqual([{ name: "Work laptop" }])
    // The same name again changes nothing, so the trail gets one row for the one rename.
    expect((await ada.visitor.patch(`/auth/passkeys/${keyId}`, { name: "Work laptop" })).status)
      .toBe(200)
    const renames = (await audit(sql, ada.id))
      .filter(([type]) => type === AuthAuditEventType.SIGN_IN_METHOD_RENAMED)
    expect(renames).toEqual([[
      AuthAuditEventType.SIGN_IN_METHOD_RENAMED,
      "passkey name=Work laptop from=Firefox on Linux",
    ]])
    expect(
      (await audit(sql, bob.id)).filter(([type]) =>
        type === AuthAuditEventType.SIGN_IN_METHOD_RENAMED
      ),
    ).toEqual([])
  })
})

Deno.test("a removed passkey signs its devices out and no longer signs in", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const { id, visitor } = await passwordAccount(app, "ada@example.com")
    const passkey = new SoftPasskey(ORIGIN)
    const { keyId } = await (await addPasskey(visitor, passkey)).json()
    const laptop = browser(app)
    expect((await passkeySignIn(laptop, passkey)).status).toBe(200)

    const removed = await visitor.delete(`/auth/methods/${keyId}`, { password: PASSWORD })
    expect(removed.status).toBe(200)
    expect(await removed.json()).toEqual({ signedOut: false })
    expect(await sql`SELECT 1 FROM auth_passkeys`).toHaveLength(0)
    expect((await laptop.get("/auth/methods")).status).toBe(401)
    expect(await audit(sql, id)).toContainEqual([
      AuthAuditEventType.SIGN_IN_METHOD_UNLINKED,
      "passkey name=Firefox on Linux",
    ])
    // The device still offers it: the answer tells the page to have the device forget it.
    const stale = await passkeySignIn(browser(app), passkey)
    expect(stale.status).toBe(404)
    expect(await apiError(stale)).toMatchObject({
      message: PASSKEY_UNKNOWN,
      details: { unknown: true },
    })
  })
})

Deno.test("a removed passkey stops the notifications of the devices that signed in with it", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const { id, visitor } = await passwordAccount(app, "ada@example.com")
    const kept = await subscribeNewest(sql, id)
    const passkey = new SoftPasskey(ORIGIN)
    const { keyId } = await (await addPasskey(visitor, passkey)).json()
    expect((await passkeySignIn(browser(app), passkey)).status).toBe(200)
    await subscribeNewest(sql, id)

    const removed = await visitor.delete(`/auth/methods/${keyId}`, { password: PASSWORD })

    expect(removed.status).toBe(200)
    expect(await notified(sql, id)).toEqual([kept.deviceId])
  })
})

Deno.test("confirming with a passkey keeps this browser's notifications on its new session", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const { id, visitor } = await passwordAccount(app, "ada@example.com")
    const passkey = new SoftPasskey(ORIGIN)
    expect((await addPasskey(visitor, passkey)).status).toBe(201)
    const before = await subscribeNewest(sql, id)

    const options = await visitor.post("/auth/passkeys/confirm/options")
    const confirmed = await visitor.post(
      "/auth/passkeys/confirm",
      await passkey.get(await options.json()),
    )

    expect(confirmed.status).toBe(200)
    const [session] = await sql<
      { id: number }[]
    >`SELECT id FROM auth_sessions WHERE user_id = ${id}`
    expect(session.id).not.toBe(before.sessionId)
    expect(await sessionsOfRows(sql, id)).toEqual({ [before.deviceId]: session.id })
  })
})

Deno.test("the only passkey of an account without a password cannot be removed", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const { id, visitor } = await passwordAccount(app, "ada@example.com")
    const passkey = new SoftPasskey(ORIGIN)
    const { keyId } = await (await addPasskey(visitor, passkey)).json()
    // The account keeps its passkey only, as one made before passwords were optional would.
    await sql`DELETE FROM auth_keys WHERE user_id = ${id} AND method = 'password'`

    // A passkey sign-in a moment ago is the proof an account without a password gives.
    const phone = browser(app)
    expect((await passkeySignIn(phone, passkey)).status).toBe(200)
    const methods = await methodsOf(phone)
    expect(methods.methods).toHaveLength(1)
    expect(methods.methods[0].canUnlink).toBe(false)
    expect(methods.providerProofUntil).not.toBeNull()
    const last = await phone.delete(`/auth/methods/${keyId}`)
    expect(last.status).toBe(409)
    expect(await apiError(last)).toMatchObject({ message: METHOD_IS_LAST })
    expect(await sql`SELECT 1 FROM auth_passkeys`).toHaveLength(1)
  })
})

Deno.test("another person's passkey is refused where the person is known", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const ada = await passwordAccount(app, "ada@example.com")
    const bob = await passwordAccount(app, "bob@example.com")
    const adas = new SoftPasskey(ORIGIN)
    const { keyId } = await (await addPasskey(ada.visitor, adas)).json()
    expect((await addPasskey(bob.visitor, new SoftPasskey(ORIGIN))).status).toBe(201)

    // Bob signs in again to confirm a step, but with Ada's passkey: refused, and Bob stays Bob.
    const options = await bob.visitor.post("/auth/passkeys/confirm/options")
    expect(options.status).toBe(200)
    const confirm = await bob.visitor.post(
      "/auth/passkeys/confirm",
      await adas.get(await options.json()),
    )
    expect(confirm.status).toBe(400)
    expect(await apiError(confirm)).toMatchObject({ message: PASSKEY_REFUSED })
    expect(app.logged.join("\n")).toContain("wrong_credential")
    const removed = await bob.visitor.delete(`/auth/methods/${keyId}`, { password: PASSWORD })
    expect(removed.status).toBe(404)
    expect(await apiError(removed)).toMatchObject({ message: METHOD_NOT_FOUND })
    expect(await sql`SELECT user_id FROM auth_passkeys WHERE key_id = ${keyId}`)
      .toEqual([{ userId: ada.id }])

    // Ada confirms with her own: a fresh session of hers replaces the one she had.
    const own = await ada.visitor.post("/auth/passkeys/confirm/options")
    const confirmed = await ada.visitor.post(
      "/auth/passkeys/confirm",
      await adas.get(await own.json()),
    )
    expect(confirmed.status).toBe(200)
    expect((await confirmed.json()).id).toBe(ada.id)
    expect((await methodsOf(ada.visitor)).providerProofUntil).not.toBeNull()
  })
})

Deno.test("a passkey sign-in on an account with an authenticator app passes the two-factor gate", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const ada = await passwordAccount(app, "ada@example.com")
    const passkey = new SoftPasskey(ORIGIN)
    expect((await addPasskey(ada.visitor, passkey)).status).toBe(201)
    await sql`UPDATE users SET mfa = ${UserMFAStatus.CONFIGURED} WHERE id = ${ada.id}`

    // The device verified the person, so the passkey counts as both factors: no code is asked.
    const laptop = browser(app)
    const signedIn = await passkeySignIn(laptop, passkey)
    expect(signedIn.status).toBe(200)
    expect((await laptop.get("/auth/methods")).status).toBe(200)
  })
})

Deno.test("confirming with a passkey on an account with an authenticator app keeps the person signed in", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const ada = await passwordAccount(app, "ada@example.com")
    const passkey = new SoftPasskey(ORIGIN)
    expect((await addPasskey(ada.visitor, passkey)).status).toBe(201)
    await sql`UPDATE users SET mfa = ${UserMFAStatus.CONFIGURED} WHERE id = ${ada.id}`
    const laptop = browser(app)
    expect((await passkeySignIn(laptop, passkey)).status).toBe(200)

    const options = await laptop.post("/auth/passkeys/confirm/options")
    expect(options.status).toBe(200)
    const confirmed = await laptop.post(
      "/auth/passkeys/confirm",
      await passkey.get(await options.json()),
    )
    expect(confirmed.status).toBe(200)
    expect((await laptop.get("/auth/methods")).status).toBe(200)
  })
})

Deno.test("a blocked person cannot sign in with their passkey", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const ada = await passwordAccount(app, "ada@example.com")
    const passkey = new SoftPasskey(ORIGIN)
    expect((await addPasskey(ada.visitor, passkey)).status).toBe(201)
    await sql`UPDATE users SET blocked_at = CURRENT_TIMESTAMP WHERE id = ${ada.id}`

    const laptop = browser(app)
    const refused = await passkeySignIn(laptop, passkey)
    expect(refused.status).toBe(400)
    expect(await apiError(refused)).toMatchObject({ message: PASSKEY_REFUSED })
    expect((await laptop.get("/auth/methods")).status).toBe(401)
  })
})

Deno.test("only the session that asked to add a passkey can finish adding it", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const ada = await passwordAccount(app, "ada@example.com")
    // A second session of the same person, signed in with the password on another browser.
    const elsewhere = browser(app)
    expect((await elsewhere.post("/password/sign-in", { email: "ada@example.com" })).status)
      .toBe(200)
    const passkey = new SoftPasskey(ORIGIN)

    const options = await ada.visitor.post("/auth/passkeys/add/options", { password: PASSWORD })
    const registration = await passkey.create(await options.json())
    const stolen = await elsewhere.post("/auth/passkeys", registration)
    expect(stolen.status).toBe(400)
    expect(await apiError(stolen)).toMatchObject({ message: PASSKEY_NOT_SAVED })
    expect(await sql`SELECT 1 FROM auth_passkeys`).toHaveLength(0)
    // The session that asked still can.
    expect((await ada.visitor.post("/auth/passkeys", registration)).status).toBe(201)
  })
})

Deno.test("a sign-in challenge answers only in the browser that asked, a confirm one only in its session", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const ada = await passwordAccount(app, "ada@example.com")
    const passkey = new SoftPasskey(ORIGIN)
    expect((await addPasskey(ada.visitor, passkey)).status).toBe(201)
    const refused = async (response: Response) => {
      expect(response.status).toBe(400)
      expect(await apiError(response)).toMatchObject({ message: PASSKEY_REFUSED })
    }

    // Two tabs of one browser ask in turn; the first tab's challenge still answers there only.
    const laptop = browser(app)
    const firstTab = await laptop.post("/auth/passkeys/sign-in/options")
    const assertion = await passkey.get(await firstTab.json())
    expect((await laptop.post("/auth/passkeys/sign-in/options")).status).toBe(200)
    const phone = browser(app)
    expect((await phone.post("/auth/passkeys/sign-in/options")).status).toBe(200)
    await refused(await phone.post("/auth/passkeys/sign-in", assertion))
    await refused(await browser(app).post("/auth/passkeys/sign-in", assertion))
    const value = laptop.cookies.get("passkey_sign_in")!
    const forged = browser(app)
    forged.cookies.set("passkey_sign_in", `${value[0] === "A" ? "B" : "A"}${value.slice(1)}`)
    await refused(await forged.post("/auth/passkeys/sign-in", assertion))
    const signedIn = await laptop.post("/auth/passkeys/sign-in", assertion)
    expect(signedIn.status).toBe(200)
    expect((await signedIn.json()).id).toBe(ada.id)

    // A confirm challenge answers neither in another session of the person nor signed out.
    const confirmOptions = await ada.visitor.post("/auth/passkeys/confirm/options")
    const confirmation = await passkey.get(await confirmOptions.json())
    await refused(await laptop.post("/auth/passkeys/confirm", confirmation))
    await refused(await phone.post("/auth/passkeys/sign-in", confirmation))
    expect((await ada.visitor.post("/auth/passkeys/confirm", confirmation)).status).toBe(200)
  })
})

Deno.test("a block that commits after a passkey sign-in's early check still refuses it, with no session", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const ada = await passwordAccount(app, "ada@example.com")
    const passkey = new SoftPasskey(ORIGIN)
    expect((await addPasskey(ada.visitor, passkey)).status).toBe(201)
    const sessions = () => sql`SELECT id FROM auth_sessions WHERE user_id = ${ada.id}`
    const before = await sessions()
    blockAfterFirstCheck(app.db, sql)

    const laptop = browser(app)
    const refused = await passkeySignIn(laptop, passkey)
    expect(refused.status).toBe(400)
    expect(await apiError(refused)).toMatchObject({ message: PASSKEY_REFUSED })
    expect(await sql`SELECT 1 FROM users WHERE id = ${ada.id} AND blocked_at IS NOT NULL`)
      .toHaveLength(1)
    expect(await sessions()).toEqual(before)
  })
})

Deno.test("a passkey's stored counter never goes down, even when two sign-ins finish out of order", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const ada = await passwordAccount(app, "ada@example.com")
    const { keyId } = await (await addPasskey(ada.visitor, new SoftPasskey(ORIGIN))).json()

    await app.db.passkeys.recordUse(keyId, { counter: 5, backedUp: true })
    await app.db.passkeys.recordUse(keyId, { counter: 3, backedUp: true })
    expect(await sql`SELECT counter FROM auth_passkeys WHERE key_id = ${keyId}`)
      .toEqual([{ counter: "5" }])
  })
})

/** What `keyId`'s row stores about backups: `null` is a passkey whose eligibility is unknown. */
async function backupFlags(sql: postgres.Sql, keyId: number) {
  const [row] = await sql`
    SELECT backup_eligible, backed_up FROM auth_passkeys WHERE key_id = ${keyId}`
  return row
}

Deno.test("an added passkey stores that it is backup eligible", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const ada = await passwordAccount(app, "ada@example.com")
    const { keyId } = await (await addPasskey(ada.visitor, new SoftPasskey(ORIGIN))).json()

    expect(await backupFlags(sql, keyId)).toEqual({ backupEligible: true, backedUp: true })
  })
})

Deno.test("an added device-bound passkey stores that it is not backup eligible and signs in", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const ada = await passwordAccount(app, "ada@example.com")
    const passkey = new SoftPasskey(ORIGIN)
    passkey.synced = false
    const { keyId } = await (await addPasskey(ada.visitor, passkey)).json()
    expect(await backupFlags(sql, keyId)).toEqual({ backupEligible: false, backedUp: false })

    expect((await passkeySignIn(browser(app), passkey)).status).toBe(200)
    expect(await backupFlags(sql, keyId)).toEqual({ backupEligible: false, backedUp: false })
  })
})

Deno.test("a backup-eligible passkey that still says so signs in and stays backup eligible", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const ada = await passwordAccount(app, "ada@example.com")
    const passkey = new SoftPasskey(ORIGIN)
    const { keyId } = await (await addPasskey(ada.visitor, passkey)).json()

    expect((await passkeySignIn(browser(app), passkey)).status).toBe(200)
    expect(await backupFlags(sql, keyId)).toEqual({ backupEligible: true, backedUp: true })
  })
})

Deno.test("a sign-in whose backup-eligible flag differs from the stored one is refused, with no session", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const ada = await passwordAccount(app, "ada@example.com")
    const passkey = new SoftPasskey(ORIGIN)
    const { keyId } = await (await addPasskey(ada.visitor, passkey)).json()
    passkey.synced = false

    const laptop = browser(app)
    const refused = await passkeySignIn(laptop, passkey)
    expect(refused.status).toBe(400)
    expect(await apiError(refused)).toMatchObject({ message: PASSKEY_REFUSED })
    expect((await laptop.get("/auth/methods")).status).toBe(401)
    expect(app.logged).toContain(
      `warn: a passkey sign-in was refused: malformed key=${keyId} user=${ada.id}`,
    )
    expect(await backupFlags(sql, keyId)).toEqual({ backupEligible: true, backedUp: true })
  })
})

Deno.test("a known backup eligibility is kept when a sign-in is not backed up", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const ada = await passwordAccount(app, "ada@example.com")
    const { keyId } = await (await addPasskey(ada.visitor, new SoftPasskey(ORIGIN))).json()

    await app.db.passkeys.recordUse(keyId, { counter: 1, backedUp: false })
    expect(await backupFlags(sql, keyId)).toEqual({ backupEligible: true, backedUp: false })
  })
})

Deno.test("a passkey stored before backup eligibility was kept signs in unchecked and stays unknown when not backed up", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const ada = await passwordAccount(app, "ada@example.com")
    const passkey = new SoftPasskey(ORIGIN)
    const { keyId } = await (await addPasskey(ada.visitor, passkey)).json()
    await sql`UPDATE auth_passkeys SET backup_eligible = NULL WHERE key_id = ${keyId}`
    passkey.synced = false

    expect((await passkeySignIn(browser(app), passkey)).status).toBe(200)
    expect(await backupFlags(sql, keyId)).toEqual({ backupEligible: null, backedUp: false })
  })
})

Deno.test("a passkey stored before backup eligibility was kept becomes backup eligible at a backed-up sign-in", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const ada = await passwordAccount(app, "ada@example.com")
    const passkey = new SoftPasskey(ORIGIN)
    const { keyId } = await (await addPasskey(ada.visitor, passkey)).json()
    await sql`UPDATE auth_passkeys SET backup_eligible = NULL WHERE key_id = ${keyId}`

    expect((await passkeySignIn(browser(app), passkey)).status).toBe(200)
    expect(await backupFlags(sql, keyId)).toEqual({ backupEligible: true, backedUp: true })
  })
})

Deno.test("another person's passkey sign-in on a shared browser ends the first person's session there", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const ada = await passwordAccount(app, "ada@example.com")
    const shared = await subscribeNewest(sql, ada.id)
    const phone = browser(app)
    expect((await phone.post("/password/sign-in", { email: "ada@example.com" })).status).toBe(200)
    const adasPhone = await subscribeNewest(sql, ada.id)
    const bob = await passwordAccount(app, "bob@example.com")
    const bobs = new SoftPasskey(ORIGIN)
    expect((await addPasskey(bob.visitor, bobs)).status).toBe(201)
    const bobsOwn = await subscribeNewest(sql, bob.id)

    // A refused sign-in ends nothing: Bob's answer, already used elsewhere, replayed here.
    const options = await ada.visitor.post("/auth/passkeys/sign-in/options")
    const assertion = await bobs.get(await options.json())
    expect((await browser(app).post("/auth/passkeys/sign-in", assertion)).status).toBe(200)
    expect((await ada.visitor.post("/auth/passkeys/sign-in", assertion)).status).toBe(400)
    expect(await notified(sql, ada.id)).toEqual([shared.deviceId, adasPhone.deviceId].sort())

    const signedIn = await passkeySignIn(ada.visitor, bobs)

    expect(signedIn.status).toBe(200)
    expect((await signedIn.json()).id).toBe(bob.id)
    expect(await sql`SELECT id FROM auth_sessions WHERE id = ${shared.sessionId}`).toEqual([])
    expect(await sessionsOfRows(sql, ada.id)).toEqual({ [adasPhone.deviceId]: adasPhone.sessionId })
    expect((await phone.get("/auth/methods")).status).toBe(200)
    expect(await sessionsOfRows(sql, bob.id)).toEqual({ [bobsOwn.deviceId]: bobsOwn.sessionId })
    expect((await bob.visitor.get("/auth/methods")).status).toBe(200)
  })
})

Deno.test("a passkey sign-in as the same person moves this browser's notifications to the new session", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const { id, visitor } = await passwordAccount(app, "ada@example.com")
    const passkey = new SoftPasskey(ORIGIN)
    expect((await addPasskey(visitor, passkey)).status).toBe(201)
    const before = await subscribeNewest(sql, id)

    const signedIn = await passkeySignIn(visitor, passkey)

    expect(signedIn.status).toBe(200)
    const sessions = await sql<{ id: number }[]>`SELECT id FROM auth_sessions WHERE user_id = ${id}`
    expect(sessions).toHaveLength(1)
    expect(sessions[0].id).not.toBe(before.sessionId)
    expect(await sessionsOfRows(sql, id)).toEqual({ [before.deviceId]: sessions[0].id })
  })
})
