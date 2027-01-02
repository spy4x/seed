/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { Hono } from "hono"
import type postgres from "postgres"
import { createPostgresAuthStore } from "@spy4x/server/auth/postgres"
import { PASSWORD_METHOD } from "@spy4x/server/auth/password"
import { createPasswordHasher, SessionStatus } from "@spy4x/server/sign-in"
import type { EmailMessage } from "@spy4x/email/message"
import type { EmailSender } from "@spy4x/email/sender"
import { HONEYPOT_FIELD_NAME } from "@spy4x/platform/universal/honeypot"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import {
  AuthAuditEventType,
  GUEST_METHOD,
  GUEST_SESSION_DAYS,
  GuestEventKind,
  GuestReminderKind,
  SIGN_IN_LINK_METHOD,
} from "@domain/identity"
import { MailTransport } from "@server/mail/mail.ts"
import { createOutboxProcessor } from "@server/jobs/wiring.ts"
import type { APIContext } from "../../apps/api/_types.ts"
import { BOT_CHECK_OFF } from "../../apps/api/_testing/bot-check.ts"
import { openLimits, openLockout } from "../../apps/api/_testing/open-limits.ts"
import { createMutationGuards } from "../../apps/api/middlewares/mutation-guards.ts"
import { createGuestRoute } from "../../apps/api/routes/auth-guest.ts"
import { createAuthRoute } from "../../apps/api/routes/auth.ts"
import { unhandledErrorResponse } from "../../apps/api/services/error-response.ts"
import {
  createPasswordFingerprint,
  createSignInDevice,
} from "../../apps/api/services/sign-in-device.ts"
import { PASSWORD_SIGN_UP_COOKIE } from "../../apps/api/services/sign-up.ts"
import { AppDbBase } from "@server/db/db-base.ts"
import { createSignIn } from "../../apps/api/services/sign-in.ts"
import { remindGuest, renewGuestSession } from "../../libs/server/auth/guests.ts"
import { insertUser, withSchema } from "./group-team.ts"

/**
 * When a guest's session renewal and reminders open a database transaction (spy4x/seed#2086), and
 * that two calls at once still write once. The rest of the guest flow is in
 * guests.integration.test.ts.
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`). It fails when
 * they are missing rather than skipping.
 */

const DAY_MS = 24 * 60 * 60_000
const ORIGIN = `http://app.example.com`

interface Fixture {
  sql: postgres.Sql
  /** A guest made by the real sign-in, whose session was renewed just now. */
  userId: number
  sessionId: number
  /** Sends a request with the guest's cookie through the real sign-in middleware. */
  request(): Promise<unknown>
  /** How many transactions the API's database client opens while `run` runs. */
  transactionsIn(run: () => Promise<unknown>): Promise<number>
}

async function withGuest(body: (fixture: Fixture) => Promise<void>): Promise<void> {
  await withSchema(async (sql, queries) => {
    const signIn = createSignIn({
      db: new AppDbBase({ sql }),
      // Test-only secrets, long enough for the package's 32-character minimum.
      pepper: `integration-test-only-pepper-0123456789`,
      cookieSecret: `integration-test-only-cookie-secret-0123456789`,
      secureCookie: false,
      sessionMinutes: 60,
      totpIssuer: `example.test`,
      guests: true,
    })
    const app = new Hono<APIContext>()
    app.use(`*`, signIn.auth.parseAuth)
    app.post(`/start`, async (c) => c.json(await signIn.guests.start(c, null)))
    app.get(`/me`, (c) => c.json({ guest: Boolean(c.get(`auth`)?.user.guestSince) }))
    const started = await app.request(`${ORIGIN}/start`, { method: `POST` })
    const cookie = started.headers.getSetCookie().map((line) => line.split(`;`)[0]).join(`; `)
    const [session] = await sql<{ id: number; userId: number }[]>`
      SELECT id, user_id FROM auth_sessions
    `
    await body({
      sql,
      userId: session.userId,
      sessionId: session.id,
      async request() {
        const response = await app.request(`${ORIGIN}/me`, { headers: { cookie } })
        expect(await response.json()).toEqual({ guest: true })
      },
      async transactionsIn(run) {
        const before = queries.length
        await run()
        return queries.slice(before).filter((query) => query.startsWith(`begin`)).length
      },
    })
  })
}

