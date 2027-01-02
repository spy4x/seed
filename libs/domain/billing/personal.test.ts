import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import {
  BillingNoticeKind,
  BillingStatus,
  personalPlanId,
  personalReference,
  personalReferenceUserId,
  type StoredPersonalSubscription,
} from "./+lib.ts"
import { billingNoticeKindOf } from "./subscription.ts"
import { TEST_FREE_PLAN, TEST_PRO_PLAN, TEST_USER_PLAN } from "./test-plans.ts"

const DAY = 24 * 60 * 60 * 1000
const NOW = new Date("2026-10-10T12:00:00Z")

function personalSubscription(
  overrides: Partial<StoredPersonalSubscription> = {},
): StoredPersonalSubscription {
  return {
    providerSubscriptionId: "sub_personal",
    planId: TEST_USER_PLAN.id,
    status: BillingStatus.Active,
    currentPeriodEnd: new Date(NOW.getTime() + 20 * DAY),
    cancelAtPeriodEnd: false,
    cancelAt: null,
    pastDueSince: null,
    trialEnd: null,
    quantity: 1,
    period: null,
    everActive: true,
    ...overrides,
  }
}

describe("the checkout reference of a person", () => {
  it("names the person it was made for, up to the largest user id", () => {
    expect(personalReference(7)).toBe("user:7")
    expect(personalReferenceUserId(personalReference(7))).toBe(7)
    expect(personalReferenceUserId("user:2147483647")).toBe(2_147_483_647)
  })

  it("names nobody for anything else", () => {
    const others = [
      null,
      "",
      "user:",
      "user:0",
      "user:07",
      "user:-1",
      "user:1x",
      "user:1\n",
      " user:1",
      "USER:1",
      "user:2147483648",
      "user:99999999999",
      "0199f0c4-6a1e-7c2d-9b3a-4d5e6f708192",
    ]

    expect(others.filter((reference) => personalReferenceUserId(reference) !== null)).toEqual([])
  })
})

describe("personalPlanId and billingNoticeKindOf for a personal subscription", () => {
  const catalog = [TEST_FREE_PLAN, TEST_PRO_PLAN, TEST_USER_PLAN]

  it("returns a live personal plan during active, trial and grace periods only", () => {
    expect(personalPlanId(null, NOW, 7, catalog)).toBeNull()
    expect(personalPlanId(personalSubscription(), NOW, 7, catalog)).toBe(TEST_USER_PLAN.id)
    expect(personalPlanId(personalSubscription({ planId: TEST_PRO_PLAN.id }), NOW, 7, catalog))
      .toBeNull()
    expect(
      personalPlanId(
        personalSubscription({
          status: BillingStatus.PastDue,
          pastDueSince: new Date(NOW.getTime() - 2 * DAY),
        }),
        NOW,
        7,
        catalog,
      ),
    ).toBe(TEST_USER_PLAN.id)
    expect(
      personalPlanId(
        personalSubscription({
          status: BillingStatus.PastDue,
          pastDueSince: new Date(NOW.getTime() - 8 * DAY),
        }),
        NOW,
        7,
        catalog,
      ),
    ).toBeNull()
    expect(
      personalPlanId(
        personalSubscription({
          status: BillingStatus.PastDue,
          pastDueSince: new Date(NOW.getTime() - DAY),
          everActive: false,
        }),
        NOW,
        7,
        catalog,
      ),
    ).toBeNull()
  })

  it("picks the notice kind for a personal subscription without a groupId", () => {
    expect(billingNoticeKindOf(null, NOW)).toBeNull()
    expect(
      billingNoticeKindOf(
        personalSubscription({
          status: BillingStatus.Trialing,
          trialEnd: new Date(NOW.getTime() + 2 * DAY),
        }),
        NOW,
      ),
    ).toBe(BillingNoticeKind.TrialEnding)
    expect(
      billingNoticeKindOf(
        personalSubscription({
          status: BillingStatus.PastDue,
          pastDueSince: new Date(NOW.getTime() - DAY),
        }),
        NOW,
      ),
    ).toBe(BillingNoticeKind.PaymentFailed)
    expect(
      billingNoticeKindOf(personalSubscription({ cancelAtPeriodEnd: true }), NOW),
    ).toBe(BillingNoticeKind.PlanEnding)
    expect(billingNoticeKindOf(personalSubscription(), NOW)).toBeNull()
  })
})
