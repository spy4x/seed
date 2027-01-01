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
import {
  AuthAuditEventType,
  DEFAULT_PREFERENCES,
  type GuestSwitchResponse,
  SIGN_IN_LINK_METHOD,
  SIGN_UP_CLOSED,
  UserMFAStatus,
} from "@domain/identity"
import { GroupRole } from "@domain/groups"
import { sha256Hex } from "@spy4x/platform/tokens"
import { PostgresGroupRepository } from "@server/groups/postgres-group-repository.ts"
import {
  newInvitationToken,
  PostgresInvitationRepository,
} from "@server/groups/postgres-invitation-repository.ts"
import { cleanupSteps } from "@server/jobs/cleanup.ts"
import { BOT_CHECK_OFF } from "../../apps/api/_testing/bot-check.ts"
import { MailTransport } from "@server/mail/mail.ts"
import { openLimits, openLockout } from "../../apps/api/_testing/open-limits.ts"
import { AppDbBase } from "../../apps/api/services/db-base.ts"
import { createSignIn } from "../../apps/api/services/sign-in.ts"
import type { SignUpMode } from "../../apps/api/services/sign-up-gate.ts"
import { createGuestRoute } from "../../apps/api/routes/auth-guest.ts"
import { createOAuthRoute } from "../../apps/api/routes/auth-oauth.ts"
import { memoryAppHandOff } from "./app-hand-off.ts"
import { MAILED_CODE_DEAD, MAILED_CODE_WRONG } from "../../apps/api/routes/auth-answers.ts"
import { PASSWORD_RESET_REFUSED } from "../../apps/api/routes/auth-password-reset.ts"
import { SIGN_IN_CODE_UNCONFIRMED } from "../../apps/api/routes/auth-sign-in-codes.ts"
import { createAuthRoute } from "../../apps/api/routes/auth.ts"
import {
  createPasswordFingerprint,
  createSignInDevice,
} from "../../apps/api/services/sign-in-device.ts"
import { createMutationGuards } from "../../apps/api/middlewares/mutation-guards.ts"
import type { APIContext } from "../../apps/api/_types.ts"
import { createOutboxProcessor } from "../../libs/server/jobs/wiring.ts"
import { MAILED_CODE_MAX_GUESSES } from "../../libs/server/auth/mailed-codes.ts"
import { readAdminUserParts } from "../../libs/server/auth/admin-users.ts"
import { expectVersion7Ids } from "./ids.ts"
import { notified, sessionsOfRows, subscribeNewest } from "./push-rows.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * Sign-in and sign-up by an e-mailed code, and password reset by one (#391, #752), through the
 * real auth and guest routes, the real sign-in, the worker's mail jobs and a real Postgres: one
 * request and one mail for every address, a code that works once, only in the browser that asked,
 * within its guesses and its lifetime; it signs in to the owner of the address or makes the
 * account, keeps a guest, still asks for an authenticator code, and leaves alone an account that
 * never proved the address.
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`). It fails when
 * they are missing rather than skipping.
 */

// Test-only secrets, long enough for the package's 32-character minimum.
const PEPPER = "integration-test-only-pepper-0123456789"
const COOKIE_SECRET = "integration-test-only-cookie-secret-0123456789"
const PASSWORD = "the-owner's-own-password"
const NEW_PASSWORD = "a-brand-new-password-of-the-owner"
const WEB_APP_URL = "https://app.example.com"
const API = "http://app.example.com/api"

/** A code alone on its line of a mail's text. */
const CODE_LINE = /^([A-Za-z0-9_-]{8})$/m

async function withSchema(body: (sql: postgres.Sql) => Promise<void>): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const schema = `code_test_${uuidV7().replaceAll("-", "")}`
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

/** A sender that keeps what it is given. */
function recordingSender(): EmailSender & { sent: EmailMessage[] } {
  const sender = {
    sent: [] as EmailMessage[],
    send(message: EmailMessage) {
      sender.sent.push(message)
      return Promise.resolve({ ok: true as const, id: String(sender.sent.length) })
    },
  }
  return sender as unknown as EmailSender & { sent: EmailMessage[] }
}

interface Answer {
  status: number
  body: Record<string, unknown>
}

interface Browser {
  call(method: string, path: string, body?: unknown): Promise<Answer>
  /** The `Set-Cookie` lines of the last answer, as sent. */
  setCookies(): string[]
}

interface Fixture {
  sql: postgres.Sql
  sender: EmailSender & { sent: EmailMessage[] }
  /** A browser with its own cookie jar. */
  browser(): Browser
  /**
   * Asks for a sign-in code to `email` from `browser`, from a page in `language` when given, runs
   * the worker, and answers the mailed code.
   */
  codeFor(browser: Browser, email: string, next?: string, language?: string): Promise<string>
  /**
   * Asks for a password-reset code to `email` from `browser`, runs the worker, and answers the
   * mailed code, or `null` when no mail went out.
   */
  resetCodeFor(browser: Browser, email: string): Promise<string | null>
  /** Runs the worker once and answers the code of the newest mail to `email`. */
  mailedCode(email: string): Promise<string>
  /** A full account that signs in with `email` and {@link PASSWORD}, its address proven or not. */
  account(email: string, proven?: boolean): Promise<number>
  count(table: string): Promise<number>
}

/**
 * The auth and guest routes as `index.ts` mounts them, with the worker's mail jobs. `signUp` is
 * who may make an account (`SIGN_UP`), `open` unless given. `secureCookie` marks every cookie
 * `Secure`, as the API does outside development.
 */
async function withFixture(
  body: (fixture: Fixture) => Promise<void>,
  signUp: SignUpMode = "open",
  secureCookie = false,
): Promise<void> {
  await withSchema(async (sql) => {
    const signIn = createSignIn({
      db: new AppDbBase({ sql }),
      pepper: PEPPER,
      cookieSecret: COOKIE_SECRET,
      secureCookie,
      sessionMinutes: 60,
      totpIssuer: "example.test",
      signUp,
      invitationPlan: () => Promise.resolve({ maxMembers: null, memberRoles: true }),
    })
    const mutationGuards = createMutationGuards(WEB_APP_URL)
    const app = new Hono<APIContext>().basePath("/api")
    app.use("*", async (c, next) => {
      c.set("requestId", uuidV7())
      await next()
    })
    app.use("*", signIn.auth.parseAuth)
    app.route("/auth", createGuestRoute({ signIn, mutationGuards, rateLimits: openLimits }))
    app.route(
      "/auth",
      createOAuthRoute({
        signIn,
        emit: () => {},
        mutationGuards,
        rateLimits: openLimits,
        origin: WEB_APP_URL,
        logError: () => {},
        appHandOff: memoryAppHandOff(),
      }),
    )
    app.route(
      "/auth",
      createAuthRoute({
        signIn,
        emit: () => {},
        botCheck: BOT_CHECK_OFF,
        mail: { transport: MailTransport.Console },
        mutationGuards,
        rateLimits: openLimits,
        totpFailures: openLockout,
        passwordFailures: openLockout,
        signInDevice: createSignInDevice({
          cookieSecret: COOKIE_SECRET,
          secureCookie,
          passwordFingerprint: createPasswordFingerprint(sql),
        }),
        emailCodeFailures: openLockout,
        requestEmailCode: () => Promise.resolve(),
      }),
    )
    const sender = recordingSender()
    const store = createPostgresAuthStore(sql)
    const processor = createOutboxProcessor({
      sql,
      mail: {
        store,
        sender,
        brand: { webAppUrl: WEB_APP_URL },
        log: () => {},
      },
    })
    let ip = 0
    const browser = (): Browser => {
      const cookies = new Map<string, string>()
      let setCookies: string[] = []
      const own = `198.51.100.${++ip}`
      return {
        setCookies: () => setCookies,
        async call(method, path, payload) {
          const headers = new Headers({
            "content-type": "application/json",
            origin: WEB_APP_URL,
            "sec-fetch-site": "same-origin",
            "x-real-ip": own,
          })
          if (cookies.size) {
            headers.set(
              "cookie",
              [...cookies].map(([name, value]) => `${name}=${value}`).join("; "),
            )
          }
          const response = await app.request(`${API}${path}`, {
            method,
            headers,
            body: payload === undefined ? undefined : JSON.stringify(payload),
          })
          for (const line of response.headers.getSetCookie()) {
            const [pair] = line.split(";")
            const name = pair.slice(0, pair.indexOf("="))
            const value = pair.slice(pair.indexOf("=") + 1)
            if (value === "" || /max-age=0/i.test(line)) cookies.delete(name)
            else cookies.set(name, value)
          }
          const text = await response.text()
          setCookies = response.headers.getSetCookie()
          return { status: response.status, body: text ? JSON.parse(text) : {} }
        },
      }
    }
    const mailedCode = async (email: string) => {
      await processor.drainOnce()
      const mail = sender.sent.findLast((sent) => sent.to === email)
      const code = mail?.text?.match(CODE_LINE)?.[1]
      if (!code) throw new Error(`no code mail to ${email}`)
      return code
    }
    await body({
      sql,
      sender,
      browser,
      mailedCode,
      async codeFor(browser, email, next, language) {
        const asked = await browser.call("POST", "/auth/code", {
          email,
          next,
          language,
          [HONEYPOT_FIELD_NAME]: "",
        })
        expect(asked.status).toBe(200)
        return await mailedCode(email)
      },
      async resetCodeFor(browser, email) {
        const before = sender.sent.length
        const asked = await browser.call("POST", "/auth/password/forgot", {
          email,
          [HONEYPOT_FIELD_NAME]: "",
        })
        expect(asked.status).toBe(200)
        await processor.drainOnce()
        if (sender.sent.length === before) return null
        return sender.sent.at(-1)!.text!.match(CODE_LINE)![1]
      },
      async account(email, proven = true) {
        const { user } = await store.createUserWithKey({
          method: PASSWORD_METHOD,
          subject: email,
          email,
          secret: await createPasswordHasher({ pepper: PEPPER }).hash(PASSWORD),
          provenAt: proven ? new Date() : null,
        })
        await sql`
          INSERT INTO users (id, first_name, last_name, mfa, role) VALUES (${user.id}, '', '', 1, 1)
        `
        return user.id
      },
      count: async (table) =>
        (await sql<{ count: number }[]>`SELECT count(*)::int AS count FROM ${sql(table)}`)[0]
          .count,
    })
  })
}

/** The audit rows of `userId`, oldest first, as event type and identifier. */
async function auditsOf(sql: postgres.Sql, userId: number) {
  return await sql<{ eventType: number; identifier: string | null }[]>`
    SELECT event_type AS "eventType", identifier FROM auth_audits
    WHERE user_id = ${userId} ORDER BY id
  `
}

const wrong = { status: 400, body: { error: { code: "bad_request", message: MAILED_CODE_WRONG } } }
const dead = { status: 410, body: { error: { code: "not_found", message: MAILED_CODE_DEAD } } }

/** A well-formed code that the mail did not carry. */
function otherThan(code: string): string {
  return code === "AAAAAAAA" ? "BBBBBBBB" : "AAAAAAAA"
}

Deno.test("a code request writes the same rows and sends the same mail for a known and an unknown address", async () => {
  await withFixture(async (fixture) => {
    await fixture.account("known@example.com")
    const work = []
    for (const email of ["known@example.com", "unknown@example.com"]) {
      const code = await fixture.codeFor(fixture.browser(), email)
      const mail = fixture.sender.sent.at(-1)!
      // Everything but the code and the minute of asking, which the first line names.
      const [, ...rest] = mail.text!.replace(code, "CODE").split("\n")
      work.push({ subject: mail.subject, text: rest })
    }

    expect(fixture.sender.sent).toHaveLength(2)
    expect(work[1]).toEqual(work[0])
    expect(await fixture.count("sign_in_code_requests")).toBe(2)
    expect(await fixture.count("auth_challenges")).toBe(2)
    // Nothing of an account yet: the unknown address got no user, session or audit row.
    expect(await fixture.count("auth_users")).toBe(1)
    expect(await fixture.count("auth_sessions")).toBe(0)
    expect(await fixture.count("auth_audits")).toBe(0)
  })
})

for (const secure of [false, true]) {
  const title = secure
    ? "with secure cookies on, the code cookies are also Secure"
    : "the code cookies are HttpOnly, SameSite=Lax and sent only to their own routes"
  Deno.test(title, async () => {
    await withFixture(
      async (fixture) => {
        const browser = fixture.browser()
        const cookieOf = (name: string) => {
          const line = browser.setCookies().find((cookie) => cookie.startsWith(`${name}=`))
          if (!line) throw new Error(`no ${name} cookie in ${JSON.stringify(browser.setCookies())}`)
          return line.split(";").slice(1).map((part) => part.trim().toLowerCase()).sort()
        }
        const always = ["httponly", "max-age=600", "samesite=lax", ...secure ? ["secure"] : []]
        const flags = (path: string) => [...always, `path=${path}`].sort()

        await browser.call("POST", "/auth/code", {
          email: "ann@example.com",
          [HONEYPOT_FIELD_NAME]: "",
        })
        expect(cookieOf("sign_in_code")).toEqual(flags("/api/auth/code"))
        await browser.call("POST", "/auth/password/forgot", {
          email: "ann@example.com",
          [HONEYPOT_FIELD_NAME]: "",
        })
        expect(cookieOf("password_reset")).toEqual(flags("/api/auth/password/reset"))
      },
      "open",
      secure,
    )
  })
}

Deno.test("a code mail to an account is in the account's saved language, not the asking page's", async () => {
  await withFixture(async (fixture) => {
    const userId = await fixture.account("ann@example.com")
    await fixture.sql`
      INSERT INTO user_preferences (user_id, value, version)
      VALUES (${userId}, ${fixture.sql.json({ ...DEFAULT_PREFERENCES, language: "de" })}, 1)
    `
    await fixture.codeFor(fixture.browser(), "ann@example.com", undefined, "es")

    expect(fixture.sender.sent.at(-1)!.subject).toBe("Dein Anmeldecode für app.example.com")
  })
})

Deno.test("a code mail to an address with no account is in the asking page's language", async () => {
  await withFixture(async (fixture) => {
    await fixture.codeFor(fixture.browser(), "new@example.com", undefined, "es")

    expect(fixture.sender.sent.at(-1)!.subject)
      .toBe("Tu código para iniciar sesión en app.example.com")
  })
})

Deno.test("the right code in the asking browser signs in to the owner of the address, once, through the code key", async () => {
  await withFixture(async (fixture) => {
    const owner = await fixture.account("ada@example.com")
    const person = fixture.browser()
    const code = await fixture.codeFor(person, "ada@example.com", "/notes?tag=work")
    // Only a hash of the code is stored.
    const stored = await fixture.sql<{ secretHash: string }[]>`
      SELECT secret_hash AS "secretHash" FROM auth_challenges`
    expect(stored.map((row) => row.secretHash)).not.toContain(code)

    const verified = await person.call("POST", "/auth/code/verify", { code })
    const again = await person.call("POST", "/auth/code/verify", { code })

    expect(verified).toEqual({
      status: 200,
      body: {
        email: "ada@example.com",
        next: "/notes?tag=work",
        created: false,
        secondFactorPending: false,
        invitationAccepted: false,
      },
    })
    expect(await person.call("GET", "/auth/me")).toMatchObject({ status: 200, body: { id: owner } })
    expect(again).toMatchObject(dead)
    const [session] = await fixture.sql<{ method: string }[]>`
      SELECT k.method FROM auth_sessions s JOIN auth_keys k ON k.id = s.key_id
      WHERE s.user_id = ${owner}
    `
    expect(session.method).toBe(SIGN_IN_LINK_METHOD)
    expect(await auditsOf(fixture.sql, owner)).toEqual([
      { eventType: AuthAuditEventType.SIGNED_IN, identifier: SIGN_IN_LINK_METHOD },
    ])
    expect(await fixture.count("sign_in_code_requests")).toBe(0)
    expect(await fixture.count("auth_challenges")).toBe(0)
    // The operator sees the e-mail code among the ways in, with when it was last used.
    const { methods } = await readAdminUserParts(fixture.sql, owner)
    expect(methods.find((method) => method.method === SIGN_IN_LINK_METHOD)?.lastUsedAt)
      .toEqual(expect.any(String))
  })
})

Deno.test("a code from the danger zone signs the same person in again with fresh proof and returns to the profile", async () => {
  await withFixture(async (fixture) => {
    const owner = await fixture.account("ada@example.com")
    const person = fixture.browser()
    const signedIn = await person.call("POST", "/auth/password/check", {
      login: "ada@example.com",
      password: PASSWORD,
    })
    expect(signedIn.status).toBe(200)
    const before = await person.call("GET", "/auth/methods")
    expect(before).toMatchObject({ status: 200, body: { providerProofUntil: null } })

    const code = await fixture.codeFor(person, "ada@example.com", "/profile/danger-zone")
    const verified = await person.call("POST", "/auth/code/verify", { code })

    expect(verified).toMatchObject({
      status: 200,
      body: { email: "ada@example.com", next: "/profile/danger-zone", created: false },
    })
    expect(await person.call("GET", "/auth/me")).toMatchObject({ status: 200, body: { id: owner } })
    const after = await person.call("GET", "/auth/methods")
    expect(after.status).toBe(200)
    expect(Date.parse(after.body.providerProofUntil as string)).toBeGreaterThan(Date.now())
  })
})

Deno.test("the right code typed in another browser does nothing, and still works in the asking one", async () => {
  await withFixture(async (fixture) => {
    const owner = await fixture.account("ada@example.com")
    const person = fixture.browser()
    const code = await fixture.codeFor(person, "ada@example.com")
    const stranger = fixture.browser()

    expect(await stranger.call("POST", "/auth/code/verify", { code })).toMatchObject(dead)
    expect((await stranger.call("GET", "/auth/me")).status).toBe(401)
    expect(await fixture.count("auth_sessions")).toBe(0)

    expect((await person.call("POST", "/auth/code/verify", { code })).status).toBe(200)
    expect(await person.call("GET", "/auth/me")).toMatchObject({ body: { id: owner } })
  })
})

Deno.test("a wrong code is refused with the request still waiting for the right one", async () => {
  await withFixture(async (fixture) => {
    await fixture.account("ada@example.com")
    const person = fixture.browser()
    const code = await fixture.codeFor(person, "ada@example.com")

    expect(await person.call("POST", "/auth/code/verify", { code: otherThan(code) }))
      .toMatchObject(wrong)
    expect(await person.call("GET", "/auth/code")).toEqual({
      status: 200,
      body: { email: "ada@example.com" },
    })
    expect((await person.call("POST", "/auth/code/verify", { code })).status).toBe(200)
  })
})

Deno.test("after the last wrong guess even the right code is refused and the request ends", async () => {
  await withFixture(async (fixture) => {
    await fixture.account("ada@example.com")
    const person = fixture.browser()
    const code = await fixture.codeFor(person, "ada@example.com")

    for (let guess = 0; guess < MAILED_CODE_MAX_GUESSES; guess++) {
      expect(await person.call("POST", "/auth/code/verify", { code: otherThan(code) }))
        .toMatchObject(wrong)
    }
    const locked = await person.call("POST", "/auth/code/verify", { code })

    expect(locked).toMatchObject(dead)
    expect(await fixture.count("auth_sessions")).toBe(0)
    expect(await fixture.count("sign_in_code_requests")).toBe(0)
    expect(await person.call("GET", "/auth/code")).toEqual({ status: 200, body: { email: null } })
  })
})

Deno.test("an expired code is refused and the request ends", async () => {
  await withFixture(async (fixture) => {
    await fixture.account("ada@example.com")
    const person = fixture.browser()
    const code = await fixture.codeFor(person, "ada@example.com")
    await fixture.sql`UPDATE sign_in_code_requests SET expires_at = now() - interval '1 second'`
    await fixture.sql`UPDATE auth_challenges SET expires_at = now() - interval '1 second'`

    expect(await person.call("POST", "/auth/code/verify", { code })).toMatchObject(dead)
    expect(await fixture.count("auth_sessions")).toBe(0)
  })
})

Deno.test("a new code ends the old one, and the new one signs in", async () => {
  await withFixture(async (fixture) => {
    const owner = await fixture.account("ada@example.com")
    const person = fixture.browser()
    const first = await fixture.codeFor(person, "ada@example.com")
    expect((await person.call("POST", "/auth/code/resend")).status).toBe(200)
    const second = await fixture.mailedCode("ada@example.com")

    expect(second).not.toBe(first)
    expect(await person.call("POST", "/auth/code/verify", { code: first })).toMatchObject(wrong)
    expect((await person.call("POST", "/auth/code/verify", { code: second })).status).toBe(200)
    expect(await person.call("GET", "/auth/me")).toMatchObject({ body: { id: owner } })
  })
})

Deno.test("using one code stops the address's other codes", async () => {
  await withFixture(async (fixture) => {
    await fixture.account("ada@example.com")
    const laptop = fixture.browser()
    const phone = fixture.browser()
    const first = await fixture.codeFor(laptop, "ada@example.com")
    const second = await fixture.codeFor(phone, "ada@example.com")

    expect((await phone.call("POST", "/auth/code/verify", { code: second })).status).toBe(200)
    expect(await laptop.call("POST", "/auth/code/verify", { code: first })).toMatchObject(dead)
  })
})

Deno.test("a code used on a browser signed in as someone else stops that person's notifications there", async () => {
  await withFixture(async (fixture) => {
    const ada = await fixture.account("ada@example.com")
    const bob = await fixture.account("bob@example.com")
    const shared = fixture.browser()
    const own = await fixture.codeFor(shared, "ada@example.com")
    expect((await shared.call("POST", "/auth/code/verify", { code: own })).status).toBe(200)
    const before = await subscribeNewest(fixture.sql, ada)

    // Ada signs in again with a second code: the browser's notifications follow her new session.
    const second = await fixture.codeFor(shared, "ada@example.com")
    expect((await shared.call("POST", "/auth/code/verify", { code: second })).status).toBe(200)
    const [session] = await fixture.sql<{ id: number }[]>`
      SELECT id FROM auth_sessions WHERE user_id = ${ada}`
    expect(session.id).not.toBe(before.sessionId)
    expect(await sessionsOfRows(fixture.sql, ada)).toEqual({ [before.deviceId]: session.id })

    // Bob signs in with his code on the same browser: Ada's notifications stop there.
    const bobs = await fixture.codeFor(shared, "bob@example.com")
    expect((await shared.call("POST", "/auth/code/verify", { code: bobs })).status).toBe(200)
    expect(await shared.call("GET", "/auth/me")).toMatchObject({ body: { id: bob } })
    expect(await notified(fixture.sql, ada)).toEqual([])
  })
})

Deno.test("a code to a new address makes the account with the address proven, and signs it in", async () => {
  await withFixture(async (fixture) => {
    const person = fixture.browser()
    const code = await fixture.codeFor(person, "new@example.com")

    const verified = await person.call("POST", "/auth/code/verify", { code })

    expect(verified).toEqual({
      status: 200,
      body: {
        email: "new@example.com",
        next: null,
        created: true,
        secondFactorPending: false,
        invitationAccepted: false,
      },
    })
    const me = await person.call("GET", "/auth/me")
    expect(me.status).toBe(200)
    const userId = me.body.id as number
    const [owner] = await fixture.sql<{ userId: number }[]>`
      SELECT user_id AS "userId" FROM auth_email_owners WHERE email = 'new@example.com'
    `
    expect(owner.userId).toBe(userId)
    expect(await fixture.count("groups")).toBe(1)
    // The request named no group, so the server made the id of the first one.
    expectVersion7Ids(await fixture.sql<{ id: string }[]>`SELECT id FROM groups`)
    expect(await auditsOf(fixture.sql, userId)).toEqual([
      { eventType: AuthAuditEventType.SIGNED_UP, identifier: SIGN_IN_LINK_METHOD },
    ])
    // The next code to the same address signs in to that account instead of making another.
    const later = fixture.browser()
    await later.call("POST", "/auth/code/verify", {
      code: await fixture.codeFor(later, "new@example.com"),
    })
    expect(await later.call("GET", "/auth/me")).toMatchObject({ body: { id: userId } })
    expect(await fixture.count("auth_users")).toBe(1)
  })
})

Deno.test("a code to a new address from a German page names the account's first group in German", async () => {
  await withFixture(async (fixture) => {
    const person = fixture.browser()
    const code = await fixture.codeFor(person, "new@example.com", undefined, "de")

    await person.call("POST", "/auth/code/verify", { code })

    const groups = await fixture.sql<{ name: string }[]>`SELECT name FROM groups`
    expect(groups.map((group) => group.name)).toEqual(["Persönlich"])
    const requests = await fixture.sql`
      SELECT to_jsonb(r)->>'language' AS language FROM starter_data_requests r`
    expect(requests.map((r) => r.language)).toEqual([`de`])
  })
})

Deno.test("a code to an account with an authenticator app still owes the app's code", async () => {
  await withFixture(async (fixture) => {
    const owner = await fixture.account("ada@example.com")
    await fixture.sql`UPDATE users SET mfa = ${UserMFAStatus.CONFIGURED} WHERE id = ${owner}`
    const person = fixture.browser()
    const code = await fixture.codeFor(person, "ada@example.com")

    const verified = await person.call("POST", "/auth/code/verify", { code })

    expect(verified.body.secondFactorPending).toBe(true)
    expect(await person.call("GET", "/auth/me")).toEqual({
      status: 202,
      body: { secondFactor: "Pending" },
    })
  })
})

Deno.test("a code leaves alone an account that signs in with the address but never proved it", async () => {
  await withFixture(async (fixture) => {
    const claimant = await fixture.account("ada@example.com", false)
    const person = fixture.browser()
    const code = await fixture.codeFor(person, "ada@example.com")

    const verified = await person.call("POST", "/auth/code/verify", { code })

    expect(verified).toMatchObject({
      status: 409,
      body: { error: { code: "conflict", message: SIGN_IN_CODE_UNCONFIRMED } },
    })
    expect((await person.call("GET", "/auth/me")).status).toBe(401)
    expect(await fixture.count("auth_users")).toBe(1)
    const keys = await fixture.sql<{ method: string; provenAt: Date | null }[]>`
      SELECT method, proven_at AS "provenAt" FROM auth_keys WHERE user_id = ${claimant}
    `
    expect(keys).toEqual([{ method: PASSWORD_METHOD, provenAt: null }])
  })
})

Deno.test("a code refuses a deleted account like a dead code", async () => {
  await withFixture(async (fixture) => {
    const owner = await fixture.account("ada@example.com")
    await fixture.sql`UPDATE auth_users SET deleted_at = now() WHERE id = ${owner}`
    const person = fixture.browser()
    const code = await fixture.codeFor(person, "ada@example.com")

    expect(await person.call("POST", "/auth/code/verify", { code })).toMatchObject(dead)
    expect(await fixture.count("auth_sessions")).toBe(0)
  })
})

Deno.test("a code refuses a blocked account like a dead code", async () => {
  await withFixture(async (fixture) => {
    const owner = await fixture.account("ada@example.com")
    await fixture.sql`UPDATE users SET blocked_at = now() WHERE id = ${owner}`
    const person = fixture.browser()
    const code = await fixture.codeFor(person, "ada@example.com")

    expect(await person.call("POST", "/auth/code/verify", { code })).toMatchObject(dead)
    expect(await fixture.count("auth_sessions")).toBe(0)
  })
})

for (
  const [state, change] of [
    ["deleted", "UPDATE auth_users SET deleted_at = now() WHERE id = $1"],
    ["blocked", "UPDATE users SET blocked_at = now() WHERE id = $1"],
  ]
) {
  Deno.test(`a guest's code to a ${state} account is refused with no key added and no switch`, async () => {
    await withFixture(async (fixture) => {
      const owner = await fixture.account("ada@example.com")
      await fixture.sql.unsafe(change, [owner])
      const guest = fixture.browser()
      await guest.call("POST", "/auth/guest")
      const code = await fixture.codeFor(guest, "ada@example.com")

      expect(await guest.call("POST", "/auth/code/verify", { code })).toMatchObject(dead)
      expect(
        await fixture.sql`
          SELECT 1 FROM auth_keys WHERE user_id = ${owner} AND method = ${SIGN_IN_LINK_METHOD}
        `,
      ).toHaveLength(0)
      expect(await guest.call("GET", "/auth/guest/switch")).toEqual({
        status: 200,
        body: { switch: null },
      })
    })
  })
}

