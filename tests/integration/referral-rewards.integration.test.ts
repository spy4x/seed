/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import type { BillingProvider, PaidPayment } from "@spy4x/billing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { ONE_DAY_IN_MILLISECONDS } from "@spy4x/platform/universal/time-constants"
import {
  BILLING_AUDIT_EVENTS,
  BillingPeriod,
  BillingStatus,
  type Plan,
  ReferralSide,
  ReferralStatus,
} from "@domain/billing"
import { GroupRole } from "@domain/groups"
import { PostgresGroupRepository } from "@server/groups/postgres-group-repository.ts"
import { REFERRAL_REWARDS_JOB } from "@server/billing/referral-rewards.ts"
import { createFakeBilling } from "@server/billing/setup.ts"
import { postgresFakeFirstPayments } from "@server/billing/fake-payments.ts"
import { enqueueJob } from "@server/jobs/jobs.ts"
import { createOutboxProcessor } from "@server/jobs/wiring.ts"
import { TEST_PLANS, TEST_PRO_PLAN } from "../../libs/domain/billing/test-plans.ts"
import { insertUser } from "./group-team.ts"
import { capturingLogger } from "./job-logs.ts"
import { JOBS_ON_TEST_PLANS } from "./jobs-on-test-plans.ts"
import {
  creditsOf,
  DAY_31,
  HOUR,
  HOUR_LATER,
  lockWaiters,
  PAID_AT,
  payment,
  referral,
  statusOf,
  withRewards,
} from "./referral-rewards-setup.ts"

const PENDING = [ReferralStatus.Pending, null]
const REWARDED = [ReferralStatus.Rewarded, null]

Deno.test("the friend is credited once, after its first payment and not before", async () => {
  await withRewards(async ({ sql, stripe, runAt }) => {
    const { id } = await referral(sql, stripe)
    stripe.payments.set(`a-friend`, null)
    await runAt(PAID_AT)
    expect(stripe.sent).toEqual([])

    stripe.payments.set(`a-friend`, payment())
    await runAt(HOUR_LATER)
    expect(stripe.sent).toEqual([{
      customerId: `a-friend`,
      amount: 900,
      currency: `EUR`,
      description: `Referral reward ${id}`,
      idempotencyKey: `referral:${id}:friend`,
    }])
    expect(await creditsOf(sql, id)).toEqual([
      { side: ReferralSide.Friend, creditedAt: HOUR_LATER, failedAt: null, amount: `900` },
    ])
    const [stored] = await sql`SELECT first_paid_at, paid_customer_id FROM referrals`
    expect(stored).toEqual({ firstPaidAt: PAID_AT, paidCustomerId: `a-friend` })
    const [credit] = await sql`SELECT provider_credit_id FROM referral_credits`
    expect(credit.providerCreditId).toBe(stripe.credited.get(`referral:${id}:friend`)?.id)

    // Nothing is due before day 31, so the provider is not even asked.
    stripe.reads.length = 0
    await runAt(new Date(HOUR_LATER.getTime() + HOUR))
    expect(stripe.sent).toHaveLength(1)
    expect(stripe.reads).toEqual([])
    expect(await statusOf(sql, id)).toEqual(PENDING)
  })
})

Deno.test("the referrer is credited at 31 days exactly, not a millisecond before", async () => {
  await withRewards(async ({ sql, stripe, runAt }) => {
    const { id } = await referral(sql, stripe)
    await runAt(HOUR_LATER)
    await runAt(new Date(DAY_31.getTime() - 1))
    expect(stripe.balances()).toEqual({ "a-friend": 900 })
    expect(await statusOf(sql, id)).toEqual(PENDING)

    await runAt(DAY_31)
    expect(stripe.balances()).toEqual({ "a-friend": 900, "a-referrer": 900 })
    expect(stripe.sent[1].idempotencyKey).toBe(`referral:${id}:referrer`)
    expect(await statusOf(sql, id)).toEqual(REWARDED)
    await runAt(new Date(DAY_31.getTime() + HOUR))
    expect(stripe.sent).toHaveLength(2)
  })
})

const REFUSALS: [reason: string, friend: Partial<PaidPayment>, referrer: Partial<PaidPayment>][] = [
  [`payment_refunded`, { amountRefunded: 900, refunded: true }, {}],
  [`payment_refunded`, { amountRefunded: 1 }, {}],
  [`payment_disputed`, { disputed: true }, {}],
  [`same_card`, { cardFingerprint: `card_1` }, { cardFingerprint: `card_1` }],
]

