import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { GroupRole } from "@domain/groups"
import {
  billingGiftRefusal,
  BillingPeriod,
  BillingStatus,
  DEFAULT_GRACE_DAYS,
  effectivePlanId,
  FREE_PLAN_ID,
  isGroupPlan,
  isUserPlan,
  PLANS,
  PlanSubject,
  PRO_PLAN_ID,
  type StoredGift,
  type StoredSubscription,
  toGroupBilling,
} from "./+lib.ts"
import { TEST_PLANS, TEST_PRO_PLAN, TEST_USER_PLAN } from "./test-plans.ts"

const NOW = new Date("2026-10-02T10:00:00Z")

/** The test catalog with a plan a person pays for added. */
const PLANS_WITH_USER = [...TEST_PLANS, TEST_USER_PLAN]

const active = (planId: string): StoredSubscription => ({
  groupId: "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111002",
  providerSubscriptionId: "sub_1",
  planId,
  status: BillingStatus.Active,
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  cancelAt: null,
  pastDueSince: null,
  trialEnd: null,
  quantity: 1,
  everActive: true,
  period: BillingPeriod.Monthly,
})

const personalGift: StoredGift = { planId: TEST_USER_PLAN.id, endsAt: null, endedAt: null }

describe("who pays for a plan", () => {
  it("sells no plan a person pays for per member, and keeps the free plan a group plan", () => {
    const perMember = PLANS.filter((plan) => plan.subject === PlanSubject.User && plan.perSeat)

    expect(perMember.map((plan) => `${plan.id}: a plan a person pays for cannot be per member`))
      .toEqual([])
    expect(isGroupPlan(PLANS[0])).toBe(true)
  })

  it("counts a plan with no subject as a group plan, and neither a user plan nor a missing one", () => {
    expect([isGroupPlan(TEST_PRO_PLAN), isGroupPlan(TEST_USER_PLAN), isGroupPlan(null)])
      .toEqual([true, false, false])
  })

  it("sells a person only a user plan, never a group's, one with no subject or a missing one", () => {
    const group = { ...TEST_PRO_PLAN, subject: PlanSubject.Group }

    expect([TEST_USER_PLAN, group, TEST_PRO_PLAN, null].map(isUserPlan))
      .toEqual([true, false, false, false])
  })

  it("gives a group whose subscription names a user plan the free plan", () => {
    expect(effectivePlanId(active(TEST_USER_PLAN.id), NOW, DEFAULT_GRACE_DAYS, PLANS_WITH_USER))
      .toBe(FREE_PLAN_ID)
  })

  it("ignores a gift of a user plan, leaving the subscription's plan or the free one", () => {
    const of = (stored: StoredSubscription | null) =>
      effectivePlanId(stored, NOW, DEFAULT_GRACE_DAYS, PLANS_WITH_USER, personalGift)

    expect([of(null), of(active(PRO_PLAN_ID))]).toEqual([FREE_PLAN_ID, PRO_PLAN_ID])
  })

  it("names no gift of a user plan on the group's billing read", () => {
    const read = toGroupBilling(
      null,
      GroupRole.OWNER,
      true,
      false,
      NOW,
      DEFAULT_GRACE_DAYS,
      1,
      false,
      PLANS_WITH_USER,
      personalGift,
    )

    expect([read.gift, read.planId]).toEqual([null, FREE_PLAN_ID])
  })

  it("refuses to give a group a user plan, as it refuses the free plan", () => {
    const refusal = (planId: string) => billingGiftRefusal({ planId }, NOW, PLANS_WITH_USER)

    expect([refusal(TEST_USER_PLAN.id), refusal(FREE_PLAN_ID), refusal(PRO_PLAN_ID)])
      .toEqual([`Choose a paid plan to give.`, `Choose a paid plan to give.`, null])
  })
})
