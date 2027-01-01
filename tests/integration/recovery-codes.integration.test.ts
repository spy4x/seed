/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { Hono } from "hono"
import postgres from "postgres"
import * as OTPAuth from "@hectorm/otpauth"
import { AuthAuditEventType } from "@domain/identity"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { applyBaseMiddleware } from "@spy4x/server/request-log/base-middleware"
import { SecondFactorStatus, SessionStatus } from "@spy4x/server/sign-in"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { checkedError } from "../../apps/api/_testing/api-error.ts"
import { generousLimits, testSignInDevice } from "../../apps/api/_testing/auth-routes.ts"
import { BOT_CHECK_OFF } from "../../apps/api/_testing/bot-check.ts"
import { MailTransport } from "@server/mail/mail.ts"
import type { APIContext } from "../../apps/api/_types.ts"
import { createAuthRateLimits } from "../../apps/api/middlewares/auth-rate-limits.ts"
import { createMutationGuards } from "../../apps/api/middlewares/mutation-guards.ts"
import { createAuthRoute } from "../../apps/api/routes/auth.ts"
import { AppDbBase } from "../../apps/api/services/db-base.ts"
import { createEmailCodeFailures } from "../../apps/api/services/email-code-failures.ts"
import { unhandledErrorResponse } from "../../apps/api/services/error-response.ts"
import { createPasswordFailures } from "../../apps/api/services/password-failures.ts"
import { createSignIn } from "../../apps/api/services/sign-in.ts"
import { createTotpFailures } from "../../apps/api/services/totp-failures.ts"
import { createTotpSecrets, sealStoredTotpSecrets } from "../../apps/api/services/totp-secret.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"
import { waitUntilBlockedBy } from "./wait-until-blocked.ts"

/**
 * Recovery codes: the single-use codes that stand in for a lost authenticator app, and the
 * authenticator secret itself, which is stored sealed. The real routes and sign-in run against a
 * real Postgres. Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME`
 * (`test:integration:throwaway`). It fails when they are missing rather than skipping.
 */

const ORIGIN = "https://app.example.test"
const PASSWORD = "Passw0rd!"
const PEPPER = "integration-test-only-pepper-0123456789"
const secrets = createTotpSecrets(PEPPER)
/** What the API would hold after `AUTH_PEPPER` changed. */
const otherSecrets = createTotpSecrets("another-integration-test-pepper-0123456789")
/** A code of the right form that nobody was given. */
const UNKNOWN_CODE = "AAAA-AAAA-AAAA-AAAA"

/** Runs `body` against a copy of the migrated database, and drops the copy after. */
async function withSchema(body: (sql: postgres.Sql) => Promise<void>): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const database = `recovery_codes_test_${uuidV7().replaceAll("-", "")}`
  const sql = postgres({
    ...settings,
    max: 10,
    transform: postgres.camel,
    database,
    connection: { application_name: database },
    onnotice: () => {},
  })
  try {
    await createTestDatabase(admin, database)
    await body(sql)
  } finally {
    await sql.end({ timeout: 5 })
    await dropTestDatabase(admin, database)
    await admin.end({ timeout: 5 })
  }
}