Deno.test("a refund, a dispute or one shared card refuses the friend's credit", async () => {
  await withRewards(async ({ sql, stripe, runAt }) => {
    const ids: string[] = []
    for (const [index, [, friend, referrer]] of REFUSALS.entries()) {
      ids.push((await referral(sql, stripe, `r${index}`)).id)
      stripe.payments.set(`r${index}-friend`, payment(friend))
      stripe.payments.set(`r${index}-referrer`, payment(referrer))
    }
    await runAt(HOUR_LATER)
    for (const [index, [reason]] of REFUSALS.entries()) {
      expect(await statusOf(sql, ids[index])).toEqual([ReferralStatus.Refused, reason])
    }
    await runAt(DAY_31)
    expect(stripe.sent).toEqual([])
  })
})

Deno.test("a refund, a dispute or one shared card by day 31 refuses the referrer's credit", async () => {
  await withRewards(async ({ sql, stripe, runAt }) => {
    const ids: string[] = []
    for (const index of REFUSALS.keys()) ids.push((await referral(sql, stripe, `r${index}`)).id)
    await runAt(HOUR_LATER)
    expect(stripe.sent).toHaveLength(REFUSALS.length)
    for (const [index, [, friend, referrer]] of REFUSALS.entries()) {
      stripe.payments.set(`r${index}-friend`, payment(friend))
      stripe.payments.set(`r${index}-referrer`, payment(referrer))
    }
    await runAt(DAY_31)
    for (const [index, [reason]] of REFUSALS.entries()) {
      expect(await statusOf(sql, ids[index])).toEqual([ReferralStatus.Refused, reason])
    }
    // The friend keeps the credit it had.
    expect(stripe.sent).toHaveLength(REFUSALS.length)
  })
})

Deno.test("two payments with no card fingerprint, or two different ones, are both rewarded", async () => {
  await withRewards(async ({ sql, stripe, runAt }) => {
    await referral(sql, stripe, `none`)
    await referral(sql, stripe, `two`)
    stripe.payments.set(`two-friend`, payment({ cardFingerprint: `card_1` }))
    stripe.payments.set(`two-referrer`, payment({ cardFingerprint: `card_2` }))
    await runAt(HOUR_LATER)
    await runAt(DAY_31)
    expect(Object.keys(stripe.balances()).sort())
      .toEqual([`none-friend`, `none-referrer`, `two-friend`, `two-referrer`])
  })
})

Deno.test("a referrer that has not paid itself waits, however long, then gets its credit", async () => {
  await withRewards(async ({ sql, stripe, runAt }) => {
    const { id, referrer } = await referral(sql, stripe)
    // A trial: a customer and a subscription, and nothing paid.
    await sql`UPDATE subscriptions SET ever_active = FALSE WHERE group_id = ${referrer}`
    stripe.payments.set(`a-referrer`, null)
    await runAt(HOUR_LATER)
    stripe.reads.length = 0
    const later = new Date(DAY_31.getTime() + 100 * ONE_DAY_IN_MILLISECONDS)
    await runAt(later)
    expect(stripe.reads).toEqual([])

    // Active on a full discount: the provider has no payment of it.
    await sql`UPDATE subscriptions SET ever_active = TRUE WHERE group_id = ${referrer}`
    await runAt(later)
    expect(stripe.balances()).toEqual({ "a-friend": 900 })
    expect(await statusOf(sql, id)).toEqual(PENDING)

    stripe.payments.set(`a-referrer`, payment({ paidAt: later }))
    await runAt(later)
    expect(stripe.balances()).toEqual({ "a-friend": 900, "a-referrer": 900 })
    expect(await statusOf(sql, id)).toEqual(REWARDED)
  })
})

Deno.test("a credit whose answer was lost is sent again with the same key and amount", async () => {
  await withRewards(async ({ sql, stripe, runAt }) => {
    const { id, friend } = await referral(sql, stripe)
    stripe.creditMode.set(`a-friend`, `lose-answer`)
    await expect(runAt(HOUR_LATER)).rejects.toThrow(`the worker died`)
    expect((await creditsOf(sql, id))[0].creditedAt).toBeNull()

    // The group grew and changed customer, and the referral ended, before the next run.
    await sql`
      UPDATE subscriptions SET quantity = 5, provider_customer_id = 'other'
      WHERE group_id = ${friend}
    `
    await sql`UPDATE referrals SET status = ${ReferralStatus.Refused}`
    stripe.creditMode.clear()
    const lastChance = new Date(HOUR_LATER.getTime() + 23 * HOUR - 1)
    await runAt(lastChance)
    expect(stripe.sent).toHaveLength(2)
    expect(stripe.sent[1]).toEqual(stripe.sent[0])
    expect(stripe.credited.size).toBe(1)
    expect(await creditsOf(sql, id)).toEqual([
      { side: ReferralSide.Friend, creditedAt: lastChance, failedAt: null, amount: `900` },
    ])
  })
})

