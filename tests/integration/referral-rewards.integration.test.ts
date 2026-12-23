/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import type { BillingProvider, CreditBalanceRequest, PaidPayment } from "@spy4x/billing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { ONE_DAY_IN_MILLISECONDS } from "@spy4x/platform/universal/time-constants"
import {
  BILLING_AUDIT_EVENTS,
  BillingPeriod,
  type Plan,
  ReferralSide,
  ReferralStatus,
} from "@domain/billing"
import { PostgresGroupRepository } from "@server/groups/postgres-group-repository.ts"
import { REFERRAL_REWARDS_JOB, referralRewardsJob } from "@server/billing/referral-rewards.ts"
import { createFakeBilling } from "@server/billing/setup.ts"
import { postgresFakeFirstPayments } from "@server/billing/fake-payments.ts"
import { enqueueJob, type JobHandler } from "@server/jobs/jobs.ts"
import { createOutboxProcessor } from "@server/jobs/wiring.ts"
import { TEST_PLANS, TEST_PRO_PLAN } from "../../libs/domain/billing/test-plans.ts"
import { insertUser, withSchema } from "./group-team.ts"
import { capturingLogger } from "./job-logs.ts"
import { JOBS_ON_TEST_PLANS } from "./jobs-on-test-plans.ts"

const HOUR = 3_600_000
/** When the friend's group first paid, in every test. */
const PAID_AT = new Date(`2027-03-01T10:00:00.000Z`)
const HOUR_LATER = new Date(PAID_AT.getTime() + HOUR)
const DAY_31 = new Date(PAID_AT.getTime() + 31 * ONE_DAY_IN_MILLISECONDS)

const FAILED = {
  ok: false,
  error: { code: `provider_error`, message: `Stripe answered 500: secret detail`, status: 500 },
} as const

function payment(changes: Partial<PaidPayment> = {}): PaidPayment {
  return {
    id: `pi_${uuidV7()}`,
    invoiceId: `in_1`,
    amount: 900,
    currency: `EUR`,
    decimals: 2,
    paidAt: PAID_AT,
    amountRefunded: 0,
    refunded: false,
    disputed: false,
    cardFingerprint: null,
    ...changes,
  }
}

/**
 * Two provider calls that keep what they were asked. A key credits once, however often it is sent,
 * and refuses other parameters, as Stripe does. `creditMode` refuses a customer's credit, or gives
 * it and then dies before answering, as a killed worker sees it.
 */
function recordingProvider() {
  const payments = new Map<string, PaidPayment | null>()
  const unreadable = new Set<string>()
  const creditMode = new Map<string, `refuse` | `lose-answer`>()
  const reads: string[] = []
  const sent: CreditBalanceRequest[] = []
  const credited = new Map<string, { id: string; request: CreditBalanceRequest }>()
  let onRead: () => void | Promise<void> = () => {}
  const provider = {
    async readFirstPayment({ customerId }: { customerId: string }) {
      reads.push(customerId)
      await onRead()
      return unreadable.has(customerId)
        ? FAILED
        : { ok: true as const, value: payments.get(customerId) ?? null }
    },
    async creditBalance(request: CreditBalanceRequest) {
      sent.push(request)
      // Lets a second run in between the two halves of this one.
      await new Promise((resolve) => setTimeout(resolve, 5))
      const mode = creditMode.get(request.customerId)
      if (mode === `refuse`) return FAILED
      const known = credited.get(request.idempotencyKey)
      if (known) expect(request).toEqual(known.request)
      const credit = known ?? { id: `cbtxn_${uuidV7()}`, request }
      credited.set(request.idempotencyKey, credit)
      if (mode === `lose-answer`) throw new Error(`the worker died`)
      return {
        ok: true as const,
        value: { id: credit.id, amount: request.amount, currency: request.currency, decimals: 2 },
      }
    },
  } as unknown as BillingProvider
  /** What each customer's balance got, in cents. */
  const balances = () =>
    Object.fromEntries(
      [...credited.values()].map(({ request }) => [request.customerId, request.amount]),
    )
  return {
    provider,
    payments,
    unreadable,
    creditMode,
    reads,
    sent,
    credited,
    balances,
    onRead: (does: typeof onRead) => onRead = does,
  }
}

type Provider = ReturnType<typeof recordingProvider>

