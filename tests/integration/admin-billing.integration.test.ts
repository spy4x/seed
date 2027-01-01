/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import {
  ADMIN_BILLING_NO_FILTER,
  BILLING_AUDIT_EVENTS,
  billingAuditIdentifier,
  BillingStatus,
  PRO_PLAN_ID,
} from "@domain/billing"
import { PostgresGroupRepository } from "@server/groups/postgres-group-repository.ts"
import {
  ADMIN_BILLING_CLAIM_LEASE_MS,
  AdminBillingClaimOutcome,
  type AdminBillingClaimResult,
  auditAdminBillingAction,
  claimAdminBillingAction,
  endAdminBillingClaim,
  isOwnerOrMember,
  listAdminBillingCustomers,
  listNeverPaidGroups,
  readAdminBillingFigures,
  readAdminBillingRecord,
  releaseAdminBillingAction,
} from "@server/billing/admin-billing.ts"
import {
  BillingGiftOutcome,
  endBillingGift,
  giveBillingGift,
  readBillingGift,
} from "@server/billing/billing-gifts.ts"
import { PostgresBillingRepository } from "@server/billing/postgres-billing-repository.ts"
import { UserRole } from "@domain/identity"
import { insertUser, operatorUser, planStamps, team, withSchema } from "./group-team.ts"
import { TEST_PLANS } from "../../libs/domain/billing/test-plans.ts"

/**
 * The operator area's billing module against a real Postgres built from schema.sql: the
 * revenue figures against a hand count, the customer list's chips, order and search, a customer's
 * operator history, and the claim that audits each idempotency key once.
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`). It fails when
 * they are missing rather than skipping.
 */

const NOW = new Date(`2026-10-17T12:00:00.000Z`)
const DAY = 24 * 60 * 60 * 1000

interface Seed {
  name: string
  status: BillingStatus
  planId?: string | null
  quantity?: number | null
  cancelAtPeriodEnd?: boolean
  trialEndInDays?: number
}

async function subscribe(
  sql: postgres.Sql,
  repository: PostgresGroupRepository,
  owner: number,
  seed: Seed,
): Promise<string> {
  const created = await repository.create({ id: uuidV7(), name: seed.name }, owner)
  const groupId = created.group.id
  const trialEnd = seed.trialEndInDays === undefined
    ? null
    : new Date(NOW.getTime() + seed.trialEndInDays * DAY)
  await sql`
    INSERT INTO subscriptions (
      group_id, provider_subscription_id, plan_id, status, current_period_end, cancel_at_period_end,
      provider_event_at, provider_event_rank, past_due_since, trial_end, quantity, ever_active
    ) VALUES (
      ${groupId}, ${`sub_${groupId.replaceAll(`-`, ``)}`},
      ${seed.planId === undefined ? PRO_PLAN_ID : seed.planId}, ${seed.status},
      ${new Date(NOW.getTime() + 20 * DAY)}, ${seed.cancelAtPeriodEnd ?? false}, ${NOW}, 2,
      ${seed.status === BillingStatus.PastDue ? NOW : null}, ${trialEnd},
      ${seed.quantity === undefined ? 1 : seed.quantity},
      ${[BillingStatus.Active, BillingStatus.PastDue].includes(seed.status)}
    )
  `
  return groupId
}