Deno.test("a credit unconfirmed for 23 hours fails once, naming itself, and is never sent again", async () => {
  await withRewards(async ({ sql, stripe, logs, runAt }) => {
    const { id } = await referral(sql, stripe)
    await runAt(HOUR_LATER)
    stripe.creditMode.set(`a-referrer`, `refuse`)
    await runAt(DAY_31)
    expect(stripe.sent).toHaveLength(2)

    stripe.creditMode.clear()
    const tooLate = new Date(DAY_31.getTime() + 23 * HOUR)
    await runAt(tooLate)
    await runAt(new Date(tooLate.getTime() + HOUR))
    expect(stripe.sent).toHaveLength(2)
    expect((await creditsOf(sql, id))[1]).toEqual(
      { side: ReferralSide.Referrer, creditedAt: null, failedAt: tooLate, amount: `900` },
    )
    expect(await statusOf(sql, id)).toEqual(PENDING)
    const errors = logs.filter((line) => line.level === `error`)
    expect(errors).toHaveLength(1)
    expect(errors[0]).toMatchObject({ referralId: id, side: `referrer` })
  })
})

Deno.test("a provider error on one referral stops no other, and the next run tries it again", async () => {
  await withRewards(async ({ sql, stripe, logs, runAt }) => {
    const refused = await referral(sql, stripe, `refused`)
    const unread = await referral(sql, stripe, `unread`)
    await referral(sql, stripe, `other-unread`)
    await referral(sql, stripe, `fine`)
    stripe.creditMode.set(`refused-friend`, `refuse`)
    stripe.unreadable.add(`unread-friend`)
    // One card cannot be ruled out while the referrer's payment cannot be read.
    stripe.unreadable.add(`other-unread-referrer`)
    await runAt(HOUR_LATER)
    expect(stripe.balances()).toEqual({ "fine-friend": 900 })
    const warnings = logs.filter((line) => line.level === `warn`)
    expect(warnings).toHaveLength(3)
    expect(warnings).toContainEqual(expect.objectContaining({ referralId: refused.id }))
    expect(warnings).toContainEqual(expect.objectContaining({ referralId: unread.id }))
    expect(JSON.stringify(logs)).not.toContain(`secret detail`)

    stripe.creditMode.clear()
    stripe.unreadable.clear()
    await runAt(new Date(HOUR_LATER.getTime() + HOUR))
    expect(stripe.balances()).toEqual({
      "fine-friend": 900,
      "other-unread-friend": 900,
      "refused-friend": 900,
      "unread-friend": 900,
    })
  })
})

Deno.test("the referrer gets nothing while the friend's payment is gone from the provider", async () => {
  await withRewards(async ({ sql, stripe, logs, runAt }) => {
    const { id } = await referral(sql, stripe)
    await runAt(HOUR_LATER)
    stripe.payments.set(`a-friend`, null)
    await runAt(DAY_31)
    expect(stripe.sent).toHaveLength(1)
    expect(await statusOf(sql, id)).toEqual(PENDING)
    expect(logs).toContainEqual(expect.objectContaining({ level: `warn`, referralId: id }))
  })
})

Deno.test("with referrals off, or no provider, nothing is read or credited", async () => {
  await withRewards(async ({ sql, stripe, runAt }) => {
    const { id } = await referral(sql, stripe)
    await runAt(HOUR_LATER, { referrals: false })
    await runAt(HOUR_LATER, { referrals: undefined })
    await runAt(HOUR_LATER, { provider: null })
    expect(stripe.reads).toEqual([])
    expect(await creditsOf(sql, id)).toEqual([])
  })
})

Deno.test("each side gets one month of its own plan: one member, and monthly for a yearly payer", async () => {
  await withRewards(async ({ sql, stripe, runAt }) => {
    const { friend, referrer } = await referral(sql, stripe)
    const yearly: Plan = {
      ...TEST_PRO_PLAN,
      id: `flat`,
      amount: 1500,
      yearlyAmount: 15_000,
      currency: `USD`,
      perSeat: false,
    }
    stripe.payments.set(`a-referrer`, payment({ amount: 15_000, currency: `USD` }))
    await sql`UPDATE subscriptions SET quantity = 3 WHERE group_id = ${friend}`
    await sql`
      UPDATE subscriptions
      SET plan_id = 'flat', quantity = 3, billing_period = ${BillingPeriod.Yearly}
      WHERE group_id = ${referrer}
    `
    const plans = [...TEST_PLANS, yearly]
    await runAt(HOUR_LATER, { plans })
    await runAt(DAY_31, { plans })
    expect(stripe.sent.map(({ customerId, amount, currency }) => [customerId, amount, currency]))
      .toEqual([[`a-friend`, 900, `EUR`], [`a-referrer`, 1500, `USD`]])
  })
})