/** A database, a provider and a job to run at a given time on the test plans. */
async function withRewards(
  body: (test: {
    sql: postgres.Sql
    stripe: Provider
    logs: Record<string, unknown>[]
    runAt: (
      now: Date | (() => Date),
      options?: Partial<Parameters<typeof referralRewardsJob>[0]>,
    ) => Promise<void>
  }) => Promise<void>,
): Promise<void> {
  await withSchema(async (sql) => {
    const stripe = recordingProvider()
    const { lines, log } = capturingLogger()
    await body({
      sql,
      stripe,
      logs: lines,
      runAt: async (now, options = {}) => {
        await referralRewardsJob({
          sql,
          provider: stripe.provider,
          referrals: true,
          log,
          plans: TEST_PLANS,
          now: typeof now === `function` ? now : () => now,
          ...options,
        })({} as Parameters<JobHandler>[0])
      },
    })
  })
}

/** A group of a new person with a paid subscription billed to `customerId`; `null` for none. */
async function group(
  sql: postgres.Sql,
  customerId: string | null,
  subscription: { planId?: string | null; quantity?: number; period?: BillingPeriod } = {},
): Promise<string> {
  const id = uuidV7()
  await new PostgresGroupRepository(sql).ensureFirst({ id, name: `Group` }, await insertUser(sql))
  if (customerId === null) return id
  const { planId = TEST_PRO_PLAN.id, quantity = 1, period = BillingPeriod.Monthly } = subscription
  await sql`
    INSERT INTO subscriptions (group_id, provider_subscription_id, plan_id, status, ever_active,
      provider_event_at, provider_event_rank, provider_customer_id, quantity, billing_period,
      active_since)
    VALUES (${id}, ${`sub_${customerId}`}, ${planId}, 2, TRUE, ${PAID_AT}, 1, ${customerId},
      ${quantity}, ${period}, ${PAID_AT})
  `
  return id
}

/**
 * A pending referral of two paying groups whose customers are `<name>-friend` and
 * `<name>-referrer`, both with a clean first payment at the provider.
 */
async function referral(
  sql: postgres.Sql,
  stripe: Provider,
  name = `a`,
  id = uuidV7(),
): Promise<{ id: string; friend: string; referrer: string }> {
  const friend = await group(sql, `${name}-friend`)
  const referrer = await group(sql, `${name}-referrer`)
  stripe.payments.set(`${name}-friend`, payment())
  stripe.payments.set(`${name}-referrer`, payment())
  await sql`
    INSERT INTO referrals (id, referrer_group_id, referred_group_id, status, created_at)
    VALUES (${id}, ${referrer}, ${friend}, ${ReferralStatus.Pending}, ${PAID_AT})
  `
  return { id, friend, referrer }
}

async function statusOf(sql: postgres.Sql, id: string) {
  const [row] = await sql<{ status: ReferralStatus; statusReason: string | null }[]>`
    SELECT status, status_reason FROM referrals WHERE id = ${id}
  `
  return [row.status, row.statusReason]
}

async function creditsOf(sql: postgres.Sql, id: string) {
  return await sql<
    { side: ReferralSide; creditedAt: Date | null; failedAt: Date | null; amount: string }[]
  >`
    SELECT side, credited_at, failed_at, amount FROM referral_credits
    WHERE referral_id = ${id} ORDER BY side
  `
}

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

Deno.test("each side gets one month of its own plan: per member, and monthly for a yearly payer", async () => {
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
      .toEqual([[`a-friend`, 2700, `EUR`], [`a-referrer`, 1500, `USD`]])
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

Deno.test("a side another run credited, or a referral closed, during the read is not credited", async () => {
  await withRewards(async ({ sql, stripe, runAt }) => {
    const { id } = await referral(sql, stripe)
    /** Does `other` once, while the next run waits for its first answer. */
    const during = (other: () => Promise<unknown>) =>
      stripe.onRead(async () => {
        stripe.onRead(() => {})
        await other()
      })
    during(() => runAt(HOUR_LATER))
    await runAt(HOUR_LATER)
    expect(stripe.sent.map((credit) => credit.idempotencyKey)).toEqual([`referral:${id}:friend`])

    during(() => sql`UPDATE referrals SET status = ${ReferralStatus.Revoked} WHERE id = ${id}`)
    await runAt(DAY_31)
    expect(stripe.sent).toHaveLength(1)
    expect(await statusOf(sql, id)).toEqual([ReferralStatus.Revoked, null])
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
      const settings = [undefined, undefined, undefined, undefined, undefined] as const
      await createOutboxProcessor(
        sql,
        { store: {} as never, sender: {} as never, brand: { webAppUrl: `` }, log: () => {} },
        stripe.provider,
        null,
        0,
        true,
        null,
        JOBS_ON_TEST_PLANS,
        ...settings,
        ...settings,
        null,
        undefined,
        capturingLogger().log,
        undefined,
        referrals,
      ).drainOnce()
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
