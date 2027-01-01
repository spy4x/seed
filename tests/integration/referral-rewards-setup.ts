import { expect } from "@std/expect"
import type postgres from "postgres"
import type { BillingProvider, CreditBalanceRequest, PaidPayment } from "@spy4x/billing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { ONE_DAY_IN_MILLISECONDS } from "@spy4x/platform/universal/time-constants"
import { BillingPeriod, ReferralSide, ReferralStatus } from "@domain/billing"
import { PostgresGroupRepository } from "@server/groups/postgres-group-repository.ts"
import { referralRewardsJob } from "@server/billing/referral-rewards.ts"
import type { JobHandler } from "@server/jobs/jobs.ts"
import { TEST_PLANS, TEST_PRO_PLAN } from "../../libs/domain/billing/test-plans.ts"
import { insertUser, withSchema } from "./group-team.ts"
import { capturingLogger } from "./job-logs.ts"

/**
 * What the referral rewards tests share: a provider that records what it was asked, a job to run at
 * a given time, and referrals of paying groups.
 */

export const HOUR = 3_600_000
/** When the friend's group first paid, in every test. */
export const PAID_AT = new Date(`2027-03-01T10:00:00.000Z`)
export const HOUR_LATER = new Date(PAID_AT.getTime() + HOUR)
export const DAY_31 = new Date(PAID_AT.getTime() + 31 * ONE_DAY_IN_MILLISECONDS)

const FAILED = {
  ok: false,
  error: { code: `provider_error`, message: `Stripe answered 500: secret detail`, status: 500 },
} as const

export function payment(changes: Partial<PaidPayment> = {}): PaidPayment {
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
export async function withRewards(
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
export async function referral(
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

export async function statusOf(sql: postgres.Sql, id: string) {
  const [row] = await sql<{ status: ReferralStatus; statusReason: string | null }[]>`
    SELECT status, status_reason FROM referrals WHERE id = ${id}
  `
  return [row.status, row.statusReason]
}

export async function creditsOf(sql: postgres.Sql, id: string) {
  return await sql<
    { side: ReferralSide; creditedAt: Date | null; failedAt: Date | null; amount: string }[]
  >`
    SELECT side, credited_at, failed_at, amount FROM referral_credits
    WHERE referral_id = ${id} ORDER BY side
  `
}

/** Waits until `count` connections wait for a lock, or `isOver` says nothing is left to wait for. */
export async function lockWaiters(
  sql: postgres.Sql,
  count: number,
  isOver: () => boolean = () => false,
): Promise<void> {
  const deadline = Date.now() + 15_000
  while (!isOver()) {
    const rows = await sql`
      SELECT 1 FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock'
    `
    if (rows.length >= count) return
    if (Date.now() > deadline) throw new Error(`${count} connections never waited for a lock`)
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
}