Deno.test(`admin billing: monthly revenue and counts match a hand count of the seeded subscriptions`, async () => {
  await withSchema(async (sql) => {
    const repository = new PostgresGroupRepository(sql)
    const owner = await insertUser(sql)
    // Hand count, the test catalog's Pro at 900 cents per seat a month:
    //   Active ×3 seats, twice     5400  paying (two groups, same price and seats)
    //   Past due, no quantity       900  paying, past due (one seat)
    //   Trial ×5, ends in 3 days      0  trial ending soon
    //   Trial, ends in 20 days        0  trial
    //   Cancelled ×2, cancel pending  0  not ending: already over
    //   Active on an unknown price    –  paying, no revenue counted
    //   Active ×2, ending           1800  paying, ending
    // Total 8100 EUR cents; 5 paying, 1 past due, 2 trials, 1 ending soon, 1 ending.
    for (
      const seed of [
        { name: `A`, status: BillingStatus.Active, quantity: 3 },
        { name: `A2`, status: BillingStatus.Active, quantity: 3 },
        { name: `B`, status: BillingStatus.PastDue, quantity: null },
        { name: `C`, status: BillingStatus.Trialing, quantity: 5, trialEndInDays: 3 },
        { name: `D`, status: BillingStatus.Trialing, trialEndInDays: 20 },
        { name: `E`, status: BillingStatus.Canceled, quantity: 2, cancelAtPeriodEnd: true },
        { name: `F`, status: BillingStatus.Active, planId: null, quantity: 9 },
        { name: `G`, status: BillingStatus.Active, quantity: 2, cancelAtPeriodEnd: true },
      ] satisfies Seed[]
    ) {
      await subscribe(sql, repository, owner, seed)
    }
    await sql`INSERT INTO billing_events (id, event_type, received_at) VALUES ('evt_1', 1, ${NOW})`

    const figures = await readAdminBillingFigures(sql, NOW, TEST_PLANS)

    expect(figures).toEqual({
      monthlyRevenue: [{ amount: 8100, currency: `EUR` }],
      paying: 5,
      pastDue: 1,
      trials: 2,
      trialsEndingSoon: 1,
      ending: 1,
      lastEventAt: NOW.toISOString(),
      foundingOffers: [],
    })
  })
})

Deno.test(`admin billing: the list shows paying customers past due first, and counts every chip`, async () => {
  await withSchema(async (sql) => {
    const repository = new PostgresGroupRepository(sql)
    const owner = await insertUser(sql)
    await sql`UPDATE users SET first_name = 'Ada' WHERE id = ${owner}`
    await sql`
      INSERT INTO auth_keys (user_id, method, subject, email)
      VALUES (${owner}, 'email', 'ada@example.com', 'ada@example.com')
    `
    await subscribe(sql, repository, owner, { name: `Alpha`, status: BillingStatus.Active })
    const late = await subscribe(sql, repository, owner, {
      name: `Zulu`,
      status: BillingStatus.PastDue,
    })
    await subscribe(sql, repository, owner, {
      name: `Trial`,
      status: BillingStatus.Trialing,
      trialEndInDays: 2,
    })

    const page = await listAdminBillingCustomers(sql, ADMIN_BILLING_NO_FILTER, 25)

    expect(page.customers.map((customer) => customer.groupName)).toEqual([`Zulu`, `Alpha`])
    expect(page.customers[0].groupId).toBe(late)
    expect(page.customers[0].owner).toEqual({ id: owner, name: `Ada`, email: `ada@example.com` })
    expect(page.total).toBe(2)
    expect(page.counts).toEqual({
      paying: 2,
      trial: 1,
      past_due: 1,
      ending: 0,
      cancelled: 0,
      all: 3,
    })

    const searched = await listAdminBillingCustomers(
      sql,
      { query: `ada@EXAMPLE`, status: `all`, page: 1 },
      25,
    )
    expect(searched.total).toBe(3)
    const none = await listAdminBillingCustomers(
      sql,
      { query: `100%`, status: `all`, page: 1 },
      25,
    )
    expect(none.total).toBe(0)
  })
})

/** Moves a key's claim back past the lease, as if its request had stopped answering long ago. */
async function expireClaim(sql: postgres.Sql, idempotencyKey: string): Promise<void> {
  await sql`
    UPDATE admin_billing_actions
    SET claimed_at = now() - ${
    ADMIN_BILLING_CLAIM_LEASE_MS + 60_000
  }::int * interval '1 millisecond'
    WHERE idempotency_key = ${idempotencyKey}
  `
}

/** The audit rows written for one key's action, by the note in their identifier. */
async function auditsNoted(sql: postgres.Sql, note: string): Promise<number> {
  const [row] = await sql<{ count: number }[]>`
    SELECT count(*)::int AS count FROM auth_audits WHERE identifier LIKE ${`%note:${note}`}
  `
  return row.count
}