const FOUNDING_PLAN: Plan = {
  ...TEST_PRO_PLAN,
  id: `launch`,
  yearlyAmount: 9000,
  founding: { places: 100, amount: 300, yearlyAmount: 3000 },
}
const FOUNDING_PLANS = [...TEST_PLANS, FOUNDING_PLAN]

Deno.test("only a group on a founding rate its plan has gets a month at that rate, yearly payers too", async () => {
  await withRewards(async ({ sql, stripe, runAt }) => {
    const a = await referral(sql, stripe, `a`)
    const b = await referral(sql, stripe, `b`)
    const plans = [...FOUNDING_PLANS, { ...FOUNDING_PLAN, id: `flat`, perSeat: false }]
    await sql`UPDATE subscriptions SET quantity = 3, founding = TRUE, plan_id = 'launch'`
    await sql`UPDATE subscriptions SET plan_id = 'flat', billing_period = ${BillingPeriod.Yearly} WHERE group_id = ${a.referrer}`
    await sql`UPDATE subscriptions SET founding = FALSE WHERE group_id = ${b.friend}`
    await sql`UPDATE subscriptions SET plan_id = ${TEST_PRO_PLAN.id} WHERE group_id = ${b.referrer}`
    for (const time of [HOUR_LATER, DAY_31]) await runAt(time, { plans })
    expect(stripe.balances()).toEqual({
      "a-friend": 300,
      "a-referrer": 300,
      "b-friend": 900,
      "b-referrer": 900,
    })
  })
})

Deno.test("a founding rate lost or gained during the read is priced by the next run, once", async () => {
  await withRewards(async ({ sql, stripe, runAt }) => {
    const lost = await referral(sql, stripe, `lost`)
    await referral(sql, stripe, `gained`)
    await sql`UPDATE subscriptions SET plan_id = 'launch', founding = group_id = ${lost.friend}`
    stripe.onRead(async () => {
      stripe.onRead(() => {})
      await sql`UPDATE subscriptions SET founding = NOT founding`
    })
    await runAt(HOUR_LATER, { plans: FOUNDING_PLANS })
    expect(stripe.balances()).toEqual({})
    for (const hours of [1, 2]) {
      await runAt(new Date(HOUR_LATER.getTime() + hours * HOUR), { plans: FOUNDING_PLANS })
      expect(stripe.balances()).toEqual({ "lost-friend": 900, "gained-friend": 300 })
      expect(stripe.sent).toHaveLength(2)
    }
  })
})

Deno.test("a founding credit whose answer was lost is sent again unchanged after the rate ends", async () => {
  await withRewards(async ({ sql, stripe, runAt }) => {
    const { id } = await referral(sql, stripe)
    await sql`UPDATE subscriptions SET plan_id = 'launch', founding = TRUE`
    stripe.creditMode.set(`a-friend`, `lose-answer`)
    await expect(runAt(HOUR_LATER, { plans: FOUNDING_PLANS })).rejects.toThrow(`the worker died`)
    await sql`UPDATE subscriptions SET founding = FALSE`
    stripe.creditMode.clear()
    await runAt(new Date(HOUR_LATER.getTime() + HOUR), { plans: FOUNDING_PLANS })
    expect(stripe.sent.map(({ amount }) => amount)).toEqual([300, 300])
    expect(stripe.sent[1]).toEqual(stripe.sent[0])
    expect(stripe.credited.size).toBe(1)
    expect((await creditsOf(sql, id)).map(({ amount }) => amount)).toEqual([`300`])
  })
})

Deno.test("a side on no priced plan waits, and is credited once it has one", async () => {
  await withRewards(async ({ sql, stripe, runAt }) => {
    const { id, friend } = await referral(sql, stripe)
    for (const planId of [null, `gone`, `free`]) {
      await sql`UPDATE subscriptions SET plan_id = ${planId} WHERE group_id = ${friend}`
      await runAt(HOUR_LATER)
    }
    expect(stripe.sent).toEqual([])
    // The 31 days still count from the payment.
    const [stored] = await sql`SELECT first_paid_at FROM referrals WHERE id = ${id}`
    expect(stored.firstPaidAt).toEqual(PAID_AT)
    await sql`UPDATE subscriptions SET plan_id = ${TEST_PRO_PLAN.id} WHERE group_id = ${friend}`
    await runAt(HOUR_LATER)
    expect(stripe.balances()).toEqual({ "a-friend": 900 })
  })
})

