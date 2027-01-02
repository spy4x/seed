/** Which actions a group's plan refuses outright, so the app leaves them out. */
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import {
  assertRoomFor,
  BillingPeriod,
  BillingStatus,
  FREE_PLAN_ID,
  needsFirstPlan,
  NO_REFUSALS,
  noteCapRefusalOf,
  type Plan,
  type PlanError,
  planRefusalsOf,
  plansMayRefuse,
  PlanSubject,
  PRO_PLAN_ID,
  readGroupBilling,
  roomRefusalOf,
  type StoredPersonalSubscription,
  toGroupBilling,
  toPlanRefusal,
} from "@domain/billing"
import { GroupRole } from "@domain/groups"
import {
  TEST_FREE_PLAN,
  TEST_PLANS,
  TEST_PRO_PLAN,
  TEST_USER_PLAN,
  testLimits,
} from "./test-plans.ts"

/** The test catalog with these limits on its free plan. */
function plansWithFree(limits: Plan["entitlements"]["limits"]): Plan[] {
  const { entitlements } = TEST_FREE_PLAN
  return [{ ...TEST_FREE_PLAN, entitlements: { ...entitlements, limits } }, TEST_PRO_PLAN]
}

/** A catalog whose free plan allows nothing: no note, no file, no member but the owner. */
const NOTHING = plansWithFree(testLimits(0, { maxMembers: 1 }))

describe("handover trial days in group billing", () => {
  const now = new Date("2026-10-02T10:00Z")
  const plans = [TEST_FREE_PLAN, { ...TEST_PRO_PLAN, id: "team" }]
  const ending = {
    groupId: "019bb3fb-957c-7000-8000-000000000000",
    providerSubscriptionId: "sub_1",
    planId: "team",
    status: BillingStatus.Active,
    currentPeriodEnd: new Date("2026-10-15T10:01Z"),
    cancelAtPeriodEnd: true,
    cancelAt: null,
    pastDueSince: null,
    trialEnd: null,
    quantity: 1,
    everActive: true,
    period: null,
  }
  const pastDue = {
    ...ending,
    status: BillingStatus.PastDue,
    pastDueSince: new Date("2026-10-01T10:00Z"),
  }
  const owner = GroupRole.OWNER
  for (
    const [name, subscription, customer, days] of [
      ["rounds up remaining time on a custom plan", ending, false, 14],
      ["limits past due time to grace", pastDue, false, 2],
      ["gives zero after grace", { ...pastDue, pastDueSince: new Date("2026-09-28") }, false, 0],
      ["gives zero at period end", { ...ending, currentPeriodEnd: now }, false, 0],
      ["gives zero without a subscription", null, false, 0],
      ["gives zero with a current customer", ending, true, 0],
    ] as const
  ) {
    it(name, () => {
      const view = toGroupBilling(subscription, owner, true, customer, now, 3, 1, true, plans)
      expect(view).toMatchObject({ handoverTrialDays: days })
      expect(readGroupBilling(JSON.parse(JSON.stringify(view)))).toEqual(view)
    })
  }

  for (
    const [name, role, enabled, handedOver] of [
      ["with billing disabled", owner, false, true],
      ["for a nonmanager", GroupRole.EDITOR, true, true],
      ["without a handover", owner, true, false],
    ] as const
  ) {
    it(`omits days ${name}`, () => {
      const view = toGroupBilling(ending, role, enabled, false, now, 3, 1, handedOver, plans)
      expect("handoverTrialDays" in view).toBe(false)
      expect(readGroupBilling(JSON.parse(JSON.stringify(view)))).toEqual(view)
    })
  }

  it("rejects malformed days", () => {
    const view = toGroupBilling(null, owner, true, false, now, 3, 1, true)
    for (const handoverTrialDays of [null, -1, 1.5, "10", Number.MAX_SAFE_INTEGER + 1]) {
      expect(readGroupBilling({ ...view, handoverTrialDays })).toBeNull()
    }
  })
})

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