/**
 * Waits until `expected` connections in this database wait on a Postgres lock.
 */
async function waitForLockWaiters(sql: postgres.Sql, expected: number): Promise<void> {
  const deadline = Date.now() + 10_000
  while (true) {
    const [{ waiting }] = await sql<{ waiting: number }[]>`
      SELECT count(*)::int AS waiting FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock'
        AND application_name = current_setting('application_name')
    `
    if (waiting === expected) return
    if (Date.now() > deadline) throw new Error(`${waiting} of ${expected} calls waited on the lock`)
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
}

/**
 * Calls `run` twice while another transaction holds the rows `lock` locks, and commits that one
 * once both calls wait on a lock. Both have then read before either could write. Resolves to how
 * each call settled.
 */
async function raceOnLock<T>(
  sql: postgres.Sql,
  lock: (tx: postgres.TransactionSql) => Promise<unknown>,
  run: () => Promise<T>,
): Promise<PromiseSettledResult<T>[]> {
  let racing: Promise<PromiseSettledResult<T>[]> = Promise.resolve([])
  await sql.begin(async (tx) => {
    await lock(tx)
    racing = Promise.allSettled([run(), run()])
    await waitForLockWaiters(sql, 2)
  })
  return await racing
}

/**
 * Runs `requests` while another transaction holds the lock on `userId`. Once every request waits
 * on that lock, `onLocked` runs inside the lock transaction before it commits.
 */
async function withUserLocked<T>(
  sql: postgres.Sql,
  userId: number,
  requests: (() => Promise<T>)[],
  onLocked?: (tx: postgres.TransactionSql) => Promise<void>,
): Promise<T[]> {
  let pending: Promise<T[]> = Promise.resolve([])
  await sql.begin(async (tx) => {
    await tx`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`
    pending = Promise.all(requests.map((run) => run()))
    await waitForLockWaiters(sql, requests.length)
    if (onLocked) await onLocked(tx)
  })
  return await pending
}

async function visitDays(sql: postgres.Sql, userId: number): Promise<number> {
  const [user] = await sql<{ days: number }[]>`
    SELECT guest_visit_days AS days FROM users WHERE id = ${userId}
  `
  return user.days
}

async function notifications(sql: postgres.Sql, userId: number): Promise<number> {
  const [{ count }] = await sql<{ count: number }[]>`
    SELECT count(*)::int AS count FROM notifications WHERE user_id = ${userId}
  `
  return count
}

const inTwoDays = () => new Date(Date.now() + 2 * DAY_MS)

Deno.test(`a guest's request opens a transaction only when the session is due for renewal`, async () => {
  await withGuest(async ({ sql, userId, request, transactionsIn }) => {
    expect(await transactionsIn(request)).toBe(0)
    await sql`UPDATE auth_sessions SET expires_at = expires_at - INTERVAL '2 days'`
    expect(await transactionsIn(request)).toBe(1)
    expect(await visitDays(sql, userId)).toBe(1)
    expect(await transactionsIn(request)).toBe(0)
  })
})

Deno.test(`a session that is missing, another user's, ended or a kept account's is not renewed`, async () => {
  await withGuest(async ({ sql, userId, sessionId, transactionsIn }) => {
    const otherId = await insertUser(sql)
    // A guest too, so only the session's owner check can refuse them.
    await sql`UPDATE users SET guest_since = now() WHERE id = ${otherId}`
    const renew = (user: number, session: number) => async () =>
      expect(await renewGuestSession(sql, user, session, inTwoDays())).toBeNull()
    expect(await transactionsIn(renew(userId, sessionId + 1))).toBe(0)
    expect(await transactionsIn(renew(otherId, sessionId))).toBe(0)
    await sql`UPDATE auth_sessions SET status = ${SessionStatus.SignedOut}`
    expect(await transactionsIn(renew(userId, sessionId))).toBe(0)
    await sql`UPDATE auth_sessions SET status = ${SessionStatus.Active}`
    await sql`UPDATE users SET guest_since = NULL WHERE id = ${userId}`
    expect(await transactionsIn(renew(userId, sessionId))).toBe(0)
  })
})

Deno.test(`a reminder opens a transaction only when a guest is owed it`, async () => {
  await withGuest(async ({ sql, userId, transactionsIn }) => {
    const fullId = await insertUser(sql)
    const remind = (id: number, sent: boolean) => async () =>
      expect(await remindGuest(sql, id, GuestReminderKind.FirstNote)).toBe(sent)
    expect(await transactionsIn(remind(userId, true))).toBe(1)
    expect(await transactionsIn(remind(userId, false))).toBe(0)
    await sql`DELETE FROM notifications WHERE user_id = ${userId}`
    expect(await transactionsIn(remind(userId, false))).toBe(0)
    expect(await transactionsIn(remind(fullId, false))).toBe(0)
  })
})

Deno.test(`two requests that both find the session due renew it once and count one day`, async () => {
  await withGuest(async ({ sql, userId, sessionId }) => {
    const now = inTwoDays()
    const settled = await raceOnLock(
      sql,
      (tx) => tx`SELECT id FROM auth_sessions WHERE id = ${sessionId} FOR UPDATE`,
      () => renewGuestSession(sql, userId, sessionId, now),
    )
    const expiresAt = new Date(now.getTime() + GUEST_SESSION_DAYS * DAY_MS)
    expect(settled).toContainEqual({ status: `fulfilled`, value: { expiresAt, visitDays: 1 } })
    expect(settled).toContainEqual({ status: `fulfilled`, value: null })
    expect(await visitDays(sql, userId)).toBe(1)
  })
})

Deno.test(`a guest kept after the session was found due is not renewed`, async () => {
  await withGuest(async ({ sql, userId, sessionId }) => {
    const settled = await raceOnLock(
      sql,
      // What keeping the account does to the guest: `keepGuest` in libs/server/auth/guests.ts.
      async (tx) => {
        await tx`UPDATE users SET guest_since = NULL WHERE id = ${userId}`
        await tx`DELETE FROM auth_sessions WHERE user_id = ${userId}`
      },
      () => renewGuestSession(sql, userId, sessionId, inTwoDays()),
    )
    expect(settled).toEqual(Array(2).fill({ status: `fulfilled`, value: null }))
    expect(await visitDays(sql, userId)).toBe(0)
  })
})

Deno.test(`two calls that both find a reminder owed send it once`, async () => {
  await withGuest(async ({ sql, userId }) => {
    const settled = await raceOnLock(
      sql,
      // A claim row references its user, so the first call waits here and the second on the first.
      (tx) => tx`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`,
      () => remindGuest(sql, userId, GuestReminderKind.FirstNote),
    )
    expect(settled).toContainEqual({ status: `fulfilled`, value: true })
    expect(settled).toContainEqual({ status: `fulfilled`, value: false })
    expect(await notifications(sql, userId)).toBe(1)
  })
})

const PEPPER = `integration-test-only-pepper-0123456789`
const COOKIE_SECRET = `integration-test-only-cookie-secret-0123456789`
const WEB_APP_URL = `https://app.example.com`
const API = `http://app.example.com/api`
const PASSWORD = `Passw0rd!`

interface Browser {
  cookies: Map<string, string>
  clone(): Browser
  call(method: string, path: string, body?: unknown): Promise<Answer>
}

interface Answer {
  status: number
  body: Record<string, unknown>
  setCookies: string[]
}

interface ConversionFixture {
  sql: postgres.Sql
  userId: number
  guestBrowser: Browser
  initialKey: { id: number; method: string; email: string | null }
  initialSession: { id: number; keyId: number; status: number }
  refuseNextKeep(): void
  preparePassword(email: string): Promise<{ browser: Browser; code: string }>
  prepareCode(email: string): Promise<{ browser: Browser; code: string }>
}

async function withConversionFixture(
  body: (fixture: ConversionFixture) => Promise<void>,
): Promise<void> {
  await withSchema(async (sql) => {
    const base = new AppDbBase({ sql })
    let refuseKeep = false
    const wrapTx = (tx: AppDbBase): AppDbBase =>
      new Proxy(tx, {
        get(target, prop) {
          if (prop === `guests` && refuseKeep) {
            const real = target.guests
            return {
              ...real,
              keep: (userId: number) => {
                if (!refuseKeep) return real.keep(userId)
                refuseKeep = false
                return Promise.resolve(false)
              },
            }
          }
          const value = Reflect.get(target, prop, target)
          return typeof value === `function` ? value.bind(target) : value
        },
      })
    const db = new Proxy(base, {
      get(target, prop) {
        if (prop === `begin`) {
          return <T>(fn: (tx: AppDbBase) => Promise<T>) => target.begin((tx) => fn(wrapTx(tx)))
        }
        const value = Reflect.get(target, prop, target)
        return typeof value === `function` ? value.bind(target) : value
      },
    })
    const signIn = createSignIn({
      db,
      pepper: PEPPER,
      cookieSecret: COOKIE_SECRET,
      secureCookie: false,
      sessionMinutes: 60,
      totpIssuer: `example.test`,
      guests: true,
    })
    const mutationGuards = createMutationGuards(WEB_APP_URL)
    const app = new Hono<APIContext>().basePath(`/api`)
    app.onError((error, c) => unhandledErrorResponse(c, error))
    app.use(`*`, async (c, next) => {
      c.set(`requestId`, uuidV7())
      await next()
    })
    app.use(`*`, signIn.auth.parseAuth)
    app.route(`/auth`, createGuestRoute({ signIn, mutationGuards, rateLimits: openLimits }))
    app.route(
      `/auth`,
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
          secureCookie: false,
          passwordFingerprint: createPasswordFingerprint(sql),
        }),
        emailCodeFailures: openLockout,
        requestEmailCode: () => Promise.resolve(),
      }),
    )
    const sent: EmailMessage[] = []
    const sender = {
      send(message: EmailMessage) {
        sent.push(message)
        return Promise.resolve({ ok: true as const, id: String(sent.length) })
      },
    } as unknown as EmailSender
    const processor = createOutboxProcessor({
      sql,
      mail: {
        store: createPostgresAuthStore(sql),
        sender,
        brand: { webAppUrl: WEB_APP_URL },
        log: () => {},
      },
    })
    let ip = 0
    const makeBrowser = (initial = new Map<string, string>()): Browser => {
      const cookies = new Map(initial)
      const address = `198.51.100.${++ip}`
      return {
        cookies,
        clone: () => makeBrowser(cookies),
        async call(method, path, payload) {
          const headers = new Headers({
            "content-type": `application/json`,
            origin: WEB_APP_URL,
            "sec-fetch-site": `same-origin`,
            "x-real-ip": address,
          })
          if (cookies.size) {
            headers.set(
              `cookie`,
              [...cookies].map(([name, value]) => `${name}=${value}`).join(`; `),
            )
          }
          const response = await app.request(`${API}${path}`, {
            method,
            headers,
            body: payload === undefined ? undefined : JSON.stringify(payload),
          })
          const setCookies = response.headers.getSetCookie()
          for (const line of setCookies) {
            const [pair] = line.split(`;`)
            const name = pair.slice(0, pair.indexOf(`=`))
            const value = pair.slice(pair.indexOf(`=`) + 1)
            if (value === `` || /max-age=0/i.test(line)) cookies.delete(name)
            else cookies.set(name, value)
          }
          const text = await response.text()
          return { status: response.status, body: text ? JSON.parse(text) : {}, setCookies }
        },
      }
    }
    const codeFor = async (email: string): Promise<string> => {
      await processor.drainOnce()
      const mail = sent.findLast((item) => item.to === email)
      if (!mail) throw new Error(`no code mail to ${email}`)
      return mail.text!.split(`\n\n`)[1].trim()
    }
    const guestBrowser = makeBrowser()
    const started = await guestBrowser.call(`POST`, `/auth/guest`)
    expect(started.status).toBe(201)
    const me = await guestBrowser.call(`GET`, `/auth/me`)
    const userId = me.body.id as number
    const [initialKey] = await sql<{ id: number; method: string; email: string | null }[]>`
      SELECT id, method, email FROM auth_keys WHERE user_id = ${userId}
    `
    const [initialSession] = await sql<{ id: number; keyId: number; status: number }[]>`
      SELECT id, key_id AS "keyId", status FROM auth_sessions WHERE user_id = ${userId}
    `
    await body({
      sql,
      userId,
      guestBrowser,
      initialKey,
      initialSession,
      refuseNextKeep: () => {
        refuseKeep = true
      },
      async preparePassword(email) {
        const browser = guestBrowser.clone()
        const req = await browser.call(`POST`, `/auth/password/sign-up`, {
          email,
          password: PASSWORD,
          [HONEYPOT_FIELD_NAME]: ``,
        })
        expect(req.status).toBe(200)
        return { browser, code: await codeFor(email) }
      },
      async prepareCode(email) {
        const browser = guestBrowser.clone()
        const req = await browser.call(`POST`, `/auth/code`, {
          email,
          [HONEYPOT_FIELD_NAME]: ``,
        })
        expect(req.status).toBe(200)
        return { browser, code: await codeFor(email) }
      },
    })
  })
}