Deno.test("a handed-over customer is never credited, and day 31 still reads the one that paid", async () => {
  await withRewards(async ({ sql, stripe, runAt }) => {
    const handOver = (customer: string, groupId: string) =>
      sql`
        INSERT INTO billing_handed_over_customers (provider_customer_id, group_id)
        VALUES (${customer}, ${groupId})
      `
    const early = await referral(sql, stripe, `early`)
    await handOver(`early-friend`, early.friend)
    const late = await referral(sql, stripe, `late`)
    const referrer = await referral(sql, stripe, `ref`)
    await runAt(HOUR_LATER)
    expect(stripe.balances()).toEqual({ "late-friend": 900, "ref-friend": 900 })

    // The friend's new owner pays with a customer of their own; the first one was refunded.
    await handOver(`late-friend`, late.friend)
    await sql`
      UPDATE subscriptions SET provider_customer_id = 'new-owner' WHERE group_id = ${late.friend}
    `
    stripe.payments.set(`new-owner`, payment({ paidAt: DAY_31 }))
    stripe.payments.set(`late-friend`, payment({ amountRefunded: 900, refunded: true }))
    await handOver(`ref-referrer`, referrer.referrer)
    await runAt(DAY_31)
    expect(await statusOf(sql, late.id)).toEqual([ReferralStatus.Refused, `payment_refunded`])
    expect(await statusOf(sql, referrer.id)).toEqual(PENDING)
    expect(stripe.sent).toHaveLength(2)
  })
})

Deno.test("a trashed friend still rewards its referrer; a trashed referrer waits until restored", async () => {
  await withRewards(async ({ sql, stripe, runAt }) => {
    const friendGone = await referral(sql, stripe, `f`)
    const referrerGone = await referral(sql, stripe, `r`)
    const neverPaid = await referral(sql, stripe, `n`)
    await sql`UPDATE groups SET deleted_at = ${PAID_AT} WHERE id = ${neverPaid.friend}`
    await runAt(HOUR_LATER)
    expect(stripe.balances()).toEqual({ "f-friend": 900, "r-friend": 900 })

    await sql`
      UPDATE groups SET deleted_at = ${HOUR_LATER}
      WHERE id IN (${friendGone.friend}, ${referrerGone.referrer})
    `
    await runAt(DAY_31)
    expect(await statusOf(sql, friendGone.id)).toEqual(REWARDED)
    expect(await statusOf(sql, referrerGone.id)).toEqual(PENDING)

    await sql`UPDATE groups SET deleted_at = NULL WHERE id = ${referrerGone.referrer}`
    await runAt(new Date(DAY_31.getTime() + HOUR))
    expect(await statusOf(sql, referrerGone.id)).toEqual(REWARDED)
    expect(stripe.balances()).toEqual({
      "f-friend": 900,
      "f-referrer": 900,
      "r-friend": 900,
      "r-referrer": 900,
    })
  })
})

Deno.test("the referrer is rewarded though the friend's own credit failed", async () => {
  await withRewards(async ({ sql, stripe, runAt }) => {
    const { id } = await referral(sql, stripe)
    stripe.creditMode.set(`a-friend`, `refuse`)
    await runAt(HOUR_LATER)
    await runAt(new Date(HOUR_LATER.getTime() + 23 * HOUR))
    await runAt(DAY_31)
    expect(stripe.balances()).toEqual({ "a-referrer": 900 })
    expect(await statusOf(sql, id)).toEqual(REWARDED)
  })
})

Deno.test("two runs at once credit each side once", async () => {
  await withRewards(async ({ sql, stripe, runAt }) => {
    const { id } = await referral(sql, stripe)
    await Promise.all([runAt(HOUR_LATER), runAt(HOUR_LATER)])
    expect(stripe.credited.size).toBe(1)
    await Promise.all([runAt(DAY_31), runAt(DAY_31)])
    expect(stripe.credited.size).toBe(2)
    expect((await creditsOf(sql, id)).map((credit) => credit.creditedAt)).toEqual([
      HOUR_LATER,
      DAY_31,
    ])
    expect(await statusOf(sql, id)).toEqual(REWARDED)
  })
})

