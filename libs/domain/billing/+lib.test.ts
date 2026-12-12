import { expect } from "@std/expect"
import { ONE_DAY_IN_MILLISECONDS as DAY } from "@spy4x/platform/universal/time-constants"
import { describe, it } from "@std/testing/bdd"
import { SubscriptionStatus } from "@spy4x/billing"
import { GroupRole } from "@domain/groups"
import {
  assertCanManageBilling,
  assertFeature,
  assertRoomFor,
  attachmentRulesOf,
  billingCheckoutRequestSchema,
  BillingError,
  BillingNoticeKind,
  billingNoticeOf,
  BillingPeriod,
  BillingStatus,
  DEFAULT_GRACE_DAYS,
  effectivePlanId as effectivePlanIdOf,
  entitlementsOf,
  FREE_PLAN_ID,
  freePlanAllowsNothing,
  graceEndsAt,
  handoverTrialDays,
  hasLiveSubscription,
  isSeatBilled,
  needsFirstPlan,
  NO_REFUSALS,
  periodsOf,
  type Plan,
  PlanError,
  planRefusalsOf,
  PLANS,
  plansMayRefuse,
  priceOf,
  PRO_PLAN_ID,
  providerPageUrl,
  readGroupBilling,
  readPlanRefusal,
  type StoredGift,
  type StoredSubscription,
  toGroupBilling as toGroupBillingOf,
  toPlanRefusal,
  TRIAL_NOTICE_DAYS,
  UNLIMITED,
  yearlySavingOf,
} from "./+lib.ts"
import { TEST_FREE_PLAN, TEST_PLANS, TEST_PRO_PLAN, testLimits } from "./test-plans.ts"
import { type } from "arktype"

/** {@link effectivePlanIdOf} on the test catalog. */
const effectivePlanId = (...[stored, now, graceDays]: Parameters<typeof effectivePlanIdOf>) =>
  effectivePlanIdOf(stored, now, graceDays, TEST_PLANS)

/** {@link toGroupBillingOf} on the test catalog. */
const toGroupBilling = (
  ...[stored, role, enabled, hasCustomer, now, graceDays, members, handedOver]: Parameters<
    typeof toGroupBillingOf
  >
) =>
  toGroupBillingOf(
    stored,
    role,
    enabled,
    hasCustomer,
    now,
    graceDays,
    members,
    handedOver,
    TEST_PLANS,
  )

/** When the first payment failed in the tests below. */
const FAILED_AT = new Date("2026-10-01T10:00:00Z")
const NOW = new Date("2026-10-02T10:00:00Z")

const subscription = (status: BillingStatus, planId: string | null = PRO_PLAN_ID) =>
  ({
    groupId: "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111002",
    providerSubscriptionId: "sub_1",
    planId,
    status,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
    pastDueSince: status === BillingStatus.PastDue ? FAILED_AT : null,
    trialEnd: null,
    quantity: 1,
    everActive: status !== BillingStatus.Trialing,
    period: planId === null ? null : BillingPeriod.Monthly,
  }) satisfies StoredSubscription

/** When the trial and the period end in the tests of trials and cancellations. */
const ENDS_AT = new Date("2026-10-15T10:00:00Z")
const at = (ms: number) => new Date(ENDS_AT.getTime() + ms)
const trial = (changes: Partial<StoredSubscription> = {}): StoredSubscription => ({
  ...subscription(BillingStatus.Trialing),
  trialEnd: ENDS_AT,
  currentPeriodEnd: ENDS_AT,
  ...changes,
})
const cancelled = (changes: Partial<StoredSubscription> = {}): StoredSubscription => ({
  ...subscription(BillingStatus.Active),
  currentPeriodEnd: ENDS_AT,
  cancelAtPeriodEnd: true,
  ...changes,
})

/** The plan of a subscription past due since {@link FAILED_AT}, `elapsed` ms later. */
const planAfter = (elapsed: number, graceDays = DEFAULT_GRACE_DAYS) =>
  effectivePlanId(
    subscription(BillingStatus.PastDue),
    new Date(FAILED_AT.getTime() + elapsed),
    graceDays,
  )

