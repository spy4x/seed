/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { BillingEventType } from "@spy4x/billing"
import { AuthAuditEventType } from "@domain/identity"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { periodsEnding } from "@server/signals/bundle.ts"
import { readAdminStats } from "@server/auth/admin-stats.ts"
import { cleanUpGuests, keepGuest } from "@server/auth/guests.ts"
import {
  linkStrategyIssue,
  readStrategyReports,
  saveStrategyReports,
} from "@server/signals/strategy.ts"
import { readProductSignals } from "@server/signals/product.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * The self-improving loop's product collector (docs/self-improving.md) against a real Postgres
 * with every migration applied: each count for the period and the one before, the main table by
 * name only when it exists with `created_at`, a missing table left out, and that it reads in a
 * read-only transaction.
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`). It fails when
 * they are missing rather than skipping.
 */

const NOW = new Date(`2026-12-02T00:00:00.000Z`)
const { period, previous } = periodsEnding(NOW, 1)
const IN_PERIOD = `2026-12-01T12:00:00.000Z`
const BEFORE = `2026-11-30T12:00:00.000Z`
const LONG_AGO = `2026-10-01T12:00:00.000Z`

async function withSchema(body: (sql: postgres.Sql) => Promise<void>): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const schema = `signals_test_${uuidV7().replaceAll(`-`, ``)}`
  const sql = postgres({
    ...settings,
    max: 2,
    transform: postgres.camel,
    database: schema,
    onnotice: () => {},
  })
  try {
    await createTestDatabase(admin, schema)
    // The migration runner's own table, which the test database lacks.
    await sql`CREATE TABLE migrations (name text, created_at timestamp)`
    await body(sql)
  } finally {
    await sql.end({ timeout: 5 })
    await dropTestDatabase(admin, schema)
    await admin.end({ timeout: 5 })
  }
}

Deno.test(`archives only completed UTC periods, preserving gaps, links and counts on retry`, async () => {
  await withSchema(async (sql) => {
    await person(sql, BEFORE, [IN_PERIOD])
    const [{ id }] = await sql`SELECT id FROM users`
    const registered = (at: string) =>
      sql`
      INSERT INTO auth_audits(user_id,event_type,created_at)
      VALUES (${id},${AuthAuditEventType.SIGNED_UP},${at})
    `
    await registered("2026-11-29T23:59:59Z")
    await registered("2026-11-30T00:00:00Z")
    await registered("2026-12-01T00:00:00Z")
    await billingEvent(sql, BillingEventType.SubscriptionCreated, BEFORE)
    await billingEvent(sql, BillingEventType.SubscriptionCanceled, BEFORE)
    await billingEvent(sql, BillingEventType.PaymentSucceeded, BEFORE)
    await saveStrategyReports(sql, new Date("2026-12-01T05:00:00Z"), true)
    expect(await linkStrategyIssue(sql, "daily", "2026-11-30", 42)).toBe(true)
    expect(await linkStrategyIssue(sql, "daily", "2026-11-30", 42)).toBe(true)
    expect(await linkStrategyIssue(sql, "daily", "2026-12-01", 42)).toBe(false)
    await registered(BEFORE)
    await saveStrategyReports(sql, new Date("2026-12-01T23:00:00Z"), true)
    await saveStrategyReports(sql, new Date("2026-12-03T00:00:00Z"), true)
    const reports = await readStrategyReports(sql)
    expect(reports.map((r) => [r.cadence, r.start, r.end, r.signUps, r.started, r.ended, r.issues]))
      .toEqual([
        ["daily", "2026-12-02", "2026-12-02", 0, 0, 0, []],
        ["daily", "2026-11-30", "2026-11-30", 1, 1, 1, [42]],
        ["weekly", "2026-11-23", "2026-11-29", 1, 0, 0, []],
      ])
    expect(reports[0].previous).toBeNull()
    await saveStrategyReports(sql, new Date("2026-12-04T00:00:00Z"), true)
    expect((await readStrategyReports(sql))[0].previous?.signUps).toBe(0)
    const signals = await readProductSignals(sql, period, previous, null, () => {})
    expect(signals.strategy?.map((r) => r.start)).toEqual(["2026-12-03", "2026-11-23"])
  })
})

Deno.test(`counts direct registrations and kept guests once, excluding guest starts`, async () => {
  await withSchema(async (sql) => {
    for (let i = 0; i < 3; i++) await person(sql, BEFORE, [], true)
    const [direct, kept, guest] = await sql`SELECT id FROM users ORDER BY id`
    await sql`
      INSERT INTO auth_audits (user_id, event_type, created_at) VALUES
        (${direct.id}, ${AuthAuditEventType.SIGNED_UP}, ${IN_PERIOD}),
        (${kept.id}, ${AuthAuditEventType.GUEST_STARTED}, ${BEFORE}),
        (${kept.id}, ${AuthAuditEventType.GUEST_KEPT}, ${IN_PERIOD}),
        (${kept.id}, ${AuthAuditEventType.GUEST_KEPT}, ${IN_PERIOD}),
        (${guest.id}, ${AuthAuditEventType.GUEST_STARTED}, ${IN_PERIOD})
    `
    await saveStrategyReports(sql, new Date("2026-12-01T00:00:00Z"), true)
    await saveStrategyReports(sql, NOW, true)
    const [report] = await readStrategyReports(sql)
    expect(report.previous?.signUps).toBe(0)
    expect(report.signUps).toBe(2)
  })
})

Deno.test(`suggests one supported action and treats disabled billing as unavailable`, async () => {
  await withSchema(async (sql) => {
    await person(sql, BEFORE)
    const [{ id }] = await sql`SELECT id FROM users`
    for (const day of [1, 2, 3, 4]) {
      const date = `2026-12-0${day}`
      if (day < 4) {
        await sql`INSERT INTO auth_audits(user_id,event_type,created_at)
        VALUES (${id},${AuthAuditEventType.SIGNED_UP},${date})`
      }
      if (day === 4) await billingEvent(sql, BillingEventType.SubscriptionCanceled, date)
      await saveStrategyReports(sql, new Date(`2026-12-0${day + 1}T00:00:00Z`), day !== 1)
    }
    const rows = await readStrategyReports(sql)
    expect(rows.filter((r) => r.cadence === "daily").map((r) => [r.started, r.ended, r.action]))
      .toEqual([
        [0, 1, "lost"],
        [0, 0, "stalled"],
        [0, 0, "none"],
        [null, null, "none"],
      ])
    for (const issue of [1, 2, 3, 3]) {
      expect(await linkStrategyIssue(sql, "daily", "2026-12-03", issue)).toBe(true)
    }
    expect(await linkStrategyIssue(sql, "daily", "2026-12-03", 4)).toBe(false)
  })
})

/** Start a guest or register directly, with a sign-in at each of `signIns`. */
async function person(sql: postgres.Sql, at: string, signIns: string[] = [], guest = false) {
  const [{ id }] = await sql<{ id: number }[]>`
    INSERT INTO auth_users (created_at) VALUES (${at}) RETURNING id
  `
  await sql`INSERT INTO users (id, created_at, guest_since)
    VALUES (${id}, ${at}, ${guest ? at : null})`
  const event = guest ? AuthAuditEventType.GUEST_STARTED : AuthAuditEventType.SIGNED_UP
  await sql`INSERT INTO auth_audits (user_id, event_type, created_at) VALUES (${id}, ${event}, ${at})`
  for (const signedIn of signIns) {
    await sql`
      INSERT INTO auth_audits (user_id, event_type, created_at)
      VALUES (${id}, ${AuthAuditEventType.SIGNED_IN}, ${signedIn})
    `
  }
  return id
}

Deno.test(`guest cleanup leaves both weeks' completed sign-ups unchanged`, async () => {
  await withSchema(async (sql) => {
    const weeks = periodsEnding(NOW, 7)
    const counts = async () => {
      const signals = await readProductSignals(sql, weeks.period, weeks.previous, null, () => {})
      const dashboard = await readAdminStats(sql, NOW)
      return {
        weekly: signals.signUps,
        dashboard: dashboard.newThisWeek,
        days: dashboard.signUpsPerDay.filter((row) => row.count),
      }
    }
    const lastWeek = `2026-11-22T12:00:00.000Z`
    await person(sql, lastWeek, [], true)
    const kept = await person(sql, lastWeek, [], true)
    const started = await counts()
    await person(sql, lastWeek)
    const direct = await counts()
    expect(await keepGuest(sql, kept)).toBe(true)
    expect(await counts()).toEqual(direct)
    await sql`INSERT INTO auth_audits (user_id, event_type, created_at)
      VALUES (${kept}, ${AuthAuditEventType.GUEST_KEPT}, ${IN_PERIOD}),
        (${kept}, ${AuthAuditEventType.SIGNED_IN}, ${IN_PERIOD})`
    expect(await keepGuest(sql, kept)).toBe(false)
    const before = await counts()
    expect(await cleanUpGuests(sql, NOW)).toBe(1)
    expect(await counts()).toEqual(before)
    expect(started).toEqual({
      weekly: { current: 0, previous: 0 },
      dashboard: { current: 0, previous: 0 },
      days: [],
    })
    expect(direct).toEqual({
      weekly: { current: 0, previous: 1 },
      dashboard: { current: 0, previous: 1 },
      days: [{ day: `2026-11-22`, count: 1 }],
    })
    expect(before).toEqual({
      weekly: { current: 1, previous: 1 },
      dashboard: { current: 1, previous: 1 },
      days: [{ day: `2026-11-22`, count: 1 }, { day: `2026-12-01`, count: 1 }],
    })
  })
})