Deno.test(`admin billing: a retry after the lease keeps the trial end the first try computed`, async () => {
  await withSchema(async (sql) => {
    const { groupId } = await team(sql)
    const operator = await operatorUser(sql, UserRole.SUPERVISOR)
    const claim = {
      idempotencyKey: uuidV7(),
      action: `time`,
      groupId,
      operatorId: operator,
      minRole: UserRole.SUPERVISOR,
    }
    const first = new Date(`2026-11-30T00:00:00.000Z`)

    const claimed = await claimAdminBillingAction(sql, { ...claim, until: first })
    await expireClaim(sql, claim.idempotencyKey)
    const retry = await claimAdminBillingAction(sql, {
      ...claim,
      until: new Date(`2027-01-30T00:00:00.000Z`),
    })

    expect(claimed.outcome).toBe(AdminBillingClaimOutcome.Claimed)
    expect(retry.outcome).toBe(AdminBillingClaimOutcome.Retry)
    expect(retry.until).toEqual(first)
    expect(retry.token).not.toBeNull()
    expect(retry.token).not.toBe(claimed.token)
  })
})

// https://github.com/spy4x/seed/issues/1699: a double-submit while the first try still runs
// used to get `Retry`, skip the state checks and call Stripe after the first try gave the key
// back, so the audit found no row and wrote nothing.
Deno.test(`admin billing: a duplicate of a running action waits, then claims afresh once the first is refused`, async () => {
  await withSchema(async (sql) => {
    const { groupId } = await team(sql)
    const operator = await operatorUser(sql, UserRole.SUPERVISOR)
    const claim = {
      idempotencyKey: uuidV7(),
      action: `cancel_now`,
      groupId,
      operatorId: operator,
      minRole: UserRole.SUPERVISOR,
    }

    const first = await claimAdminBillingAction(sql, claim)
    const duplicate = await claimAdminBillingAction(sql, claim)
    await releaseAdminBillingAction(sql, claim.idempotencyKey, first.token!)
    const after = await claimAdminBillingAction(sql, claim)

    expect(first.outcome).toBe(AdminBillingClaimOutcome.Claimed)
    expect(duplicate).toEqual({
      outcome: AdminBillingClaimOutcome.InFlight,
      until: null,
      token: null,
    })
    expect(after.outcome).toBe(AdminBillingClaimOutcome.Claimed)
    expect(after.token).not.toBe(first.token)
  })
})

Deno.test(`admin billing: a request that took over a stale claim keeps it, and audits once`, async () => {
  await withSchema(async (sql) => {
    const { groupId } = await team(sql)
    const operator = await operatorUser(sql, UserRole.SUPERVISOR)
    const key = uuidV7()
    const claim = {
      idempotencyKey: key,
      action: `refund`,
      groupId,
      operatorId: operator,
      minRole: UserRole.SUPERVISOR,
    }
    const note = `takeover ${key}`
    const row = {
      operatorId: operator,
      eventType: BILLING_AUDIT_EVENTS.paymentRefunded,
      identifier: billingAuditIdentifier({ groupId, objectId: `pi_1`, note }),
      ip: null,
      userAgent: null,
    }

    const stale = await claimAdminBillingAction(sql, claim)
    await expireClaim(sql, key)
    const takeover = await claimAdminBillingAction(sql, claim)
    // The stale request wakes up, is refused, and gives back a key that is no longer its own.
    await releaseAdminBillingAction(sql, key, stale.token!)
    const audited = await auditAdminBillingAction(sql, key, row)

    expect(takeover.outcome).toBe(AdminBillingClaimOutcome.Retry)
    expect(audited).toBe(true)
    expect(await auditsNoted(sql, note)).toBe(1)
  })
})