async function conversionRows(sql: postgres.Sql, userId: number) {
  const keys = await sql<{ id: number; method: string; email: string | null }[]>`
    SELECT id, method, email FROM auth_keys WHERE user_id = ${userId} ORDER BY id
  `
  const sessions = await sql<{ id: number; keyId: number; status: number }[]>`
    SELECT id, key_id AS "keyId", status FROM auth_sessions WHERE user_id = ${userId} ORDER BY id
  `
  const [{ signUpRequests }] = await sql<{ signUpRequests: number }[]>`
    SELECT count(*)::int AS "signUpRequests" FROM sign_up_requests
  `
  const [{ switches }] = await sql<{ switches: number }[]>`
    SELECT count(*)::int AS switches FROM guest_switches WHERE guest_user_id = ${userId}
  `
  const audits = await sql<{ identifier: string | null }[]>`
    SELECT identifier FROM auth_audits
    WHERE user_id = ${userId} AND event_type = ${AuthAuditEventType.GUEST_KEPT}
  `
  const [{ keptEvents }] = await sql<{ keptEvents: number }[]>`
    SELECT count(*)::int AS "keptEvents" FROM guest_events WHERE kind = ${GuestEventKind.Kept}
  `
  return { keys, sessions, signUpRequests, switches, audits, keptEvents }
}

