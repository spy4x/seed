/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import {
  BillingEventType,
  BillingPeriod,
  type BillingProvider,
  type Subscription,
  type SubscriptionEvent,
  SubscriptionStatus,
} from "@spy4x/billing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import {
  BILLING_EVENTS,
  BillingCheckoutCommand,
  BillingError,
  BillingNoticeKind,
  effectivePlanId,
  FOUNDING_OFFER,
  FREE_PLAN_ID,
  groupReference,
  hasLiveSubscription,
  PersonalBillingCheckoutCommand,
  personalReference,
  PRO_PLAN_ID,
} from "@domain/billing"
import { GroupRole } from "@domain/groups"
import type { OutboxEvent } from "@spy4x/server/outbox"
import { BILLING_NOTICE_JOBS } from "@server/billing/billing-notices.ts"
import { handOverBilling } from "@server/billing/handover.ts"
import { PostgresPersonalBillingRepository } from "@server/billing/personal-billing.ts"
import { PostgresBillingRepository } from "@server/billing/postgres-billing-repository.ts"
import {
  refreshStoredSubscriptions,
  SUBSCRIPTION_REFRESH_JOB,
  subscriptionRefreshJob,
} from "@server/billing/subscription-refresh.ts"
import { PostgresGroupRepository } from "@server/groups/postgres-group-repository.ts"
import { createBillingCheckoutHandler } from "../../apps/api/features/billing/handlers.ts"
import { createPersonalBillingCheckoutHandler } from "../../apps/api/features/billing/personal-handlers.ts"
import { TEST_PLANS, TEST_USER_PLAN } from "../../libs/domain/billing/test-plans.ts"
import { insertUser, withSchema } from "./group-team.ts"
import { capturingLogger } from "./job-logs.ts"

/**
 * Nightly refresh of stored non-canceled group and personal subscriptions against a real Postgres
 * built from schema.sql. Needs "DB_HOST", "DB_USER", "DB_PASS" and "DB_NAME"
 * (`test:integration:throwaway`); it fails when they are missing.
 */

const { Active, PastDue, Canceled } = SubscriptionStatus
const T0 = new Date(`2026-10-01T10:00:00.000Z`)
const PERIOD_END = new Date(`2026-11-01T10:00:00.000Z`)
const atSeconds = (base: Date, seconds: number) => new Date(base.getTime() + seconds * 1000)
const PLANS = [...TEST_PLANS, TEST_USER_PLAN]
const PLAN_CHANGED = BILLING_EVENTS.planChanged
const PLAN_ENDING_MAIL = BILLING_NOTICE_JOBS[BillingNoticeKind.PlanEnding]
const PAYMENT_FAILED_MAIL = BILLING_NOTICE_JOBS[BillingNoticeKind.PaymentFailed]

function makeSub(overrides: Partial<Subscription> = {}): Subscription {
  return {
    id: `sub_1`,
    customerId: `cus_1`,
    status: Active,
    planId: PRO_PLAN_ID,
    priceId: `price_pro`,
    period: BillingPeriod.Monthly,
    currentPeriodEnd: PERIOD_END,
    cancelAtPeriodEnd: false,
    cancelAt: null,
    trialEnd: null,
    quantity: 1,
    reference: null,
    ...overrides,
  }
}

function makeEvent(
  subscription: Subscription,
  occurredAt: Date,
  type: SubscriptionEvent["type"] = BillingEventType.SubscriptionUpdated,
): SubscriptionEvent {
  return { id: `evt_${uuidV7()}`, type, occurredAt, subscription }
}

type ReadFailure =
  | { kind: `result`; code: string; message: string; status: number | null }
  | { kind: `throw`; error: Error }