Deno.test("a guest who started after the code was asked for is refused and keeps their guest session", async () => {
  await withFixture(async (fixture) => {
    const shared = fixture.browser()
    const code = await fixture.codeFor(shared, "mallory@example.com")
    await shared.call("POST", "/auth/guest")
    const guestId = (await shared.call("GET", "/auth/me")).body.id as number

    const verified = await shared.call("POST", "/auth/code/verify", { code })

    // Still the same guest, on the one session the guest had: a guest key has no secret, so a
    // lost session would lose the account for good.
    expect(verified).toMatchObject(dead)
    expect(await shared.call("GET", "/auth/me")).toMatchObject({
      status: 200,
      body: { id: guestId, guestSince: expect.any(String) },
    })
    expect(await fixture.sql`SELECT 1 FROM auth_sessions WHERE user_id = ${guestId}`)
      .toHaveLength(1)
    expect(await fixture.count("auth_users")).toBe(1)
    expect(
      await fixture.sql`SELECT 1 FROM auth_keys WHERE user_id = ${guestId} AND email IS NOT NULL`,
    ).toHaveLength(0)
  })
})

Deno.test("a guest who types someone else's code to an existing account is refused, with no switch into it", async () => {
  await withFixture(async (fixture) => {
    // The stranger's own account, and a code to it that the stranger hands a guest.
    await fixture.account("mallory@example.com")
    const code = await fixture.codeFor(fixture.browser(), "mallory@example.com")
    const victim = fixture.browser()
    await victim.call("POST", "/auth/guest")
    const guestId = (await victim.call("GET", "/auth/me")).body.id as number

    expect(await victim.call("POST", "/auth/code/verify", { code })).toMatchObject(dead)
    expect(await victim.call("GET", "/auth/guest/switch")).toEqual({
      status: 200,
      body: { switch: null },
    })
    expect(await victim.call("GET", "/auth/me")).toMatchObject({
      status: 200,
      body: { id: guestId, guestSince: expect.any(String) },
    })
  })
})

