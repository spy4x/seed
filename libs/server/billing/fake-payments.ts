import type postgres from "postgres"
import { ONE_DAY_IN_MILLISECONDS } from "@spy4x/platform/universal/time-constants"
import {
  BILLING_AUDIT_EVENTS,
  BillingPeriod,
  BillingStatus,
  findPlan,
  type Plan,
  PLANS,
  priceOf,
} from "@domain/billing"

/** A subscription's last payment as the development provider answers it. */
export interface FakePayment {
  /** In the currency's smallest unit. */
  amount: number
  paidAt: Date
  /** Whether an operator refunded it. */
  refunded: boolean
}

/** The last payment of the subscription with this provider id, or `null` when it paid nothing. */
export type FakePayments = (subscriptionId: string) => Promise<FakePayment | null>

/** The first payment of the customer with this provider id, or `null` when it paid nothing. */
export type FakeFirstPayments = (
  customerId: string,
) => Promise<FakePayment & { subscriptionId: string } | null>

/**
 * What one `period` of `plan` costs a subscription of `seats` members, in the plan's currency's
 * smallest unit: the price once per member on a per-member plan, once otherwise. `null` when the
 * plan is not sold for that period. With `founding`, the price is the plan's founding rate if it
 * has one.
 */
export function periodCharge(
  plan: Plan,
  period: BillingPeriod,
  seats: number,
  founding = false,
): number | null {
  const price = priceOf(plan, period, founding)
  return price === null ? null : price * (plan.perSeat ? seats : 1)
}

/** How long each billing period lasts in the development provider. */
const PERIOD_MS: Record<BillingPeriod, number> = {
  [BillingPeriod.Monthly]: 30 * ONE_DAY_IN_MILLISECONDS,
  [BillingPeriod.Yearly]: 365 * ONE_DAY_IN_MILLISECONDS,
}

/** Whether an operator's refund of subscription `s`'s payment is on record. */
function refundOnRecord(sql: postgres.Sql): postgres.PendingQuery<postgres.Row[]> {
  return sql`EXISTS (
    SELECT 1 FROM auth_audits a
    WHERE a.event_type = ${BILLING_AUDIT_EVENTS.paymentRefunded}
      AND strpos(a.identifier, ' obj:pi_fake_' || s.provider_subscription_id || ' ') > 0
  )`
}

/**
 * The development provider's payments, read from this app's own subscription rows, so the admin's
 * customer page tells the same story as the rest of the record. A trial, or a subscription never
 * active, has paid nothing. Otherwise the last payment is the plan's price for the subscription's
 * seats, at the start of the current period; for a past-due one, the period before the charge
 * that failed. It is refunded when the operator's refund of it is on record. Development only: real
 * Stripe answers for itself.
 */
export function postgresFakePayments(sql: postgres.Sql): FakePayments {
  return async (subscriptionId) => {
    const [row] = await sql<{
      status: BillingStatus
      planId: string | null
      quantity: number | null
      billingPeriod: BillingPeriod | null
      everActive: boolean
      currentPeriodEnd: Date | null
      pastDueSince: Date | null
      providerEventAt: Date
      refunded: boolean
    }[]>`
      SELECT s.status, s.plan_id, s.quantity, s.billing_period, s.ever_active, s.current_period_end,
        s.past_due_since, s.provider_event_at,
        ${refundOnRecord(sql)} AS refunded
      FROM subscriptions s WHERE s.provider_subscription_id = ${subscriptionId}
      LIMIT 1
    `
    const plan = row?.planId ? findPlan(row.planId) : null
    if (!row || !plan || !row.everActive || row.status === BillingStatus.Trialing) return null
    const period = row.billingPeriod ?? BillingPeriod.Monthly
    const amount = periodCharge(plan, period, row.quantity ?? 1)
    if (amount === null) return null
    const due = row.status === BillingStatus.PastDue ? row.pastDueSince : row.currentPeriodEnd
    return {
      amount,
      paidAt: due ? new Date(due.getTime() - PERIOD_MS[period]) : row.providerEventAt,
      refunded: row.refunded,
    }
  }
}

/**
 * The development provider's first payment of a customer, read as {@link postgresFakePayments}
 * does: the charge for one period of the customer's plan, paid when its subscription first became
 * active. A customer whose subscription was never active has paid nothing.
 */
export function postgresFakeFirstPayments(
  sql: postgres.Sql,
  plans: readonly Plan[] = PLANS,
): FakeFirstPayments {
  return async (customerId) => {
    const [row] = await sql<{
      subscriptionId: string
      planId: string | null
      quantity: number | null
      billingPeriod: BillingPeriod | null
      paidAt: Date
      refunded: boolean
    }[]>`
      SELECT s.provider_subscription_id AS subscription_id, s.plan_id, s.quantity, s.billing_period,
        COALESCE(s.active_since, s.provider_event_at) AS paid_at,
        ${refundOnRecord(sql)} AS refunded
      FROM subscriptions s WHERE s.provider_customer_id = ${customerId} AND s.ever_active
      ORDER BY paid_at
      LIMIT 1
    `
    const plan = row?.planId ? findPlan(row.planId, plans) : null
    const amount = plan &&
      periodCharge(plan, row.billingPeriod ?? BillingPeriod.Monthly, row.quantity ?? 1)
    if (!amount) return null
    const { subscriptionId, paidAt, refunded } = row
    return { subscriptionId, amount, paidAt, refunded }
  }
}
