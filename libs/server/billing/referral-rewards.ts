import type postgres from "postgres"
import type { BillingProvider, PaidPayment } from "@spy4x/billing"
import type { Logger } from "@spy4x/platform/universal/logger"
import { ONE_DAY_IN_MILLISECONDS } from "@spy4x/platform/universal/time-constants"
import {
  BillingPeriod,
  findPlan,
  type Plan,
  PLANS,
  type ReferralRefusalCode,
  ReferralSide,
  ReferralStatus,
} from "@domain/billing"
import { lockActiveGroup } from "@server/groups/group-store.ts"
import type { JobHandler } from "@server/jobs/jobs.ts"
import { periodCharge } from "./fake-payments.ts"
import { notHandedOver } from "./seat-sync.ts"

/**
 * Rewards referrals: one member's monthly price of each group's own plan, capped at its own first
 * payment, as credit on its customer's balance at the payment provider. A zero first payment or a
 * payment currency that differs from the plan currency settles the side with amount 0 and no
 * provider call. The friend's group gets it after its first payment, the referrer's 31 days later,
 * once it has paid itself. A refunded or disputed first payment, or one card behind both groups,
 * refuses the referral instead. The friend's payment that counts is always the first one found,
 * stored with its customer, even after its group changed owner.
 *
 * **Never credited twice.** A credit's row is committed before the provider is called, one per
 * referral and side, holding exactly what is sent. While the provider has not confirmed it, each run
 * sends the same customer, amount and currency again with the same idempotency key, which the
 * provider answers with the same credit, whatever became of the referral. Stripe may forget a key
 * after 24 hours, so a row {@link RESEND_MS} old is never sent again: the next run marks it failed,
 * and an error names it for an operator.
 *
 * @module
 */

/** The worker's hourly job that rewards referrals. */
export const REFERRAL_REWARDS_JOB = `billing.referral-rewards`

/** How long after the friend's first payment the referrer is rewarded. */
const REFERRER_WAIT_MS = 31 * ONE_DAY_IN_MILLISECONDS

/** How long an unconfirmed credit is sent again: an hour less than Stripe surely keeps its key. */
const RESEND_MS = 23 * 3_600_000

/** How long a run starts new work: a worker holds a job for 60 seconds, a provider call takes 10. */
const RUN_MS = 40_000

/** What an idempotency key calls each side. */
const SIDE_KEYS: Record<ReferralSide, string> = {
  [ReferralSide.Friend]: `friend`,
  [ReferralSide.Referrer]: `referrer`,
}

/** A credit whose row is written and that the provider has not confirmed. */
interface StartedCredit {
  referralId: string
  side: ReferralSide
  customerId: string
  /** A `BIGINT`, which the driver reads as text. */
  amount: string
  currency: string
  startedAt: Date
}

/** One side of a pending referral that may be rewarded now. */
interface DueSide {
  referralId: string
  side: ReferralSide
  groupId: string
  firstPaidAt: Date | null
  /** The customer to credit. */
  customerId: string
  /** The customer whose first payment earns this credit: the one above, or the friend's that paid. */
  payerId: string
  planId: string | null
  /** Whether the group pays its plan's founding rate. */
  founding: boolean
  /** The customer whose first payment is compared: the referrer's, or the friend's that paid. */
  otherCustomerId: string | null
}

/** Why the friend's first payment earns no reward, or `null` when it does. */
function refusalOf(
  friend: PaidPayment,
  referrer: PaidPayment | null,
): ReferralRefusalCode | null {
  if (friend.amountRefunded > 0) return `payment_refunded`
  if (friend.disputed) return `payment_disputed`
  return friend.cardFingerprint && friend.cardFingerprint === referrer?.cardFingerprint
    ? `same_card`
    : null
}

/**
 * Settles the credits an earlier run left unconfirmed, then rewards every side that is due. A
 * refusal by the provider is logged and tried again by the next run; a side with nothing to credit
 * yet waits. Two runs at once are safe. Does nothing without a provider or with `referrals` off.
 */