function clearsSignUpCookie(answer: Answer): boolean {
  return answer.setCookies.some((line) =>
    line.startsWith(`${PASSWORD_SIGN_UP_COOKIE}=;`) ||
    (line.startsWith(`${PASSWORD_SIGN_UP_COOKIE}=`) && /max-age=0/i.test(line))
  )
}

Deno.test(`a refused password conversion leaves no new key and clears the sign-up cookie`, async () => {
  await withConversionFixture(async (fixture) => {
    const { browser, code } = await fixture.preparePassword(`ada@example.com`)
    const [answer] = await withUserLocked(
      fixture.sql,
      fixture.userId,
      [() => browser.call(`POST`, `/auth/password/sign-up/verify`, { code })],
      async (tx) => {
        await tx`UPDATE users SET guest_since = NULL WHERE id = ${fixture.userId}`
      },
    )
    expect(answer.status).toBe(410)
    expect(clearsSignUpCookie(answer)).toBe(true)
    const rows = await conversionRows(fixture.sql, fixture.userId)
    expect(rows.keys).toEqual([fixture.initialKey])
    expect(rows.sessions).toEqual([fixture.initialSession])
    expect(rows.signUpRequests).toBe(0)
    expect(rows.audits).toEqual([])
    expect(rows.keptEvents).toBe(0)
  })
})