Deno.test("a run that settles a credit and one about to start it do not block each other", async () => {
  await withRewards(async ({ sql, stripe, runAt }) => {
    const { id } = await referral(sql, stripe)
    await runAt(HOUR_LATER)
    const { provider } = stripe
    const chosen = Promise.withResolvers<void>()
    const read = Promise.withResolvers<void>()
    const sent = Promise.withResolvers<void>()
    const answer = Promise.withResolvers<void>()
    const held = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    // The late run picks the referrer's side while it has no credit yet.
    const late = runAt(DAY_31, {
      provider: {
        ...provider,
        async readFirstPayment(request) {
          chosen.resolve()
          await read.promise
          return await provider.readFirstPayment!(request)
        },
      },
    })
    await Promise.race([late, chosen.promise])
    // The other run starts that credit and waits for the provider.
    const settling = runAt(DAY_31, {
      provider: {
        ...provider,
        async creditBalance(request) {
          sent.resolve()
          await answer.promise
          return await provider.creditBalance!(request)
        },
      },
    })
    await Promise.race([settling, sent.promise])
    // The late run gets the referral first, then the settling one asks for it.
    const holder = sql.begin(async (tx) => {
      await tx`SELECT 1 FROM referrals WHERE id = ${id} FOR UPDATE`
      held.resolve()
      await release.promise
    })
    const runs = Promise.allSettled([late, settling])
    try {
      await held.promise
      read.resolve()
      await lockWaiters(sql, 1)
      answer.resolve()
      await lockWaiters(sql, 2)
    } finally {
      for (const step of [read, answer, release]) step.resolve()
      await holder
    }
    expect((await runs).map((run) => run.status === `rejected` ? String(run.reason) : `done`))
      .toEqual([`done`, `done`])
    expect(stripe.balances()).toEqual({ "a-friend": 900, "a-referrer": 900 })
    expect(await statusOf(sql, id)).toEqual(REWARDED)
  })
})

Deno.test("a side another run credited, or a referral closed, during the read is not credited", async () => {
  await withRewards(async ({ sql, stripe, runAt }) => {
    const { id } = await referral(sql, stripe)
    /** Does `other` once, while the next run waits for its first answer. */
    const during = (other: () => Promise<unknown>) =>
      stripe.onRead(async () => {
        stripe.onRead(() => {})
        await other()
      })
    // Its first payment is on record, so only the credit itself stops the second run.
    await sql`UPDATE referrals SET first_paid_at = ${PAID_AT}, paid_customer_id = 'a-friend'`
    during(() => runAt(HOUR_LATER))
    await runAt(HOUR_LATER)
    expect(stripe.sent.map((credit) => credit.idempotencyKey)).toEqual([`referral:${id}:friend`])

    during(() => sql`UPDATE referrals SET status = ${ReferralStatus.Revoked} WHERE id = ${id}`)
    await runAt(DAY_31)
    expect(stripe.sent).toHaveLength(1)
    expect(await statusOf(sql, id)).toEqual([ReferralStatus.Revoked, null])
  })
})

/** The group's owner, and an admin who can take it over. Both keep a group of their own. */
async function ownerAndHeir(sql: postgres.Sql, groupId: string) {
  const repository = new PostgresGroupRepository(sql)
  const [{ ownerUserId: owner }] = await sql<{ ownerUserId: number }[]>`
    SELECT owner_user_id FROM groups WHERE id = ${groupId}
  `
  const heir = await insertUser(sql)
  await repository.create({ id: uuidV7(), name: `Other` }, owner)
  await sql`
    INSERT INTO group_members (group_id, user_id, role, added_by_user_id)
    VALUES (${groupId}, ${heir}, ${GroupRole.ADMIN}, ${owner})
  `
  return { repository, owner, heir }
}

Deno.test("a transfer of ownership still committing after the read stops the credit", async () => {
  await withRewards(async ({ sql, stripe, runAt }) => {
    const { id, friend } = await referral(sql, stripe)
    const { repository, owner, heir } = await ownerAndHeir(sql, friend)
    let finished = false
    const waiting = (count: number) => lockWaiters(sql, count, () => finished)
    const held = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    // The transfer locks the group, then waits for the heir's membership, held here.
    const holder = sql.begin(async (tx) => {
      await tx`SELECT 1 FROM group_members WHERE user_id = ${heir} FOR UPDATE`
      held.resolve()
      await release.promise
    })
    await held.promise
    let transfer: Promise<boolean> | undefined
    stripe.onRead(async () => {
      transfer ??= repository.transferOwnership(friend, heir, owner)
      await waiting(1)
    })
    const run = runAt(HOUR_LATER).finally(() => finished = true)
    try {
      await Promise.race([run, waiting(2)])
    } finally {
      release.resolve()
      await Promise.all([holder, run])
    }
    expect(await transfer).toBe(true)
    expect(await creditsOf(sql, id)).toEqual([])
    expect(stripe.balances()).toEqual({})
  })
})

