import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { GroupRole } from "@domain/groups"
import {
  accessEndsAt,
  type AdminBillingActionKind,
  adminBillingActionRefusal,
  type AdminBillingCustomer,
  adminBillingStatus,
  BillingNoticeKind,
  billingNoticeKindOf,
  billingNoticeOf,
  BillingPeriod,
  BillingStatus,
  effectivePlanId,
  FREE_PLAN_ID,
  handoverTrialDays,
  planEndsIfCancelledAt,
  PRO_PLAN_ID,
  readGroupBilling,
  type StoredSubscription,
  toGroupBilling,
} from "./+lib.ts"
import { TEST_PLANS } from "./test-plans.ts"

const NOW = new Date("2026-11-01T12:00:00Z")
const PERIOD_END = new Date("2026-11-12T12:00:00Z")
/** A date set in Stripe that comes before, or after, the paid period's end. */
const SOONER = new Date("2026-11-05T12:00:00Z")
const LATER = new Date("2027-02-01T12:00:00Z")

/** A subscription Stripe ends on a date (`cancel_at`), with its period-end flag off. */
const dated = (overrides: Partial<StoredSubscription> = {}): StoredSubscription => ({
  groupId: "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111002",
  providerSubscriptionId: "sub_1",
  planId: PRO_PLAN_ID,
  status: BillingStatus.Active,
  currentPeriodEnd: PERIOD_END,
  cancelAtPeriodEnd: false,
  cancelAt: PERIOD_END,
  pastDueSince: null,
  trialEnd: null,
  quantity: 1,
  period: BillingPeriod.Monthly,
  everActive: true,
  ...overrides,
})

// https://github.com/spy4x/seed/issues/2641: such a subscription was shown as renewing.
describe("a subscription that ends on a date set in Stripe", () => {
  it("ends on that date, and renews once the date is taken back", () => {
    expect(accessEndsAt(dated())).toEqual(PERIOD_END)
    expect(accessEndsAt(dated({ cancelAt: LATER }))).toEqual(LATER)
    expect(accessEndsAt(dated({ currentPeriodEnd: null }))).toEqual(PERIOD_END)
    expect(accessEndsAt(dated({ cancelAt: null }))).toBeNull()
  })

  it("ends on the earlier date when it is cancelled at its period's end too", () => {
    expect(accessEndsAt(dated({ cancelAtPeriodEnd: true }))).toEqual(PERIOD_END)
    expect(accessEndsAt(dated({ cancelAtPeriodEnd: true, cancelAt: SOONER }))).toEqual(SOONER)
    expect(accessEndsAt(dated({ cancelAtPeriodEnd: true, cancelAt: LATER }))).toEqual(PERIOD_END)
  })

  it("keeps a trial's plan until the date or the trial's end, whichever comes first", () => {
    const trial = { status: BillingStatus.Trialing, trialEnd: PERIOD_END }
    expect(accessEndsAt(dated({ ...trial, cancelAt: SOONER }))).toEqual(SOONER)
    expect(accessEndsAt(dated({ ...trial, cancelAt: LATER }))).toEqual(PERIOD_END)
  })

  it("gives the free plan from that date on, even when the closing webhook is late", () => {
    const plan = (now: Date) => effectivePlanId(dated({ cancelAt: SOONER }), now, 7, TEST_PLANS)
    expect(plan(new Date(SOONER.getTime() - 1))).toBe(PRO_PLAN_ID)
    expect(plan(SOONER)).toBe(FREE_PLAN_ID)
  })

  it("tells the owner the plan is ending, with the date it ends", () => {
    expect(billingNoticeOf(dated({ cancelAt: SOONER }), NOW, 7)).toEqual({
      kind: BillingNoticeKind.PlanEnding,
      at: SOONER,
      daysLeft: 4,
    })
    expect(billingNoticeOf(dated({ cancelAt: LATER }), NOW, 7)?.at).toEqual(LATER)
    const trial = { status: BillingStatus.Trialing, trialEnd: PERIOD_END }
    expect(billingNoticeOf(dated({ ...trial, cancelAt: LATER }), NOW, 7)).toMatchObject({
      kind: BillingNoticeKind.PlanEnding,
      at: LATER,
    })
    expect(billingNoticeOf(dated({ ...trial, cancelAt: SOONER }), NOW, 7)?.at).toEqual(SOONER)
    expect(
      billingNoticeOf(dated({ ...trial, cancelAtPeriodEnd: true, cancelAt: SOONER }), NOW, 7)
        ?.at,
    ).toEqual(SOONER)
  })

  it("tells a trial cancelled at its period's end that the plan ends with the trial", () => {
    const trial = {
      status: BillingStatus.Trialing,
      trialEnd: SOONER,
      cancelAtPeriodEnd: true,
      cancelAt: null,
    }
    expect(billingNoticeOf(dated(trial), NOW, 7)).toEqual({
      kind: BillingNoticeKind.PlanEnding,
      at: SOONER,
      daysLeft: 4,
    })
  })

  it("tells of no ending once the date is taken back, passed, or the subscription is cancelled", () => {
    expect(billingNoticeKindOf(dated({ cancelAt: null }), NOW)).toBeNull()
    expect(billingNoticeKindOf(dated(), PERIOD_END)).toBeNull()
    expect(billingNoticeKindOf(dated({ status: BillingStatus.Canceled }), NOW)).toBeNull()
  })

  it("still tells of a failed payment first", () => {
    const pastDue = dated({ status: BillingStatus.PastDue, pastDueSince: NOW })
    expect(billingNoticeKindOf(pastDue, NOW)).toBe(BillingNoticeKind.PaymentFailed)
  })
})

