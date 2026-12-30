/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { ADMIN_COHORT_COUNT, ADMIN_FILE_AUDIT_KINDS } from "@domain/identity"
import { GroupRole, OPERATOR_DETAIL } from "@domain/groups"
import { BillingStatus } from "@domain/billing"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { groupStats } from "@server/auth/admin-group-stats.ts"
import { readAdminStats } from "@server/auth/admin-stats.ts"
import { hardDeleteAccount, HardDeleteOutcome } from "@server/auth/account-deletion.ts"
import { deleteGuest } from "@server/auth/guests.ts"
import { createGroup } from "@server/groups/group-lifecycle.ts"
import { purgeDeletedGroups } from "@server/groups/purge-deleted-groups.ts"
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

    await t.step(`only groups that have paid count as paying, new or cancelled`, async () => {
      await reset(sql)
      await sql`DELETE FROM billing_invoices`
      const paidIn = async (id: string, amount: number, when: Date) => {
        const event = uuidV7()
        await sql`INSERT INTO billing_events (id, event_type) VALUES (${event}, 4)`
        await sql`INSERT INTO billing_invoices (invoice_id, event_id, occurred_at, subscription_id,
            amount, currency, decimals)
          VALUES (${event}, ${event}, ${when}, ${`sub_${id}`}, ${amount}, 'EUR', 2)`
      }
      const seed = async (
        status: BillingStatus,
        amount: number,
        dates: { activeSince: Date; canceledAt?: Date },
      ) => {
        const id = await group(sql, ada, old)
        await subscribe(sql, id, status, { everActive: true, ...dates })
        await paidIn(id, amount, dates.activeSince)
        // A renewal's receipt never counts its group twice.
        await paidIn(id, amount, at(dates.activeSince, 12 * HOUR))
      }
      const recent = { activeSince: ago(2 * DAY) }
      const before = { activeSince: ago(9 * DAY) }
      // Never charged: a trial whose first charge failed, and a full discount.
      await seed(BillingStatus.PastDue, 0, recent)
      await seed(BillingStatus.Active, 0, recent)
      await seed(BillingStatus.Active, 0, before)
      await seed(BillingStatus.Canceled, 0, { ...before, canceledAt: ago(DAY) })
      await seed(BillingStatus.Canceled, 0, { ...before, canceledAt: ago(8 * DAY) })
      expect(await groupStats(sql, NOW)).toMatchObject({
        paying: 0,
        newPaying: { current: 0, previous: 0 },
        cancelled: { current: 0, previous: 0 },
      })
      // Charged: one in arrears, one discounted, and two cancelled.
      await seed(BillingStatus.PastDue, 900, recent)
      await seed(BillingStatus.Active, 450, before)
      await seed(BillingStatus.Canceled, 900, { ...before, canceledAt: ago(DAY) })
      await seed(BillingStatus.Canceled, 900, { ...before, canceledAt: ago(8 * DAY) })
      expect(await groupStats(sql, NOW)).toMatchObject({
        paying: 2,
        newPaying: { current: 1, previous: 3 },
        cancelled: { current: 1, previous: 1 },
      })
    })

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

/** The cohort most tests below use; every one of its weeks 1, 2, 4 and 8 has ended by `NOW`. */
const JOINED = cohortStart(2)

/** A group of `owner` past its restore window, active in the week after its sign-up week. */
async function binned(sql: postgres.Sql, owner: number, createdAt: Date): Promise<string> {
  const id = await group(sql, owner, createdAt, { deletedAt: ago(DAY) })
  await act(sql, id, owner, at(createdAt, WEEK))
  return id
}

/** Deletes the account of `userId` for good, as the job does once its wait is over. */
async function deleteAccount(sql: postgres.Sql, userId: number): Promise<HardDeleteOutcome> {
  const id = uuidV7()
  await sql`UPDATE users SET deleted_at = now() WHERE id = ${userId}`
  await sql`INSERT INTO account_deletions (id, user_id, delete_after)
    VALUES (${id}, ${userId}, now() - interval '1 second')`
  return await hardDeleteAccount(sql, id)
}

/** The groups and the active counts of the cohort that starts at `start`. */
async function counts(sql: postgres.Sql, start: Date) {
  const { groups, active } = await cohort(sql, start)
  return { groups, active }
}