Deno.test(`admin billing: of two retries racing for a stale claim, one takes it and the other waits`, async () => {
  await withSchema(async (sql) => {
    const { groupId } = await team(sql)
    const operator = await operatorUser(sql, UserRole.SUPERVISOR)
    const claim = {
      idempotencyKey: uuidV7(),
      action: `time`,
      groupId,
      operatorId: operator,
      minRole: UserRole.SUPERVISOR,
    }

    await claimAdminBillingAction(sql, claim)
    await expireClaim(sql, claim.idempotencyKey)
    // A third connection locks the row, so both claims read it stale and then both wait at their
    // takeover UPDATE; only then is the lock let go, and the two UPDATEs run one after the other.
    let racing: Promise<AdminBillingClaimResult[]> | undefined
    await sql.begin(async (holder) => {
      await holder`
        SELECT 1 FROM admin_billing_actions
        WHERE idempotency_key = ${claim.idempotencyKey} FOR UPDATE
      `
      racing = Promise.all([
        claimAdminBillingAction(sql, claim),
        claimAdminBillingAction(sql, claim),
      ])
      await waitForTakeovers(sql, 2)
    })
    const outcomes = (await racing!).map((result) => result.outcome).sort()

    expect(outcomes).toEqual([AdminBillingClaimOutcome.Retry, AdminBillingClaimOutcome.InFlight])
  })
})

/** Waits, for at most 10 s, until `count` takeover UPDATEs wait for a row lock; throws past it. */
async function waitForTakeovers(sql: postgres.Sql, count: number): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt++) {
    const [row] = await sql<{ waiting: number }[]>`
      SELECT count(*)::int AS waiting FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock'
        AND query LIKE '%UPDATE admin_billing_actions SET claim_token%'
    `
    if (row.waiting >= count) return
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  throw new Error(`${count} takeover UPDATEs never waited for the row lock`)
}

Deno.test(`admin billing: a claim its holder ended is retried at once, and audits once`, async () => {
  await withSchema(async (sql) => {
    const { groupId } = await team(sql)
    const operator = await operatorUser(sql, UserRole.SUPERVISOR)
    const key = uuidV7()
    const until = new Date(`2026-11-30T00:00:00.000Z`)
    const claim = {
      idempotencyKey: key,
      action: `time`,
      groupId,
      operatorId: operator,
      minRole: UserRole.SUPERVISOR,
    }
    const note = `ended ${key}`

    const first = await claimAdminBillingAction(sql, { ...claim, until })
    // Stripe gave no clear answer: the request ends its claim, and the operator tries again.
    await endAdminBillingClaim(sql, key, first.token!)
    const retry = await claimAdminBillingAction(sql, claim)
    const duplicate = await claimAdminBillingAction(sql, claim)
    const audited = await auditAdminBillingAction(sql, key, {
      operatorId: operator,
      eventType: BILLING_AUDIT_EVENTS.timeGiven,
      identifier: billingAuditIdentifier({ groupId, objectId: `sub_1`, note }),
      ip: null,
      userAgent: null,
    })

    expect(retry.outcome).toBe(AdminBillingClaimOutcome.Retry)
    expect(retry.until).toEqual(until)
    expect(retry.token).not.toBeNull()
    expect(retry.token).not.toBe(first.token)
    expect(duplicate.outcome).toBe(AdminBillingClaimOutcome.InFlight)
    expect(audited).toBe(true)
    expect(await auditsNoted(sql, note)).toBe(1)
  })
})

Deno.test(`admin billing: ending a claim with another request's token leaves it running`, async () => {
  await withSchema(async (sql) => {
    const { groupId } = await team(sql)
    const operator = await operatorUser(sql, UserRole.SUPERVISOR)
    const claim = {
      idempotencyKey: uuidV7(),
      action: `cancel_now`,
      groupId,
      operatorId: operator,
      minRole: UserRole.SUPERVISOR,
    }

    await claimAdminBillingAction(sql, claim)
    await endAdminBillingClaim(sql, claim.idempotencyKey, uuidV7())
    const duplicate = await claimAdminBillingAction(sql, claim)

    expect(duplicate.outcome).toBe(AdminBillingClaimOutcome.InFlight)
  })
})