/** The account routes as the API mounts them. `logged` keeps what the request log wrote. */
function buildApp(sql: postgres.Sql) {
  const logged: string[] = []
  const signIn = createSignIn({
    db: new AppDbBase({ sql }),
    pepper: PEPPER,
    cookieSecret: "integration-test-only-cookie-secret-0123456789",
    secureCookie: false,
    sessionMinutes: 60,
    totpIssuer: "example.test",
  })
  const app = new Hono<APIContext>()
  applyBaseMiddleware(app, { write: (...data) => void logged.push(Deno.inspect(data)) })
  app.onError((error, c) => unhandledErrorResponse(c, error))
  app.use(signIn.auth.parseAuth)
  app.post("/sign-up", async (c) => {
    const result = await signIn.signUp(c, (await c.req.json()).email, PASSWORD)
    return result ? c.json(result.user) : c.json({ error: "refused" }, 401)
  })
  app.get("/strong", signIn.auth.isAuthenticated2FA, (c) => c.json({ ok: true }))
  app.route(
    "/auth",
    createAuthRoute({
      signIn,
      emit: () => {},
      botCheck: BOT_CHECK_OFF,
      mail: { transport: MailTransport.Console },
      mutationGuards: createMutationGuards(ORIGIN),
      rateLimits: createAuthRateLimits(generousLimits),
      totpFailures: createTotpFailures({ sql }),
      passwordFailures: createPasswordFailures({ sql }),
      signInDevice: testSignInDevice,
      emailCodeFailures: createEmailCodeFailures({ sql }),
      requestEmailCode: () => Promise.resolve(),
    }),
  )
  return { app, sql, logged }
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
        cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join("; "),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    for (const line of response.headers.getSetCookie()) {
      const pair = line.split(";")[0]
      cookies.set(pair.slice(0, pair.indexOf("=")), pair.slice(pair.indexOf("=") + 1))
    }
    return response
  }
  return {
    post: (path: string, body: unknown = {}) => send("POST", path, body),
    recover: (code: string) => send("POST", "/auth/totp/recover", { code }),
    /** Whether the session passes for one that gave its second factor. */
    isTrusted: async () => (await send("GET", "/strong")).status === 200,
  }
}

type Browser = ReturnType<typeof browser>

/** The current authenticator code of `secret` (base32). */
function totpCode(secret: string): string {
  return new OTPAuth.TOTP({
    secret: OTPAuth.Secret.fromBase32(secret),
    algorithm: "SHA1",
    digits: 6,
    period: 30,
  }).generate({ timestamp: Date.now() })
}

/** Turns two-factor on in `visitor` and returns the app's secret and the recovery codes. */
async function enrol(visitor: Browser): Promise<{ secret: string; codes: string[] }> {
  const started = await visitor.post("/auth/totp/connect/start", { password: PASSWORD })
  expect(started.status).toBe(200)
  const { secret } = await started.json()
  const finished = await visitor.post("/auth/totp/connect/finish", { otp: totpCode(secret) })
  expect(finished.status).toBe(200)
  expect(finished.headers.get("cache-control")).toBe("no-store")
  const { success, recoveryCodes } = await finished.json()
  expect(success).toBe(true)
  return { secret, codes: recoveryCodes }
}

/** An account with a proven address and two-factor on, signed in on `visitor`. */
async function enrolled(app: App, name: string) {
  const visitor = browser(app)
  const email = `${name}@example.com`
  const signedUp = await visitor.post("/sign-up", { email })
  expect(signedUp.status).toBe(200)
  const { id } = await signedUp.json() as { id: number }
  await app.sql`INSERT INTO auth_email_owners (email, user_id) VALUES (${email}, ${id})`
  await app.sql`UPDATE auth_keys SET proven_at = now() WHERE user_id = ${id}`
  return { id, email, visitor, ...await enrol(visitor) }
}

/** A new browser that gave the password and still owes the second factor. */
async function pending(app: App, email: string): Promise<Browser> {
  const visitor = browser(app)
  const response = await visitor.post("/auth/password/check", { login: email, password: PASSWORD })
  expect(response.status).toBe(202)
  return visitor
}

async function hashesOf(sql: postgres.Sql, userId: number): Promise<string[]> {
  const [row] = await sql<{ hashes: string[] }[]>`
    SELECT recovery_code_hashes AS hashes FROM user_totp WHERE user_id = ${userId}
  `
  return row.hashes
}

/** Lets the current authenticator code be used again, so no test waits 30 s for the next one. */
async function forgetLastStep(sql: postgres.Sql, userId: number): Promise<void> {
  await sql`UPDATE user_totp SET last_accepted_step = NULL WHERE user_id = ${userId}`
}

/** Expects the one refusal every unusable code gets. */
async function expectRefused(response: Response): Promise<void> {
  expect(response.status).toBe(401)
  const { code, message, reason } = checkedError(await response.json())
  expect({ code, message, reason }).toEqual({
    code: "unauthorized",
    message: "Invalid token",
    reason: "CODE_INCORRECT",
  })
}