function providerReading(
  map: Map<string, Subscription>,
  options: {
    onRead?: (subscriptionId: string) => Promise<void> | void
    failures?: Map<string, ReadFailure>
  } = {},
) {
  const reads: string[] = []
  const provider = {
    async readSubscription({ subscriptionId }: { subscriptionId: string }) {
      reads.push(subscriptionId)
      if (options.onRead) await options.onRead(subscriptionId)
      const failure = options.failures?.get(subscriptionId)
      if (failure?.kind === `throw`) throw failure.error
      if (failure?.kind === `result`) {
        return {
          ok: false as const,
          error: { code: failure.code, message: failure.message, status: failure.status },
        }
      }
      const value = map.get(subscriptionId)
      return value ? { ok: true as const, value } : {
        ok: false as const,
        error: { code: `not_found`, message: `missing ${subscriptionId}`, status: 404 },
      }
    },
    createCheckout: () =>
      Promise.resolve({
        ok: true as const,
        value: { id: `cs_${uuidV7()}`, url: `https://pay.ex` },
      }),
  } as unknown as BillingProvider
  return { provider, reads }
}

async function countRows(
  sql: postgres.Sql,
  table: string,
  where: postgres.PendingQuery<postgres.Row[]> = sql`TRUE`,
): Promise<number> {
  const [{ count }] = await sql<{ count: number }[]>`
    SELECT count(*)::int AS count FROM ${sql(table)} WHERE ${where}
  `
  return count
}

const countOutbox = (sql: postgres.Sql, kind: string, groupId: string) =>
  countRows(sql, `outbox_events`, sql`event_kind = ${kind} AND aggregate_id = ${groupId}`)

async function addGroupSub(
  sql: postgres.Sql,
  billing: PostgresBillingRepository,
  suffix: string,
  overrides: Partial<Subscription> = {},
  type: SubscriptionEvent["type"] = BillingEventType.SubscriptionCreated,
) {
  const owner = await insertUser(sql)
  const groupId = uuidV7()
  await new PostgresGroupRepository(sql).create({ id: groupId, name: `Team` }, owner)
  const sub = makeSub({
    id: `sub_${suffix}`,
    customerId: `cus_${suffix}`,
    reference: groupReference(groupId, owner),
    ...overrides,
  })
  await billing.applyEvent(makeEvent(sub, T0, type))
  return { owner, groupId, sub }
}

async function addPersonalSub(
  sql: postgres.Sql,
  billing: PostgresBillingRepository,
  suffix: string,
  overrides: Partial<Subscription> = {},
  type: SubscriptionEvent["type"] = BillingEventType.SubscriptionCreated,
) {
  const userId = await insertUser(sql)
  const sub = makeSub({
    id: `sub_${suffix}`,
    customerId: `cus_${suffix}`,
    planId: TEST_USER_PLAN.id,
    priceId: `price_personal`,
    reference: personalReference(userId),
    ...overrides,
  })
  await billing.applyEvent(makeEvent(sub, T0, type))
  return { userId, sub }
}

function groupCheckout(sql: postgres.Sql, groupId: string, provider: BillingProvider, now: Date) {
  const groups = new PostgresGroupRepository(sql)
  const handler = createBillingCheckoutHandler({
    billing: new PostgresBillingRepository(sql, PLANS),
    groups: { roleOf: async (id, userId) => (await groups.getForMember(id, userId))?.role ?? null },
    provider,
    webAppUrl: `https://app.example.com`,
    log: () => {},
    graceDays: 7,
    trialRequiresCard: true,
    promotionCodes: false,
    tax: false,
    referrals: false,
    countNotes: () => Promise.resolve(0),
    now: () => now,
    plans: PLANS,
  })
  return (userId: number) =>
    handler(
      new BillingCheckoutCommand({
        groupId,
        actor: { userId } as BillingCheckoutCommand["data"]["actor"],
        planId: PRO_PLAN_ID,
        period: BillingPeriod.Monthly,
      }),
    ).then(() => `opened`, (error) => {
      if (error instanceof BillingError) return error.code
      throw error
    })
}