Deno.test(`admin billing: a key acts and audits once, and is refused for another group`, async () => {
  await withSchema(async (sql) => {
    const { groupId, owner, viewer } = await team(sql)
    const stranger = await operatorUser(sql, UserRole.SUPERVISOR)
    const operator = await operatorUser(sql, UserRole.SUPERVISOR)
    await sql`
      INSERT INTO subscriptions (
        group_id, provider_subscription_id, plan_id, status, provider_event_at, provider_event_rank
      ) VALUES (${groupId}, 'sub_team', ${PRO_PLAN_ID}, ${BillingStatus.Active}, ${NOW}, 2)
    `
    const key = uuidV7()
    const claim = {
      idempotencyKey: key,
      action: `refund`,
      groupId,
      operatorId: operator,
      minRole: UserRole.SUPERVISOR,
    }
    const row = {
      operatorId: operator,
      eventType: BILLING_AUDIT_EVENTS.paymentRefunded,
      identifier: billingAuditIdentifier({
        groupId,
        objectId: `pi_1`,
        amount: { amount: 900, currency: `EUR`, decimals: 2 },
        note: `asked by mail`,
      }),
      ip: null,
      userAgent: null,
    }

    const first = await claimAdminBillingAction(sql, claim)
    expect(first.outcome).toBe(AdminBillingClaimOutcome.Claimed)
    expect(first.token).not.toBeNull()
    expect((await claimAdminBillingAction(sql, claim)).outcome).toBe(
      AdminBillingClaimOutcome.InFlight,
    )
    expect((await claimAdminBillingAction(sql, { ...claim, groupId: uuidV7() })).outcome).toBe(
      AdminBillingClaimOutcome.Conflict,
    )
    expect((await claimAdminBillingAction(sql, { ...claim, operatorId: stranger })).outcome)
      .toBe(AdminBillingClaimOutcome.Conflict)
    expect(await auditAdminBillingAction(sql, key, row)).toBe(true)
    expect(await auditAdminBillingAction(sql, key, row)).toBe(false)

    const record = await readAdminBillingRecord(sql, groupId)
    expect(record?.providerSubscriptionId).toBe(`sub_team`)
    expect(record?.history).toHaveLength(1)
    expect(record?.history[0]).toMatchObject({
      event: BILLING_AUDIT_EVENTS.paymentRefunded,
      amount: { amount: 900, currency: `EUR`, decimals: 2 },
      note: `asked by mail`,
    })

    // A key refused before the provider was called is given back; an audited one is kept.
    await releaseAdminBillingAction(sql, key, first.token!)
    expect(await claimAdminBillingAction(sql, claim)).toEqual({
      outcome: AdminBillingClaimOutcome.Retry,
      until: null,
      token: null,
    })
    const refused = { ...claim, idempotencyKey: uuidV7() }
    const refusedClaim = await claimAdminBillingAction(sql, refused)
    await releaseAdminBillingAction(sql, refused.idempotencyKey, refusedClaim.token!)
    expect((await claimAdminBillingAction(sql, refused)).outcome).toBe(
      AdminBillingClaimOutcome.Claimed,
    )

    expect(await isOwnerOrMember(sql, groupId, owner)).toBe(true)
    expect(await isOwnerOrMember(sql, groupId, viewer)).toBe(true)
    expect(await isOwnerOrMember(sql, groupId, operator)).toBe(false)
  })
})

