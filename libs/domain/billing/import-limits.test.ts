import { describe, it } from "@std/testing/bdd"
import { expect } from "@std/expect"
import { importLimitsOf, type Plan, UNLIMITED } from "./+lib.ts"
import { TEST_PLANS, testLimits } from "./test-plans.ts"

const [free, pro] = TEST_PLANS

/** The test catalog with a free plan of these caps, and a product's own `maxAccounts`. */
function freeWith(limits: Plan["entitlements"]["limits"], maxAccounts: number): Plan[] {
  const own = { ...limits, maxAccounts }
  return [{ ...free, entitlements: { ...free.entitlements, limits: own } }, pro]
}

describe("the caps an imported group's file must fit", () => {
  it("leave the rows open and uploaded files capped when the free plan allows nothing", () => {
    const plans = freeWith(testLimits(0, { maxMembers: 1 }), 0)
    expect(importLimitsOf(true, plans)).toEqual({
      ...UNLIMITED.limits,
      maxAttachments: 0,
      storageBytes: 0,
    })
  })

  it("are the free plan's own when it allows something", () => {
    const plans = freeWith(testLimits(0, { maxMembers: 1, maxNotes: 1 }), 0)
    expect(importLimitsOf(true, plans)).toEqual(plans[0].entitlements.limits)
    expect(importLimitsOf(true, TEST_PLANS)).toEqual(free.entitlements.limits)
  })

  it("are none while billing is off", () => {
    expect(importLimitsOf(false, freeWith(testLimits(0), 0))).toEqual(UNLIMITED.limits)
  })
})