function personalCheckout(sql: postgres.Sql, provider: BillingProvider) {
  const handler = createPersonalBillingCheckoutHandler({
    billing: new PostgresPersonalBillingRepository(sql),
    provider,
    webAppUrl: `https://app.example.com`,
    log: () => {},
    trialRequiresCard: true,
    promotionCodes: false,
    tax: false,
    plans: PLANS,
  })
  return (userId: number) =>
    handler(
      new PersonalBillingCheckoutCommand({
        actor: { userId } as PersonalBillingCheckoutCommand["data"]["actor"],
        planId: TEST_USER_PLAN.id,
        period: BillingPeriod.Monthly,
      }),
    ).then(() => `opened`, (error) => {
      if (error instanceof BillingError) return error.code
      throw error
    })
}

Deno.test(`a dropped group deletion webhook refreshes to Free and unblocks checkout`, async () => {
  await withSchema(async (sql) => {
    const billing = new PostgresBillingRepository(sql, PLANS)
    const { owner, groupId, sub } = await addGroupSub(sql, billing, `group_drop`)
    const eventsBefore = await countRows(sql, `billing_events`)
    const now = atSeconds(T0, 86_400)
    const { provider, reads } = providerReading(new Map([[sub.id, { ...sub, status: Canceled }]]))
    const checkout = groupCheckout(sql, groupId, provider, now)
    expect(await checkout(owner)).toBe(`ALREADY_SUBSCRIBED`)

    const { log, lines } = capturingLogger()
    await subscriptionRefreshJob({ sql, provider, plans: PLANS, log, now: () => now })(
      { aggregateId: SUBSCRIPTION_REFRESH_JOB } as OutboxEvent,
    )

    expect(reads).toEqual([sub.id])
    const stored = await billing.get(groupId)
    expect(stored).toMatchObject({ status: Canceled, everActive: true })
    const [{ activeSince }] = await sql<{ activeSince: Date | null }[]>`
      SELECT active_since FROM subscriptions WHERE group_id = ${groupId}
    `
    expect(activeSince).toEqual(T0)
    expect(effectivePlanId(stored, now, 7, PLANS)).toBe(FREE_PLAN_ID)
    expect(await countOutbox(sql, PLAN_CHANGED, groupId)).toBe(2)
    expect(await countRows(sql, `billing_events`)).toBe(eventsBefore)
    expect(await checkout(owner)).toBe(`opened`)
    expect(lines).toEqual([])
  })
})

Deno.test(`a dropped personal deletion webhook refreshes to canceled and unblocks checkout`, async () => {
  await withSchema(async (sql) => {
    const billing = new PostgresBillingRepository(sql, PLANS)
    const personal = new PostgresPersonalBillingRepository(sql)
    const { userId, sub } = await addPersonalSub(sql, billing, `personal_drop`)
    const eventsBefore = await countRows(sql, `billing_events`)
    const now = atSeconds(T0, 86_400)
    const { provider, reads } = providerReading(new Map([[sub.id, { ...sub, status: Canceled }]]))
    const checkout = personalCheckout(sql, provider)
    expect(await checkout(userId)).toBe(`PERSONAL_PLAN_EXISTS`)

    await refreshStoredSubscriptions(sql, provider, { plans: PLANS, now: () => now })

    expect(reads).toEqual([sub.id])
    const stored = await personal.get(userId)
    expect(stored).toMatchObject({ status: Canceled, everActive: true })
    expect(hasLiveSubscription(stored)).toBe(false)
    const [{ activeSince }] = await sql<{ activeSince: Date | null }[]>`
      SELECT active_since FROM user_subscriptions WHERE user_id = ${userId}
    `
    expect(activeSince).toEqual(T0)
    expect(await countRows(sql, `billing_events`)).toBe(eventsBefore)
    expect(await checkout(userId)).toBe(`opened`)
  })
})

Deno.test(`canceled group and personal rows cause zero provider reads`, async () => {
  await withSchema(async (sql) => {
    const billing = new PostgresBillingRepository(sql, PLANS)
    await addGroupSub(
      sql,
      billing,
      `group_canceled`,
      { status: Canceled },
      BillingEventType.SubscriptionCanceled,
    )
    await addPersonalSub(
      sql,
      billing,
      `personal_canceled`,
      { status: Canceled },
      BillingEventType.SubscriptionCanceled,
    )
    const { provider, reads } = providerReading(new Map())
    await refreshStoredSubscriptions(sql, provider, { plans: PLANS, now: () => atSeconds(T0, 60) })
    expect(reads).toEqual([])
  })
})