describe("billing domain", () => {
  it("numbers its statuses exactly as @spy4x/billing does", () => {
    const ours = Object.entries(BillingStatus).filter(([, value]) => typeof value === "number")
    const theirs = Object.entries(SubscriptionStatus).filter(([, value]) =>
      typeof value === "number"
    )
    expect(ours).toEqual(theirs)
  })

  it("keeps the paid plan while the subscription is trialing or active, however long", () => {
    const years = new Date(FAILED_AT.getTime() + 3 * 365 * DAY)
    for (const status of [BillingStatus.Trialing, BillingStatus.Active]) {
      expect(effectivePlanId(subscription(status), years, DEFAULT_GRACE_DAYS)).toBe(PRO_PLAN_ID)
    }
  })

  it("keeps the paid plan for seven days after the first failed payment, then gives the free plan", () => {
    expect(DEFAULT_GRACE_DAYS).toBe(7)
    expect(planAfter(0)).toBe(PRO_PLAN_ID)
    expect(planAfter(7 * DAY - 1)).toBe(PRO_PLAN_ID)
    expect(planAfter(7 * DAY)).toBe(FREE_PLAN_ID)
    expect(planAfter(30 * DAY)).toBe(FREE_PLAN_ID)
  })

  it("counts the grace period in the configured number of days", () => {
    expect(planAfter(3 * DAY - 1, 3)).toBe(PRO_PLAN_ID)
    expect(planAfter(3 * DAY, 3)).toBe(FREE_PLAN_ID)
    expect(planAfter(0, 0)).toBe(FREE_PLAN_ID)
  })

  it("gives no grace to a past-due subscription with no recorded start", () => {
    const unmarked = { ...subscription(BillingStatus.PastDue), pastDueSince: null }

    expect(effectivePlanId(unmarked, FAILED_AT, DEFAULT_GRACE_DAYS)).toBe(FREE_PLAN_ID)
  })

  it("gives no grace to a trial whose first charge failed: it is free from the failure on", () => {
    const failedTrial = { ...subscription(BillingStatus.PastDue), everActive: false }

    expect(graceEndsAt(failedTrial, DEFAULT_GRACE_DAYS)).toEqual(FAILED_AT)
    expect(effectivePlanId(failedTrial, FAILED_AT, DEFAULT_GRACE_DAYS)).toBe(FREE_PLAN_ID)
    expect(billingNoticeOf(failedTrial, FAILED_AT, DEFAULT_GRACE_DAYS))
      .toEqual({ kind: BillingNoticeKind.PaymentFailed, at: FAILED_AT, daysLeft: 0 })
  })

  it("ends the grace period the configured number of days after it began, only when past due", () => {
    expect(graceEndsAt(subscription(BillingStatus.PastDue), 7))
      .toEqual(new Date("2026-10-08T10:00:00Z"))
    expect(graceEndsAt(subscription(BillingStatus.Active), 7)).toBeNull()
  })

  it("falls back to the free plan once the subscription ends, stalls or bills an unknown price", () => {
    for (const status of [BillingStatus.Canceled, BillingStatus.Incomplete, BillingStatus.Paused]) {
      expect(effectivePlanId(subscription(status), NOW, DEFAULT_GRACE_DAYS)).toBe(FREE_PLAN_ID)
    }
    expect(effectivePlanId(subscription(BillingStatus.Active, null), NOW, DEFAULT_GRACE_DAYS))
      .toBe(FREE_PLAN_ID)
    expect(effectivePlanId(subscription(BillingStatus.Active, "retired"), NOW, DEFAULT_GRACE_DAYS))
      .toBe(FREE_PLAN_ID)
    expect(effectivePlanId(null, NOW, DEFAULT_GRACE_DAYS)).toBe(FREE_PLAN_ID)
  })

  it("shows a past-due group's plan as free once its grace period is over", () => {
    const later = new Date(FAILED_AT.getTime() + 8 * DAY)
    const billing = (now: Date) =>
      toGroupBilling(subscription(BillingStatus.PastDue), GroupRole.OWNER, true, true, now, 7, 3)

    expect(billing(NOW)).toMatchObject({ planId: PRO_PLAN_ID, status: BillingStatus.PastDue })
    expect(billing(later)).toMatchObject({ planId: FREE_PLAN_ID, status: BillingStatus.PastDue })
  })

  it("shows the free plan and no way to manage it while billing is off, whatever is stored", () => {
    expect(
      toGroupBilling(subscription(BillingStatus.Active), GroupRole.OWNER, false, true, NOW, 7, 3),
    )
      .toEqual({
        enabled: false,
        planId: FREE_PLAN_ID,
        status: null,
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
        trialEnd: null,
        notice: null,
        canManage: false,
        subscribed: false,
        hasCustomer: false,
        seatPrice: null,
        period: null,
        gift: null,
      })
  })

  it("keeps a trial's plan until the trial ends, then gives the free plan", () => {
    expect(effectivePlanId(trial(), at(-1), DEFAULT_GRACE_DAYS)).toBe(PRO_PLAN_ID)
    expect(effectivePlanId(trial(), at(0), DEFAULT_GRACE_DAYS)).toBe(FREE_PLAN_ID)
    // Once the trial has turned into a paid subscription, its old end no longer counts.
    expect(effectivePlanId(trial({ status: BillingStatus.Active }), at(DAY), DEFAULT_GRACE_DAYS))
      .toBe(PRO_PLAN_ID)
  })

  it("keeps a cancelled plan until its period ends, and for good once the cancellation is undone", () => {
    expect(effectivePlanId(cancelled(), at(-1), DEFAULT_GRACE_DAYS)).toBe(PRO_PLAN_ID)
    expect(effectivePlanId(cancelled(), at(0), DEFAULT_GRACE_DAYS)).toBe(FREE_PLAN_ID)
    expect(effectivePlanId(cancelled({ cancelAtPeriodEnd: false }), at(0), DEFAULT_GRACE_DAYS))
      .toBe(PRO_PLAN_ID)
  })

  it("carries the old owner's remaining plan time over to the new owner's trial, in whole days rounded up", () => {
    expect(handoverTrialDays(cancelled(), at(-20 * DAY), 7)).toBe(20)
    expect(handoverTrialDays(cancelled(), at(-20 * DAY + 1), 7)).toBe(20)
    expect(handoverTrialDays(cancelled(), at(-1), 7)).toBe(1)
    // A trial cancelled at its end carries over only the trial.
    expect(handoverTrialDays(trial({ cancelAtPeriodEnd: true }), at(-2 * DAY), 7)).toBe(2)
  })

  it("carries over nothing once the plan has ended, or while the old subscription still renews", () => {
    expect(handoverTrialDays(cancelled(), at(0), 7)).toBeNull()
    expect(handoverTrialDays(cancelled({ status: BillingStatus.Canceled }), at(-DAY), 7))
      .toBeNull()
    expect(handoverTrialDays(cancelled({ cancelAtPeriodEnd: false }), at(-DAY), 7)).toBeNull()
    // A trial that converts at its end charges the card then: it renews, though it has an end.
    expect(handoverTrialDays(trial(), at(-2 * DAY), 7)).toBeNull()
    expect(handoverTrialDays(null, at(-DAY), 7)).toBeNull()
  })

  it("carries over a past-due plan only until its grace ends, not to the period's end", () => {
    const pastDue = cancelled({ status: BillingStatus.PastDue, pastDueSince: FAILED_AT })

    // Past due since October 1, so the seven-day grace ends October 8, before the period ends.
    expect(handoverTrialDays(pastDue, NOW, 7)).toBe(6)
    expect(handoverTrialDays(pastDue, new Date(FAILED_AT.getTime() + 7 * DAY), 7)).toBeNull()
  })

  it("tells of a trial's end only in its last three days, counting the days left", () => {
    expect(TRIAL_NOTICE_DAYS).toBe(3)
    expect(billingNoticeOf(trial(), at(-3 * DAY - 1), 7)).toBeNull()
    expect(billingNoticeOf(trial(), at(-3 * DAY), 7))
      .toEqual({ kind: BillingNoticeKind.TrialEnding, at: ENDS_AT, daysLeft: 3 })
    expect(billingNoticeOf(trial(), at(-DAY - 1), 7)?.daysLeft).toBe(2)
    expect(billingNoticeOf(trial(), at(0), 7)).toBeNull()
  })

  it("tells of a cancelled plan's end until then, and of nothing once the cancellation is undone", () => {
    expect(billingNoticeOf(cancelled(), at(-20 * DAY), 7))
      .toEqual({ kind: BillingNoticeKind.PlanEnding, at: ENDS_AT, daysLeft: 20 })
    expect(billingNoticeOf(trial({ cancelAtPeriodEnd: true }), at(-10 * DAY), 7)?.kind)
      .toBe(BillingNoticeKind.PlanEnding)
    expect(billingNoticeOf(cancelled(), at(0), 7)).toBeNull()
    expect(billingNoticeOf(cancelled({ cancelAtPeriodEnd: false }), at(-DAY), 7)).toBeNull()
  })

  it("tells of a failed payment first, with the end of its grace period", () => {
    const failed = { ...cancelled(), status: BillingStatus.PastDue, pastDueSince: FAILED_AT }

    expect(billingNoticeOf(failed, NOW, 7)).toEqual({
      kind: BillingNoticeKind.PaymentFailed,
      at: new Date("2026-10-08T10:00:00Z"),
      daysLeft: 6,
    })
    expect(billingNoticeOf(failed, new Date("2026-10-09T10:00:00Z"), 7)?.daysLeft).toBe(0)
  })

  it("tells of nothing for a plain paid, ended or missing subscription", () => {
    for (const status of [BillingStatus.Active, BillingStatus.Canceled, BillingStatus.Paused]) {
      expect(billingNoticeOf(subscription(status), NOW, 7)).toBeNull()
    }
    expect(billingNoticeOf(null, NOW, 7)).toBeNull()
  })

  it("shows the notice to the owner only, with the trial's end", () => {
    const view = (role: GroupRole) =>
      toGroupBilling(trial(), role, true, true, at(-DAY), DEFAULT_GRACE_DAYS, 3)

    expect(view(GroupRole.OWNER)).toMatchObject({
      trialEnd: ENDS_AT,
      notice: { kind: BillingNoticeKind.TrialEnding, at: ENDS_AT, daysLeft: 1 },
    })
    expect(view(GroupRole.ADMIN)).toMatchObject({ trialEnd: ENDS_AT, notice: null })
  })

  it("reads the billing back from the API's JSON, dates included", () => {
    const view = toGroupBilling(trial(), GroupRole.OWNER, true, true, at(-DAY), 7, 3)
    const json = JSON.parse(JSON.stringify(view))

    expect(readGroupBilling(json)).toEqual(view)
  })

  it("reads no billing from JSON with a field missing or of the wrong kind", () => {
    const view = toGroupBilling(trial(), GroupRole.OWNER, true, true, at(-DAY), 7, 3)
    const json = JSON.parse(JSON.stringify(view))
    const broken = [
      { ...json, trialEnd: 5 },
      { ...json, currentPeriodEnd: "not a date" },
      { ...json, status: 9 },
      { ...json, notice: { ...json.notice, kind: 9 } },
      { ...json, notice: { ...json.notice, daysLeft: -1 } },
      { ...json, notice: undefined },
      { ...json, canManage: "yes" },
      { ...json, seatPrice: { seats: 1.5, amount: 900, currency: "EUR" } },
      { ...json, seatPrice: undefined },
      null,
    ]
    for (const value of broken) {
      expect({ value, read: readGroupBilling(value) }).toEqual({ value, read: null })
    }
  })

  it("sells a catalog that starts with the free plan, which costs nothing and has no trial", () => {
    const [free, ...paid] = PLANS
    expect([free.id, free.amount, free.yearlyAmount, free.perSeat, free.trialDays])
      .toEqual([FREE_PLAN_ID, 0, null, false, 0])
    expect(paid.length).toBeGreaterThan(0)
    expect(paid.map((plan) => plan.id)).not.toContain(FREE_PLAN_ID)
  })

  it("bills per member only a live subscription to a per-member plan", () => {
    expect(isSeatBilled(subscription(BillingStatus.Active), TEST_PLANS)).toBe(true)
    // The provider still charges a past-due subscription, so its seats still follow the members.
    expect(isSeatBilled(subscription(BillingStatus.PastDue), TEST_PLANS)).toBe(true)
    expect(isSeatBilled(subscription(BillingStatus.Canceled), TEST_PLANS)).toBe(false)
    expect(isSeatBilled(subscription(BillingStatus.Active, FREE_PLAN_ID), TEST_PLANS)).toBe(false)
    expect(isSeatBilled(subscription(BillingStatus.Active, null), TEST_PLANS)).toBe(false)
    expect(isSeatBilled(null, TEST_PLANS)).toBe(false)
  })

  it("shows every member the per-member price and the seats of a group billed per member", () => {
    const view = (stored: StoredSubscription | null, enabled = true) =>
      toGroupBilling(stored, GroupRole.VIEWER, enabled, true, NOW, 7, 4).seatPrice

    expect(view(subscription(BillingStatus.Active))).toEqual({
      seats: 4,
      amount: TEST_PRO_PLAN.amount,
      currency: TEST_PRO_PLAN.currency,
      period: BillingPeriod.Monthly,
    })
    expect(view(subscription(BillingStatus.Canceled))).toBeNull()
    expect(view(null)).toBeNull()
    expect(view(subscription(BillingStatus.Active), false)).toBeNull()
  })

  it("counts every subscription that is not cancelled as live, whatever plan it shows", () => {
    for (
      const status of [
        BillingStatus.Trialing,
        BillingStatus.Active,
        BillingStatus.PastDue,
        BillingStatus.Incomplete,
        BillingStatus.Paused,
      ]
    ) {
      expect(hasLiveSubscription(subscription(status))).toBe(true)
    }
    expect(hasLiveSubscription(subscription(BillingStatus.Active, null))).toBe(true)
    expect(hasLiveSubscription(subscription(BillingStatus.Canceled))).toBe(false)
    expect(hasLiveSubscription(null)).toBe(false)
  })

  it("opens only http and https provider pages", () => {
    expect(providerPageUrl("https://checkout.stripe.com/c/pay/cs_1")).toBe(
      "https://checkout.stripe.com/c/pay/cs_1",
    )
    expect(providerPageUrl("http://localhost:8000/fake")).toBe("http://localhost:8000/fake")
    for (const url of ["javascript:alert(1)", "data:text/html,x", "/relative", "", 42, null]) {
      expect(providerPageUrl(url)).toBeNull()
    }
  })

  it("lets only the owner manage billing, and tells a stranger the group does not exist", () => {
    expect(() => assertCanManageBilling(GroupRole.OWNER)).not.toThrow()
    for (const role of [GroupRole.ADMIN, GroupRole.EDITOR, GroupRole.VIEWER]) {
      expect(() => assertCanManageBilling(role)).toThrow(
        new BillingError("ROLE_INSUFFICIENT", "Only the owner can manage the group's billing"),
      )
    }
    expect(() => assertCanManageBilling(null)).toThrow(
      new BillingError("GROUP_NOT_FOUND", "Group not found"),
    )
  })

  it("gives a group its plan's entitlements, the free plan's for an unknown id", () => {
    expect(entitlementsOf(PRO_PLAN_ID, true, TEST_PLANS).features.memberRoles).toBe(true)
    expect(entitlementsOf(FREE_PLAN_ID, true, TEST_PLANS).features.memberRoles).toBe(false)
    expect(entitlementsOf(FREE_PLAN_ID, true, TEST_PLANS).limits.maxNotes)
      .toBe(TEST_FREE_PLAN.entitlements.limits.maxNotes)
    expect(entitlementsOf("gone", true, TEST_PLANS)).toEqual(
      entitlementsOf(FREE_PLAN_ID, true, TEST_PLANS),
    )
  })

  it("allows every feature with no cap while billing is off", () => {
    const unlimited = entitlementsOf(FREE_PLAN_ID, false, TEST_PLANS)
    expect(unlimited).toBe(UNLIMITED)
    expect(Object.values(unlimited.features).every((on) => on === true)).toBe(true)
    expect(Object.values(unlimited.limits).every((max) => max === null)).toBe(true)
    // Every key a plan has is on the list, so a key added to the plans but not here fails.
    expect(Object.keys(unlimited.features)).toEqual(
      Object.keys(TEST_FREE_PLAN.entitlements.features),
    )
    expect(Object.keys(unlimited.limits).sort())
      .toEqual(Object.keys(TEST_FREE_PLAN.entitlements.limits).sort())
  })

  it("refuses a feature the plan lacks, and tells only the owner they can upgrade", () => {
    const free = entitlementsOf(FREE_PLAN_ID, true, TEST_PLANS)
    expect(() =>
      assertFeature(entitlementsOf(PRO_PLAN_ID, true, TEST_PLANS), "memberRoles", GroupRole.ADMIN)
    )
      .not.toThrow()
    const refusal = (role: GroupRole) => {
      try {
        assertFeature(free, "memberRoles", role)
      } catch (error) {
        return error instanceof PlanError ? toPlanRefusal(error) : null
      }
      return null
    }
    expect(refusal(GroupRole.OWNER)).toEqual({
      code: "PLAN_FEATURE_MISSING",
      entitlement: "memberRoles",
      limit: null,
      canUpgrade: true,
    })
    expect(refusal(GroupRole.ADMIN)?.canUpgrade).toBe(false)
  })

  it("refuses one more once the count reaches the cap, and never caps a null limit", () => {
    expect(() => assertRoomFor("maxNotes", 10, 9, GroupRole.EDITOR)).not.toThrow()
    expect(() => assertRoomFor("maxNotes", null, 1_000_000, GroupRole.EDITOR)).not.toThrow()
    for (const used of [10, 25]) {
      expect(() => assertRoomFor("maxNotes", 10, used, GroupRole.EDITOR)).toThrow(PlanError)
    }
  })

  it("reads a plan refusal back from an error body and nothing else", () => {
    const body = {
      code: "PLAN_LIMIT_REACHED",
      message: "x",
      entitlement: "maxNotes",
      limit: 10,
      canUpgrade: false,
    }
    expect(readPlanRefusal(body)).toEqual({
      code: "PLAN_LIMIT_REACHED",
      entitlement: "maxNotes",
      limit: 10,
      canUpgrade: false,
    })
    expect(readPlanRefusal({ ...body, code: "ROLE_INSUFFICIENT" })).toBeNull()
    expect(readPlanRefusal({ ...body, canUpgrade: "yes" })).toBeNull()
    expect(readPlanRefusal({ ...body, entitlement: "maxSeats" })).toBeNull()
    expect(readPlanRefusal({ ...body, entitlement: "toString" })).toBeNull()
    expect(readPlanRefusal(null)).toBeNull()
  })

  it("keeps the file rules with billing off and takes each plan's own with billing on", () => {
    const free = TEST_FREE_PLAN
    const pro = TEST_PRO_PLAN
    expect(attachmentRulesOf(PRO_PLAN_ID, false, TEST_PLANS)).toBe(free.attachments)
    expect(attachmentRulesOf(PRO_PLAN_ID, true, TEST_PLANS)).toBe(pro.attachments)
    expect(attachmentRulesOf("unknown", true, TEST_PLANS)).toBe(free.attachments)
  })

  describe("yearly prices", () => {
    const pro = TEST_PRO_PLAN
    const yearly: Plan = { ...pro, amount: 400, yearlyAmount: 4000 }

    it("sells a plan monthly only until it has a yearly price, then both, monthly first", () => {
      expect(periodsOf(pro)).toEqual([BillingPeriod.Monthly])
      expect(periodsOf(yearly)).toEqual([BillingPeriod.Monthly, BillingPeriod.Yearly])
    })

    it("prices each period from its own amount, and a period the plan is not sold for as null", () => {
      expect(priceOf(yearly, BillingPeriod.Monthly)).toBe(400)
      expect(priceOf(yearly, BillingPeriod.Yearly)).toBe(4000)
      expect(priceOf(pro, BillingPeriod.Yearly)).toBeNull()
    })

    it("saves twelve monthly payments minus the yearly price, never less than nothing", () => {
      expect(yearlySavingOf(yearly)).toBe(800)
      expect(yearlySavingOf(pro)).toBe(0)
      expect(yearlySavingOf({ ...yearly, yearlyAmount: 5000 })).toBe(0)
    })

    it("takes a checkout with or without a period, and nothing but month or year", () => {
      const check = (body: unknown) => !(billingCheckoutRequestSchema(body) instanceof type.errors)

      expect(check({ planId: PRO_PLAN_ID })).toBe(true)
      expect(check({ planId: PRO_PLAN_ID, period: BillingPeriod.Monthly })).toBe(true)
      expect(check({ planId: PRO_PLAN_ID, period: BillingPeriod.Yearly })).toBe(true)
      expect(check({ planId: PRO_PLAN_ID, period: 3 })).toBe(false)
      expect(check({ planId: PRO_PLAN_ID, period: "year" })).toBe(false)
      expect(check({ planId: PRO_PLAN_ID, priceId: "price_1" })).toBe(false)
    })

    it("reads a group's billing period back, and refuses a period it does not know", () => {
      const billing = toGroupBilling(
        { ...subscription(BillingStatus.Active), period: BillingPeriod.Yearly },
        GroupRole.OWNER,
        true,
        true,
        NOW,
        7,
        1,
      )
      const sent = JSON.parse(JSON.stringify(billing))

      expect(billing.period).toBe(BillingPeriod.Yearly)
      expect(readGroupBilling(sent)?.period).toBe(BillingPeriod.Yearly)
      expect(readGroupBilling({ ...sent, period: null })?.period).toBeNull()
      expect(readGroupBilling({ ...sent, period: 3 })).toBeNull()
    })

    it("prices a seat for the period the group is billed, none for a period its plan does not sell", () => {
      const billed = (period: BillingPeriod) =>
        toGroupBilling(
          { ...subscription(BillingStatus.Active), period },
          GroupRole.OWNER,
          true,
          true,
          NOW,
          7,
          3,
        )
      const monthly = JSON.parse(JSON.stringify(billed(BillingPeriod.Monthly)))

      expect(monthly.seatPrice).toEqual({
        seats: 3,
        amount: pro.amount,
        currency: pro.currency,
        period: BillingPeriod.Monthly,
      })
      expect(billed(BillingPeriod.Yearly).seatPrice).toBeNull()
      expect(readGroupBilling(monthly)?.seatPrice?.period).toBe(BillingPeriod.Monthly)
      expect(readGroupBilling({ ...monthly, seatPrice: { ...monthly.seatPrice, period: 3 } }))
        .toBeNull()
    })

    it("shows no period once the subscription has ended", () => {
      const ended = { ...subscription(BillingStatus.Canceled), period: BillingPeriod.Yearly }

      expect(toGroupBilling(ended, GroupRole.OWNER, true, true, NOW, 7, 1).period).toBeNull()
    })
  })

  describe("a free plan that allows nothing", () => {
    const [free, pro] = TEST_PLANS
    const nothing = (limits: Partial<Plan["entitlements"]["limits"]> = {}): Plan[] => [
      {
        ...free,
        entitlements: {
          ...free.entitlements,
          limits: testLimits(0, { maxMembers: 1, ...limits }),
        },
      },
      pro,
    ]

    it("is noticed when every free cap is 0 and the owner is the only member", () => {
      expect(freePlanAllowsNothing(nothing())).toBe(true)
      expect(freePlanAllowsNothing(nothing({ maxMembers: 0 }))).toBe(true)
    })

    it("is not noticed with free caps above 0, or any one free cap above 0", () => {
      expect(freePlanAllowsNothing(TEST_PLANS)).toBe(false)
      expect(freePlanAllowsNothing(nothing({ maxNotes: 1 }))).toBe(false)
      expect(freePlanAllowsNothing(nothing({ maxAttachments: 1 }))).toBe(false)
      expect(freePlanAllowsNothing(nothing({ storageBytes: 1 }))).toBe(false)
      expect(freePlanAllowsNothing(nothing({ maxMembers: 2 }))).toBe(false)
      expect(freePlanAllowsNothing(nothing({ maxMembers: null }))).toBe(false)
      expect(freePlanAllowsNothing([pro])).toBe(false)
    })

    it("is not noticed when a limit key the product added is above 0 on the free plan", () => {
      // A product's own key, such as Pursekin's accounts, is not in Seed's `LimitKey`.
      const withProductKey = (cap: number | null): Plan[] => {
        const [free] = nothing()
        const limits = { ...free.entitlements.limits, maxAccounts: cap }
        return [{ ...free, entitlements: { ...free.entitlements, limits } }, pro]
      }
      expect(freePlanAllowsNothing(withProductKey(0))).toBe(true)
      expect(freePlanAllowsNothing(withProductKey(1))).toBe(false)
      expect(freePlanAllowsNothing(withProductKey(null))).toBe(false)
    })

    it("sends only the owner of a group that never had a subscription to choose a plan", () => {
      const billing = (
        subscribed: StoredSubscription | null,
        role = GroupRole.OWNER,
        enabled = true,
      ) => toGroupBilling(subscribed, role, enabled, subscribed !== null, NOW, 7, 1)

      expect(needsFirstPlan(billing(null), nothing())).toBe(true)
      expect(needsFirstPlan(billing(null), TEST_PLANS)).toBe(false)
      expect(needsFirstPlan(billing(null, GroupRole.ADMIN), nothing())).toBe(false)
      expect(needsFirstPlan(billing(null, GroupRole.OWNER, false), nothing())).toBe(false)
      expect(needsFirstPlan(billing(subscription(BillingStatus.Active)), nothing())).toBe(false)
      // A group that paid once and lapsed is back on Free, but it is not new.
      expect(needsFirstPlan(billing(subscription(BillingStatus.Canceled)), nothing())).toBe(false)
    })

    it("refuses each action whose cap is 0 on the group's plan, and only with billing on", () => {
      expect(planRefusalsOf({ enabled: true, planId: FREE_PLAN_ID }, nothing())).toEqual({
        notes: true,
        members: true,
        attachments: true,
      })
      expect(planRefusalsOf({ enabled: false, planId: FREE_PLAN_ID }, nothing())).toEqual(
        NO_REFUSALS,
      )
      // A group on the paid plan writes, though the free plan allows nothing.
      expect(planRefusalsOf({ enabled: true, planId: PRO_PLAN_ID }, nothing())).toEqual(
        NO_REFUSALS,
      )
      expect(planRefusalsOf({ enabled: true, planId: FREE_PLAN_ID }, TEST_PLANS)).toEqual(
        NO_REFUSALS,
      )
    })

    it("refuses files when either the file cap or the storage cap is 0", () => {
      const refusals = (limits: Partial<Plan["entitlements"]["limits"]>) =>
        planRefusalsOf({ enabled: true, planId: FREE_PLAN_ID }, [
          { ...free, entitlements: { ...free.entitlements, limits: testLimits(null, limits) } },
          pro,
        ])
      expect(refusals({ maxAttachments: 0 })).toEqual({ ...NO_REFUSALS, attachments: true })
      expect(refusals({ storageBytes: 0 })).toEqual({ ...NO_REFUSALS, attachments: true })
      expect(refusals({ maxNotes: 0 })).toEqual({ ...NO_REFUSALS, notes: true })
      expect(refusals({ maxMembers: 1 })).toEqual({ ...NO_REFUSALS, members: true })
      expect(refusals({ maxMembers: 2, maxNotes: 1, maxAttachments: 1 })).toEqual(NO_REFUSALS)
    })

    it("says a catalog may refuse only when one of its plans has such a cap of 0", () => {
      expect(plansMayRefuse(nothing())).toBe(true)
      expect(plansMayRefuse(TEST_PLANS)).toBe(false)
      expect(plansMayRefuse(PLANS)).toBe(false)
    })

    it("reads a cap of 0 from the catalog it is given", () => {
      expect(entitlementsOf(FREE_PLAN_ID, true, nothing()).limits.maxNotes).toBe(0)
      expect(entitlementsOf("gone", true, nothing()).limits.maxNotes).toBe(0)
    })
  })
})