describe("the refusal of one more note", () => {
  const group = { enabled: true, planId: FREE_PLAN_ID, canManage: true }
  /** Free with a cap of 10 notes, whatever the test catalog says. */
  const TEN = plansWithFree(testLimits(null, { maxNotes: 10 }))
  const refusal = {
    code: "PLAN_LIMIT_REACHED",
    entitlement: "maxNotes",
    limit: 10,
    canUpgrade: true,
  }

  it("starts when the group holds as many notes as its plan allows, and stays over the cap", () => {
    expect(noteCapRefusalOf({ ...group, notesUsed: 9 }, TEN)).toBeNull()
    expect(noteCapRefusalOf({ ...group, notesUsed: 10 }, TEN)).toEqual(refusal)
    expect(noteCapRefusalOf({ ...group, notesUsed: 25 }, TEN)).toEqual(refusal)
  })

  it("is the one the server sends, for the owner and for another writer", () => {
    for (const role of [GroupRole.OWNER, GroupRole.EDITOR]) {
      for (const notesUsed of [9, 10, 11]) {
        let sent = null
        try {
          assertRoomFor("maxNotes", 10, notesUsed, role)
        } catch (error) {
          sent = toPlanRefusal(error as PlanError)
        }
        const canManage = role === GroupRole.OWNER
        expect(noteCapRefusalOf({ ...group, canManage, notesUsed }, TEN)).toEqual(sent)
      }
    }
  })

  it("holds for an empty group when the plan allows no note", () => {
    expect(noteCapRefusalOf({ ...group, notesUsed: 0 }, NOTHING))
      .toEqual({ ...refusal, limit: 0 })
  })

  it("is none with no note cap, with billing off, or when the count is not known", () => {
    expect(noteCapRefusalOf({ ...group, planId: PRO_PLAN_ID, notesUsed: 99 }, TEN)).toBeNull()
    expect(noteCapRefusalOf({ ...group, enabled: false, notesUsed: 99 }, TEN)).toBeNull()
    expect(noteCapRefusalOf({ ...group, notesUsed: null }, TEN)).toBeNull()
  })
})

describe("the refusal of one more record under several limits", () => {
  const group = {
    enabled: true,
    planId: FREE_PLAN_ID,
    canManage: true,
    notesUsed: 10,
    membersUsed: 1,
  }
  const CAPS = plansWithFree(testLimits(null, { maxNotes: 10, maxMembers: 3, storageBytes: 5 }))

  it("names the first limit with no room, and none while each has room", () => {
    expect(roomRefusalOf(group, ["maxMembers", "maxNotes"], CAPS)).toEqual({
      code: "PLAN_LIMIT_REACHED",
      entitlement: "maxNotes",
      limit: 10,
      canUpgrade: true,
    })
    expect(roomRefusalOf({ ...group, notesUsed: 9 }, ["maxMembers", "maxNotes"], CAPS)).toBeNull()
    expect(roomRefusalOf(group, [], CAPS)).toBeNull()
    expect(roomRefusalOf({ ...group, enabled: false }, ["maxNotes"], CAPS)).toBeNull()
  })

  it("needs no count for a cap of 0, and refuses nothing for a count it does not know", () => {
    const unknown = { ...group, notesUsed: null }
    expect(roomRefusalOf(unknown, ["maxNotes"], NOTHING)).toMatchObject({ limit: 0 })
    expect(roomRefusalOf(unknown, ["maxNotes"], CAPS)).toBeNull()
    expect(roomRefusalOf(group, ["storageBytes"], CAPS)).toBeNull()
  })
})