Deno.test(`a deleted member keeps week one active through owner deletion`, async () => {
  await withSchema(async (sql) => {
    const owner = await person(sql)
    const member = await person(sql)
    const id = await group(sql, owner, JOINED)
    await sql`INSERT INTO group_members (group_id, user_id, role)
      VALUES (${id}, ${member}, ${GroupRole.ADMIN})`
    await act(sql, id, member, at(JOINED, WEEK))
    await act(sql, id, member, at(JOINED, 2 * WEEK - 1))
    const expected = { groups: 1, active: [1, 0, 0, 0] }
    expect(await counts(sql, JOINED)).toEqual(expected)
    expect(await deleteAccount(sql, member)).toBe(HardDeleteOutcome.Deleted)
    // Only audit events named this member. No content needs to sync.
    const [groupRow] = await sql`SELECT next_change_sequence::int FROM groups WHERE id = ${id}`
    expect(groupRow.nextChangeSequence).toBe(1)
    expect(await sql`SELECT 1 FROM audit_events WHERE actor_user_id IS NOT NULL`).toHaveLength(0)
    expect(await counts(sql, JOINED)).toEqual(expected)
    expect(await deleteAccount(sql, owner)).toBe(HardDeleteOutcome.Deleted)
    expect(await counts(sql, JOINED)).toEqual(expected)
  })
})

Deno.test(`deleted members count once each in both rolling weeks until their acts expire`, async () => {
  await withSchema(async (sql) => {
    const id = await group(sql, await person(sql), JOINED)
    const first = await person(sql)
    const second = await person(sql)
    // This other group's only act sits exactly at the excluded end.
    await act(sql, await group(sql, await person(sql), JOINED), first, NOW)
    for (const age of [WEEK, 2 * WEEK]) {
      await act(sql, id, first, ago(age))
      await act(sql, id, first, ago(age - 1))
    }
    expect(await deleteAccount(sql, first)).toBe(HardDeleteOutcome.Deleted)
    const both = { current: 1, previous: 1 }
    const alone = await groupStats(sql, NOW)
    expect(alone.active).toEqual(both)
    expect(alone.activeTogether).toEqual({ current: 0, previous: 0 })
    await act(sql, id, second, NOW)
    expect((await groupStats(sql, NOW)).activeTogether.current).toBe(0)
    await act(sql, id, second, ago(WEEK))
    expect((await groupStats(sql, NOW)).activeTogether).toEqual({ current: 1, previous: 0 })
    await act(sql, id, second, ago(2 * WEEK))
    expect((await groupStats(sql, NOW)).activeTogether).toEqual(both)
    expect(await deleteAccount(sql, second)).toBe(HardDeleteOutcome.Deleted)
    expect((await groupStats(sql, NOW)).activeTogether).toEqual(both)
    expect((await groupStats(sql, at(NOW, 2))).activeTogether).toEqual({ current: 0, previous: 1 })
    expect((await groupStats(sql, at(NOW, 2 * WEEK + 1))).active).toEqual({
      current: 0,
      previous: 0,
    })
  })
})

Deno.test(`deleted members leave no activity from guests, operators, file reads or system acts`, async () => {
  await withSchema(async (sql) => {
    const id = await group(sql, await person(sql), JOINED)
    const guestGroup = await group(sql, await person(sql, true), JOINED)
    const actor = await person(sql)
    for (const when of [at(JOINED, WEEK), ago(DAY)]) {
      await act(sql, guestGroup, actor, when)
      await act(sql, id, null, when)
      await act(sql, id, actor, when, { details: { [OPERATOR_DETAIL]: actor } })
      for (const kind of ADMIN_FILE_AUDIT_KINDS) await act(sql, id, actor, when, { kind })
    }
    expect(await deleteAccount(sql, actor)).toBe(HardDeleteOutcome.Deleted)
    expect((await groupStats(sql, NOW)).active.current).toBe(0)
    expect(await counts(sql, JOINED)).toEqual({ groups: 1, active: [0, 0, 0, 0] })
    const guest = await person(sql, true)
    await act(sql, id, guest, ago(DAY))
    expect(await sql.begin((tx) => deleteGuest(tx, guest))).toBe(true)
    expect((await groupStats(sql, NOW)).active.current).toBe(1)
  })
})

Deno.test(`live and deleted members count once in a cohort week`, async () => {
  await withSchema(async (sql) => {
    const owner = await person(sql)
    const id = await group(sql, owner, JOINED)
    const member = await person(sql)
    await act(sql, id, owner, at(JOINED, WEEK))
    await act(sql, id, member, at(JOINED, WEEK))
    expect(await deleteAccount(sql, member)).toBe(HardDeleteOutcome.Deleted)
    expect(await counts(sql, JOINED)).toEqual({ groups: 1, active: [1, 0, 0, 0] })
  })
})

