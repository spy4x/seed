/**
 * The billings the Billing tab's tests draw: one per state of the tab, as the owner reads it. Kept
 * apart from the tests so each test file stays small enough to read whole. The plans those tests
 * build stay in the test file, since only a test may import the test catalog.
 */
import {
  BillingNoticeKind,
  BillingPeriod,
  BillingStatus,
  FREE_PLAN_ID,
  type GroupBilling,
  PRO_PLAN_ID,
} from "@domain/billing"

export const NOW = new Date("2026-10-21T12:00:00Z")

export const FREE_OWNER: GroupBilling = {
  enabled: true,
  planId: FREE_PLAN_ID,
  ownerPlanId: null,
  status: null,
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  cancelAt: null,
  trialEnd: null,
  notice: null,
  owned: false,
  canManage: true,
  subscribed: false,
  hasCustomer: false,
  seatPrice: null,
  founding: false,
  foundingOffer: null,
  period: null,
  gift: null,
  referralCode: null,
  products: [],
  purchases: [],
  notesUsed: null,
  membersUsed: null,
}

/** A group with no subscription given Pro until 15 January at midnight in Bangkok. */
export const GIFT_OWNER: GroupBilling = {
  ...FREE_OWNER,
  planId: PRO_PLAN_ID,
  gift: { planId: PRO_PLAN_ID, endsAt: new Date("2027-01-14T17:00:00Z") },
}

export const PRO_OWNER: GroupBilling = {
  ...FREE_OWNER,
  planId: PRO_PLAN_ID,
  status: BillingStatus.Active,
  currentPeriodEnd: new Date("2026-11-04T00:00:00Z"),
  subscribed: true,
  hasCustomer: true,
  seatPrice: { seats: 6, amount: 900, currency: "EUR", period: BillingPeriod.Monthly },
  period: BillingPeriod.Monthly,
}

/** What makes a subscription a trial ending on 31 October. */
export const TRIAL_STATE = {
  status: BillingStatus.Trialing,
  trialEnd: new Date("2026-10-31T12:00:00Z"),
  currentPeriodEnd: new Date("2026-10-31T12:00:00Z"),
}

export const TRIAL_OWNER: GroupBilling = { ...PRO_OWNER, ...TRIAL_STATE }

export const ENDING_OWNER: GroupBilling = { ...PRO_OWNER, cancelAtPeriodEnd: true }

export const PAST_DUE_OWNER: GroupBilling = {
  ...PRO_OWNER,
  status: BillingStatus.PastDue,
  notice: {
    kind: BillingNoticeKind.PaymentFailed,
    at: new Date("2026-10-28T00:00:00Z"),
    daysLeft: 7,
  },
}

/** The same billing as a member who is not the owner reads it: no notice, no way to change or buy. */
export function asMember(billing: GroupBilling): GroupBilling {
  return { ...billing, canManage: false, notice: null, products: [] }
}

/** A yearly subscriber at €40.00 a member a year. */
export const YEARLY_OWNER: GroupBilling = {
  ...PRO_OWNER,
  seatPrice: { seats: 6, amount: 4000, currency: "EUR", period: BillingPeriod.Yearly },
  period: BillingPeriod.Yearly,
}