Deno.test("a guest's code to a new address keeps the guest with the same user id on a new session", async () => {
  await withFixture(async (fixture) => {
    const guest = fixture.browser()
    expect((await guest.call("POST", "/auth/guest")).status).toBe(201)
    const guestId = (await guest.call("GET", "/auth/me")).body.id as number
    const code = await fixture.codeFor(guest, "grace@example.com")
    const sessionIds = () =>
      fixture.sql<{ id: number }[]>`SELECT id FROM auth_sessions WHERE user_id = ${guestId}`
    const [guestSession] = await sessionIds()

    const verified = await guest.call("POST", "/auth/code/verify", { code })

    expect(verified.body).toMatchObject({ email: "grace@example.com", created: true })
    expect(await guest.call("GET", "/auth/me")).toMatchObject({
      status: 200,
      body: { id: guestId, guestSince: null },
    })
    // The guest's session ended; the browser goes on with a new one, on the new cookie.
    const after = await sessionIds()
    expect(after).toHaveLength(1)
    expect(after[0].id).not.toBe(guestSession.id)
    const [owner] = await fixture.sql<{ userId: number }[]>`
      SELECT user_id AS "userId" FROM auth_email_owners WHERE email = 'grace@example.com'
    `
    expect(owner.userId).toBe(guestId)
  })
})