Deno.test(`concurrently deleted members keep shared activity until purge and cohort counts after`, async () => {
  await withSchema(async (sql) => {
    const id = await group(sql, await person(sql), JOINED, { deletedAt: ago(DAY) })
    const members = [await person(sql), await person(sql)]
    for (const member of members) {
      await act(sql, id, member, at(JOINED, WEEK))
      await act(sql, id, member, ago(2 * DAY))
    }
    const outcomes = await Promise.all(members.map((member) => deleteAccount(sql, member)))
    expect(outcomes).toEqual([HardDeleteOutcome.Deleted, HardDeleteOutcome.Deleted])
    expect((await groupStats(sql, NOW)).activeTogether.current).toBe(1)
    expect((await purgeDeletedGroups(sql)).removed).toBe(1)
    expect((await groupStats(sql, NOW)).active.current).toBe(0)
    expect(await counts(sql, JOINED)).toEqual({ groups: 1, active: [1, 0, 0, 0] })
  })
})

Deno.test(`a purged group stays in its sign-up week, with the weeks it was active in`, async () => {
  await withSchema(async (sql) => {
    const ada = await person(sql)
    const id = await binned(sql, ada, at(JOINED, HOUR))
    await act(sql, id, ada, at(JOINED, WEEK + DAY))
    await act(sql, id, ada, at(JOINED, 8 * WEEK + HOUR))
    const before = await counts(sql, JOINED)
    expect(before).toEqual({ groups: 1, active: [1, 0, 0, 1] })

    expect(await purgeDeletedGroups(sql)).toEqual({ removed: 1, kept: 0 })
    expect(await counts(sql, JOINED)).toEqual(before)

    expect(await purgeDeletedGroups(sql)).toEqual({ removed: 0, kept: 0 })
    expect(await counts(sql, JOINED)).toEqual(before)
  })
})

Deno.test(`a group removed with its owner's account stays in its sign-up week`, async () => {
  await withSchema(async (sql) => {
    const ada = await person(sql)
    const id = await group(sql, ada, at(JOINED, HOUR))
    await act(sql, id, ada, at(JOINED, 2 * WEEK + HOUR))

    expect(await deleteAccount(sql, ada)).toBe(HardDeleteOutcome.Deleted)
    expect(await sql`SELECT 1 FROM groups`).toHaveLength(0)
    expect(await counts(sql, JOINED)).toEqual({ groups: 1, active: [0, 1, 0, 0] })
  })
})

Deno.test(`a blocked account deletion counts nothing twice`, async () => {
  await withSchema(async (sql) => {
    const ada = await person(sql)
    const id = await group(sql, ada, at(JOINED, HOUR))
    await subscribe(sql, id, BillingStatus.Active)

    const other = await group(sql, await person(sql), cohortStart(0))
    await act(sql, other, ada, ago(DAY))
    expect(await deleteAccount(sql, ada)).toBe(HardDeleteOutcome.Blocked)
    expect((await groupStats(sql, NOW)).activeTogether.current).toBe(0)
    expect((await counts(sql, JOINED)).groups).toBe(1)

    await sql`UPDATE subscriptions SET status = ${BillingStatus.Canceled}`
    const [{ id: request }] = await sql<{ id: string }[]>`SELECT id FROM account_deletions`
    expect(await hardDeleteAccount(sql, request)).toBe(HardDeleteOutcome.Deleted)
    expect(await hardDeleteAccount(sql, request)).toBe(HardDeleteOutcome.NothingDue)
    const stats = await groupStats(sql, NOW)
    expect(stats.active.current).toBe(1)
    expect(stats.activeTogether.current).toBe(0)
    expect((await counts(sql, JOINED)).groups).toBe(1)
  })
})

Deno.test(`a group whose creation is sent twice counts once, before and after its purge`, async () => {
  await withSchema(async (sql) => {
    const ada = await person(sql)
    const input = { id: uuidV7(), name: `Team` }
    expect((await createGroup(sql, input, ada)).created).toBe(true)
    expect((await createGroup(sql, input, ada)).created).toBe(false)
    await sql`UPDATE groups SET created_at = ${at(JOINED, HOUR)}`
    expect((await counts(sql, JOINED)).groups).toBe(1)

    await sql`UPDATE groups SET deleted_at = ${ago(DAY)}`
    expect((await purgeDeletedGroups(sql)).removed).toBe(1)
    expect((await counts(sql, JOINED)).groups).toBe(1)
  })
})

Deno.test(`a group the purge keeps for its subscription counts once, then once when removed`, async () => {
  await withSchema(async (sql) => {
    const ada = await person(sql)
    const id = await binned(sql, ada, at(JOINED, HOUR))
    await subscribe(sql, id, BillingStatus.Active)
    // Removed in the same run, so the run has something to count.
    await binned(sql, ada, at(cohortStart(3), HOUR))
    const once = { groups: 1, active: [1, 0, 0, 0] }

    expect(await purgeDeletedGroups(sql)).toEqual({ removed: 1, kept: 1 })
    expect(await counts(sql, JOINED)).toEqual(once)

    await sql`UPDATE subscriptions SET status = ${BillingStatus.Canceled}`
    expect(await purgeDeletedGroups(sql)).toEqual({ removed: 1, kept: 0 })
    expect(await counts(sql, JOINED)).toEqual(once)
  })
})

