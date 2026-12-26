/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { ADMIN_COHORT_COUNT, ADMIN_FILE_AUDIT_KINDS } from "@domain/identity"
import { OPERATOR_DETAIL } from "@domain/groups"
import { BillingStatus } from "@domain/billing"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { groupStats } from "@server/auth/admin-group-stats.ts"
import { readAdminStats } from "@server/auth/admin-stats.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * The dashboard's group numbers against a real Postgres with every migration applied: which
 * groups count as active, which as active together, and the weekly sign-up cohorts.
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (recipe in docs/handoff.md). It fails when
 * they are missing rather than skipping.
 */

const DAY = 24 * 60 * 60 * 1000
const WEEK = 7 * DAY
const HOUR = 60 * 60 * 1000
/** A Wednesday, so every week below is fixed. */
const NOW = new Date(`2026-07-15T12:00:00.000Z`)
/** The Monday of `NOW`'s week. */
const MONDAY = new Date(`2026-07-13T00:00:00.000Z`)
const ago = (ms: number) => new Date(NOW.getTime() - ms)
/** The Monday of the cohort `index` (0 the oldest, 11 the current week). */
const cohortStart = (index: number) =>
  new Date(MONDAY.getTime() - (ADMIN_COHORT_COUNT - 1 - index) * WEEK)
const at = (start: Date, ms: number) => new Date(start.getTime() + ms)