export function referralRewardsJob(
  { sql, provider, referrals = false, log, plans = PLANS, now = () => new Date() }: {
    sql: postgres.Sql
    provider: BillingProvider | null
    referrals?: boolean
    log: Logger
    plans?: readonly Plan[]
    now?: () => Date
  },
): JobHandler {
  return async () => {
    if (!referrals || !provider?.readFirstPayment || !provider.creditBalance) return
    const runStart = now().getTime()
    const outOfTime = () => {
      if (now().getTime() - runStart < RUN_MS) return false
      log.info(`referral rewards stopped early; the next run continues`)
      return true
    }

    /** The customer's first payment; `undefined`, with a warning, when the provider refused. */
    const firstPayment = async (row: DueSide, customerId: string) => {
      const answer = await provider.readFirstPayment!({ customerId })
      if (answer.ok) return answer.value
      const { code, status } = answer.error
      log.warn(`referral payment not read`, {
        referralId: row.referralId,
        side: SIDE_KEYS[row.side],
        code,
        status,
      })
    }

    /** Sends a started credit and records the provider's confirmation. */
    const send = async (credit: StartedCredit) => {
      const { referralId, side } = credit
      const answer = await provider.creditBalance!({
        customerId: credit.customerId,
        amount: Number(credit.amount),
        currency: credit.currency,
        description: `Referral reward ${referralId}`,
        idempotencyKey: `referral:${referralId}:${SIDE_KEYS[side]}`,
      })
      if (!answer.ok) {
        const { code, status } = answer.error
        log.warn(`referral credit not confirmed`, {
          referralId,
          side: SIDE_KEYS[side],
          code,
          status,
        })
        return
      }
      // The referral before its credit, the order that starting a credit locks them in.
      await sql.begin(async (tx) => {
        if (side === ReferralSide.Referrer) {
          await tx`
            UPDATE referrals SET status = ${ReferralStatus.Rewarded}
            WHERE id = ${referralId} AND status = ${ReferralStatus.Pending}
          `
        }
        await tx`
          UPDATE referral_credits
          SET credited_at = ${now()}, provider_credit_id = ${answer.value.id}, failed_at = NULL
          WHERE referral_id = ${referralId} AND side = ${side} AND credited_at IS NULL
        `
      })
    }

    // The order changes every hour, so credits and referrals that wait on the provider for good
    // cannot keep a run that stops early from reaching the others.
    const hour = String(Math.floor(runStart / 3_600_000))
    const expired = await sql<Pick<StartedCredit, `referralId` | `side`>[]>`
      UPDATE referral_credits SET failed_at = ${now()}
      WHERE credited_at IS NULL AND failed_at IS NULL
        AND started_at <= ${new Date(runStart - RESEND_MS)}
      RETURNING referral_id, side
    `
    for (const { referralId, side } of expired) {
      log.error(`referral credit unconfirmed for 23 hours; settle it by hand (docs/billing.md)`, {
        referralId,
        side: SIDE_KEYS[side],
      })
    }

    const started = await sql<StartedCredit[]>`
      SELECT referral_id, side, customer_id, amount, currency, started_at FROM referral_credits
      WHERE credited_at IS NULL AND failed_at IS NULL
      ORDER BY md5(referral_id::text || ${hour}::text), side
    `
    for (const credit of started) {
      if (outOfTime()) return
      // It may have grown too old since the run began.
      if (now().getTime() - credit.startedAt.getTime() < RESEND_MS) await send(credit)
    }

    const due = await sql<DueSide[]>`
      WITH payable AS (
        SELECT subscriptions.group_id, subscriptions.provider_customer_id, subscriptions.plan_id,
          subscriptions.founding
        FROM subscriptions JOIN groups ON groups.id = subscriptions.group_id
        WHERE subscriptions.ever_active AND subscriptions.provider_customer_id IS NOT NULL
          AND groups.deleted_at IS NULL AND ${notHandedOver(sql)}
      )
      SELECT r.id AS referral_id, sides.side, payable.group_id, r.first_paid_at,
        payable.provider_customer_id AS customer_id, payable.plan_id, payable.founding,
        CASE sides.side WHEN ${ReferralSide.Friend}
          THEN COALESCE(r.paid_customer_id, payable.provider_customer_id)
          ELSE payable.provider_customer_id END AS payer_id,
        CASE sides.side WHEN ${ReferralSide.Friend} THEN referrer.provider_customer_id
          ELSE r.paid_customer_id END AS other_customer_id
      FROM referrals r
      CROSS JOIN (VALUES (${ReferralSide.Friend}::int), (${ReferralSide.Referrer}::int)) sides(side)
      JOIN payable ON payable.group_id =
        CASE sides.side WHEN ${ReferralSide.Friend} THEN r.referred_group_id
          ELSE r.referrer_group_id END
      LEFT JOIN subscriptions referrer ON referrer.group_id = r.referrer_group_id
      WHERE r.status = ${ReferralStatus.Pending}
        AND (sides.side = ${ReferralSide.Friend}
          OR r.first_paid_at <= ${new Date(runStart - REFERRER_WAIT_MS)})
        AND NOT EXISTS (
          SELECT 1 FROM referral_credits c WHERE c.referral_id = r.id AND c.side = sides.side
        )
      ORDER BY md5(r.id::text || ${hour}::text), sides.side
    `
    for (const row of due) {
      if (outOfTime()) return
      const isFriend = row.side === ReferralSide.Friend
      const plan = row.planId ? findPlan(row.planId, plans) : null
      const monthly = plan && periodCharge(plan, BillingPeriod.Monthly, 1, row.founding)
      if (!monthly && row.firstPaidAt) continue

      const own = await firstPayment(row, row.payerId)
      if (own === undefined || !own && !isFriend) continue
      if (own && isFriend && !row.firstPaidAt) {
        const stored = await sql`
          UPDATE referrals SET first_paid_at = ${own.paidAt}, paid_customer_id = ${row.customerId}
          WHERE id = ${row.referralId} AND first_paid_at IS NULL
        `
        // Another run stored one meanwhile, perhaps an earlier owner's: the next run judges that.
        if (!stored.count) continue
      }
      const other = own && row.otherCustomerId ? await firstPayment(row, row.otherCustomerId) : null
      if (other === undefined) continue
      const friendPayment = isFriend ? own : other
      if (!friendPayment) {
        if (row.firstPaidAt) {
          log.warn(`referral payment is gone; no credit is given`, {
            referralId: row.referralId,
            side: SIDE_KEYS[row.side],
          })
        }
        continue
      }
      const refusal = refusalOf(friendPayment, isFriend ? other : own)
      if (refusal) {
        await sql`
          UPDATE referrals SET status = ${ReferralStatus.Refused}, status_reason = ${refusal}
          WHERE id = ${row.referralId} AND status = ${ReferralStatus.Pending}
        `
        continue
      }
      if (!own || !plan || !monthly) continue
      const sameCurrency = own.currency.toUpperCase() === plan.currency.toUpperCase()
      if (!sameCurrency) {
        log.warn(`referral payment currency differs from plan currency; no credit is given`, {
          referralId: row.referralId,
          side: SIDE_KEYS[row.side],
          paymentCurrency: own.currency,
          planCurrency: plan.currency,
        })
      }
      const amount = sameCurrency ? Math.min(monthly, Math.max(0, own.amount)) : 0
      // The group may have been deleted, or changed owner, plan or founding rate, since it was
      // selected. A transfer of ownership and a deletion lock its row first, as this does, so one
      // still committing is waited for, and the second statement sees what it wrote. Everything
      // here locks the group, then the referral, then its credit, as the purge of deleted groups
      // does, so none can deadlock. All locks are gone before the provider is called.
      const [credit] = await sql.begin(async (tx) => {
        if (!await lockActiveGroup(tx, row.groupId)) return []
        const startedAt = now()
        const settledAt = amount === 0 ? startedAt : null
        const [inserted] = await tx<StartedCredit[]>`
          INSERT INTO referral_credits
            (referral_id, side, customer_id, amount, currency, started_at, credited_at)
          SELECT r.id, ${row.side}::int, ${row.customerId}, ${amount}::bigint, ${plan.currency},
            ${startedAt}::timestamptz, ${settledAt}::timestamptz
          FROM referrals r JOIN subscriptions ON subscriptions.group_id = ${row.groupId}
          WHERE r.id = ${row.referralId} AND r.status = ${ReferralStatus.Pending}
            AND subscriptions.provider_customer_id = ${row.customerId}
            AND subscriptions.plan_id = ${row.planId}
            AND subscriptions.founding = ${row.founding}
            AND subscriptions.ever_active AND ${notHandedOver(sql)}
          FOR UPDATE OF r
          ON CONFLICT (referral_id, side) DO NOTHING
          RETURNING referral_id, side, customer_id, amount, currency, started_at
        `
        if (inserted && amount === 0 && row.side === ReferralSide.Referrer) {
          await tx`
            UPDATE referrals SET status = ${ReferralStatus.Rewarded}
            WHERE id = ${row.referralId} AND status = ${ReferralStatus.Pending}
          `
        }
        return inserted ? [inserted] : []
      })
      if (credit && amount > 0) await send(credit)
    }
  }
}
