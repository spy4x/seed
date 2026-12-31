/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { Hono } from "hono"
import postgres from "postgres"
import { createPostgresAuthStore } from "@spy4x/server/auth/postgres"
import { PASSWORD_METHOD } from "@spy4x/server/auth/password"
import { createPasswordHasher } from "@spy4x/server/sign-in"
import type { EmailSender } from "@spy4x/email/sender"
import type { EmailMessage } from "@spy4x/email/message"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { HONEYPOT_FIELD_NAME } from "@spy4x/platform/universal/honeypot"
import { BOT_CHECK_OFF } from "../../apps/api/_testing/bot-check.ts"
import { openLimits, openLockout } from "../../apps/api/_testing/open-limits.ts"
import { AppDbBase } from "../../apps/api/services/db-base.ts"
import { createSignIn } from "../../apps/api/services/sign-in.ts"
import {
  EMAIL_CODE_REFUSED,
  MAILED_CODE_DEAD,
  MAILED_CODE_WRONG,
} from "../../apps/api/routes/auth-answers.ts"
import { PASSWORD_RESET_REFUSED } from "../../apps/api/routes/auth-password-reset.ts"
import { createAuthRoute } from "../../apps/api/routes/auth.ts"
import {
  createPasswordFingerprint,
  createSignInDevice,
} from "../../apps/api/services/sign-in-device.ts"
import { createMutationGuards } from "../../apps/api/middlewares/mutation-guards.ts"
import type { APIContext } from "../../apps/api/_types.ts"
import { MailTransport } from "../../libs/server/mail/mail.ts"
import { createOutboxProcessor } from "../../libs/server/jobs/wiring.ts"
import { MAILED_CODE_MAX_GUESSES } from "../../libs/server/auth/mailed-codes.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * A password reset and a sign-up whose answer never reached the browser, so the person sends the
 * same step again, through the routes, the sign-in and the worker job the app runs, on a schema
 * built from every migration.
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`). It fails when
 * they are missing rather than skipping.
 */

// Test-only secrets, long enough for the package's 32-character minimum.
const PEPPER = "integration-test-only-pepper-0123456789"
const COOKIE_SECRET = "integration-test-only-cookie-secret-0123456789"
const EMAIL = "ada@example.com"
const PASSWORD = "the-owner's-own-password"
const NEW_PASSWORD = "a-brand-new-password-of-the-owner"
const OTHER_PASSWORD = "another-password-of-the-owner"
const WEB_APP_URL = "https://app.example.com"

const VERIFY = "/auth/password/reset/verify"
const FINISH = "/auth/password/reset"

/** A code alone on its line of a mail's text. */
const CODE_LINE = /^([A-Za-z0-9_-]{8})$/m

interface Answer {
  status: number
  body: Record<string, unknown>
}

interface Browser {
  call(method: string, path: string, body?: unknown): Promise<Answer>
  /** As `call`, but the answer is lost on its way: the browser keeps the cookies it had. */
  lost(method: string, path: string, body?: unknown): Promise<Answer>
}

interface Fixture {
  sql: postgres.Sql
  db: AppDbBase
  /** A browser with its own cookie jar. */
  browser(): Browser
  /** Runs the worker once and answers the code of the newest mail to `email`. */
  mailedCode(email: string): Promise<string>
  /** Asks for a reset code to {@link EMAIL} from `browser` and answers the mailed code. */
  resetCodeFor(browser: Browser): Promise<string>
  /** A browser that entered its right code, and the token it got. */
  verified(): Promise<{ person: Browser; code: string; token: string }>
  /** Whether {@link EMAIL} signs in with `password`. */
  signsIn(password: string): Promise<boolean>
}

const refused = {
  status: 400,
  body: { error: { code: "bad_request", message: PASSWORD_RESET_REFUSED } },
}
const wrong = { status: 400, body: { error: { code: "bad_request", message: MAILED_CODE_WRONG } } }
const dead = { status: 410, body: { error: { code: "not_found", message: MAILED_CODE_DEAD } } }
const done = { status: 200, body: { success: true } }

/** A well-formed code that the mail did not carry. */
const otherThan = (code: string) => code === "AAAAAAAA" ? "BBBBBBBB" : "AAAAAAAA"

/** The routes over a new database, with one proven account that signs in with a password. */
async function withFixture(body: (fixture: Fixture) => Promise<void>): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const database = `reset_lost_test_${uuidV7().replaceAll("-", "")}`
  const sql = postgres({
    ...settings,
    max: 10,
    transform: postgres.camel,
    database,
    onnotice: () => {},
  })
  try {
    await createTestDatabase(admin, database)
    await body(await createFixture(sql))
  } finally {
    await sql.end({ timeout: 5 })
    await dropTestDatabase(admin, database)
    await admin.end({ timeout: 5 })
  }
}

async function createFixture(sql: postgres.Sql): Promise<Fixture> {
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
  })
  const app = new Hono<APIContext>().basePath("/api")
  app.onError((_error, c) => c.json({}, 500))
  app.use("*", async (c, next) => {
    c.set("requestId", uuidV7())
    await next()
  })
  app.use("*", signIn.auth.parseAuth)
  app.route(
    "/auth",
    createAuthRoute({
      signIn,
      emit: () => {},
      botCheck: BOT_CHECK_OFF,
      mutationGuards: createMutationGuards(WEB_APP_URL),
      rateLimits: openLimits,
      totpFailures: openLockout,
      passwordFailures: openLockout,
      signInDevice: createSignInDevice({
        cookieSecret: COOKIE_SECRET,
        secureCookie: false,
        passwordFingerprint: createPasswordFingerprint(sql),
      }),
      emailCodeFailures: openLockout,
      requestEmailCode: () => Promise.resolve(),
      mail: { transport: MailTransport.Console },
    }),
  )
  const store = createPostgresAuthStore(sql)
  const sent: EmailMessage[] = []
  const sender: EmailSender = {
    send(message) {
      sent.push(message)
      return Promise.resolve({ ok: true, id: String(sent.length), accepted: [], duplicates: [] })
    },
  }
  const processor = createOutboxProcessor({
    sql,
    mail: { store, sender, brand: { webAppUrl: WEB_APP_URL }, log: () => {} },
  })
  const { user } = await store.createUserWithKey({
    method: PASSWORD_METHOD,
    subject: EMAIL,
    email: EMAIL,
    secret: await createPasswordHasher({ pepper: PEPPER }).hash(PASSWORD),
    provenAt: new Date(),
  })
  await sql`INSERT INTO users (id, first_name, last_name, mfa, role) VALUES (${user.id}, '', '', 1, 1)`

  const browser = (): Browser => {
    const cookies = new Map<string, string>()
    const send = async (keep: boolean, method: string, path: string, payload?: unknown) => {
      const response = await app.request(`http://app.example.com/api${path}`, {
        method,
        headers: {
          "content-type": "application/json",
          origin: WEB_APP_URL,
          "sec-fetch-site": "same-origin",
          "x-real-ip": "198.51.100.1",
          cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join("; "),
        },
        body: payload === undefined ? undefined : JSON.stringify(payload),
      })
      for (const line of keep ? response.headers.getSetCookie() : []) {
        const [pair] = line.split(";")
        const name = pair.slice(0, pair.indexOf("="))
        const value = pair.slice(pair.indexOf("=") + 1)
        if (value === "" || /max-age=0/i.test(line)) cookies.delete(name)
        else cookies.set(name, value)
      }
      return { status: response.status, body: await response.json() }
    }
    return {
      call: (method, path, payload) => send(true, method, path, payload),
      lost: (method, path, payload) => send(false, method, path, payload),
    }
  }
  const mailedCode = async (email: string) => {
    await processor.drainOnce()
    const code = sent.findLast((mail) => mail.to === email)?.text?.match(CODE_LINE)?.[1]
    if (!code) throw new Error(`no code mail to ${email}`)
    return code
  }
  const resetCodeFor = async (person: Browser) => {
    const asked = await person.call("POST", "/auth/password/forgot", {
      email: EMAIL,
      [HONEYPOT_FIELD_NAME]: "",
    })
    expect(asked.status).toBe(200)
    return await mailedCode(EMAIL)
  }
  return {
    sql,
    db,
    browser,
    mailedCode,
    resetCodeFor,
    async verified() {
      const person = browser()
      const code = await resetCodeFor(person)
      const answer = await person.call("POST", VERIFY, { code })
      expect(answer.status).toBe(200)
      return { person, code, token: answer.body.token as string }
    },
    async signsIn(password) {
      const answer = await browser().call("POST", "/auth/password/check", {
        login: EMAIL,
        password,
      })
      return answer.status === 200
    },
  }
}