async function billingEvent(sql: postgres.Sql, type: BillingEventType, at: string) {
  await sql`
    INSERT INTO billing_events (id, event_type, received_at) VALUES (${uuidV7()}, ${type}, ${at})
  `
}

/** A background job closed at `at`: failed with `error`, or done without one. */
async function job(sql: postgres.Sql, at: string, error: string | null, cancelled = false) {
  await sql`
    INSERT INTO outbox_events (id, event_kind, aggregate_type, aggregate_id, aggregate_version,
      attempt_count, processed_at, last_error_code, cancelled_at)
    VALUES (${uuidV7()}, ${`test.job`}, ${`job`}, ${uuidV7()}, 1, 20, ${at}, ${error},
      ${cancelled ? at : null})
  `
}

Deno.test(`counts sign-ups, sign-ins, subscriptions, payments and failed jobs for the period and the one before`, async () => {
  await withSchema(async (sql) => {
    await person(sql, IN_PERIOD, [IN_PERIOD, IN_PERIOD, BEFORE])
    await person(sql, IN_PERIOD)
    await person(sql, BEFORE, [BEFORE])
    await person(sql, LONG_AGO, [LONG_AGO])
    await billingEvent(sql, BillingEventType.SubscriptionCreated, IN_PERIOD)
    await billingEvent(sql, BillingEventType.SubscriptionCreated, BEFORE)
    await billingEvent(sql, BillingEventType.SubscriptionCanceled, IN_PERIOD)
    await billingEvent(sql, BillingEventType.PaymentSucceeded, IN_PERIOD)
    await billingEvent(sql, BillingEventType.PaymentSucceeded, IN_PERIOD)
    await billingEvent(sql, BillingEventType.PaymentFailed, BEFORE)
    await billingEvent(sql, BillingEventType.SubscriptionUpdated, IN_PERIOD)
    await job(sql, IN_PERIOD, `TypeError`)
    await job(sql, IN_PERIOD, null)
    await job(sql, IN_PERIOD, `TypeError`, true)
    await job(sql, BEFORE, `RangeError`)
    const failed: string[] = []
    const { billing, ...signals } = await readProductSignals(
      sql,
      period,
      previous,
      null,
      (reason) => failed.push(reason),
    )
    expect(failed).toEqual([])
    expect(billing?.recurringNow).toEqual({ monthly: [], annualized: [], unpriced: 0 })
    expect(signals).toEqual({
      signUps: { current: 2, previous: 1 },
      signIns: { current: 2, previous: 2 },
      subscriptionsCreated: { current: 1, previous: 1 },
      subscriptionsCanceled: { current: 1, previous: 0 },
      paymentsSucceeded: { current: 2, previous: 0 },
      paymentsFailed: { current: 0, previous: 1 },
      failedJobs: { current: 1, previous: 1 },
    })
  })
})