Deno.test(`a refused email code conversion leaves no new key`, async () => {
  await withConversionFixture(async (fixture) => {
    const { browser, code } = await fixture.prepareCode(`ada@example.com`)
    const [answer] = await withUserLocked(
      fixture.sql,
      fixture.userId,
      [() => browser.call(`POST`, `/auth/code/verify`, { code })],
      async (tx) => {
        await tx`UPDATE users SET guest_since = NULL WHERE id = ${fixture.userId}`
      },
    )
    expect(answer.status).toBe(410)
    const rows = await conversionRows(fixture.sql, fixture.userId)
    expect(rows.keys).toEqual([fixture.initialKey])
    expect(rows.sessions).toEqual([fixture.initialSession])
    expect(rows.switches).toBe(0)
    expect(rows.audits).toEqual([])
    expect(rows.keptEvents).toBe(0)
  })
})

Deno.test(`a password conversion rolls back its key when guests.keep refuses after addKey`, async () => {
  await withConversionFixture(async (fixture) => {
    const { browser, code } = await fixture.preparePassword(`ada@example.com`)
    fixture.refuseNextKeep()
    const answer = await browser.call(`POST`, `/auth/password/sign-up/verify`, { code })
    expect(answer.status).toBe(410)
    expect(clearsSignUpCookie(answer)).toBe(true)
    const rows = await conversionRows(fixture.sql, fixture.userId)
    expect(rows.keys).toEqual([fixture.initialKey])
    expect(rows.sessions).toEqual([fixture.initialSession])
    expect(rows.signUpRequests).toBe(0)
    expect(rows.keptEvents).toBe(0)
  })
})