Deno.test("a group deleted, or billed to another customer, during the read is not credited", async () => {
  await withRewards(async ({ sql, stripe, runAt }) => {
    const deleted = await referral(sql, stripe, `deleted`)
    const { repository, owner } = await ownerAndHeir(sql, deleted.friend)
    await sql`
      UPDATE subscriptions SET status = ${BillingStatus.Canceled} WHERE group_id = ${deleted.friend}
    `
    const moved = await referral(sql, stripe, `moved`)
    let done = false
    stripe.onRead(async () => {
      if (done) return
      done = true
      expect(await repository.softDelete(deleted.friend, owner)).not.toBeNull()
      await sql`
        UPDATE subscriptions SET provider_customer_id = 'new' WHERE group_id = ${moved.friend}
      `
    })
    await runAt(HOUR_LATER)
    expect(done).toBe(true)
    expect(stripe.balances()).toEqual({})
    expect(await statusOf(sql, deleted.id)).toEqual(PENDING)
  })
})

Deno.test("a plan that changes during the read is priced by the next run", async () => {
  await withRewards(async ({ sql, stripe, runAt }) => {
    const unpriced = await referral(sql, stripe, `unpriced`)
    const switched = await referral(sql, stripe, `switched`)
    let done = false
    stripe.onRead(async () => {
      if (done) return
      done = true
      await sql`UPDATE subscriptions SET plan_id = NULL WHERE group_id = ${unpriced.friend}`
      await sql`UPDATE subscriptions SET plan_id = 'launch', founding = TRUE WHERE group_id = ${switched.friend}`
    })
    await runAt(HOUR_LATER, { plans: FOUNDING_PLANS })
    expect(done).toBe(true)
    expect(stripe.balances()).toEqual({})
    expect(await statusOf(sql, unpriced.id)).toEqual(PENDING)
    await runAt(new Date(HOUR_LATER.getTime() + HOUR), { plans: FOUNDING_PLANS })
    expect(stripe.balances()).toEqual({ "switched-friend": 300 })
  })
})

Deno.test("after a hand-over, the friend's credit still depends on the payment that came first", async () => {
  await withRewards(async ({ sql, stripe, logs, runAt }) => {
    const ids: Record<string, string> = {}
    for (const name of [`refunded`, `gone`, `sound`]) {
      const { id, friend } = await referral(sql, stripe, name)
      ids[name] = id
      stripe.unreadable.add(`${name}-referrer`)
      // Stores the payment; the referrer's cannot be read, so nothing is credited yet.
      await runAt(HOUR_LATER)
      await sql`
        INSERT INTO billing_handed_over_customers (provider_customer_id, group_id)
        VALUES (${`${name}-friend`}, ${friend})
      `
      await sql`
        UPDATE subscriptions SET provider_customer_id = ${`${name}-heir`} WHERE group_id = ${friend}
      `
      stripe.payments.set(`${name}-heir`, payment())
    }
    stripe.payments.set(`refunded-friend`, payment({ amountRefunded: 900, refunded: true }))
    stripe.payments.set(`gone-friend`, null)
    stripe.unreadable.clear()
    logs.length = 0
    await runAt(HOUR_LATER)
    expect(stripe.balances()).toEqual({ "sound-heir": 900 })
    expect(await statusOf(sql, ids.refunded)).toEqual([ReferralStatus.Refused, `payment_refunded`])
    expect(await statusOf(sql, ids.gone)).toEqual(PENDING)
    expect(logs.filter((line) => line.level === `warn`))
      .toEqual([expect.objectContaining({ referralId: ids.gone })])
  })
})

Deno.test("a first payment another run stored during the read is judged by the next run", async () => {
  await withRewards(async ({ sql, stripe, runAt }) => {
    const { id } = await referral(sql, stripe)
    stripe.payments.set(`first`, payment({ disputed: true }))
    stripe.onRead(async () => {
      await sql`UPDATE referrals SET first_paid_at = ${PAID_AT}, paid_customer_id = 'first'`
    })
    await runAt(HOUR_LATER)
    expect(stripe.sent).toEqual([])
    await runAt(HOUR_LATER)
    expect(await statusOf(sql, id)).toEqual([ReferralStatus.Refused, `payment_disputed`])
  })
})

Deno.test("a credit that turns 23 hours old during a run is not sent, and the next run fails it", async () => {
  await withRewards(async ({ sql, stripe, runAt }) => {
    const { id } = await referral(sql, stripe)
    stripe.creditMode.set(`a-friend`, `refuse`)
    await runAt(HOUR_LATER)
    stripe.creditMode.clear()
    const limit = new Date(HOUR_LATER.getTime() + 23 * HOUR)
    // The run starts a millisecond before the limit; every later look at the clock is on it.
    let looks = 0
    await runAt(() => looks++ ? limit : new Date(limit.getTime() - 1))
    expect(stripe.sent).toHaveLength(1)
    expect((await creditsOf(sql, id))[0].failedAt).toBeNull()
    await runAt(limit)
    expect((await creditsOf(sql, id))[0].failedAt).toEqual(limit)
    expect(stripe.sent).toHaveLength(1)
  })
})