Deno.test("a guest's code to another account's address changes nothing and offers the switch", async () => {
  await withFixture(async (fixture) => {
    const other = await fixture.account("ada@example.com")
    const guest = fixture.browser()
    await guest.call("POST", "/auth/guest")
    const guestId = (await guest.call("GET", "/auth/me")).body.id as number
    const code = await fixture.codeFor(guest, "ada@example.com")

    const verified = await guest.call("POST", "/auth/code/verify", { code })

    expect(verified).toEqual({ status: 200, body: { guestTaken: true } })
    expect(await guest.call("GET", "/auth/me")).toMatchObject({ body: { id: guestId } })
    const waiting = await guest.call("GET", "/auth/guest/switch")
    expect((waiting.body as unknown as GuestSwitchResponse).switch).toMatchObject({
      method: SIGN_IN_LINK_METHOD,
      maskedEmail: "a***@example.com",
      needsPassword: false,
    })
    const switched = await guest.call("POST", "/auth/guest/switch", { choice: "move" })
    expect(switched.status).toBe(200)
    expect(await guest.call("GET", "/auth/me")).toMatchObject({ body: { id: other } })
  })
})

Deno.test("a reset code in the asking browser gives a token that sets the new password, with no token in any URL", async () => {
  await withFixture(async (fixture) => {
    await fixture.account("ada@example.com")
    const person = fixture.browser()
    const code = await fixture.resetCodeFor(person, "ada@example.com")
    if (code === null) throw new Error("no reset mail")
    const mail = fixture.sender.sent.at(-1)!
    expect(mail.text).not.toMatch(/https?:\/\//)

    const verified = await person.call("POST", "/auth/password/reset/verify", { code })
    const token = verified.body.token as string
    const reset = await person.call("POST", "/auth/password/reset", {
      token,
      newPassword: NEW_PASSWORD,
    })

    expect(verified.status).toBe(200)
    expect(token).toEqual(expect.any(String))
    expect(mail.text).not.toContain(token)
    expect(reset).toEqual({ status: 200, body: { success: true } })
    expect(await fixture.count("password_reset_requests")).toBe(1) // The finished one.
    expect(await person.call("POST", "/auth/password/reset/verify", { code })).toMatchObject(dead)
    const signIn = (password: string) =>
      fixture.browser().call("POST", "/auth/password/check", {
        login: "ada@example.com",
        password,
      })
    expect((await signIn(NEW_PASSWORD)).status).toBe(200)
    expect((await signIn(PASSWORD)).status).not.toBe(200)
  })
})

Deno.test("a reset code or token used in another browser changes nothing", async () => {
  await withFixture(async (fixture) => {
    await fixture.account("ada@example.com")
    const person = fixture.browser()
    const code = (await fixture.resetCodeFor(person, "ada@example.com"))!
    const stranger = fixture.browser()

    expect(await stranger.call("POST", "/auth/password/reset/verify", { code }))
      .toMatchObject(dead)
    const verified = await person.call("POST", "/auth/password/reset/verify", { code })
    const token = verified.body.token as string
    const stolen = await stranger.call("POST", "/auth/password/reset", {
      token,
      newPassword: NEW_PASSWORD,
    })

    expect(stolen).toMatchObject({
      status: 400,
      body: { error: { code: "bad_request", message: PASSWORD_RESET_REFUSED } },
    })
    const signedIn = await fixture.browser().call("POST", "/auth/password/check", {
      login: "ada@example.com",
      password: PASSWORD,
    })
    expect(signedIn.status).toBe(200)
  })
})

Deno.test("a reset for an unknown address answers and counts guesses as for a known one, and mails nothing", async () => {
  await withFixture(async (fixture) => {
    await fixture.account("ada@example.com")
    const known = fixture.browser()
    const unknown = fixture.browser()
    const code = (await fixture.resetCodeFor(known, "ada@example.com"))!
    expect(await fixture.resetCodeFor(unknown, "nobody@example.com")).toBeNull()
    expect(fixture.sender.sent).toHaveLength(1)
    expect(await fixture.count("password_reset_requests")).toBe(2)
    expect(await fixture.count("auth_challenges")).toBe(2)

    for (const browser of [known, unknown]) {
      for (let guess = 0; guess < MAILED_CODE_MAX_GUESSES; guess++) {
        expect(
          await browser.call("POST", "/auth/password/reset/verify", { code: otherThan(code) }),
        ).toMatchObject(wrong)
      }
      expect(await browser.call("POST", "/auth/password/reset/verify", { code }))
        .toMatchObject(dead)
    }
  })
})

// Sign-up by invitation (`SIGN_UP=invite`, #704): every step that would make an account asks for
// an invitation that admits its address; one that already has an account signs in as before.

const closed = { status: 403, body: { error: { code: "forbidden", reason: SIGN_UP_CLOSED } } }

/**
 * A working invitation to a group of a new member, tied to `email` or, for `null`, a link anyone
 * may use. Answers its token.
 */
async function invitationFor(fixture: Fixture, email: string | null): Promise<string> {
  const owner = await fixture.account(`owner-${uuidV7()}@example.com`)
  const groupId = uuidV7()
  await new PostgresGroupRepository(fixture.sql).ensureFirst({ id: groupId, name: "Home" }, owner)
  const token = newInvitationToken()
  const created = await new PostgresInvitationRepository(fixture.sql).create(
    {
      groupId,
      role: GroupRole.VIEWER,
      expiresInDays: 7,
      maxUses: 1,
      email,
      tokenHash: await sha256Hex(token),
    },
    owner,
    { maxMembers: null, memberRoles: true },
  )
  if (!created) throw new Error("the invitation was not created")
  return token
}

/** Asks for a password sign-up of `email` from `browser`, carrying `invitation` when given. */
function askSignUp(browser: Browser, email: string, invitation?: string) {
  return browser.call("POST", "/auth/password/sign-up", {
    email,
    password: PASSWORD,
    invitation,
    [HONEYPOT_FIELD_NAME]: "",
  })
}

/** How often the one invitation was used, and how many people its group has, its owner included. */
async function invitationUse(sql: postgres.Sql): Promise<{ uses: number; members: number }> {
  const [row] = await sql`
    SELECT group_invitations.uses, count(group_members.user_id)::int AS members
    FROM group_invitations INNER JOIN group_members USING (group_id)
    GROUP BY group_invitations.id`
  return { uses: row.uses, members: row.members }
}

Deno.test("with SIGN_UP=invite a one-use link admits one password sign-up, who joins its group, and refuses the next", async () => {
  await withFixture(async (fixture) => {
    const invitation = await invitationFor(fixture, null)
    const users = await fixture.count("users")
    // Both ask before either finishes, so only the use counted at completion tells them apart.
    const ada = fixture.browser()
    const eve = fixture.browser()
    expect((await askSignUp(ada, "ada@example.com", invitation)).status).toBe(200)
    expect((await askSignUp(eve, "eve@example.com", invitation)).status).toBe(200)
    const adaCode = await fixture.mailedCode("ada@example.com")
    const eveCode = await fixture.mailedCode("eve@example.com")

    const first = await ada.call("POST", "/auth/password/sign-up/verify", {
      code: adaCode,
      invitation,
    })
    const second = await eve.call("POST", "/auth/password/sign-up/verify", {
      code: eveCode,
      invitation,
    })

    expect(first.status).toBe(200)
    expect(second).toMatchObject(closed)
    expect(await fixture.count("users")).toBe(users + 1)
    expect(await invitationUse(fixture.sql)).toEqual({ uses: 1, members: 2 })
  }, "invite")
})

Deno.test("with SIGN_UP=invite a password sign-up without an invitation gets SIGN_UP_CLOSED and writes nothing", async () => {
  await withFixture(async (fixture) => {
    const asked = await askSignUp(fixture.browser(), "eve@example.com")

    expect(asked).toMatchObject(closed)
    expect(await fixture.count("users")).toBe(0)
    expect(await fixture.count("sign_up_requests")).toBe(0)
    expect(fixture.sender.sent).toHaveLength(0)
  }, "invite")
})

Deno.test("with SIGN_UP=invite an invitation for the address lets the password sign-up make the account", async () => {
  await withFixture(async (fixture) => {
    const invitation = await invitationFor(fixture, "ada@example.com")
    const users = await fixture.count("users")
    const browser = fixture.browser()

    expect((await askSignUp(browser, "Ada@Example.com", invitation)).status).toBe(200)
    const code = await fixture.mailedCode("ada@example.com")
    const verified = await browser.call("POST", "/auth/password/sign-up/verify", {
      code,
      invitation,
    })

    expect(verified.status).toBe(200)
    expect(await fixture.count("users")).toBe(users + 1)
  }, "invite")
})

Deno.test("with SIGN_UP=invite an invitation for another address is refused and writes nothing", async () => {
  await withFixture(async (fixture) => {
    const invitation = await invitationFor(fixture, "ada@example.com")
    const users = await fixture.count("users")

    const asked = await askSignUp(fixture.browser(), "eve@example.com", invitation)

    expect(asked).toMatchObject(closed)
    expect(await fixture.count("users")).toBe(users)
    expect(await fixture.count("sign_up_requests")).toBe(0)
  }, "invite")
})

Deno.test("with SIGN_UP=invite a used-up invitation refuses the password sign-up before any code is mailed", async () => {
  await withFixture(async (fixture) => {
    const invitation = await invitationFor(fixture, "ada@example.com")
    await fixture.sql`UPDATE group_invitations SET uses = max_uses`

    const asked = await askSignUp(fixture.browser(), "ada@example.com", invitation)

    expect(asked).toMatchObject(closed)
    expect(await fixture.count("sign_up_requests")).toBe(0)
    expect(fixture.sender.sent).toHaveLength(0)
  }, "invite")
})

Deno.test("with SIGN_UP=invite an invitation used up while the code was on its way makes no account", async () => {
  await withFixture(async (fixture) => {
    const invitation = await invitationFor(fixture, "ada@example.com")
    const users = await fixture.count("users")
    const browser = fixture.browser()
    expect((await askSignUp(browser, "ada@example.com", invitation)).status).toBe(200)
    const code = await fixture.mailedCode("ada@example.com")
    await fixture.sql`UPDATE group_invitations SET uses = max_uses`

    const verified = await browser.call("POST", "/auth/password/sign-up/verify", {
      code,
      invitation,
    })

    expect(verified).toMatchObject(closed)
    expect(await fixture.count("users")).toBe(users)
    // The sign-up is over: the person starts again with a working invitation.
    expect(await fixture.count("sign_up_requests")).toBe(0)
  }, "invite")
})

Deno.test("with SIGN_UP=invite a link invitation admits any address", async () => {
  await withFixture(async (fixture) => {
    const invitation = await invitationFor(fixture, null)
    const users = await fixture.count("users")
    const browser = fixture.browser()

    expect((await askSignUp(browser, "anyone@example.com", invitation)).status).toBe(200)
    const code = await fixture.mailedCode("anyone@example.com")
    const verified = await browser.call("POST", "/auth/password/sign-up/verify", {
      code,
      invitation,
    })

    expect(verified.status).toBe(200)
    expect(await fixture.count("users")).toBe(users + 1)
  }, "invite")
})

Deno.test("with SIGN_UP=invite a sign-in code that would make an account gets SIGN_UP_CLOSED and writes none", async () => {
  await withFixture(async (fixture) => {
    const browser = fixture.browser()
    const code = await fixture.codeFor(browser, "eve@example.com")

    const verified = await browser.call("POST", "/auth/code/verify", { code })

    expect(verified).toMatchObject(closed)
    expect(await fixture.count("users")).toBe(0)
    expect(await fixture.count("auth_users")).toBe(0)
  }, "invite")
})

Deno.test("with SIGN_UP=invite a sign-in code with an invitation for the address makes the account", async () => {
  await withFixture(async (fixture) => {
    const invitation = await invitationFor(fixture, "ada@example.com")
    const users = await fixture.count("users")
    const browser = fixture.browser()
    const code = await fixture.codeFor(browser, "ada@example.com")

    const verified = await browser.call("POST", "/auth/code/verify", { code, invitation })

    expect(verified).toMatchObject({ status: 200, body: { created: true } })
    expect(await fixture.count("users")).toBe(users + 1)
  }, "invite")
})

Deno.test("with SIGN_UP=invite a one-use link admits one account by sign-in code, who joins its group, and refuses the next", async () => {
  await withFixture(async (fixture) => {
    const invitation = await invitationFor(fixture, null)
    const users = await fixture.count("users")
    const ada = fixture.browser()
    const eve = fixture.browser()

    const first = await ada.call("POST", "/auth/code/verify", {
      code: await fixture.codeFor(ada, "ada@example.com"),
      invitation,
    })
    const second = await eve.call("POST", "/auth/code/verify", {
      code: await fixture.codeFor(eve, "eve@example.com"),
      invitation,
    })

    expect(first).toMatchObject({ status: 200, body: { created: true } })
    expect(second).toMatchObject(closed)
    expect(await fixture.count("users")).toBe(users + 1)
    expect(await invitationUse(fixture.sql)).toEqual({ uses: 1, members: 2 })
  }, "invite")
})

Deno.test("with SIGN_UP=invite a sign-in code for another address than the invitation's makes no account", async () => {
  await withFixture(async (fixture) => {
    const invitation = await invitationFor(fixture, "ada@example.com")
    const users = await fixture.count("users")
    const browser = fixture.browser()
    const code = await fixture.codeFor(browser, "eve@example.com")

    const verified = await browser.call("POST", "/auth/code/verify", { code, invitation })

    expect(verified).toMatchObject(closed)
    expect(await fixture.count("users")).toBe(users)
    expect(await invitationUse(fixture.sql)).toMatchObject({ uses: 0 })
  }, "invite")
})

Deno.test("with SIGN_UP=invite a password sign-up verified with an invitation for another address makes no account", async () => {
  await withFixture(async (fixture) => {
    // A link lets eve's request pass the gate; her verify then carries ada's invitation instead.
    const link = await invitationFor(fixture, null)
    const adas = await invitationFor(fixture, "ada@example.com")
    const users = await fixture.count("users")
    const browser = fixture.browser()
    expect((await askSignUp(browser, "eve@example.com", link)).status).toBe(200)
    const code = await fixture.mailedCode("eve@example.com")

    const verified = await browser.call("POST", "/auth/password/sign-up/verify", {
      code,
      invitation: adas,
    })

    expect(verified).toMatchObject(closed)
    expect(await fixture.count("users")).toBe(users)
  }, "invite")
})

Deno.test("with SIGN_UP=invite two sign-in codes verified together on a one-use link admit one account", async () => {
  await withFixture(async (fixture) => {
    const invitation = await invitationFor(fixture, null)
    const users = await fixture.count("users")
    const ada = fixture.browser()
    const eve = fixture.browser()
    const adaCode = await fixture.codeFor(ada, "ada@example.com")
    const eveCode = await fixture.codeFor(eve, "eve@example.com")

    const answers = await Promise.all([
      ada.call("POST", "/auth/code/verify", { code: adaCode, invitation }),
      eve.call("POST", "/auth/code/verify", { code: eveCode, invitation }),
    ])

    expect(answers.map((answer) => answer.status).sort()).toEqual([200, 403])
    expect(await fixture.count("users")).toBe(users + 1)
    expect(await invitationUse(fixture.sql)).toEqual({ uses: 1, members: 2 })
  }, "invite")
})

Deno.test("with SIGN_UP=invite a sign-in code of an existing account still signs in", async () => {
  await withFixture(async (fixture) => {
    await fixture.account("ada@example.com")
    const browser = fixture.browser()
    const code = await fixture.codeFor(browser, "ada@example.com")

    const verified = await browser.call("POST", "/auth/code/verify", { code })

    expect(verified).toMatchObject({ status: 200, body: { created: false } })
    expect(await fixture.count("users")).toBe(1)
  }, "invite")
})

Deno.test("with SIGN_UP=invite the guest route refuses a guest and writes no account", async () => {
  await withFixture(async (fixture) => {
    const started = await fixture.browser().call("POST", "/auth/guest")

    expect(started.status).toBe(404)
    expect(await fixture.count("users")).toBe(0)
    expect(await fixture.count("auth_users")).toBe(0)
  }, "invite")
})

Deno.test("the nightly cleanup removes sign-in code requests older than a day and keeps newer ones", async () => {
  await withFixture(async (fixture) => {
    const [oldId, newId] = [uuidV7(), uuidV7()]
    await fixture.sql`
      INSERT INTO sign_in_code_requests (id, email, next, expires_at, created_at) VALUES
        (${oldId}, 'old@example.com', '/', now() - interval '24 hours', now() - interval '25 hours'),
        (${newId}, 'new@example.com', '/', now() - interval '22 hours', now() - interval '23 hours')
    `

    for (const [, run] of cleanupSteps(fixture.sql, null, () => {})) await run()

    const left = await fixture.sql<{ id: string }[]>`SELECT id FROM sign_in_code_requests`
    expect(left.map((row) => row.id)).toEqual([newId])
  })
})