async function withSchema(body: (sql: postgres.Sql) => Promise<void>): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const schema = `admin_group_stats_test_${uuidV7().replaceAll(`-`, ``)}`
  const sql = postgres({
    ...settings,
    max: 4,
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

/** A new person; a guest account when `guest` is set. */
async function person(sql: postgres.Sql, guest = false): Promise<number> {
  const [row] = await sql<{ id: number }[]>`
    WITH auth_user AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id)
    INSERT INTO users (id, guest_since) SELECT id, ${guest ? NOW : null} FROM auth_user
    RETURNING id
  `
  return row.id
}

/** A group `owner` created at `createdAt`, deleted at `deletedAt` when given. */
async function group(
  sql: postgres.Sql,
  owner: number,
  createdAt: Date,
  { name = `Team`, deletedAt = null }: { name?: string; deletedAt?: Date | null } = {},
): Promise<string> {
  const id = uuidV7()
  await sql`INSERT INTO groups (id, name, owner_user_id, created_at, deleted_at)
    VALUES (${id}, ${name}, ${owner}, ${createdAt}, ${deletedAt})`
  return id
}

/** An audit row in `groupId` by `actor` at `when`. */
async function act(
  sql: postgres.Sql,
  groupId: string,
  actor: number | null,
  when: Date,
  { kind = `note.created`, details = {} }: { kind?: string; details?: Record<string, number> } = {},
): Promise<void> {
  await sql`INSERT INTO audit_events (event_kind, actor_user_id, group_id, created_at, details)
    VALUES (${kind}, ${actor}, ${groupId}, ${when}, ${sql.json(details)})`
}

/** The subscription of `groupId` in `status`, as the webhook would have left it. */
async function subscribe(
  sql: postgres.Sql,
  groupId: string,
  status: BillingStatus,
  { everActive = false, activeSince = null, canceledAt = null }: {
    everActive?: boolean
    activeSince?: Date | null
    canceledAt?: Date | null
  } = {},
): Promise<void> {
  await sql`INSERT INTO subscriptions (group_id, provider_subscription_id, plan_id, status,
      provider_event_at, provider_event_rank, past_due_since, ever_active, active_since, canceled_at)
    VALUES (${groupId}, ${`sub_${groupId}`}, 'pro', ${status}, ${ago(DAY)}, 2,
      ${status === BillingStatus.PastDue ? ago(DAY) : null}, ${everActive}, ${activeSince},
      ${canceledAt})`
}

/** Leaves no group and no audit row, so each step counts only its own. */
async function reset(sql: postgres.Sql): Promise<void> {
  await sql`DELETE FROM audit_events`
  await sql`DELETE FROM groups`
}

/** The cohort entry for the week that starts at `start`. */
async function cohort(sql: postgres.Sql, start: Date) {
  const stats = await groupStats(sql, NOW)
  return stats.cohorts.find((entry) => entry.weekOf === start.toISOString().slice(0, 10))!
}

Deno.test(`the dashboard's group numbers`, async (t) => {
  await withSchema(async (sql) => {
    const ada = await person(sql)
    const grace = await person(sql)
    const old = cohortStart(0)

    await t.step(`one person's act makes a group active but not active together`, async () => {
      await reset(sql)
      await act(sql, await group(sql, ada, old), ada, ago(2 * DAY))
      const stats = await groupStats(sql, NOW)
      expect(stats.active).toEqual({ current: 1, previous: 0 })
      expect(stats.activeTogether).toEqual({ current: 0, previous: 0 })
    })

    await t.step(`two people's acts in one group make it active together`, async () => {
      await reset(sql)
      const id = await group(sql, ada, old)
      await act(sql, id, ada, ago(1 * DAY))
      await act(sql, id, grace, ago(3 * DAY))
      const stats = await groupStats(sql, NOW)
      expect(stats.active.current).toBe(1)
      expect(stats.activeTogether.current).toBe(1)
    })

    await t.step(`one person acting twice is not active together`, async () => {
      await reset(sql)
      const id = await group(sql, ada, old)
      await act(sql, id, ada, ago(1 * DAY))
      await act(sql, id, ada, ago(2 * DAY))
      const stats = await groupStats(sql, NOW)
      expect(stats.active.current).toBe(1)
      expect(stats.activeTogether.current).toBe(0)
    })

    await t.step(`acts 8 to 13 days ago count in the week before only`, async () => {
      await reset(sql)
      const id = await group(sql, ada, old)
      await act(sql, id, ada, ago(8 * DAY))
      await act(sql, id, grace, ago(13 * DAY))
      const stats = await groupStats(sql, NOW)
      expect(stats.active).toEqual({ current: 0, previous: 1 })
      expect(stats.activeTogether).toEqual({ current: 0, previous: 1 })
    })

    await t.step(`an operator's act from the admin area does not make a group active`, async () => {
      await reset(sql)
      await act(sql, await group(sql, ada, old), grace, ago(DAY), {
        details: { [OPERATOR_DETAIL]: grace },
      })
      expect((await groupStats(sql, NOW)).active.current).toBe(0)
    })

    await t.step(`an operator's read of a file does not make a group active`, async () => {
      await reset(sql)
      await act(sql, await group(sql, ada, old), grace, ago(DAY), {
        kind: ADMIN_FILE_AUDIT_KINDS[0],
      })
      expect((await groupStats(sql, NOW)).active.current).toBe(0)
    })

    await t.step(`an act with no actor does not make a group active`, async () => {
      await reset(sql)
      const start = cohortStart(2)
      const id = await group(sql, ada, at(start, HOUR))
      await act(sql, id, null, at(start, WEEK + HOUR))
      await act(sql, await group(sql, ada, old), null, ago(DAY))
      expect((await groupStats(sql, NOW)).active.current).toBe(0)
      expect((await cohort(sql, start)).active[0]).toBe(0)
    })

    await t.step(`a guest's group counts nowhere`, async () => {
      await reset(sql)
      const guest = await person(sql, true)
      const start = cohortStart(2)
      const id = await group(sql, guest, at(start, HOUR))
      await act(sql, id, guest, at(start, WEEK + HOUR))
      await act(sql, id, guest, ago(DAY))
      const stats = await groupStats(sql, NOW)
      expect(stats.active.current).toBe(0)
      expect(await cohort(sql, start)).toEqual({
        weekOf: `2026-05-11`,
        groups: 0,
        active: [0, 0, 0, 0],
      })
    })

    await t.step(`a deleted group still counts in its sign-up week`, async () => {
      await reset(sql)
      const start = cohortStart(5)
      await group(sql, ada, at(start, 2 * DAY), { deletedAt: at(start, 3 * DAY) })
      expect((await cohort(sql, start)).groups).toBe(1)
    })

    await t.step(`a cohort counts its groups active in weeks 1, 2, 4 and 8`, async () => {
      await reset(sql)
      const start = cohortStart(2)
      const id = await group(sql, ada, at(start, HOUR))
      await group(sql, grace, at(start, 2 * HOUR))
      await act(sql, id, ada, at(start, WEEK + HOUR))
      await act(sql, id, ada, at(start, 8 * WEEK + HOUR))
      expect(await cohort(sql, start)).toEqual({
        weekOf: `2026-05-11`,
        groups: 2,
        active: [1, 0, 0, 1],
      })
    })

    await t.step(`a week that has not ended has no number yet`, async () => {
      await reset(sql)
      const start = cohortStart(9)
      const id = await group(sql, ada, at(start, HOUR))
      await act(sql, id, ada, at(start, WEEK + HOUR))
      await act(sql, id, ada, ago(HOUR))
      expect((await cohort(sql, start)).active).toEqual([1, null, null, null])
    })

    await t.step(`the current week's cohort has no numbers yet`, async () => {
      await reset(sql)
      const id = await group(sql, ada, at(MONDAY, HOUR))
      await act(sql, id, ada, ago(HOUR))
      expect(await cohort(sql, MONDAY)).toEqual({
        weekOf: `2026-07-13`,
        groups: 1,
        active: [null, null, null, null],
      })
    })

    await t.step(`a week with no groups is still listed`, async () => {
      await reset(sql)
      expect(await cohort(sql, old)).toEqual({
        weekOf: `2026-04-27`,
        groups: 0,
        active: [0, 0, 0, 0],
      })
    })

    await t.step(
      `the answer lists 12 consecutive weeks up to now's, with counts only`,
      async () => {
        await reset(sql)
        const id = await group(sql, ada, at(cohortStart(4), HOUR), { name: `Secret garden` })
        await act(sql, id, ada, ago(DAY))
        const stats = await readAdminStats(sql, NOW)
        const weeks = stats.groupActivity!.cohorts.map((entry) => entry.weekOf)
        expect(weeks).toEqual(
          Array.from({ length: 12 }, (_, i) => cohortStart(i).toISOString().slice(0, 10)),
        )
        expect(weeks.at(-1)).toBe(`2026-07-13`)
        const answer = JSON.stringify(stats.groupActivity)
        for (const text of [`Secret garden`, id]) expect(answer).not.toContain(text)
      },
    )

    await t.step(`an act at the very start of a week belongs to that week`, async () => {
      await reset(sql)
      const start = cohortStart(2)
      await act(sql, await group(sql, ada, at(start, HOUR)), ada, at(start, WEEK))
      await act(sql, await group(sql, grace, at(start, HOUR)), grace, at(start, 2 * WEEK))
      expect((await cohort(sql, start)).active).toEqual([1, 1, 0, 0])
    })

    await t.step(
      `a group pays while a subscription that has paid is active or past due`,
      async () => {
        await reset(sql)
        const paid = { everActive: true, activeSince: ago(30 * DAY) }
        await subscribe(sql, await group(sql, ada, old), BillingStatus.Active, paid)
        await subscribe(sql, await group(sql, ada, old), BillingStatus.PastDue, paid)
        await subscribe(sql, await group(sql, ada, old), BillingStatus.Trialing)
        await subscribe(sql, await group(sql, ada, old), BillingStatus.PastDue)
        expect((await groupStats(sql, NOW)).paying).toBe(2)
      },
    )

    await t.step(`a gifted plan without a subscription does not pay`, async () => {
      await reset(sql)
      await sql`INSERT INTO billing_gifts (id, group_id, plan_id, reason, given_by, given_at)
        VALUES (${uuidV7()}, ${await group(sql, ada, old)}, 'pro', 'Thanks', ${ada}, ${ago(DAY)})`
      const stats = await groupStats(sql, NOW)
      expect(stats.paying).toBe(0)
      expect(stats.newPaying).toEqual({ current: 0, previous: 0 })
    })

    await t.step(`a guest's paying group counts nowhere in the paying numbers`, async () => {
      await reset(sql)
      const guest = await person(sql, true)
      await subscribe(sql, await group(sql, guest, old), BillingStatus.Active, {
        everActive: true,
        activeSince: ago(DAY),
      })
      await subscribe(sql, await group(sql, guest, old), BillingStatus.Canceled, {
        everActive: true,
        activeSince: ago(20 * DAY),
        canceledAt: ago(DAY),
      })
      const stats = await groupStats(sql, NOW)
      expect(stats.paying).toBe(0)
      expect(stats.newPaying).toEqual({ current: 0, previous: 0 })
      expect(stats.cancelled).toEqual({ current: 0, previous: 0 })
    })

    await t.step(`a group is new paying in the week it began, whatever it is now`, async () => {
      await reset(sql)
      await subscribe(sql, await group(sql, ada, old), BillingStatus.Active, {
        everActive: true,
        activeSince: ago(2 * DAY),
      })
      await subscribe(sql, await group(sql, ada, old), BillingStatus.Canceled, {
        everActive: true,
        activeSince: ago(9 * DAY),
        canceledAt: ago(DAY),
      })
      await subscribe(sql, await group(sql, ada, old), BillingStatus.Active, {
        everActive: true,
        activeSince: ago(20 * DAY),
      })
      expect((await groupStats(sql, NOW)).newPaying).toEqual({ current: 1, previous: 1 })
    })

    await t.step(`a paid subscription counts as cancelled in its week; a trial never`, async () => {
      await reset(sql)
      const cancel = async (everActive: boolean, canceledAt: Date) =>
        await subscribe(sql, await group(sql, ada, old), BillingStatus.Canceled, {
          everActive,
          activeSince: everActive ? ago(30 * DAY) : null,
          canceledAt,
        })
      await cancel(true, ago(DAY))
      await cancel(true, ago(10 * DAY))
      await cancel(false, ago(2 * DAY))
      await cancel(false, ago(9 * DAY))
      const stats = await groupStats(sql, NOW)
      expect(stats.cancelled).toEqual({ current: 1, previous: 1 })
      expect(stats.paying).toBe(0)
    })
  })
})