Deno.test(`admin billing: never paid lists the groups no subscription ever paid for, newest first`, async () => {
  await withSchema(async (sql) => {
    const repository = new PostgresGroupRepository(sql)
    const owner = await insertUser(sql)
    await sql`UPDATE users SET first_name = 'Ada', last_name = 'Lovelace' WHERE id = ${owner}`
    await sql`
      INSERT INTO auth_keys (user_id, method, subject, email)
      VALUES (${owner}, 'email', 'ada@example.com', 'ada@example.com')
    `
    const make = async (name: string, daysAgo: number) => {
      const { group } = await repository.create({ id: uuidV7(), name }, owner)
      await sql`
        UPDATE groups SET created_at = ${new Date(NOW.getTime() - daysAgo * DAY)}
        WHERE id = ${group.id}
      `
      return group.id
    }
    const older = await make(`Older`, 9)
    const newer = await make(`Newer`, 1)
    // A trial that has not paid yet has never paid either.
    const trial = await subscribe(sql, repository, owner, {
      name: `Trial`,
      status: BillingStatus.Trialing,
      trialEndInDays: 5,
    })
    await sql`UPDATE groups SET created_at = ${new Date(
      NOW.getTime() - 5 * DAY,
    )} WHERE id = ${trial}`
    const paid = await subscribe(sql, repository, owner, {
      name: `Paid`,
      status: BillingStatus.Canceled,
    })
    await sql`UPDATE subscriptions SET ever_active = TRUE WHERE group_id = ${paid}`
    const trashed = await make(`Trashed`, 0)
    await sql`UPDATE groups SET deleted_at = ${NOW} WHERE id = ${trashed}`

    const first = await listNeverPaidGroups(sql, 1, 2)

    expect(first.total).toBe(3)
    expect(first.groups.map((group) => group.groupId)).toEqual([newer, trial])
    expect(first.groups[0]).toEqual({
      groupId: newer,
      groupName: `Newer`,
      owner: { id: owner, name: `Ada Lovelace`, email: `ada@example.com` },
      createdAt: new Date(NOW.getTime() - DAY).toISOString(),
    })
    const second = await listNeverPaidGroups(sql, 2, 2)
    expect(second.groups.map((group) => group.groupId)).toEqual([older])
  })
})

/** Claims a fresh key for a gift action as the route does, and returns the request to write. */
async function giftRequest(
  sql: postgres.Sql,
  action: `gift` | `end_gift`,
  groupId: string,
  operatorId: number,
  now = NOW,
) {
  const idempotencyKey = uuidV7()
  const minRole = UserRole.SUPERVISOR
  await claimAdminBillingAction(sql, { idempotencyKey, action, groupId, operatorId, minRole })
  return { idempotencyKey, groupId, operatorId, minRole, now, ip: `192.0.2.1`, userAgent: `test` }
}

/** The gift audit rows, oldest first. */
const giftAudits = (sql: postgres.Sql) =>
  sql<{ userId: number; eventType: number; identifier: string }[]>`
    SELECT user_id, event_type, identifier FROM auth_audits
    WHERE event_type IN (${BILLING_AUDIT_EVENTS.planGiven}, ${BILLING_AUDIT_EVENTS.giftEnded})
    ORDER BY id
  `

Deno.test(`admin billing: a gift writes its row, one audit naming the operator and the reason, and one plan change by the owner`, async () => {
  await withSchema(async (sql) => {
    const { groupId, owner } = await team(sql)
    const operator = await operatorUser(sql, UserRole.SUPERVISOR)
    await sql`UPDATE users SET first_name = 'Grace', last_name = 'Hopper' WHERE id = ${operator}`
    const endsAt = new Date(NOW.getTime() + 30 * DAY)
    const request = {
      ...await giftRequest(sql, `gift`, groupId, operator),
      planId: PRO_PLAN_ID,
      reason: `  a partner  `,
      endsAt,
    }
    const { sequence } = await planStamps(sql, groupId)

    expect(await giveBillingGift(sql, request)).toBe(BillingGiftOutcome.Done)
    expect(await planStamps(sql, groupId)).toEqual({ sequence: sequence + 1, actors: [owner] })
    // The same key again writes nothing twice.
    expect(await giveBillingGift(sql, request)).toBe(BillingGiftOutcome.AlreadyDone)
    expect(await planStamps(sql, groupId)).toEqual({ sequence: sequence + 1, actors: [owner] })

    const rows = await sql`SELECT id, plan_id, reason, given_by FROM billing_gifts`
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ planId: PRO_PLAN_ID, reason: `a partner`, givenBy: operator })
    const audits = await giftAudits(sql)
    expect(audits).toEqual([{
      userId: operator,
      eventType: BILLING_AUDIT_EVENTS.planGiven,
      identifier: billingAuditIdentifier({
        groupId,
        objectId: rows[0].id,
        until: endsAt.toISOString(),
        note: `a partner`,
      }),
    }])
    expect(await readBillingGift(sql, groupId, NOW)).toEqual({
      id: rows[0].id,
      planId: PRO_PLAN_ID,
      reason: `a partner`,
      givenBy: `Grace Hopper`,
      givenAt: NOW.toISOString(),
      endsAt: endsAt.toISOString(),
    })
    expect(await new PostgresBillingRepository(sql).giftOf(groupId)).toEqual({
      planId: PRO_PLAN_ID,
      endsAt,
      endedAt: null,
    })
    expect(await readBillingGift(sql, groupId, endsAt)).toBeNull()
  })
})