Deno.test(`counts the new rows of a table in another schema by schema.table, and refuses a bad one`, async () => {
  await withSchema(async (sql) => {
    await sql`CREATE SCHEMA app`
    await sql`CREATE TABLE app.orders (created_at timestamptz NOT NULL)`
    await sql`INSERT INTO app.orders VALUES (${IN_PERIOD}), (${LONG_AGO})`
    const failed: string[] = []
    const fail = (reason: string) => failed.push(reason)
    const signals = await readProductSignals(sql, period, previous, `app.orders`, fail)
    expect(signals.mainTable).toEqual({ name: `app.orders`, created: { current: 1, previous: 0 } })
    const refused = [
      `app.no_such`,
      `public.orders`,
      `a.b.c`,
      `.orders`,
      `app.`,
      `users; DROP TABLE users`,
    ]
    for (const name of refused) {
      const other = await readProductSignals(sql, period, previous, name, fail)
      expect(other.mainTable, name).toBeUndefined()
    }
    expect(failed).toEqual(
      Array(refused.length).fill(`SIGNALS_MAIN_TABLE names no table with a created_at column`),
    )
  })
})

Deno.test(`counts the main table's new rows by its name, and refuses a name with no created_at table`, async () => {
  await withSchema(async (sql) => {
    await person(sql, IN_PERIOD)
    const failed: string[] = []
    const fail = (reason: string) => failed.push(reason)
    const signals = await readProductSignals(sql, period, previous, `users`, fail)
    expect(signals.mainTable).toEqual({ name: `users`, created: { current: 1, previous: 0 } })
    for (const name of [`no_such_table`, `users; DROP TABLE users`, `billing_events`]) {
      const other = await readProductSignals(sql, period, previous, name, fail)
      expect(other.mainTable, name).toBeUndefined()
      expect(other.signUps, name).toEqual({ current: 1, previous: 0 })
    }
    expect(failed).toEqual(
      Array(3).fill(`SIGNALS_MAIN_TABLE names no table with a created_at column`),
    )
    const [{ count }] = await sql<{ count: string }[]>`SELECT count(*) FROM users`
    expect(Number(count)).toBe(1)
  })
})