describe("member usage in group billing", () => {
  const now = new Date("2026-10-02T10:00Z")
  const viewer = GroupRole.VIEWER
  const view = toGroupBilling(null, viewer, true, false, now, 7, 2, false, TEST_PLANS)

  it("reports actual membership below, at and over a cap, including a zero cap", () => {
    for (const [cap, members] of [[3, 2], [3, 3], [3, 4], [0, 1]]) {
      const catalog = plansWithFree(testLimits(null, { maxMembers: cap }))
      const read = toGroupBilling(null, viewer, true, false, now, 7, members, false, catalog)
      expect(read.membersUsed).toBe(members)
    }
  })

  it("uses the gift cap while the underlying plan is unlimited", () => {
    const plans = plansWithFree(testLimits(null))
    const gift = { planId: PRO_PLAN_ID, endsAt: null, endedAt: null }
    const free = toGroupBilling(null, viewer, true, false, now, 7, 2, false, plans)
    const gifted = toGroupBilling(null, viewer, true, false, now, 7, 2, false, plans, gift)
    expect(free.membersUsed).toBeNull()
    expect(gifted.membersUsed).toBe(2)
  })

  it("reads whole member counts including zero from JSON", () => {
    for (const membersUsed of [0, 4]) {
      expect(readGroupBilling({ ...view, membersUsed })?.membersUsed).toBe(membersUsed)
    }
  })

  it("treats missing or invalid member counts as unknown without hiding malformed billing", () => {
    for (const membersUsed of [undefined, null, -1, 1.5, "2"]) {
      const sent = JSON.parse(JSON.stringify({ ...view, membersUsed }))
      expect(readGroupBilling(sent)).toEqual({ ...view, membersUsed: null })
      expect(readGroupBilling({ ...sent, enabled: 1 })).toBeNull()
    }
  })
})

describe("the note count in the billing's JSON", () => {
  const view = toGroupBilling(null, GroupRole.OWNER, true, false, new Date(), 7, 1)
  const read = (notesUsed: unknown) =>
    readGroupBilling(JSON.parse(JSON.stringify({ ...view, notesUsed })))

  it("is read back, 0 included", () => {
    expect(read(0)?.notesUsed).toBe(0)
    expect(read(10)?.notesUsed).toBe(10)
  })

  it("is not known when it is missing or no count, and the rest is still read", () => {
    for (const sent of [undefined, null, -1, 1.5, "10"]) {
      expect(read(sent)).toEqual({ ...view, notesUsed: null })
    }
  })
})