describe("a gift of a paid plan", () => {
  const gift = (changes: Partial<StoredGift> = {}): StoredGift => ({
    planId: PRO_PLAN_ID,
    endsAt: ENDS_AT,
    endedAt: null,
    ...changes,
  })
  const planOf = (stored: StoredSubscription | null, given: StoredGift | null, now = NOW) =>
    effectivePlanIdOf(stored, now, DEFAULT_GRACE_DAYS, TEST_PLANS, given)

  it("leaves a group with no subscription and no gift on the free plan", () => {
    expect(planOf(null, null)).toBe(FREE_PLAN_ID)
  })

  it("gives a group with no subscription the gift's plan when the gift has no end", () => {
    expect(planOf(null, gift({ endsAt: null }), at(365 * DAY))).toBe(PRO_PLAN_ID)
  })

  it("gives the gift's plan until the moment before its end date", () => {
    expect(planOf(null, gift(), at(-1))).toBe(PRO_PLAN_ID)
  })

  it("gives the free plan from the gift's end date on, with no job run", () => {
    expect(planOf(null, gift(), at(0))).toBe(FREE_PLAN_ID)
    expect(planOf(null, gift(), at(DAY))).toBe(FREE_PLAN_ID)
  })

  it("gives the free plan once an operator ended the gift, its end date still ahead", () => {
    expect(planOf(null, gift({ endedAt: NOW }), at(-DAY))).toBe(FREE_PLAN_ID)
    expect(planOf(null, gift({ endsAt: null, endedAt: NOW }))).toBe(FREE_PLAN_ID)
  })

  it("leaves an active subscription's plan as it is when there is no gift", () => {
    expect(planOf(subscription(BillingStatus.Active), null)).toBe(PRO_PLAN_ID)
  })

  it("gives a group whose subscription ended the gift's plan while the gift lasts", () => {
    for (const status of [BillingStatus.Canceled, BillingStatus.Incomplete, BillingStatus.Paused]) {
      expect(planOf(subscription(status), gift(), at(-1))).toBe(PRO_PLAN_ID)
    }
    expect(planOf(cancelled(), gift({ endsAt: null }), at(DAY))).toBe(PRO_PLAN_ID)
  })

  it("falls back to the subscription's rule when the gift's plan left the catalog", () => {
    const retired = gift({ planId: "retired", endsAt: null })

    expect(planOf(null, retired)).toBe(FREE_PLAN_ID)
    expect(planOf(subscription(BillingStatus.Active), retired)).toBe(PRO_PLAN_ID)
  })

  it("shows every member the gift's plan on the billing read, and the free plan with billing off", () => {
    const read = (enabled: boolean) =>
      toGroupBillingOf(
        null,
        GroupRole.VIEWER,
        enabled,
        false,
        at(-1),
        DEFAULT_GRACE_DAYS,
        1,
        false,
        TEST_PLANS,
        gift(),
      )

    expect(read(true).planId).toBe(PRO_PLAN_ID)
    expect(read(true).subscribed).toBe(false)
    expect(read(false).planId).toBe(FREE_PLAN_ID)
  })

  describe("on the billing read", () => {
    /** The billing read of a group with no subscription and `given`, as `role` reads it. */
    const view = (
      given: StoredGift | null,
      now = at(-1),
      { enabled = true, role = GroupRole.OWNER, plans = TEST_PLANS as readonly Plan[] } = {},
    ) =>
      toGroupBillingOf(null, role, enabled, false, now, DEFAULT_GRACE_DAYS, 1, false, plans, given)

    it("names no gift for a group that has none", () => {
      expect(view(null).gift).toBeNull()
    })

    it("names the gift's plan and no end date for a gift with no end", () => {
      expect(view(gift({ endsAt: null }), at(365 * DAY)).gift)
        .toEqual({ planId: PRO_PLAN_ID, endsAt: null })
    })

    it("names the gift's plan and its end date before the end", () => {
      expect(view(gift(), at(-1)).gift).toEqual({ planId: PRO_PLAN_ID, endsAt: ENDS_AT })
    })

    it("names no gift from its end date on, and gives the free plan back", () => {
      expect(view(gift(), at(0))).toMatchObject({ gift: null, planId: FREE_PLAN_ID })
    })

    it("names no gift once an operator ended it", () => {
      expect(view(gift({ endedAt: NOW }), at(-DAY)).gift).toBeNull()
    })

    it("names no gift while billing is off", () => {
      expect(view(gift(), at(-1), { enabled: false }).gift).toBeNull()
    })

    it("names no gift whose plan left the catalog", () => {
      expect(view(gift({ planId: "retired" }), at(-1)).gift).toBeNull()
    })

    it("shows a member who is not the owner the gift, with no way to manage billing", () => {
      expect(view(gift(), at(-1), { role: GroupRole.VIEWER })).toMatchObject({
        gift: { planId: PRO_PLAN_ID, endsAt: ENDS_AT },
        canManage: false,
      })
    })

    it("reads the gift back from the API's JSON, with or without an end date", () => {
      for (const given of [null, gift(), gift({ endsAt: null })]) {
        const sent = view(given)
        expect(readGroupBilling(JSON.parse(JSON.stringify(sent)))).toEqual(sent)
      }
    })

    it("reads no billing whose gift is missing or of the wrong kind", () => {
      const json = JSON.parse(JSON.stringify(view(gift())))
      const broken = [
        { ...json, gift: undefined },
        { ...json, gift: { ...json.gift, endsAt: "not a date" } },
        { ...json, gift: { ...json.gift, endsAt: undefined } },
        { ...json, gift: { ...json.gift, planId: 5 } },
        { ...json, gift: PRO_PLAN_ID },
      ]
      for (const value of broken) {
        expect({ value, read: readGroupBilling(value) }).toEqual({ value, read: null })
      }
    })
  })
})