Deno.test("turning two-factor on gives ten codes, and only their hashes are stored", async () => {
  await withSchema(async (sql) => {
    const { id, codes } = await enrolled(buildApp(sql), "ada")

    expect(new Set(codes).size).toBe(10)
    for (const code of codes) expect(code).toMatch(/^[A-Z2-7]{4}(-[A-Z2-7]{4}){3}$/)
    const hashes = await hashesOf(sql, id)
    expect(hashes).toHaveLength(10)
    for (const hash of hashes) expect(hash).toMatch(/^[0-9a-f]{64}$/)
  })
})

Deno.test("a recovery code gives the second factor once, and the authenticator still works", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const { id, email, secret, codes } = await enrolled(app, "ada")
    const authenticatorSignIn = async () => {
      await forgetLastStep(sql, id)
      const visitor = await pending(app, email)
      expect((await visitor.post("/auth/totp/check", { otp: totpCode(secret) })).status).toBe(200)
    }
    await authenticatorSignIn()

    const first = await pending(app, email)
    expect(await first.isTrusted()).toBe(false)
    const recovered = await first.recover(codes[0])
    expect(recovered.status).toBe(200)
    expect((await recovered.json()).id).toBe(id)
    expect(await first.isTrusted()).toBe(true)

    const second = await pending(app, email)
    await expectRefused(await second.recover(codes[0]))
    expect(await second.isTrusted()).toBe(false)
    // Another code of the set, typed in lower case with spaces for its dashes.
    const typed = ` ${codes[1].toLowerCase().replaceAll("-", " ")} `
    expect((await second.recover(typed)).status).toBe(200)
    expect(await hashesOf(sql, id)).toHaveLength(8)

    await authenticatorSignIn()
  })
})

Deno.test("an unknown code and text that is no code get the same refusal and spend nothing", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const { id, email } = await enrolled(app, "ada")
    const visitor = await pending(app, email)

    for (const code of [UNKNOWN_CODE, "123456", ""]) {
      await expectRefused(await visitor.recover(code))
    }

    expect(await visitor.isTrusted()).toBe(false)
    expect(await hashesOf(sql, id)).toHaveLength(10)
  })
})

Deno.test("a recovery code belongs to one account, even where another account stores its hash", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const ada = await enrolled(app, "ada")
    const bob = await enrolled(app, "bob")
    const visitor = await pending(app, bob.email)
    await expectRefused(await visitor.recover(ada.codes[0]))

    const both = [...await hashesOf(sql, ada.id), ...await hashesOf(sql, bob.id)]
    await sql`UPDATE user_totp SET recovery_code_hashes = ${both}`
    await expectRefused(await visitor.recover(ada.codes[0]))
    expect((await visitor.recover(bob.codes[0])).status).toBe(200)

    expect(await hashesOf(sql, ada.id)).toEqual(both)
    expect(await hashesOf(sql, bob.id)).toHaveLength(19)
  })
})

Deno.test("one recovery code sent from four sessions at once lets one of them in", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const { id, email, codes } = await enrolled(app, "ada")
    const visitors = [
      await pending(app, email),
      await pending(app, email),
      await pending(app, email),
      await pending(app, email),
    ]

    const answers = await Promise.all(visitors.map((visitor) => visitor.recover(codes[0])))

    expect(answers.map((answer) => answer.status).sort()).toEqual([200, 401, 401, 401])
    const trusted = await Promise.all(visitors.map((visitor) => visitor.isTrusted()))
    expect(trusted.filter(Boolean)).toHaveLength(1)
    expect(await hashesOf(sql, id)).toHaveLength(9)
  })
})

