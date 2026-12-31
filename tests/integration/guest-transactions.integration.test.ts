/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { Hono } from "hono"
import type postgres from "postgres"
import { SessionStatus } from "@spy4x/server/sign-in"
import { GUEST_SESSION_DAYS, GuestReminderKind } from "@domain/identity"
import type { APIContext } from "../../apps/api/_types.ts"
import { AppDbBase } from "../../apps/api/services/db-base.ts"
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
    const deadline = Date.now() + 10_000
    while (true) {
      const [{ waiting }] = await sql<{ waiting: number }[]>`
        SELECT count(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'
          AND application_name = current_setting('application_name')
      `
      if (waiting === 2) break
      if (Date.now() > deadline) throw new Error(`${waiting} of 2 calls waited on the lock`)
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
  })
  return await racing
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