Deno.test(`billing off or a provider without readSubscription runs no queries and no reads`, async () => {
  let queried = false
  const untouchedSql = new Proxy(() => {
    queried = true
    throw new Error(`sql must not be called when refresh is off`)
  }, {
    get() {
      queried = true
      throw new Error(`sql must not be called when refresh is off`)
    },
  }) as unknown as postgres.Sql

  await refreshStoredSubscriptions(untouchedSql, null)
  await refreshStoredSubscriptions(untouchedSql, {} as BillingProvider)
  expect(queried).toBe(false)
})

Deno.test(`bounded batching visits every non-canceled group and personal row once`, async () => {
  await withSchema(async (sql) => {
    const billing = new PostgresBillingRepository(sql, PLANS)
    const map = new Map<string, Subscription>()
    const expectedIds: string[] = []
    for (let i = 0; i < 5; i++) {
      const { sub: groupSub } = await addGroupSub(sql, billing, `bg_${i}`)
      const { sub: personalSub } = await addPersonalSub(sql, billing, `bp_${i}`)
      map.set(groupSub.id, { ...groupSub, status: Canceled })
      map.set(personalSub.id, { ...personalSub, status: Canceled })
      expectedIds.push(groupSub.id, personalSub.id)
    }
    await addGroupSub(
      sql,
      billing,
      `bg_c`,
      { status: Canceled },
      BillingEventType.SubscriptionCanceled,
    )
    await addPersonalSub(
      sql,
      billing,
      `bp_c`,
      { status: Canceled },
      BillingEventType.SubscriptionCanceled,
    )

    const { provider, reads } = providerReading(map)
    await refreshStoredSubscriptions(sql, provider, {
      plans: PLANS,
      batch: 2,
      now: () => atSeconds(T0, 3600),
    })

    expect([...reads].sort()).toEqual([...expectedIds].sort())
    expect(reads.length).toBe(10)
    expect(await countRows(sql, `subscriptions`, sql`status <> ${Canceled}`)).toBe(0)
    expect(await countRows(sql, `user_subscriptions`, sql`status <> ${Canceled}`)).toBe(0)
  })
})

Deno.test(`repeated runs add no duplicate events, notices, or writes`, async () => {
  await withSchema(async (sql) => {
    const billing = new PostgresBillingRepository(sql, PLANS)
    const { groupId: groupA, sub: subA } = await addGroupSub(sql, billing, `rep_a`)
    const { groupId: groupB, sub: subB } = await addGroupSub(sql, billing, `rep_b`)
    const eventsBefore = await countRows(sql, `billing_events`)
    const { provider, reads } = providerReading(
      new Map([
        [subA.id, { ...subA, status: Canceled }],
        [subB.id, { ...subB, cancelAtPeriodEnd: true }],
      ]),
    )
    await refreshStoredSubscriptions(sql, provider, {
      plans: PLANS,
      now: () => atSeconds(T0, 3600),
    })
    expect([...reads].sort()).toEqual([subA.id, subB.id].sort())
    const [afterFirst] = await sql<{ providerEventAt: Date; updatedAt: Date }[]>`
      SELECT provider_event_at, updated_at FROM subscriptions WHERE group_id = ${groupB}
    `
    expect(await countOutbox(sql, PLAN_CHANGED, groupA)).toBe(2)
    expect(await countOutbox(sql, PLAN_CHANGED, groupB)).toBe(2)
    expect(await countOutbox(sql, PLAN_ENDING_MAIL, groupB)).toBe(1)

    reads.length = 0
    await refreshStoredSubscriptions(sql, provider, {
      plans: PLANS,
      now: () => atSeconds(T0, 7200),
    })
    expect(reads).toEqual([subB.id])
    const [afterSecond] = await sql<{ providerEventAt: Date; updatedAt: Date }[]>`
      SELECT provider_event_at, updated_at FROM subscriptions WHERE group_id = ${groupB}
    `
    expect(afterSecond).toEqual(afterFirst)
    expect(await countRows(sql, `billing_events`)).toBe(eventsBefore)
    expect(await countOutbox(sql, PLAN_CHANGED, groupA)).toBe(2)
    expect(await countOutbox(sql, PLAN_CHANGED, groupB)).toBe(2)
    expect(await countOutbox(sql, PLAN_ENDING_MAIL, groupB)).toBe(1)
  })
})