Deno.test(`a purged guest's group counts nowhere`, async () => {
  await withSchema(async (sql) => {
    await binned(sql, await person(sql, true), at(JOINED, HOUR))
    expect((await purgeDeletedGroups(sql)).removed).toBe(1)
    expect(await counts(sql, JOINED)).toEqual({ groups: 0, active: [0, 0, 0, 0] })
  })
})

Deno.test(`purged and live groups of one week add up, and weeks stay apart`, async () => {
  await withSchema(async (sql) => {
    const ada = await person(sql)
    await binned(sql, ada, at(JOINED, HOUR))
    await purgeDeletedGroups(sql)
    await binned(sql, ada, at(JOINED, 2 * HOUR))
    // The first instant of the next week.
    await binned(sql, ada, cohortStart(3))
    await purgeDeletedGroups(sql)
    await act(sql, await group(sql, ada, at(JOINED, DAY)), ada, at(JOINED, WEEK + HOUR))

    expect(await counts(sql, cohortStart(1))).toEqual({ groups: 0, active: [0, 0, 0, 0] })
    expect(await counts(sql, JOINED)).toEqual({ groups: 3, active: [3, 0, 0, 0] })
    expect(await counts(sql, cohortStart(3))).toEqual({ groups: 1, active: [1, 0, 0, null] })
  })
})

Deno.test(`a group handed over at its owner's account deletion counts once, then once when purged`, async () => {
  await withSchema(async (sql) => {
    const ada = await person(sql)
    const grace = await person(sql)
    const id = await group(sql, ada, at(JOINED, HOUR), { deletedAt: ago(DAY) })
    await sql`INSERT INTO group_members (group_id, user_id, role) VALUES
      (${id}, ${ada}, ${GroupRole.OWNER}), (${id}, ${grace}, ${GroupRole.ADMIN})`

    expect(await deleteAccount(sql, ada)).toBe(HardDeleteOutcome.Deleted)
    expect(await sql`SELECT 1 FROM groups WHERE owner_user_id = ${grace}`).toHaveLength(1)
    expect((await counts(sql, JOINED)).groups).toBe(1)

    expect((await purgeDeletedGroups(sql)).removed).toBe(1)
    expect((await counts(sql, JOINED)).groups).toBe(1)
  })
})

/**
 * Runs `remove` while another connection holds the settings row of `userId`, waits until it waits
 * there, and answers whether the count of `JOINED`'s week could still be written meanwhile.
 */
async function countFreeWhileWaiting(
  sql: postgres.Sql,
  userId: number,
  remove: () => Promise<unknown>,
): Promise<boolean> {
  const holder = await sql.reserve()
  let removing: Promise<unknown> | undefined
  try {
    await holder`BEGIN`
    await holder`SELECT 1 FROM user_settings WHERE user_id = ${userId} FOR UPDATE`
    removing = remove()
    const deadline = Date.now() + 10_000
    while (true) {
      const [{ waiting }] = await sql<{ waiting: number }[]>`
        SELECT count(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`
      if (waiting > 0) break
      if (Date.now() > deadline) throw new Error(`the removal never waited on the settings row`)
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
    return await sql.begin(async (tx) => {
      await tx`SET LOCAL lock_timeout = '500ms'`
      await tx`INSERT INTO departed_group_cohorts (week_of, week, groups)
        VALUES (${JOINED.toISOString().slice(0, 10)}, 0, 1)
        ON CONFLICT (week_of, week) DO UPDATE SET groups = departed_group_cohorts.groups + 1`
      return true
    }).catch((error) => {
      if (error.code === `55P03`) return false
      throw error
    })
  } finally {
    await holder`COMMIT`
    holder.release()
    await removing
  }
}

Deno.test(`a removal that waits for a person's row holds no lock on the week counts`, async (t) => {
  await withSchema(async (sql) => {
    const ada = await person(sql)
    const grace = await person(sql)
    const id = await binned(sql, ada, at(JOINED, HOUR))

    await t.step(`the purge, waiting to empty another person's selection`, async () => {
      await sql`INSERT INTO user_settings (user_id, selected_group_id) VALUES (${grace}, ${id})`
      expect(await countFreeWhileWaiting(sql, grace, () => purgeDeletedGroups(sql))).toBe(true)
    })

    await t.step(`an account deletion, waiting to remove the person's settings`, async () => {
      await group(sql, ada, at(JOINED, HOUR))
      await sql`INSERT INTO user_settings (user_id) VALUES (${ada})`
      expect(await countFreeWhileWaiting(sql, ada, () => deleteAccount(sql, ada))).toBe(true)
    })

    // Two removed groups and the two written while the removals waited.
    expect((await counts(sql, JOINED)).groups).toBe(4)
  })
})