Deno.test(`an email code conversion rolls back its key when guests.keep refuses after addKey`, async () => {
  await withConversionFixture(async (fixture) => {
    const { browser, code } = await fixture.prepareCode(`ada@example.com`)
    fixture.refuseNextKeep()
    const answer = await browser.call(`POST`, `/auth/code/verify`, { code })
    expect(answer.status).toBe(410)
    const rows = await conversionRows(fixture.sql, fixture.userId)
    expect(rows.keys).toEqual([fixture.initialKey])
    expect(rows.sessions).toEqual([fixture.initialSession])
    expect(rows.switches).toBe(0)
    expect(rows.keptEvents).toBe(0)
  })
})

Deno.test(`concurrent password conversions keep only the winning key and session`, async () => {
  await withConversionFixture(async (fixture) => {
    const first = await fixture.preparePassword(`first@example.com`)
    const second = await fixture.preparePassword(`second@example.com`)
    const [a, b] = await withUserLocked(fixture.sql, fixture.userId, [
      () => first.browser.call(`POST`, `/auth/password/sign-up/verify`, { code: first.code }),
      () => second.browser.call(`POST`, `/auth/password/sign-up/verify`, { code: second.code }),
    ])
    const winner = a.status === 200
      ? { answer: a, browser: first.browser, email: `first@example.com` }
      : {
        answer: b,
        browser: second.browser,
        email: `second@example.com`,
      }
    const loser = a.status === 200 ? b : a
    expect([winner.answer.status, loser.status]).toEqual([200, 410])
    expect(clearsSignUpCookie(loser)).toBe(true)
    const rows = await conversionRows(fixture.sql, fixture.userId)
    expect(rows.keys).toHaveLength(1)
    expect(rows.keys[0]).toMatchObject({ method: PASSWORD_METHOD, email: winner.email })
    expect(rows.sessions).toEqual([
      expect.objectContaining({ keyId: rows.keys[0].id, status: SessionStatus.Active }),
    ])
    expect(rows.signUpRequests).toBe(0)
    expect(rows.audits).toEqual([{ identifier: PASSWORD_METHOD }])
    expect(rows.keptEvents).toBe(1)
    const me = await winner.browser.call(`GET`, `/auth/me`)
    expect(me).toMatchObject({ status: 200, body: { id: fixture.userId, guestSince: null } })
    expect((await fixture.guestBrowser.call(`GET`, `/auth/me`)).status).toBe(401)
  })
})

Deno.test(`concurrent email code conversions keep only the winning key and session`, async () => {
  await withConversionFixture(async (fixture) => {
    const first = await fixture.prepareCode(`first@example.com`)
    const second = await fixture.prepareCode(`second@example.com`)
    const [a, b] = await withUserLocked(fixture.sql, fixture.userId, [
      () => first.browser.call(`POST`, `/auth/code/verify`, { code: first.code }),
      () => second.browser.call(`POST`, `/auth/code/verify`, { code: second.code }),
    ])
    const winner = a.status === 200
      ? { answer: a, browser: first.browser, email: `first@example.com` }
      : {
        answer: b,
        browser: second.browser,
        email: `second@example.com`,
      }
    const loser = a.status === 200 ? b : a
    expect([winner.answer.status, loser.status]).toEqual([200, 410])
    expect(winner.answer.body).toMatchObject({ email: winner.email, created: true })
    const rows = await conversionRows(fixture.sql, fixture.userId)
    expect(rows.keys).toHaveLength(1)
    expect(rows.keys[0]).toMatchObject({ method: SIGN_IN_LINK_METHOD, email: winner.email })
    expect(rows.sessions).toEqual([
      expect.objectContaining({ keyId: rows.keys[0].id, status: SessionStatus.Active }),
    ])
    expect(rows.switches).toBe(0)
    expect(rows.audits).toEqual([{ identifier: SIGN_IN_LINK_METHOD }])
    expect(rows.keptEvents).toBe(1)
    const me = await winner.browser.call(`GET`, `/auth/me`)
    expect(me).toMatchObject({ status: 200, body: { id: fixture.userId, guestSince: null } })
    expect((await fixture.guestBrowser.call(`GET`, `/auth/me`)).status).toBe(401)
  })
})

