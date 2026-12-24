/** Which actions a group's plan refuses outright, so the app leaves them out. */
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import {
  FREE_PLAN_ID,
  NO_REFUSALS,
  type Plan,
  planRefusalsOf,
  plansMayRefuse,
  PRO_PLAN_ID,
} from "@domain/billing"
import { TEST_FREE_PLAN, TEST_PLANS, TEST_PRO_PLAN, testLimits } from "./test-plans.ts"

/** The test catalog with these limits on its free plan. */
function plansWithFree(limits: Plan["entitlements"]["limits"]): Plan[] {
  const { entitlements } = TEST_FREE_PLAN
  return [{ ...TEST_FREE_PLAN, entitlements: { ...entitlements, limits } }, TEST_PRO_PLAN]
}

/** A catalog whose free plan allows nothing: no note, no file, no member but the owner. */
const NOTHING = plansWithFree(testLimits(0, { maxMembers: 1 }))

describe("the actions a plan refuses", () => {
  it("are those whose cap is 0 on the group's plan, and only with billing on", () => {
    expect(planRefusalsOf({ enabled: true, planId: FREE_PLAN_ID }, NOTHING)).toEqual({
      notes: true,
      members: true,
      attachments: true,
    })
    expect(planRefusalsOf({ enabled: false, planId: FREE_PLAN_ID }, NOTHING)).toEqual(NO_REFUSALS)
    // A group on the paid plan writes, though the free plan allows nothing.
    expect(planRefusalsOf({ enabled: true, planId: PRO_PLAN_ID }, NOTHING)).toEqual(NO_REFUSALS)
    expect(planRefusalsOf({ enabled: true, planId: FREE_PLAN_ID }, TEST_PLANS)).toEqual(NO_REFUSALS)
  })

  it("follow one cap each, and files follow either the file cap or the storage cap", () => {
    const refusals = (limits: Partial<Plan["entitlements"]["limits"]>) =>
      planRefusalsOf(
        { enabled: true, planId: FREE_PLAN_ID },
        plansWithFree(testLimits(null, limits)),
      )
    expect(refusals({ maxAttachments: 0 })).toEqual({ ...NO_REFUSALS, attachments: true })
    expect(refusals({ storageBytes: 0 })).toEqual({ ...NO_REFUSALS, attachments: true })
    expect(refusals({ maxNotes: 0 })).toEqual({ ...NO_REFUSALS, notes: true })
    expect(refusals({ maxMembers: 1 })).toEqual({ ...NO_REFUSALS, members: true })
    expect(refusals({ maxMembers: 2, maxNotes: 1, maxAttachments: 1 })).toEqual(NO_REFUSALS)
  })

  it("make a catalog worth asking only when one of its plans has such a cap of 0", () => {
    expect(plansMayRefuse(NOTHING)).toBe(true)
    expect(plansMayRefuse(TEST_PLANS)).toBe(false)
  })
})