Deno.test(`a concurrent newer webhook during read cannot be overwritten or restore a replaced plan`, async (t) => {
  await t.step(
    `replaced subscription is not restored and queues no duplicate refund`,
    async () => {
      await withSchema(async (sql) => {
        const billing = new PostgresBillingRepository(sql, PLANS)
        const { owner, groupId, sub: sub1 } = await addGroupSub(sql, billing, `old_1`)
        const sub2 = makeSub({
          id: `sub_new_2`,
          customerId: `cus_new_2`,
          reference: groupReference(groupId, owner),
        })
        const observedAt = atSeconds(T0, 100)
        let clock = observedAt
        // Return a changed copy so `refreshRow` calls `refreshSubscription` against the replaced row.
        const { provider } = providerReading(
          new Map([[sub1.id, { ...sub1, cancelAtPeriodEnd: true }]]),
          {
            onRead: async (subscriptionId) => {
              if (subscriptionId !== sub1.id) return
              await billing.applyEvent(
                makeEvent(
                  { ...sub1, status: Canceled },
                  atSeconds(observedAt, 1),
                  BillingEventType.SubscriptionCanceled,
                ),
              )
              await billing.applyEvent(
                makeEvent(sub2, atSeconds(observedAt, 2), BillingEventType.SubscriptionCreated),
              )
              clock = atSeconds(observedAt, 5)
            },
          },
        )

        await refreshStoredSubscriptions(sql, provider, { plans: PLANS, now: () => clock })
        expect(await billing.get(groupId)).toMatchObject({
          providerSubscriptionId: sub2.id,
          status: Active,
        })
        expect(await countRows(sql, `billing_duplicate_subscriptions`)).toBe(0)
      })
    },
  )

  await t.step(`newer cancellation on the same subscription wins over stale read`, async () => {
    await withSchema(async (sql) => {
      const billing = new PostgresBillingRepository(sql, PLANS)
      const { groupId, sub } = await addGroupSub(sql, billing, `race_same`)
      const observedAt = atSeconds(T0, 100)
      let clock = observedAt
      // Return a changed copy so `refreshRow` calls `refreshSubscription` against the canceled row.
      const { provider } = providerReading(
        new Map([[sub.id, { ...sub, cancelAtPeriodEnd: true }]]),
        {
          onRead: async (subscriptionId) => {
            if (subscriptionId !== sub.id) return
            await billing.applyEvent(
              makeEvent(
                { ...sub, status: Canceled },
                atSeconds(observedAt, 1),
                BillingEventType.SubscriptionCanceled,
              ),
            )
            clock = atSeconds(observedAt, 5)
          },
        },
      )

      await refreshStoredSubscriptions(sql, provider, { plans: PLANS, now: () => clock })
      expect((await billing.get(groupId))?.status).toBe(Canceled)
    })
  })
})