Deno.test(`admin billing: a second gift waits for the first to end, and an expired one is closed at its end date as its own plan change`, async () => {
  await withSchema(async (sql) => {
    const { groupId, owner } = await team(sql)
    const operator = await operatorUser(sql, UserRole.SUPERVISOR)
    const give = async (now: Date, endsAt: Date | null) =>
      giveBillingGift(sql, {
        ...await giftRequest(sql, `gift`, groupId, operator, now),
        planId: PRO_PLAN_ID,
        reason: `a partner`,
        endsAt,
      })
    const endsAt = new Date(NOW.getTime() + DAY)
    const { sequence } = await planStamps(sql, groupId)

    expect(await give(NOW, endsAt)).toBe(BillingGiftOutcome.Done)
    expect(await give(NOW, null)).toBe(BillingGiftOutcome.AlreadyGifted)
    expect(await planStamps(sql, groupId)).toEqual({ sequence: sequence + 1, actors: [owner] })
    const later = new Date(endsAt.getTime() + DAY)
    expect(await give(later, null)).toBe(BillingGiftOutcome.Done)
    // Closing the expired gift and giving the new one are two changes.
    expect(await planStamps(sql, groupId)).toEqual({
      sequence: sequence + 3,
      actors: [owner, owner, owner],
    })

    const rows = await sql<{ endsAt: Date | null; endedAt: Date | null }[]>`
      SELECT ends_at, ended_at FROM billing_gifts ORDER BY given_at
    `
    expect(rows).toEqual([{ endsAt, endedAt: endsAt }, { endsAt: null, endedAt: null }])
    expect(await give(new Date(later.getTime() + 365 * DAY), null)).toBe(
      BillingGiftOutcome.AlreadyGifted,
    )
    expect(await giftAudits(sql)).toHaveLength(2)
    expect((await planStamps(sql, groupId)).sequence).toBe(sequence + 3)
  })
})

Deno.test(`admin billing: a group a subscription may still charge, or a trashed group, gets no gift and no plan change`, async () => {
  await withSchema(async (sql) => {
    const repository = new PostgresGroupRepository(sql)
    const owner = await insertUser(sql)
    const operator = await operatorUser(sql, UserRole.SUPERVISOR)
    const give = async (groupId: string) =>
      giveBillingGift(sql, {
        ...await giftRequest(sql, `gift`, groupId, operator),
        planId: PRO_PLAN_ID,
        reason: `a partner`,
        endsAt: null,
      })
    /** Asks for a gift the group must be refused, and checks its plan did not change. */
    const refused = async (groupId: string, outcome: BillingGiftOutcome) => {
      const before = await planStamps(sql, groupId)
      expect(await give(groupId)).toBe(outcome)
      expect(await planStamps(sql, groupId)).toEqual(before)
    }

    for (
      const status of [
        BillingStatus.Active,
        BillingStatus.Trialing,
        BillingStatus.PastDue,
        BillingStatus.Incomplete,
      ]
    ) {
      const groupId = await subscribe(sql, repository, owner, { name: `Live ${status}`, status })
      await refused(groupId, BillingGiftOutcome.Subscribed)
    }
    const cancelled = await subscribe(sql, repository, owner, {
      name: `Cancelled`,
      status: BillingStatus.Canceled,
    })
    expect(await give(cancelled)).toBe(BillingGiftOutcome.Done)
    const { group: trashed } = await repository.create({ id: uuidV7(), name: `Trashed` }, owner)
    await sql`UPDATE groups SET deleted_at = ${NOW} WHERE id = ${trashed.id}`
    await refused(trashed.id, BillingGiftOutcome.GroupGone)
    expect(await give(uuidV7())).toBe(BillingGiftOutcome.GroupGone)

    expect(await sql`SELECT 1 FROM billing_gifts`).toHaveLength(1)
    expect(await giftAudits(sql)).toHaveLength(1)
  })
})

