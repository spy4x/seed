import { expect } from "@std/expect"
import { it } from "@std/testing/bdd"
import { attachmentRulesOf, entitlementsOf, UNLIMITED } from "./plans.ts"
import { TEST_FREE_PLAN as free, TEST_PRO_PLAN, TEST_USER_PLAN, testLimits } from "./test-plans.ts"

const paid = { ...TEST_PRO_PLAN, attachments: { maxFileBytes: 8, maxPerRecord: 6 } }
const owner = { ...TEST_USER_PLAN, attachments: { maxFileBytes: 4, maxPerRecord: 12 } }
const plans = [free, paid, owner]

it("ignores both plans with billing off but keeps free file rules", () => {
  expect(entitlementsOf(paid.id, false, plans, owner.id)).toEqual(UNLIMITED)
  expect(attachmentRulesOf(paid.id, false, plans, owner.id)).toEqual(free.attachments)
})

it("ignores absent, unknown and group plans in the owner slot", () => {
  for (const id of [undefined, null, "gone", paid.id]) {
    expect(entitlementsOf(free.id, true, plans, id)).toEqual(free.entitlements)
    expect(attachmentRulesOf(free.id, true, plans, id)).toEqual(free.attachments)
  }
})

it("uses Free for an unknown or personal group id before applying the owner plan", () => {
  for (const id of ["gone", owner.id]) {
    expect(entitlementsOf(id, true, plans)).toEqual(free.entitlements)
    expect(attachmentRulesOf(id, true, plans)).toEqual(free.attachments)
    expect(entitlementsOf(id, true, plans, owner.id)).toEqual(owner.entitlements)
    expect(attachmentRulesOf(id, true, plans, owner.id)).toEqual({
      ...free.attachments,
      maxPerRecord: 12,
    })
  }
})

for (const [index, group] of [free, paid].entries()) {
  for (
    const [a, b, expected] of [
      [0, 3, 3],
      [2, 2, 2],
      [3, 0, 3],
      [null, 2, null],
      [2, null, null],
      [null, null, null],
    ] as const
  ) {
    it(`${group.id} combines note caps ${a} and ${b} as ${expected}`, () => {
      const catalog = structuredClone(plans)
      catalog[index].entitlements = {
        ...group.entitlements,
        limits: { ...group.entitlements.limits, maxNotes: a },
      }
      catalog[2].entitlements = {
        ...owner.entitlements,
        limits: { ...owner.entitlements.limits, maxNotes: b },
      }
      const before = structuredClone(catalog)
      expect(entitlementsOf(group.id, true, catalog, owner.id).limits.maxNotes).toBe(expected)
      expect(catalog).toEqual(before)
    })
  }
}

for (
  const [group, personal, expected] of [
    [free, free, false],
    [free, paid, true],
    [paid, free, true],
    [paid, paid, true],
  ] as const
) {
  it(`combines ${group.name} and ${personal.name} member roles as ${expected}`, () => {
    const catalog = [free, paid, { ...owner, entitlements: personal.entitlements }]
    const before = structuredClone(catalog)
    expect(entitlementsOf(group.id, true, catalog, owner.id).features.memberRoles).toBe(expected)
    expect(catalog).toEqual(before)
  })
}

for (
  const [bytes, count, expectedBytes, expectedCount] of [
    [4, 9, 8, 9],
    [10, 3, 10, 6],
    [8, 6, 8, 6],
  ]
) {
  it(`combines file rules 8/6 and ${bytes}/${count} independently`, () => {
    const attachments = { maxFileBytes: bytes, maxPerRecord: count }
    const catalog = [free, paid, { ...owner, attachments }]
    const before = structuredClone(catalog)
    expect(attachmentRulesOf(paid.id, true, catalog, owner.id)).toEqual({
      maxFileBytes: expectedBytes,
      maxPerRecord: expectedCount,
    })
    expect(catalog).toEqual(before)
  })
}

it("combines every limit separately", () => {
  const limits = testLimits(0, { maxMembers: 5, maxAttachments: null })
  const personal = testLimits(2, { storageBytes: null })
  const catalog = [
    free,
    { ...paid, entitlements: { ...paid.entitlements, limits } },
    { ...owner, entitlements: { ...owner.entitlements, limits: personal } },
  ]
  expect(entitlementsOf(paid.id, true, catalog, owner.id).limits).toEqual(
    testLimits(2, { maxMembers: 5, maxAttachments: null, storageBytes: null }),
  )
})