Deno.test(`leaves out a count whose table this database does not have`, async () => {
  await withSchema(async (sql) => {
    await sql`ALTER TABLE billing_events RENAME TO hidden_billing_events`
    const signals = await readProductSignals(sql, period, previous, null, () => {})
    expect(Object.keys(signals).sort()).toEqual([
      `billing`,
      `failedJobs`,
      `signIns`,
      `signUps`,
    ])
    await sql`ALTER TABLE auth_audits RENAME TO hidden_auth_audits`
    const withoutAudits = await readProductSignals(sql, period, previous, null, () => {})
    expect(Object.keys(withoutAudits)).toEqual([`failedJobs`, `billing`])
  })
})

Deno.test(`says which table the billing measures cannot read, and keeps the other counts`, async () => {
  await withSchema(async (sql) => {
    await sql`ALTER TABLE billing_invoices RENAME TO hidden_billing_invoices`
    const failed: string[] = []
    const signals = await readProductSignals(sql, period, previous, null, (r) => failed.push(r))
    expect(failed).toEqual([`billing measures need SELECT on billing_invoices`])
    expect(signals.billing).toBeUndefined()
    await sql`ALTER TABLE billing_refunds RENAME TO hidden_billing_refunds`
    await readProductSignals(sql, period, previous, null, (reason) => failed.push(reason))
    expect(failed[1]).toBe(`billing measures need SELECT on billing_invoices and 1 more`)
    expect(signals.paymentsSucceeded).toEqual({ current: 0, previous: 0 })
  })
})

Deno.test(`reads in a read-only transaction`, async () => {
  await withSchema(async (sql) => {
    const [{ main }] = await sql<{ main: string }[]>`SELECT 'users' AS main`
    let readOnly = ``
    const spy = new Proxy(sql, {
      get(target, key, receiver) {
        if (key !== `begin`) return Reflect.get(target, key, receiver)
        return (mode: string, body: (tx: postgres.TransactionSql) => Promise<unknown>) =>
          target.begin(mode, async (tx) => {
            const [row] = await tx<{ transactionReadOnly: string }[]>`SHOW transaction_read_only`
            readOnly = row.transactionReadOnly
            return await body(tx)
          })
      },
    })
    await readProductSignals(spy, period, previous, main, () => {})
    expect(readOnly).toBe(`on`)
  })
})