Deno.test("slow retries of unconfirmed credits all get their turn", async () => {
  await withRewards(async ({ sql, stripe, runAt }) => {
    for (const digit of [1, 2, 3, 4]) {
      await referral(sql, stripe, `g${digit}`, `0190b1c0-0000-7000-8000-00000000000${digit}`)
      stripe.creditMode.set(`g${digit}-friend`, `refuse`)
    }
    await runAt(HOUR_LATER)
    stripe.creditMode.delete(`g4-friend`)
    let clock = 0
    const provider: BillingProvider = {
      ...stripe.provider,
      creditBalance(request) {
        clock += 15_000
        return stripe.provider.creditBalance!(request)
      },
    }
    for (let hour = 2; hour < 12; hour++) {
      clock = PAID_AT.getTime() + hour * HOUR
      await runAt(() => new Date(clock), { provider })
    }
    expect(stripe.balances()).toEqual({ "g4-friend": 900 })
  })
})

Deno.test("a run stops early when the provider is slow, and later runs reach every referral", async () => {
  await withRewards(async ({ sql, stripe, runAt }) => {
    // Three referrals whose friend never has a payment on record, and one that does. Each read
    // takes 15 seconds, so a run starts three of them. Fixed ids fix the order of each hour.
    for (const digit of [1, 2, 3, 4]) {
      const id = `0190b1c0-0000-7000-8000-00000000000${digit}`
      await referral(sql, stripe, `g${digit}`, id)
      if (digit !== 4) stripe.payments.set(`g${digit}-friend`, null)
    }
    let clock = HOUR_LATER.getTime()
    stripe.onRead(() => void (clock += 15_000))
    await runAt(() => new Date(clock))
    expect(stripe.reads).toHaveLength(3)
    for (let hour = 2; hour < 12; hour++) {
      clock = PAID_AT.getTime() + hour * HOUR
      await runAt(() => new Date(clock))
    }
    expect(stripe.balances()).toEqual({ "g4-friend": 900 })
  })
})

Deno.test("the worker's processor runs the job with the referrals switch it was given", async () => {
  await withRewards(async ({ sql, stripe }) => {
    await referral(sql, stripe)
    const run = async (referrals: boolean) => {
      await enqueueJob(sql, REFERRAL_REWARDS_JOB, uuidV7(), { inMs: 0 })
      await createOutboxProcessor({
        sql,
        mail: { store: {} as never, sender: {} as never, brand: { webAppUrl: `` }, log: () => {} },
        provider: stripe.provider,
        jobs: JOBS_ON_TEST_PLANS,
        log: capturingLogger().log,
        referrals,
      }).drainOnce()
    }
    await run(false)
    expect(stripe.balances()).toEqual({})
    await run(true)
    expect(stripe.balances()).toEqual({ "a-friend": 900 })
  })
})

Deno.test("the development provider rewards both sides from the app's own rows", async () => {
  await withRewards(async ({ sql, stripe, runAt }) => {
    const { id, friend } = await referral(sql, stripe)
    const trial = await referral(sql, stripe, `trial`)
    await sql`UPDATE subscriptions SET ever_active = FALSE WHERE group_id = ${trial.friend}`
    const provider = createFakeBilling(
      `price_dev`,
      undefined,
      undefined,
      TEST_PLANS,
      undefined,
      postgresFakeFirstPayments(sql, TEST_PLANS),
    )
    await runAt(HOUR_LATER, { provider })
    await runAt(DAY_31, { provider })
    expect(await statusOf(sql, id)).toEqual(REWARDED)
    expect((await creditsOf(sql, id)).map((credit) => credit.amount)).toEqual([`900`, `900`])
    expect(await statusOf(sql, trial.id)).toEqual(PENDING)
    expect(await provider.readFirstPayment({ customerId: `trial-friend` }))
      .toEqual({ ok: true, value: null })

    // An operator's refund on record shows on the payment.
    await sql`
      INSERT INTO auth_audits (user_id, event_type, identifier)
      VALUES (${await insertUser(sql)}, ${BILLING_AUDIT_EVENTS.paymentRefunded},
        ${`group:${friend} obj:pi_fake_sub_a-friend sum:9`})
    `
    expect(await provider.readFirstPayment({ customerId: `a-friend` })).toMatchObject({
      ok: true,
      value: { paidAt: PAID_AT, amount: 900, amountRefunded: 900, refunded: true, disputed: false },
    })
  })
})