describe("owner personal plan in group billing", () => {
  const now = new Date("2026-10-02T10:00Z")
  const day = 24 * 60 * 60 * 1000
  const personal = (
    overrides: Partial<StoredPersonalSubscription> = {},
  ): StoredPersonalSubscription => ({
    providerSubscriptionId: "sub_personal",
    planId: TEST_USER_PLAN.id,
    status: BillingStatus.Active,
    currentPeriodEnd: new Date(now.getTime() + 30 * day),
    cancelAtPeriodEnd: false,
    cancelAt: null,
    pastDueSince: null,
    trialEnd: null,
    quantity: 1,
    period: BillingPeriod.Yearly,
    everActive: true,
    founding: true,
    ...overrides,
  })
  const catalog: Plan[] = [
    TEST_FREE_PLAN,
    TEST_PRO_PLAN,
    TEST_USER_PLAN,
  ]
  const baseRead = (
    sub: StoredPersonalSubscription | null,
    plans: readonly Plan[] = catalog,
    {
      role = GroupRole.OWNER,
      enabled = true,
      members = 2,
      gift = null,
    }: {
      role?: GroupRole
      enabled?: boolean
      members?: number
      gift?: { planId: string; endsAt: Date | null; endedAt: Date | null } | null
    } = {},
  ) => toGroupBilling(null, role, enabled, false, now, 7, members, false, plans, gift, null, sub)

  it("reports a lifting live owner personal plan for active, trialing and in-grace states", () => {
    const states = [
      personal({ status: BillingStatus.Active }),
      personal({ status: BillingStatus.Trialing, trialEnd: new Date(now.getTime() + day) }),
      personal({ status: BillingStatus.PastDue, pastDueSince: new Date(now.getTime() - 6 * day) }),
      personal({ cancelAt: new Date(now.getTime() + day) }),
    ]
    for (const sub of states) {
      const view = baseRead(sub)
      expect(view.ownerPlanId).toBe(TEST_USER_PLAN.id)
      expect(view.planId).toBe(FREE_PLAN_ID)
      expect(view.membersUsed).toBe(2)
    }
  })

  it("leaves membersUsed null when the owner personal plan uncaps maxMembers", () => {
    const uncappedUser: Plan = {
      ...TEST_USER_PLAN,
      entitlements: {
        ...TEST_USER_PLAN.entitlements,
        limits: testLimits(null),
      },
    }
    const view = baseRead(personal(), [TEST_FREE_PLAN, TEST_PRO_PLAN, uncappedUser])
    expect(view.ownerPlanId).toBe(uncappedUser.id)
    expect(view.membersUsed).toBeNull()
  })

  it("hides an equal or lower owner personal plan on a paid group", () => {
    const gift = { planId: PRO_PLAN_ID, endsAt: null, endedAt: null }
    expect(baseRead(personal(), catalog, { gift }).ownerPlanId).toBeNull()

    const lower: Plan = {
      ...TEST_USER_PLAN,
      entitlements: {
        features: { memberRoles: false },
        limits: testLimits(10, { maxMembers: 5 }),
      },
      attachments: { maxFileBytes: 1, maxPerRecord: 1 },
    }
    expect(baseRead(personal(), [TEST_FREE_PLAN, TEST_PRO_PLAN, lower], { gift }).ownerPlanId)
      .toBeNull()
  })

  it("shows ownerPlanId when the personal plan lifts any single feature, limit or file rule", () => {
    const gift = { planId: PRO_PLAN_ID, endsAt: null, endedAt: null }
    const sameAsPro: Plan = {
      ...TEST_PRO_PLAN,
      id: "owner-lift",
      subject: PlanSubject.User,
      perSeat: false,
      entitlements: {
        features: { memberRoles: false },
        limits: { ...TEST_PRO_PLAN.entitlements.limits },
      },
    }
    const groupNoRoles: Plan = {
      ...TEST_PRO_PLAN,
      entitlements: {
        features: { memberRoles: false },
        limits: { ...TEST_PRO_PLAN.entitlements.limits },
      },
    }
    const cases: Plan[] = [
      {
        ...sameAsPro,
        entitlements: { ...sameAsPro.entitlements, features: { memberRoles: true } },
      },
      {
        ...sameAsPro,
        entitlements: {
          ...sameAsPro.entitlements,
          limits: { ...sameAsPro.entitlements.limits, maxMembers: 60 },
        },
      },
      {
        ...sameAsPro,
        entitlements: {
          ...sameAsPro.entitlements,
          limits: { ...sameAsPro.entitlements.limits, maxMembers: null },
        },
      },
      {
        ...sameAsPro,
        attachments: {
          ...sameAsPro.attachments,
          maxFileBytes: groupNoRoles.attachments.maxFileBytes + 1,
        },
      },
      {
        ...sameAsPro,
        attachments: {
          ...sameAsPro.attachments,
          maxPerRecord: groupNoRoles.attachments.maxPerRecord + 1,
        },
      },
    ]
    for (const userPlan of cases) {
      const view = baseRead(personal({ planId: userPlan.id }), [
        TEST_FREE_PLAN,
        groupNoRoles,
        userPlan,
      ], { gift })
      expect(view.ownerPlanId).toBe(userPlan.id)
    }
  })

  it("ignores inactive, expired, unknown and group plans in the owner slot", () => {
    const inactive: StoredPersonalSubscription[] = [
      personal({ status: BillingStatus.Canceled }),
      personal({ status: BillingStatus.Incomplete }),
      personal({ status: BillingStatus.Paused }),
      personal({ status: BillingStatus.PastDue, pastDueSince: new Date(now.getTime() - 8 * day) }),
      personal({ status: BillingStatus.PastDue, pastDueSince: null }),
      personal({
        status: BillingStatus.PastDue,
        everActive: false,
        pastDueSince: new Date(now.getTime() - 1),
      }),
      personal({ cancelAt: new Date(now.getTime() - 1) }),
      personal({ cancelAtPeriodEnd: true, currentPeriodEnd: new Date(now.getTime() - 1) }),
      personal({ status: BillingStatus.Trialing, trialEnd: new Date(now.getTime() - 1) }),
      personal({ planId: "missing" }),
      personal({ planId: PRO_PLAN_ID }),
    ]
    for (const sub of inactive) {
      const view = baseRead(sub)
      expect(view.ownerPlanId).toBeNull()
      expect(view.membersUsed).toBe(2)
    }
  })

  it("shows only ownerPlanId to every member without leaking personal payment details", () => {
    const sub = personal({
      cancelAtPeriodEnd: true,
      cancelAt: new Date(now.getTime() + 10 * day),
      trialEnd: new Date(now.getTime() + 5 * day),
      founding: true,
    })
    for (const role of [GroupRole.VIEWER, GroupRole.EDITOR, GroupRole.ADMIN, GroupRole.OWNER]) {
      const view = baseRead(sub, catalog, { role })
      expect(view).toMatchObject({
        ownerPlanId: TEST_USER_PLAN.id,
        status: null,
        period: null,
        trialEnd: null,
        currentPeriodEnd: null,
        cancelAt: null,
        cancelAtPeriodEnd: false,
        notice: null,
        subscribed: false,
        hasCustomer: false,
        seatPrice: null,
        founding: false,
      })
    }
  })

  it("returns null ownerPlanId and membersUsed when billing is off", () => {
    const view = baseRead(personal(), catalog, { enabled: false })
    expect(view.ownerPlanId).toBeNull()
    expect(view.membersUsed).toBeNull()
  })

  it("decodes ownerPlanId from wire JSON, defaults legacy omitted copies to null, and rejects malformed values", () => {
    const view = baseRead(personal())
    expect(readGroupBilling(JSON.parse(JSON.stringify(view)))).toEqual(view)
    expect(readGroupBilling({ ...JSON.parse(JSON.stringify(view)), ownerPlanId: null }))
      .toEqual({ ...view, ownerPlanId: null })
    const legacy = JSON.parse(JSON.stringify(view))
    delete legacy.ownerPlanId
    expect(readGroupBilling(legacy)).toEqual({ ...view, ownerPlanId: null })
    for (const bad of [123, true, {}, []]) {
      expect(readGroupBilling({ ...JSON.parse(JSON.stringify(view)), ownerPlanId: bad }))
        .toBeNull()
    }
  })

  it("combines ownerPlanId in needsFirstPlan, planRefusalsOf, noteCapRefusalOf and roomRefusalOf", () => {
    const liftingCatalog: Plan[] = [
      ...NOTHING,
      {
        ...TEST_USER_PLAN,
        entitlements: {
          features: { memberRoles: true },
          limits: testLimits(25, { maxMembers: 10 }),
        },
      },
    ]
    const unlifted = baseRead(null, liftingCatalog)
    const lifted = baseRead(personal(), liftingCatalog)
    expect(needsFirstPlan(unlifted, liftingCatalog)).toBe(true)
    expect(needsFirstPlan(lifted, liftingCatalog)).toBe(false)
    expect(planRefusalsOf(unlifted, liftingCatalog)).toEqual({
      notes: true,
      members: true,
      attachments: true,
    })
    expect(planRefusalsOf(lifted, liftingCatalog)).toEqual(NO_REFUSALS)
    expect(noteCapRefusalOf({ ...unlifted, notesUsed: 0 }, liftingCatalog))
      .toMatchObject({ entitlement: "maxNotes", limit: 0 })
    expect(noteCapRefusalOf({ ...lifted, notesUsed: 24 }, liftingCatalog)).toBeNull()
    expect(noteCapRefusalOf({ ...lifted, notesUsed: 25 }, liftingCatalog))
      .toMatchObject({ entitlement: "maxNotes", limit: 25 })
    expect(roomRefusalOf({ ...unlifted, notesUsed: 0 }, ["maxNotes"], liftingCatalog))
      .toMatchObject({ entitlement: "maxNotes", limit: 0 })
    expect(roomRefusalOf({ ...lifted, notesUsed: 24 }, ["maxNotes"], liftingCatalog)).toBeNull()
    expect(roomRefusalOf({ ...lifted, notesUsed: 25 }, ["maxNotes"], liftingCatalog))
      .toMatchObject({ entitlement: "maxNotes", limit: 25 })
  })
})