/** The stored password hash of {@link EMAIL} and every audit row, to show that nothing changed. */
async function accountState(sql: postgres.Sql) {
  const [key] = await sql`SELECT secret FROM auth_keys WHERE subject = ${EMAIL}`
  return { secret: key.secret, audits: await sql`SELECT * FROM auth_audits ORDER BY id` }
}

/**
 * Starts `calls` while another connection holds the rows `lock` takes, and lets go once every call
 * waits for a lock, so they meet at the same moment on every run.
 */
async function together(
  sql: postgres.Sql,
  lock: (tx: postgres.TransactionSql) => Promise<unknown>,
  calls: (() => Promise<Answer>)[],
): Promise<Answer[]> {
  let answers: Promise<Answer[]> | undefined
  await sql.begin(async (tx) => {
    await lock(tx)
    answers = Promise.all(calls.map((call) => call()))
    const deadline = Date.now() + 30_000
    while (true) {
      const [{ count }] = await sql<{ count: number }[]>`
        SELECT count(*)::int AS count FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'
      `
      if (count === calls.length) return
      if (Date.now() > deadline) throw new Error(`${count} of ${calls.length} calls wait`)
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
  })
  return await answers!
}

Deno.test("a new password sent again after a lost answer succeeds each time and changes the password once", async () => {
  await withFixture(async (fixture) => {
    const { person, token } = await fixture.verified()
    const step = { token, newPassword: NEW_PASSWORD }
    // The reset revokes this API token, which writes the one audit row of the change.
    const groupId = uuidV7()
    const [{ id: userId }] = await fixture.sql`SELECT id FROM users`
    await fixture.sql`
      INSERT INTO groups (id, name, owner_user_id) VALUES (${groupId}, 'Home', ${userId})
    `
    await fixture.sql`
      INSERT INTO api_tokens (id, user_id, group_id, name, token_hash, access)
      VALUES (${uuidV7()}, ${userId}, ${groupId}, 'Mine', ${"a".repeat(64)}, 1)
    `

    const first = await person.lost("POST", FINISH, step)
    const changed = await accountState(fixture.sql)
    const device = fixture.browser()
    await device.call("POST", "/auth/password/check", { login: EMAIL, password: NEW_PASSWORD })
    const beforeRepeat = await accountState(fixture.sql)
    const repeats = [
      await person.lost("POST", FINISH, step),
      await person.lost("POST", FINISH, step),
      await person.lost("POST", FINISH, step),
    ]

    expect(first).toEqual(done)
    expect(repeats).toEqual([done, done, done])
    expect(changed.audits).toHaveLength(1)
    expect(beforeRepeat.secret).toBe(changed.secret)
    expect(await accountState(fixture.sql)).toEqual(beforeRepeat)
    expect((await device.call("GET", "/auth/me")).status).toBe(200)
    expect(await fixture.signsIn(PASSWORD)).toBe(false)
  })
})

Deno.test("the same new password sent twice at the same moment succeeds twice and changes the password once", async () => {
  await withFixture(async (fixture) => {
    const { person, token } = await fixture.verified()
    const finish = () => person.lost("POST", FINISH, { token, newPassword: NEW_PASSWORD })
    await fixture.sql`CREATE TABLE password_changes (id INT)`
    await fixture.sql.unsafe(`
      CREATE FUNCTION count_change() RETURNS trigger LANGUAGE plpgsql AS
        $$ BEGIN INSERT INTO password_changes VALUES (1); RETURN NEW; END $$;
      CREATE TRIGGER count_change AFTER UPDATE OF secret ON auth_keys
        FOR EACH ROW EXECUTE FUNCTION count_change();
    `)

    const answers = await together(
      fixture.sql,
      (tx) => tx`SELECT 1 FROM auth_users FOR UPDATE`,
      [finish, finish],
    )

    expect(answers).toEqual([done, done])
    expect(await fixture.sql`SELECT id FROM password_changes`).toHaveLength(1)
    expect(await fixture.signsIn(NEW_PASSWORD)).toBe(true)
  })
})

Deno.test("a reset that cannot be marked as finished changes no password, and the same step then works", async () => {
  await withFixture(async (fixture) => {
    const { person, token } = await fixture.verified()
    const step = { token, newPassword: NEW_PASSWORD }
    await fixture.sql`
      ALTER TABLE password_reset_requests
        ADD CONSTRAINT no_finish CHECK (finished_token_hash IS NULL)
    `
    expect((await person.lost("POST", FINISH, step)).status).toBe(500)
    expect(await fixture.signsIn(PASSWORD)).toBe(true)
    await fixture.sql`ALTER TABLE password_reset_requests DROP CONSTRAINT no_finish`

    expect(await person.lost("POST", FINISH, step)).toEqual(done)
    expect(await fixture.signsIn(NEW_PASSWORD)).toBe(true)
  })
})

Deno.test("a finished reset repeated with another password is refused and changes nothing", async () => {
  await withFixture(async (fixture) => {
    const { person, token } = await fixture.verified()
    expect(await person.lost("POST", FINISH, { token, newPassword: NEW_PASSWORD })).toEqual(done)
    const before = await accountState(fixture.sql)

    const repeat = await person.lost("POST", FINISH, { token, newPassword: OTHER_PASSWORD })

    expect(repeat).toMatchObject(refused)
    expect(await accountState(fixture.sql)).toEqual(before)
    expect(await person.lost("POST", FINISH, { token, newPassword: NEW_PASSWORD })).toEqual(done)
  })
})

Deno.test("a finished reset repeated with a wrong token is refused", async () => {
  await withFixture(async (fixture) => {
    const { person, token } = await fixture.verified()
    expect(await person.lost("POST", FINISH, { token, newPassword: NEW_PASSWORD })).toEqual(done)

    const repeat = await person.lost("POST", FINISH, {
      token: `${token}x`,
      newPassword: NEW_PASSWORD,
    })

    expect(repeat).toMatchObject(refused)
  })
})

Deno.test("a finished reset repeated after the password was changed again is refused and keeps the later password", async () => {
  await withFixture(async (fixture) => {
    const { person, token } = await fixture.verified()
    expect(await person.lost("POST", FINISH, { token, newPassword: NEW_PASSWORD })).toEqual(done)
    const key = await fixture.db.authStore.findKey(PASSWORD_METHOD, EMAIL)
    await fixture.db.authStore.updateKeySecret(
      key!.id,
      await createPasswordHasher({ pepper: PEPPER }).hash(OTHER_PASSWORD),
    )

    const repeat = await person.lost("POST", FINISH, { token, newPassword: NEW_PASSWORD })

    expect(repeat).toMatchObject(refused)
    expect(await fixture.signsIn(OTHER_PASSWORD)).toBe(true)
  })
})

Deno.test("a finished reset repeated more than ten minutes later is refused", async () => {
  await withFixture(async (fixture) => {
    const { person, token } = await fixture.verified()
    expect(await person.lost("POST", FINISH, { token, newPassword: NEW_PASSWORD })).toEqual(done)
    await fixture.sql`
      UPDATE password_reset_requests SET expires_at = expires_at - interval '10 minutes'
    `

    const repeat = await person.lost("POST", FINISH, { token, newPassword: NEW_PASSWORD })

    expect(repeat).toMatchObject(refused)
  })
})

Deno.test("a used reset token is refused in another browser, with a reset of its own or without", async () => {
  await withFixture(async (fixture) => {
    const { person, token } = await fixture.verified()
    expect(await person.lost("POST", FINISH, { token, newPassword: NEW_PASSWORD })).toEqual(done)
    const stranger = fixture.browser()
    const waiting = fixture.browser()
    await fixture.resetCodeFor(waiting)

    for (const browser of [stranger, waiting]) {
      expect(await browser.call("POST", FINISH, { token, newPassword: NEW_PASSWORD }))
        .toMatchObject(refused)
    }
  })
})

Deno.test("a finished reset waits for no code: it shows no address, mails no new code and takes none", async () => {
  await withFixture(async (fixture) => {
    const { person, code, token } = await fixture.verified()
    const step = { token, newPassword: NEW_PASSWORD }
    expect(await person.lost("POST", FINISH, step)).toEqual(done)

    expect(await person.lost("GET", FINISH)).toEqual({ status: 200, body: { email: null } })
    expect(await person.lost("POST", `${FINISH}/resend`)).toMatchObject(dead)
    expect(await person.lost("POST", VERIFY, { code })).toMatchObject(dead)
    expect(await person.lost("POST", FINISH, step)).toEqual(done)
  })
})

Deno.test("a finished reset is neither extended nor removed by a step that found it waiting", async () => {
  await withFixture(async (fixture) => {
    const { person, token } = await fixture.verified()
    const step = { token, newPassword: NEW_PASSWORD }
    const [{ id }] = await fixture.sql<{ id: string }[]>`SELECT id FROM password_reset_requests`
    expect(await person.lost("POST", FINISH, step)).toEqual(done)

    // What a code step does when the reset finishes between its read and its writes.
    const extended = await fixture.db.passwordReset.extend(id, new Date(Date.now() + 60_000))
    await fixture.db.passwordReset.remove(id)

    expect(extended).toBe(false)
    expect(await person.lost("POST", FINISH, step)).toEqual(done)
  })
})

Deno.test("a reset stores its token only as a hash, and never the new password", async () => {
  await withFixture(async (fixture) => {
    const { person, token } = await fixture.verified()
    expect(await person.lost("POST", FINISH, { token, newPassword: NEW_PASSWORD })).toEqual(done)

    const rows = await fixture.sql`SELECT * FROM password_reset_requests`

    expect(rows).toHaveLength(1)
    expect(rows[0].finishedTokenHash).toMatch(/^[0-9a-f]{64}$/)
    expect(JSON.stringify(rows)).not.toContain(token)
    expect(JSON.stringify(rows)).not.toContain(NEW_PASSWORD)
  })
})

Deno.test("the right reset code sent twice opens the new-password step twice, and only the second token works", async () => {
  await withFixture(async (fixture) => {
    const person = fixture.browser()
    const code = await fixture.resetCodeFor(person)

    const first = await person.lost("POST", VERIFY, { code })
    const second = await person.call("POST", VERIFY, { code })

    expect([first.status, second.status]).toEqual([200, 200])
    expect(await person.call("POST", FINISH, { token: first.body.token, newPassword: PASSWORD }))
      .toMatchObject(refused)
    expect(
      await person.call("POST", FINISH, { token: second.body.token, newPassword: NEW_PASSWORD }),
    ).toEqual(done)
    expect(await fixture.signsIn(NEW_PASSWORD)).toBe(true)
  })
})

Deno.test("the right reset code sent twice at the same moment succeeds twice and leaves one live token", async () => {
  await withFixture(async (fixture) => {
    const person = fixture.browser()
    const code = await fixture.resetCodeFor(person)
    const verify = () => person.lost("POST", VERIFY, { code })

    const answers = await together(
      fixture.sql,
      (tx) => tx`SELECT 1 FROM auth_challenges FOR UPDATE`,
      [verify, verify],
    )

    expect(answers.map((answer) => answer.status)).toEqual([200, 200])
    const finished = []
    for (const { body } of answers) {
      const newPassword = `${NEW_PASSWORD} ${body.token}`.slice(0, 50)
      finished.push((await person.lost("POST", FINISH, { token: body.token, newPassword })).status)
    }
    expect(finished.sort()).toEqual([200, 400])
  })
})

Deno.test("wrong reset codes count before and after the right one, and the last one allowed ends the reset", async () => {
  await withFixture(async (fixture) => {
    const person = fixture.browser()
    const code = await fixture.resetCodeFor(person)
    const guess = () => person.call("POST", VERIFY, { code: otherThan(code) })
    const attempts = async () =>
      (await fixture.sql<{ attempts: number }[]>`
        SELECT attempts FROM auth_challenges WHERE purpose = 'app.password-reset-code'
      `)[0].attempts

    expect(await guess()).toMatchObject(wrong)
    expect(await attempts()).toBe(1)
    const verified = await person.call("POST", VERIFY, { code })
    expect(verified.status).toBe(200)
    for (let count = 0; count < MAILED_CODE_MAX_GUESSES; count++) {
      expect(await guess()).toMatchObject(wrong)
    }

    expect(await person.lost("POST", VERIFY, { code })).toMatchObject(dead)
    expect(
      await person.lost("POST", FINISH, {
        token: verified.body.token,
        newPassword: NEW_PASSWORD,
      }),
    ).toMatchObject(refused)
    expect(await fixture.signsIn(PASSWORD)).toBe(true)
  })
})

Deno.test("a reset code already used once is still dead in another browser", async () => {
  await withFixture(async (fixture) => {
    const { code } = await fixture.verified()

    expect(await fixture.browser().call("POST", VERIFY, { code })).toMatchObject(dead)
  })
})

Deno.test("a reset code already used once is wrong after a new code replaced it", async () => {
  await withFixture(async (fixture) => {
    const { person, code } = await fixture.verified()
    expect(await person.call("POST", `${FINISH}/resend`)).toEqual(done)
    const next = await fixture.mailedCode(EMAIL)

    expect(await person.call("POST", VERIFY, { code })).toMatchObject(wrong)
    expect((await person.call("POST", VERIFY, { code: next })).status).toBe(200)
  })
})

Deno.test("the right reset code of an account gone since is dead", async () => {
  await withFixture(async (fixture) => {
    const person = fixture.browser()
    const code = await fixture.resetCodeFor(person)
    await fixture.sql`DELETE FROM auth_keys WHERE subject = ${EMAIL}`

    expect(await person.call("POST", VERIFY, { code })).toMatchObject(dead)
  })
})

Deno.test("a sign-up that failed after its right code asks for a new code, which then creates the account", async () => {
  await withFixture(async ({ sql, browser, mailedCode }) => {
    const email = "new@example.com"
    const verify = "/auth/password/sign-up/verify"
    const person = browser()
    const asked = await person.call("POST", "/auth/password/sign-up", {
      email,
      password: PASSWORD,
      [HONEYPOT_FIELD_NAME]: "",
    })
    expect(asked.status).toBe(200)
    const code = await mailedCode(email)
    await sql`ALTER TABLE users ADD CONSTRAINT no_new_users CHECK (false) NOT VALID`
    expect((await person.call("POST", verify, { code })).status).toBe(500)
    await sql`ALTER TABLE users DROP CONSTRAINT no_new_users`

    const repeat = await person.call("POST", verify, { code })
    const waiting = await person.call("GET", "/auth/password/sign-up")
    const resent = await person.call("POST", "/auth/password/sign-up/resend")
    const next = await mailedCode(email)
    const guess = await person.call("POST", verify, { code: otherThan(next) })
    const created = await person.call("POST", verify, { code: next })

    expect(repeat).toMatchObject({
      status: 400,
      body: { error: { code: "bad_request", message: MAILED_CODE_DEAD } },
    })
    expect(waiting.body).toMatchObject({ pending: { email } })
    expect(resent.status).toBe(200)
    expect(guess).toMatchObject({ status: 400, body: { error: { message: EMAIL_CODE_REFUSED } } })
    expect(created).toMatchObject({ status: 200, body: { id: expect.any(Number) } })
    const [key] = await sql`SELECT user_id FROM auth_keys WHERE subject = ${email}`
    expect(key.userId).toBe(created.body.id)
  })
})

Deno.test("a sign-in code used twice is still refused the second time", async () => {
  await withFixture(async ({ browser, mailedCode }) => {
    const person = browser()
    await person.call("POST", "/auth/code", { email: EMAIL, [HONEYPOT_FIELD_NAME]: "" })
    const code = await mailedCode(EMAIL)

    expect((await person.lost("POST", "/auth/code/verify", { code })).status).toBe(200)
    expect(await person.lost("POST", "/auth/code/verify", { code })).toMatchObject(dead)
  })
})