describe("the new owner's trial after a transfer of a subscription with an end date", () => {
  it("lasts until that date when the subscription ends within its paid period", () => {
    expect(handoverTrialDays(dated(), NOW, 7, TEST_PLANS)).toBe(11)
    expect(handoverTrialDays(dated({ cancelAt: SOONER }), NOW, 7, TEST_PLANS)).toBe(4)
  })

  it("is none while the subscription renews before that date", () => {
    expect(handoverTrialDays(dated({ cancelAt: LATER }), NOW, 7, TEST_PLANS)).toBeNull()
    expect(handoverTrialDays(dated({ currentPeriodEnd: null }), NOW, 7, TEST_PLANS)).toBeNull()
  })

  it("lasts to the period's end once the later-dated subscription is cancelled there", () => {
    const cancelled = dated({ cancelAt: LATER, cancelAtPeriodEnd: true })
    expect(handoverTrialDays(cancelled, NOW, 7, TEST_PLANS)).toBe(11)
  })
})

describe("the end date in the billing's JSON", () => {
  const view = toGroupBilling(dated(), GroupRole.OWNER, true, true, NOW, 7, 1)
  const read = (change: Record<string, unknown>) =>
    readGroupBilling(JSON.parse(JSON.stringify({ ...view, ...change })))

  it("is shown to the group and read back as a date", () => {
    expect(view.cancelAt).toEqual(PERIOD_END)
    expect(read({})?.cancelAt).toEqual(PERIOD_END)
  })

  it("is none in an answer that leaves it out, and the rest is still read", () => {
    expect(read({ cancelAt: undefined })).toEqual({ ...view, cancelAt: null })
  })

  it("makes the billing unreadable when it is no date", () => {
    expect(read({ cancelAt: "soon" })).toBeNull()
    expect(read({ cancelAt: 5 })).toBeNull()
  })

  it("is hidden while billing is off", () => {
    expect(toGroupBilling(dated(), GroupRole.OWNER, false, true, NOW, 7, 1).cancelAt).toBeNull()
  })
})

describe("a customer in the admin panel whose subscription has an end date", () => {
  const customer = (overrides: Partial<AdminBillingCustomer> = {}): AdminBillingCustomer => ({
    groupId: "0199f0a0-0000-7000-8000-000000000001",
    groupName: "Acme",
    groupDeletedAt: null,
    owner: { id: 1, name: "Ann", email: "ann@example.com" },
    planId: PRO_PLAN_ID,
    status: BillingStatus.Active,
    quantity: 1,
    currentPeriodEnd: PERIOD_END.toISOString(),
    cancelAtPeriodEnd: false,
    cancelAt: PERIOD_END.toISOString(),
    trialEnd: null,
    pastDueSince: null,
    everActive: true,
    hasPaid: true,
    founding: false,
    handedOver: false,
    previousOwner: null,
    period: BillingPeriod.Monthly,
    updatedAt: NOW.toISOString(),
    ...overrides,
  })
  const dateOf = (overrides: Partial<AdminBillingCustomer>) =>
    adminBillingStatus(customer(overrides), NOW, 7).date
  const refusal = (
    action: AdminBillingActionKind,
    overrides: Partial<AdminBillingCustomer> = {},
  ) => adminBillingActionRefusal(action, customer(overrides))

  it("shows that it ends on that date, not on the period's end", () => {
    expect(dateOf({ cancelAt: LATER.toISOString() })).toEqual({
      kind: "ends",
      at: LATER.toISOString(),
    })
    expect(dateOf({ currentPeriodEnd: null })).toEqual({
      kind: "ends",
      at: PERIOD_END.toISOString(),
    })
  })

  it("shows when a trial ends: the cancellation date when set, else the trial's end", () => {
    const trial = { status: BillingStatus.Trialing, trialEnd: PERIOD_END.toISOString() }
    expect(dateOf({ ...trial, cancelAt: SOONER.toISOString() })).toEqual({
      kind: "trial_ends",
      at: SOONER.toISOString(),
    })
    expect(dateOf({ ...trial, cancelAt: LATER.toISOString() })?.at).toBe(PERIOD_END.toISOString())
  })

  it("shows a past-due plan kept until the date when that comes before its grace ends", () => {
    const pastDue = { status: BillingStatus.PastDue, pastDueSince: NOW.toISOString() }
    expect(dateOf({ ...pastDue, cancelAt: SOONER.toISOString() })).toEqual({
      kind: "plan_kept_until",
      at: SOONER.toISOString(),
    })
  })

  it("can still be cancelled at the period's end while it would renew before the date", () => {
    expect(refusal("cancel_period_end")).toBe("This subscription already ends at its period's end.")
    expect(refusal("cancel_period_end", { cancelAt: LATER.toISOString() })).toBeNull()
    expect(planEndsIfCancelledAt(customer({ cancelAt: LATER.toISOString() }), 7))
      .toEqual(PERIOD_END)
  })

  it("cannot have its cancellation undone here, and says where the date is removed", () => {
    expect(refusal("undo")).toBe(
      "This subscription ends on a date set in Stripe. Remove the date in the Stripe dashboard.",
    )
    expect(refusal("undo", { cancelAtPeriodEnd: true })).toBeNull()
    expect(refusal("undo", { cancelAt: null })).toBe("No cancellation is waiting to be undone.")
  })
})
