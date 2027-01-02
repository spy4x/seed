/** Pure state derivation for the group Billing tab, including ownership-transfer handovers. */
import {
  BillingStatus,
  cancellationEndsAt,
  endsWithinPeriod,
  FREE_PLAN_ID,
  type GroupBilling,
  isEnding,
} from "@domain/billing"

/** Which of the tab's states a group's billing is in; `data-state` names it for the tests. */
export enum BillingState {
  /** This deployment takes no payments. */
  OFF = "off",
  FREE = "free",
  TRIAL = "trial",
  PRO = "pro",
  /** Cancelled at the end of its period, or on a date. */
  ENDING = "ending",
  PAST_DUE = "past-due",
  /** An operator gave the group its plan: nothing to buy while the gift lasts. */
  GIFT = "gift",
  /** The group bought its plan with one payment: nothing to subscribe to. */
  OWNED = "owned",
}

/**
 * The state `GroupBillingPanel` draws for `billing`. An owned plan wins over a gift, and a gift
 * over any subscription, so no checkout or renewal is offered for a plan the group already has.
 */
export function billingState(billing: GroupBilling): BillingState {
  if (!billing.enabled) return BillingState.OFF
  if (billing.owned) return BillingState.OWNED
  if (billing.gift) return BillingState.GIFT
  return subscriptionState(billing)
}

/** The state the subscription alone puts the tab in, gift or not: it decides the portal rows. */
export function subscriptionState(billing: GroupBilling): BillingState {
  if (!billing.enabled) return BillingState.OFF
  // After a transfer, the old owner's past-due plan must fall through to checkout, not recovery.
  if (!billing.subscribed) return BillingState.FREE
  if (billing.status === BillingStatus.PastDue) return BillingState.PAST_DUE
  if (billing.planId === FREE_PLAN_ID) return BillingState.FREE
  if (isEnding(billing)) return BillingState.ENDING
  if (billing.status === BillingStatus.Trialing) return BillingState.TRIAL
  return BillingState.PRO
}

export interface HandoverState {
  /** The billing view belongs to a group transferred from a previous owner. */
  active: boolean
  /** The previous owner's subscription still renews, so checkout returns 409. */
  blocked: boolean
  /** Days of handover trial to promise when `active` is true; `null` outside a handover. */
  trialDays: number | null
  /** When a transferred ending plan loses access, or `null` when none should be shown. */
  endsAt: Date | null
}

/**
 * Derives handover checkout rules from `billing` and the offered `paidPlanId`. Uses
 * `endsWithinPeriod` and `cancellationEndsAt` so Stripe's `cancel_at` matches the checkout API and
 * `accessEndsAt`.
 */
export function handoverState(billing: GroupBilling, paidPlanId: string): HandoverState {
  if (billing.handoverTrialDays === undefined) {
    return { active: false, blocked: false, trialDays: null, endsAt: null }
  }
  const ending = endsWithinPeriod(billing)
  const blocked = billing.status !== null && billing.status !== BillingStatus.Canceled && !ending
  const trialDays = billing.hasCustomer ? 0 : billing.handoverTrialDays
  if (blocked || !ending || billing.planId !== paidPlanId) {
    return { active: true, blocked, trialDays, endsAt: null }
  }
  const cancelEnd = cancellationEndsAt(billing)
  const endsAt = billing.status === BillingStatus.Active
    ? cancelEnd
    : billing.status === BillingStatus.Trialing
    ? earlierDate(billing.trialEnd, cancelEnd)
    : null
  return { active: true, blocked, trialDays, endsAt }
}

function earlierDate(a: Date | null, b: Date | null): Date | null {
  if (a === null) return b
  if (b === null) return a
  return a.getTime() < b.getTime() ? a : b
}
