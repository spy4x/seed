import { expect } from "@std/expect"
import { ONE_DAY_IN_MILLISECONDS as DAY } from "@spy4x/platform/universal/time-constants"
import { describe, it } from "@std/testing/bdd"
import { GroupRole } from "@domain/groups"
import {
  BillingPeriod,
  BillingStatus,
  DEFAULT_GRACE_DAYS,
  effectivePlanId as effectivePlanIdOf,
  FREE_PLAN_ID,
  type Plan,
  PRO_PLAN_ID,
  readGroupBilling,
  type StoredGift,
  type StoredSubscription,
  toGroupBilling as toGroupBillingOf,
} from "./+lib.ts"
import { TEST_PLANS } from "./test-plans.ts"

const FAILED_AT = new Date("2026-10-01T10:00:00Z")
const NOW = new Date("2026-10-02T10:00:00Z")
const ENDS_AT = new Date("2026-10-15T10:00:00Z")
const at = (ms: number) => new Date(ENDS_AT.getTime() + ms)

const subscription = (status: BillingStatus, planId: string | null = PRO_PLAN_ID) =>
  ({
    groupId: "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111002",
    providerSubscriptionId: "sub_1",
    planId,
    status,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
    cancelAt: null,
    pastDueSince: status === BillingStatus.PastDue ? FAILED_AT : null,
    trialEnd: null,
    quantity: 1,
    everActive: status !== BillingStatus.Trialing,
    period: planId === null ? null : BillingPeriod.Monthly,
  }) satisfies StoredSubscription

const cancelled = (changes: Partial<StoredSubscription> = {}): StoredSubscription => ({
  ...subscription(BillingStatus.Active),
  currentPeriodEnd: ENDS_AT,
  cancelAtPeriodEnd: true,
  ...changes,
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