Deno.test(`a handed-over group subscription refreshes to canceled without losing handover state`, async () => {
  await withSchema(async (sql) => {
    const newOwner = await insertUser(sql)
    const billing = new PostgresBillingRepository(sql, PLANS)
    const { groupId, owner: oldOwner, sub } = await addGroupSub(sql, billing, `handover`)
    await sql.begin(async (tx) => {
      await handOverBilling(tx, groupId)
      await tx`UPDATE groups SET owner_user_id = ${newOwner} WHERE id = ${groupId}`
      await tx`
        UPDATE group_members SET role = ${GroupRole.ADMIN}
        WHERE group_id = ${groupId} AND user_id = ${oldOwner}
      `
      await tx`
        INSERT INTO group_members (group_id, user_id, role)
        VALUES (${groupId}, ${newOwner}, ${GroupRole.OWNER})
        ON CONFLICT (group_id, user_id) DO UPDATE SET role = ${GroupRole.OWNER}
      `
    })

    const now = atSeconds(T0, 86_400)
    const { provider } = providerReading(new Map([[sub.id, { ...sub, status: Canceled }]]))
    await refreshStoredSubscriptions(sql, provider, { plans: PLANS, now: () => now })

    expect((await billing.get(groupId))?.status).toBe(Canceled)
    expect(await billing.handedOver(groupId)).toBe(true)
    expect(await billing.customerOf(groupId)).toBe(null)
    expect(await countRows(sql, `billing_duplicate_subscriptions`)).toBe(0)
    expect(await countOutbox(sql, PLAN_CHANGED, groupId)).toBe(2)
    expect(await groupCheckout(sql, groupId, provider, now)(newOwner)).toBe(`opened`)
  })
})

Deno.test(`a failed or throwing read leaves that plan intact and refreshes other subscriptions`, async () => {
  await withSchema(async (sql) => {
    const billing = new PostgresBillingRepository(sql, PLANS)
    const failResult = await addGroupSub(sql, billing, `fail_result`)
    const failThrow = await addGroupSub(sql, billing, `fail_throw`)
    const ok = await addGroupSub(sql, billing, `ok`)

    const { provider, reads } = providerReading(
      new Map([[ok.sub.id, { ...ok.sub, status: Canceled }]]),
      {
        failures: new Map<string, ReadFailure>([
          [failResult.sub.id, {
            kind: `result`,
            code: `network_error`,
            message: `secret@example.com`,
            status: 503,
          }],
          [failThrow.sub.id, { kind: `throw`, error: new Error(`secret token boom`) }],
        ]),
      },
    )
    const { log, lines } = capturingLogger()
    await refreshStoredSubscriptions(sql, provider, {
      plans: PLANS,
      batch: 2,
      log,
      now: () => atSeconds(T0, 60),
    })

    expect([...reads].sort()).toEqual([failResult.sub.id, failThrow.sub.id, ok.sub.id].sort())
    expect((await billing.get(failResult.groupId))?.status).toBe(Active)
    expect((await billing.get(failThrow.groupId))?.status).toBe(Active)
    expect((await billing.get(ok.groupId))?.status).toBe(Canceled)
    const serialized = JSON.stringify(lines)
    expect(serialized).toContain(failResult.sub.id)
    expect(serialized).toContain(failThrow.sub.id)
    expect(serialized).not.toContain(`secret@example.com`)
    expect(serialized).not.toContain(`secret token boom`)
  })
})

Deno.test(`unchanged active and past-due rows preserve grace history and avoid duplicate notices`, async () => {
  await withSchema(async (sql) => {
    const billing = new PostgresBillingRepository(sql, PLANS)
    const active = await addGroupSub(sql, billing, `unch_active`)
    const pastDue = await addGroupSub(
      sql,
      billing,
      `unch_pd`,
      { status: PastDue },
      BillingEventType.SubscriptionUpdated,
    )
    const newPastDue = await addGroupSub(sql, billing, `new_pd`)

    const [activeBefore] = await sql<{ updatedAt: Date; providerEventAt: Date }[]>`
      SELECT updated_at, provider_event_at FROM subscriptions WHERE group_id = ${active.groupId}
    `
    const [pdBefore] = await sql<
      { updatedAt: Date; pastDueSince: Date; graceAfter: Date | null }[]
    >`
      SELECT updated_at, past_due_since, grace_after
      FROM subscriptions WHERE group_id = ${pastDue.groupId}
    `
    expect(pdBefore.pastDueSince).toEqual(T0)
    expect(pdBefore.graceAfter).toBe(null)
    expect(await countOutbox(sql, PAYMENT_FAILED_MAIL, pastDue.groupId)).toBe(1)

    const t2 = atSeconds(T0, 2 * 86_400)
    const { provider } = providerReading(
      new Map([
        [active.sub.id, active.sub],
        [pastDue.sub.id, pastDue.sub],
        [newPastDue.sub.id, { ...newPastDue.sub, status: PastDue }],
      ]),
    )
    await refreshStoredSubscriptions(sql, provider, { plans: PLANS, now: () => t2 })

    const [activeAfter] = await sql<{ updatedAt: Date; providerEventAt: Date }[]>`
      SELECT updated_at, provider_event_at FROM subscriptions WHERE group_id = ${active.groupId}
    `
    const [pdAfter] = await sql<
      { updatedAt: Date; pastDueSince: Date; graceAfter: Date | null }[]
    >`
      SELECT updated_at, past_due_since, grace_after
      FROM subscriptions WHERE group_id = ${pastDue.groupId}
    `
    expect(activeAfter).toEqual(activeBefore)
    expect(pdAfter).toEqual(pdBefore)
    expect(await countOutbox(sql, PAYMENT_FAILED_MAIL, pastDue.groupId)).toBe(1)

    // Newly discovered past-due starts at observation so a late failure event can backdate it.
    const t1 = atSeconds(T0, 86_400)
    expect((await billing.get(newPastDue.groupId))?.pastDueSince).toEqual(t2)
    await billing.applyEvent(
      makeEvent({ ...newPastDue.sub, status: PastDue }, t1, BillingEventType.SubscriptionUpdated),
    )
    expect((await billing.get(newPastDue.groupId))?.pastDueSince).toEqual(t1)
  })
})