Deno.test("a session that no longer owes its second factor spends no recovery code", async (t) => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const { id, email, codes } = await enrolled(app, "ada")
    const changes = {
      "gave its authenticator code": sql`second_factor = ${SecondFactorStatus.Completed}`,
      "stopped owing one": sql`second_factor = ${SecondFactorStatus.NotRequired}`,
      "was signed out": sql`status = ${SessionStatus.SignedOut}`,
      "expired": sql`expires_at = now() - interval '1 second'`,
    }
    for (const [name, change] of Object.entries(changes)) {
      await t.step(`a session that ${name} while the request waited`, async () => {
        const visitor = await pending(app, email)
        // The request passes the session check first, then waits for the user's row.
        const { answer, changed } = await sql.begin(async (tx) => {
          await tx`SELECT 1 FROM users WHERE id = ${id} FOR UPDATE`
          const [{ pid }] = await tx<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`
          const answer = visitor.recover(codes[0])
          await waitUntilBlockedBy(sql, pid, answer)
          const [changed] = await tx`
            UPDATE auth_sessions SET ${change}
            WHERE id = (SELECT max(id) FROM auth_sessions WHERE user_id = ${id})
            RETURNING id, status, second_factor
          `
          // In an object, or `begin` would wait for the answer that waits for its commit.
          return { answer: { response: answer }, changed }
        })

        await expectRefused(await answer.response)
        expect(await hashesOf(sql, id)).toHaveLength(10)
        const [after] = await sql`
          SELECT id, status, second_factor FROM auth_sessions WHERE id = ${changed.id}
        `
        expect(after).toEqual(changed)
      })
    }

    await t.step("a session that already used a recovery code", async () => {
      const visitor = await pending(app, email)
      await forgetLastStep(sql, id)
      expect((await visitor.recover(codes[0])).status).toBe(200)
      await expectRefused(await visitor.recover(codes[1]))
      expect(await hashesOf(sql, id)).toHaveLength(9)
    })
  })
})

Deno.test("a recovery code never finishes an authenticator set-up", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const { id, email, codes } = await enrolled(app, "ada")
    const visitor = await pending(app, email)
    await sql`UPDATE user_totp SET confirmed_at = NULL WHERE user_id = ${id}`

    await expectRefused(await visitor.recover(codes[0]))

    expect(await sql`SELECT confirmed_at FROM user_totp WHERE user_id = ${id}`)
      .toEqual([{ confirmedAt: null }])
    expect(await hashesOf(sql, id)).toHaveLength(10)
  })
})

Deno.test("turning two-factor off ends its codes, and turning it on again gives new ones", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const { id, email, visitor, codes } = await enrolled(app, "ada")
    expect((await visitor.post("/auth/totp/disconnect", { password: PASSWORD })).status).toBe(200)
    expect(await sql`SELECT 1 FROM user_totp WHERE user_id = ${id}`).toHaveLength(0)

    const renewed = await enrol(visitor)

    const next = await pending(app, email)
    await expectRefused(await next.recover(codes[0]))
    expect((await next.recover(renewed.codes[0])).status).toBe(200)
  })
})

Deno.test("wrong recovery codes lock the account's code checks, and a right one waits unspent", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const { id, email, codes } = await enrolled(app, "ada")
    const visitor = await pending(app, email)
    for (let guess = 0; guess < 6; guess++) await expectRefused(await visitor.recover(UNKNOWN_CODE))

    const locked = await visitor.recover(codes[0])

    expect(locked.status).toBe(429)
    expect(Number(locked.headers.get("retry-after"))).toBeGreaterThan(0)
    expect(await visitor.isTrusted()).toBe(false)
    expect(await hashesOf(sql, id)).toHaveLength(10)
    await sql`UPDATE user_totp SET locked_until = now() - interval '1 second' WHERE user_id = ${id}`
    expect((await visitor.recover(codes[0])).status).toBe(200)
  })
})

Deno.test("an account waiting to be deleted comes back with a right recovery code only", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const { id, email, visitor, secret, codes } = await enrolled(app, "ada")
    await forgetLastStep(sql, id)
    const deleted = await visitor.post("/auth/account/delete", {
      password: PASSWORD,
      otp: totpCode(secret),
    })
    expect(deleted.status).toBe(200)
    const state = async () => {
      const [row] = await sql<{ live: boolean; requests: number; restored: number }[]>`
        SELECT deleted_at IS NULL AS live,
          (SELECT count(*)::int FROM account_deletions WHERE user_id = ${id}) AS requests,
          (SELECT count(*)::int FROM auth_audits WHERE user_id = ${id}
            AND event_type = ${AuthAuditEventType.ACCOUNT_RESTORED}) AS restored
        FROM users WHERE id = ${id}
      `
      return row
    }
    const next = await pending(app, email)

    await expectRefused(await next.recover(UNKNOWN_CODE))
    expect(await state()).toEqual({ live: false, requests: 1, restored: 0 })
    expect(await next.isTrusted()).toBe(false)

    expect((await next.recover(codes[0])).status).toBe(200)
    expect(await state()).toEqual({ live: true, requests: 0, restored: 1 })
    expect(await next.isTrusted()).toBe(true)
    expect(await hashesOf(sql, id)).toHaveLength(9)
  })
})

Deno.test("a database failure answers 500 and spends no code, and no log or audit row holds one", async () => {
  await withSchema(async (sql) => {
    const printed: string[] = []
    const real = { log: console.log, error: console.error }
    console.log = console.error = (...data) => void printed.push(Deno.inspect(data))
    try {
      const app = buildApp(sql)
      const { id, email, codes } = await enrolled(app, "ada")
      const hashes = await hashesOf(sql, id)
      const visitor = await pending(app, email)
      await sql`
        ALTER TABLE auth_sessions ADD CONSTRAINT refuse_second_factor
          CHECK (second_factor <> ${sql.unsafe(String(SecondFactorStatus.Completed))}) NOT VALID
      `
      expect((await visitor.recover(codes[0])).status).toBe(500)
      expect(await hashesOf(sql, id)).toEqual(hashes)
      await sql`ALTER TABLE auth_sessions DROP CONSTRAINT refuse_second_factor`
      await expectRefused(await visitor.recover(UNKNOWN_CODE))
      expect((await visitor.recover(codes[0])).status).toBe(200)

      const lines = [...app.logged, ...printed].join("\n")
      expect(lines).toContain("refuse_second_factor")
      const audits = JSON.stringify(await sql`SELECT * FROM auth_audits`)
      for (const secret of [...codes, ...hashes, UNKNOWN_CODE]) {
        expect(lines).not.toContain(secret)
        expect(audits).not.toContain(secret)
      }
    } finally {
      Object.assign(console, real)
    }
  })
})

/** What `user_totp.secret` holds for the person. */
async function storedSecret(sql: postgres.Sql, userId: number): Promise<string> {
  const [row] = await sql<{ secret: string }[]>`
    SELECT secret FROM user_totp WHERE user_id = ${userId}
  `
  return row.secret
}

async function storeSecret(sql: postgres.Sql, userId: number, secret: string): Promise<void> {
  await sql`UPDATE user_totp SET secret = ${secret} WHERE user_id = ${userId}`
}

/** Runs `body` and returns the lines it printed at level `error`. */
async function errorsOf(body: () => Promise<void>): Promise<string[]> {
  const lines: string[] = []
  const real = { log: console.log, error: console.error }
  console.log = console.error = (...data) => void lines.push(data.map(String).join(" "))
  try {
    await body()
  } finally {
    Object.assign(console, real)
  }
  return lines.filter((line) => line.includes(`"level":"error"`))
}

Deno.test("turning two-factor on stores the secret sealed, and the codes of the app work", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const { id, email, secret } = await enrolled(app, "ada")

    const stored = await storedSecret(sql, id)
    expect(stored).toMatch(/^sealed:/)
    expect(stored).not.toContain(secret)
    expect(await secrets.open(id, stored)).toBe(secret)

    await forgetLastStep(sql, id)
    const otp = totpCode(secret)
    const visitor = await pending(app, email)
    expect((await visitor.post("/auth/totp/check", { otp })).status).toBe(200)
    await expectRefused(await (await pending(app, email)).post("/auth/totp/check", { otp }))
    expect(app.logged.join("\n")).not.toContain(secret)
  })
})

Deno.test("an account enrolled before secrets were sealed signs in before and after the start that seals it", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const { id, email, secret } = await enrolled(app, "ada")
    await storeSecret(sql, id, secret)
    const signInTwice = async () => {
      await forgetLastStep(sql, id)
      const otp = totpCode(secret)
      const visitor = await pending(app, email)
      expect((await visitor.post("/auth/totp/check", { otp })).status).toBe(200)
      await expectRefused(await (await pending(app, email)).post("/auth/totp/check", { otp }))
    }

    await signInTwice()
    expect(await storedSecret(sql, id)).toBe(secret)
    await sealStoredTotpSecrets(sql, PEPPER)
    expect(await storedSecret(sql, id)).toMatch(/^sealed:/)
    await signInTwice()
  })
})

Deno.test("a set-up started before secrets were sealed finishes after the start that seals it", async () => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const { id, visitor } = await enrolled(app, "ada")
    expect((await visitor.post("/auth/totp/disconnect", { password: PASSWORD })).status).toBe(200)
    const started = await visitor.post("/auth/totp/connect/start", { password: PASSWORD })
    const { secret } = await started.json()
    await storeSecret(sql, id, secret)

    await sealStoredTotpSecrets(sql, PEPPER)

    expect(await storedSecret(sql, id)).toMatch(/^sealed:/)
    const finished = await visitor.post("/auth/totp/connect/finish", { otp: totpCode(secret) })
    expect(finished.status).toBe(200)
  })
})

Deno.test("a secret that cannot be opened refuses its codes, and other proofs still turn two-factor off", async (t) => {
  await withSchema(async (sql) => {
    const app = buildApp(sql)
    const grace = await enrolled(app, "grace")
    const cases: Record<string, (id: number, secret: string) => Promise<string>> = {
      "sealed with another pepper": (id, secret) => otherSecrets.seal(id, secret),
      "damaged": async (id, secret) => (await secrets.seal(id, secret)).slice(0, -8),
      "copied from another user": () => storedSecret(sql, grace.id),
    }
    for (const [index, [name, store]] of Object.entries(cases).entries()) {
      await t.step(name, async () => {
        const { id, email, visitor, secret, codes } = await enrolled(app, `ada-${index}`)
        const stored = await store(id, secret)
        await storeSecret(sql, id, stored)
        await forgetLastStep(sql, id)
        // The code of the secret inside the stored value: the owner's, or Grace's for her copy.
        const copied = name === "copied from another user"
        const otp = totpCode(copied ? grace.secret : secret)
        const next = await pending(app, email)

        const errors = await errorsOf(async () => {
          await expectRefused(await next.post("/auth/totp/check", { otp }))
        })
        expect(errors).toHaveLength(1)
        expect(JSON.parse(errors[0]).userId).toBe(id)
        expect(errors[0]).toContain("AUTH_PEPPER")
        for (const hidden of [secret, grace.secret, stored]) {
          expect(errors[0]).not.toContain(hidden)
        }
        for (
          const [path, body] of [
            ["/auth/account/delete", { password: PASSWORD, otp }],
            ["/auth/totp/disconnect", { otp }],
          ] as const
        ) {
          const refused = await visitor.post(path, body)
          expect(refused.status).toBe(400)
          expect(checkedError(await refused.json()).reason).toBe("CODE_INCORRECT")
        }

        expect((await next.recover(codes[0])).status).toBe(200)
        expect((await next.post("/auth/totp/disconnect", { password: PASSWORD })).status).toBe(200)
        // A set-up whose stored secret cannot be opened does not finish, and a new one does.
        const started = await next.post("/auth/totp/connect/start", { password: PASSWORD })
        const unfinished = (await started.json()).secret
        await storeSecret(sql, id, await store(id, unfinished))
        const finish = { otp: totpCode(copied ? grace.secret : unfinished) }
        expect((await next.post("/auth/totp/connect/finish", finish)).status).toBe(400)
        await enrol(next)
      })
    }
  })
})

/** Accounts with a confirmed authenticator app, each storing what `stored` makes of its secret. */
async function enrolledRows(
  sql: postgres.Sql,
  stored: ((userId: number, secret: string) => string | Promise<string>)[],
): Promise<{ id: number; secret: string }[]> {
  const rows = []
  for (const [index, store] of stored.entries()) {
    const secret = new OTPAuth.Secret({ size: 20 }).base32
    const [{ id }] = await sql<{ id: number }[]>`INSERT INTO auth_users DEFAULT VALUES RETURNING id`
    await sql`INSERT INTO users (id) VALUES (${id})`
    // The later rows are the more recently updated ones.
    await sql`
      INSERT INTO user_totp (user_id, secret, confirmed_at, updated_at)
      VALUES (${id}, ${await store(
      id,
      secret,
    )}, now(), now() - interval '1 day' + ${index} * interval '1 second')
    `
    rows.push({ id, secret })
  }
  return rows
}

const plain = (_userId: number, secret: string) => secret

/** What the start-up job must not change: every column of every row but the secret. */
function otherColumns(sql: postgres.Sql) {
  return sql`SELECT to_jsonb(user_totp) - 'secret' AS row FROM user_totp ORDER BY user_id`
}

Deno.test("the API's start seals every readable secret once, over more than one batch", async () => {
  await withSchema(async (sql) => {
    await sealStoredTotpSecrets(sql, PEPPER)
    const rows = await enrolledRows(sql, [plain, plain, secrets.seal, plain, plain, plain])
    const before = await otherColumns(sql)
    const alreadySealed = await storedSecret(sql, rows[2].id)

    await sealStoredTotpSecrets(sql, PEPPER, 2)

    const sealed = await Promise.all(rows.map(({ id }) => storedSecret(sql, id)))
    for (const [index, { id, secret }] of rows.entries()) {
      expect(sealed[index]).toMatch(/^sealed:/)
      expect(await secrets.open(id, sealed[index])).toBe(secret)
    }
    expect(sealed[2]).toBe(alreadySealed)
    expect([...await otherColumns(sql)]).toEqual([...before])

    await sealStoredTotpSecrets(sql, PEPPER, 2)
    expect(await Promise.all(rows.map(({ id }) => storedSecret(sql, id)))).toEqual(sealed)
  })
})

Deno.test("two API processes starting at once leave every secret sealed once", async () => {
  await withSchema(async (sql) => {
    const rows = await enrolledRows(sql, Array(20).fill(plain))

    await Promise.all([1, 2].map(() => sealStoredTotpSecrets(sql, PEPPER, 3)))

    for (const { id, secret } of rows) {
      const stored = await storedSecret(sql, id)
      expect(stored).toMatch(/^sealed:/)
      expect(await secrets.open(id, stored)).toBe(secret)
    }
  })
})

Deno.test("a secret replaced while the API's start seals it stays the new one", async () => {
  await withSchema(async (sql) => {
    const [{ id }] = await enrolledRows(sql, [plain])
    const newer = await secrets.seal(id, new OTPAuth.Secret({ size: 20 }).base32)

    const { sealing } = await sql.begin(async (tx) => {
      const [{ pid }] = await tx<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`
      await tx`UPDATE user_totp SET secret = ${newer} WHERE user_id = ${id}`
      const sealing = sealStoredTotpSecrets(sql, PEPPER)
      await waitUntilBlockedBy(sql, pid, sealing)
      // In an object, or `begin` would wait for the job that waits for its commit.
      return { sealing }
    })
    await sealing

    expect(await storedSecret(sql, id)).toBe(newer)
  })
})

Deno.test("the API's start with a changed AUTH_PEPPER says so and seals nothing", async () => {
  await withSchema(async (sql) => {
    const rows = await enrolledRows(sql, [plain, secrets.seal, otherSecrets.seal, plain])
    const before = await Promise.all(rows.map(({ id }) => storedSecret(sql, id)))

    const errors = await errorsOf(() => sealStoredTotpSecrets(sql, PEPPER))

    expect(errors).toHaveLength(1)
    expect(errors[0]).toContain("AUTH_PEPPER")
    for (const value of [...before, ...rows.map(({ secret }) => secret)]) {
      expect(errors[0]).not.toContain(value)
    }
    expect(await Promise.all(rows.map(({ id }) => storedSecret(sql, id)))).toEqual(before)
  })
})

Deno.test("an older secret that cannot be opened does not stop the API's start from sealing", async () => {
  await withSchema(async (sql) => {
    const rows = await enrolledRows(sql, [otherSecrets.seal, plain, secrets.seal])

    expect(await errorsOf(() => sealStoredTotpSecrets(sql, PEPPER))).toEqual([])

    expect(await storedSecret(sql, rows[1].id)).toMatch(/^sealed:/)
  })
})