Deno.test(`admin billing: ending a gift writes one audit and one plan change by the owner, and there is nothing to end after it or its end date`, async () => {
  await withSchema(async (sql) => {
    const { groupId, owner } = await team(sql)
    const operator = await operatorUser(sql, UserRole.SUPERVISOR)
    const endsAt = new Date(NOW.getTime() + DAY)
    await giveBillingGift(sql, {
      ...await giftRequest(sql, `gift`, groupId, operator),
      planId: PRO_PLAN_ID,
      reason: `a partner`,
      endsAt,
    })
    const end = async (now = NOW) => ({
      ...await giftRequest(sql, `end_gift`, groupId, operator, now),
      note: `partnership over`,
    })
    const given = await planStamps(sql, groupId)

    expect(await endBillingGift(sql, await end(new Date(endsAt.getTime() + 1))))
      .toBe(BillingGiftOutcome.NoGift)
    expect(await planStamps(sql, groupId)).toEqual(given)
    const request = await end()
    expect(await endBillingGift(sql, request)).toBe(BillingGiftOutcome.Done)
    const ended = { sequence: given.sequence + 1, actors: [...given.actors, owner] }
    expect(await planStamps(sql, groupId)).toEqual(ended)
    expect(await endBillingGift(sql, request)).toBe(BillingGiftOutcome.AlreadyDone)
    expect(await endBillingGift(sql, await end())).toBe(BillingGiftOutcome.NoGift)
    expect(await planStamps(sql, groupId)).toEqual(ended)

    const [row] = await sql`SELECT id, ended_at, ended_by, end_note FROM billing_gifts`
    expect(row).toMatchObject({ endedAt: NOW, endedBy: operator, endNote: `partnership over` })
    const audits = await giftAudits(sql)
    expect(audits.map((audit) => audit.eventType)).toEqual([
      BILLING_AUDIT_EVENTS.planGiven,
      BILLING_AUDIT_EVENTS.giftEnded,
    ])
    expect(audits[1].identifier).toBe(
      billingAuditIdentifier({ groupId, objectId: row.id, note: `partnership over` }),
    )
    expect(await readBillingGift(sql, groupId, NOW)).toBeNull()
    expect(await new PostgresBillingRepository(sql).giftOf(groupId)).toBeNull()
  })
})

Deno.test(`admin billing: ending a trashed group's gift still records one plan change by the owner`, async () => {
  await withSchema(async (sql) => {
    const { groupId, owner } = await team(sql)
    const operator = await operatorUser(sql, UserRole.SUPERVISOR)
    await giveBillingGift(sql, {
      ...await giftRequest(sql, `gift`, groupId, operator),
      planId: PRO_PLAN_ID,
      reason: `a partner`,
      endsAt: null,
    })
    await sql`UPDATE groups SET deleted_at = ${NOW} WHERE id = ${groupId}`
    const given = await planStamps(sql, groupId)

    expect(
      await endBillingGift(sql, {
        ...await giftRequest(sql, `end_gift`, groupId, operator),
        note: ``,
      }),
    ).toBe(BillingGiftOutcome.Done)
    expect(await planStamps(sql, groupId)).toEqual({
      sequence: given.sequence + 1,
      actors: [...given.actors, owner],
    })
  })
})