for (
  const [label, passwordEmail, codeEmail] of [
    [`different emails`, `pw@example.com`, `code@example.com`],
    [`the same email`, `same@example.com`, `same@example.com`],
  ] as const
) {
  Deno.test(`concurrent password and email code conversions (${label}) keep only the winning key and session`, async () => {
    await withConversionFixture(async (fixture) => {
      const pw = await fixture.preparePassword(passwordEmail)
      const code = await fixture.prepareCode(codeEmail)
      const [pwAnswer, codeAnswer] = await withUserLocked(fixture.sql, fixture.userId, [
        () => pw.browser.call(`POST`, `/auth/password/sign-up/verify`, { code: pw.code }),
        () => code.browser.call(`POST`, `/auth/code/verify`, { code: code.code }),
      ])
      const pwWon = pwAnswer.status === 200
      const winner = pwWon
        ? { answer: pwAnswer, browser: pw.browser, method: PASSWORD_METHOD, email: passwordEmail }
        : {
          answer: codeAnswer,
          browser: code.browser,
          method: SIGN_IN_LINK_METHOD,
          email: codeEmail,
        }
      const loser = pwWon ? codeAnswer : pwAnswer
      expect([winner.answer.status, loser.status]).toEqual([200, 410])
      expect(winner.answer.body.guestTaken).toBeUndefined()
      if (!pwWon) expect(clearsSignUpCookie(loser)).toBe(true)
      const rows = await conversionRows(fixture.sql, fixture.userId)
      expect(rows.keys).toHaveLength(1)
      expect(rows.keys[0]).toMatchObject({ method: winner.method, email: winner.email })
      expect(rows.keys[0].method).not.toBe(GUEST_METHOD)
      expect(rows.sessions).toEqual([
        expect.objectContaining({ keyId: rows.keys[0].id, status: SessionStatus.Active }),
      ])
      expect(rows.signUpRequests).toBe(0)
      expect(rows.switches).toBe(0)
      expect(rows.audits).toEqual([{ identifier: winner.method }])
      expect(rows.keptEvents).toBe(1)
      const me = await winner.browser.call(`GET`, `/auth/me`)
      expect(me).toMatchObject({ status: 200, body: { id: fixture.userId, guestSince: null } })
      expect((await fixture.guestBrowser.call(`GET`, `/auth/me`)).status).toBe(401)
    })
  })
}

Deno.test(`an email code conversion waiting behind a password conversion for the same email refuses without a switch`, async () => {
  await withConversionFixture(async (fixture) => {
    const email = `same@example.com`
    const { browser, code } = await fixture.prepareCode(email)
    const secret = await createPasswordHasher({ pepper: PEPPER }).hash(PASSWORD)
    let winningKeyId = 0
    const [answer] = await withUserLocked(
      fixture.sql,
      fixture.userId,
      [() => browser.call(`POST`, `/auth/code/verify`, { code })],
      async (tx) => {
        await tx`UPDATE users SET guest_since = NULL WHERE id = ${fixture.userId}`
        await tx`DELETE FROM auth_sessions WHERE user_id = ${fixture.userId}`
        await tx`DELETE FROM auth_keys WHERE user_id = ${fixture.userId}`
        await tx`INSERT INTO auth_email_owners (email, user_id) VALUES (${email}, ${fixture.userId})`
        const [key] = await tx<{ id: number }[]>`
          INSERT INTO auth_keys (user_id, method, subject, email, secret, proven_at)
          VALUES (${fixture.userId}, ${PASSWORD_METHOD}, ${email}, ${email}, ${secret}, now())
          RETURNING id
        `
        winningKeyId = key.id
        await tx`INSERT INTO guest_events (id, kind) VALUES (${uuidV7()}, ${GuestEventKind.Kept})`
      },
    )
    expect(answer.status).toBe(410)
    expect(answer.body.guestTaken).toBeUndefined()
    const rows = await conversionRows(fixture.sql, fixture.userId)
    expect(rows.keys).toEqual([{ id: winningKeyId, method: PASSWORD_METHOD, email }])
    expect(rows.sessions).toEqual([])
    expect(rows.switches).toBe(0)
    expect(rows.audits).toEqual([])
    expect(rows.keptEvents).toBe(1)
  })
})