Deno.test(`unknown price on an active subscription keeps the stored plan without write loops`, async () => {
  await withSchema(async (sql) => {
    const billing = new PostgresBillingRepository(sql, PLANS)
    const { groupId, sub } = await addGroupSub(sql, billing, `unk_price`, { offer: FOUNDING_OFFER })
    const [{ updatedAt: updatedBefore }] = await sql<{ updatedAt: Date }[]>`
      SELECT updated_at FROM subscriptions WHERE group_id = ${groupId}
    `
    const { provider } = providerReading(
      new Map([[sub.id, { ...sub, planId: null, period: undefined, offer: undefined }]]),
    )
    await refreshStoredSubscriptions(sql, provider, {
      plans: PLANS,
      now: () => atSeconds(T0, 3600),
    })
    expect(await billing.get(groupId)).toMatchObject({
      planId: PRO_PLAN_ID,
      period: BillingPeriod.Monthly,
      founding: true,
      status: Active,
    })
    const [{ updatedAt: updatedAfter }] = await sql<{ updatedAt: Date }[]>`
      SELECT updated_at FROM subscriptions WHERE group_id = ${groupId}
    `
    expect(updatedAfter).toEqual(updatedBefore)

    const { provider: pdProvider } = providerReading(
      new Map([[sub.id, {
        ...sub,
        status: PastDue,
        planId: null,
        period: undefined,
        offer: undefined,
      }]]),
    )
    const { log, lines } = capturingLogger()
    await refreshStoredSubscriptions(sql, pdProvider, {
      plans: PLANS,
      log,
      now: () => atSeconds(T0, 7200),
    })
    expect(await billing.get(groupId)).toMatchObject({
      planId: PRO_PLAN_ID,
      period: BillingPeriod.Monthly,
      founding: true,
      status: PastDue,
    })
    expect(JSON.stringify(lines)).toContain(`price no plan maps to`)
  })
})

Deno.test(`a mismatched subscription id from the provider is skipped and logged`, async () => {
  await withSchema(async (sql) => {
    const billing = new PostgresBillingRepository(sql, PLANS)
    const { groupId, sub } = await addGroupSub(sql, billing, `expected`)
    const { provider } = providerReading(
      new Map([[sub.id, { ...sub, id: `sub_wrong`, status: Canceled }]]),
    )
    const { log, lines } = capturingLogger()
    await refreshStoredSubscriptions(sql, provider, {
      plans: PLANS,
      log,
      now: () => atSeconds(T0, 60),
    })

    expect((await billing.get(groupId))?.status).toBe(Active)
    expect(JSON.stringify(lines)).toContain(sub.id)
    expect(JSON.stringify(lines)).toContain(`sub_wrong`)
  })
})
