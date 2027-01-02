/** Who gets usage counts and which counts the billing read requests. */
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { BillingProvider } from "@spy4x/billing"
import {
  BillingGetQuery,
  BillingPeriod,
  BillingStatus,
  FREE_PLAN_ID,
  type Plan,
  PRO_PLAN_ID,
  type StoredPersonalSubscription,
} from "@domain/billing"
import { GroupRole } from "@domain/groups"
import {
  TEST_FREE_PLAN,
  TEST_PLANS,
  TEST_PRO_PLAN,
  TEST_USER_PLAN,
  testLimits,
} from "../../../../libs/domain/billing/test-plans.ts"
import { createBillingGetHandler } from "./handlers.ts"

const GROUP = `0190a000-0000-7000-8000-0000000000a1`
const NOW = new Date(`2026-12-01T00:00:00Z`)
const DAY = 24 * 60 * 60 * 1000
const unused = () => Promise.reject(new Error(`not part of this test`))

/**
 * Reads the billing of a group that holds 10 notes and is on `planId`, given to it as a gift, for a
 * person of `role` (`null` for a stranger). Returns the counts or refusal and the reads made.
 */
async function read(
  {
    role = GroupRole.OWNER,
    planId = FREE_PLAN_ID,
    enabled = true,
    ownerSubscription = null,
    plans = TEST_PLANS,
    full = false,
  }: {
    role?: GroupRole | null
    planId?: string
    enabled?: boolean
    ownerSubscription?: StoredPersonalSubscription | null
    plans?: readonly Plan[]
    full?: boolean
  },
) {
  const counted: string[] = []
  const handler = createBillingGetHandler({
    billing: {
      get: () => Promise.resolve(null),
      customerOf: () => Promise.resolve(null),
      membersOf: (groupId) => {
        counted.push(`members:${groupId}`)
        return Promise.resolve(2)
      },
      handedOver: () => Promise.resolve(false),
      ownerSubscriptionOf: (groupId) => {
        counted.push(`owner:${groupId}`)
        return Promise.resolve(ownerSubscription)
      },
      giftOf: () =>
        Promise.resolve(planId === FREE_PLAN_ID ? null : { planId, endsAt: null, endedAt: null }),
      lockedRoleOf: unused,
      claimTrial: unused,
      trialOf: unused,
      referralCodeOf: unused,
      purchasesOf: () => Promise.resolve([]),
      purchasedProductsOf: () => Promise.resolve([]),
      subscriptionPaidAtOf: () => Promise.resolve(null),
      withdrawalsOf: () => Promise.resolve([]),
      withdrawnContractsOf: () => Promise.resolve([]),
      recordWithdrawal: unused,
    },
    groups: { roleOf: () => Promise.resolve(role) },
    // The read only asks whether there is a provider.
    provider: enabled ? {} as BillingProvider : null,
    webAppUrl: `https://app.example.com`,
    log: () => {},
    graceDays: 7,
    trialRequiresCard: true,
    promotionCodes: false,
    tax: false,
    referrals: false,
    countNotes: (groupId) => {
      counted.push(`notes:${groupId}`)
      return Promise.resolve(10)
    },
    now: () => NOW,
    plans,
  })
  const actor = { userId: 1 } as BillingGetQuery["data"]["actor"]
  try {
    const { billing } = await handler(new BillingGetQuery({ actor, groupId: GROUP }))
    if (full) return { billing, counted }
    return { notesUsed: billing.notesUsed, membersUsed: billing.membersUsed, counted }
  } catch (error) {
    return { refused: (error as { code?: string }).code, counted }
  }
}

describe("the billing read", () => {
  it("returns both capped counts to every member", async () => {
    for (const role of [GroupRole.OWNER, GroupRole.ADMIN, GroupRole.EDITOR, GroupRole.VIEWER]) {
      expect(await read({ role })).toEqual({
        notesUsed: 10,
        membersUsed: 2,
        counted: [`members:${GROUP}`, `owner:${GROUP}`, `notes:${GROUP}`],
      })
    }
  })

  it("counts only members when the gift caps members but not notes", async () => {
    expect(await read({ planId: PRO_PLAN_ID })).toEqual({
      notesUsed: null,
      membersUsed: 2,
      counted: [`members:${GROUP}`, `owner:${GROUP}`],
    })
  })

  it("returns null counts and counts nothing while billing is off", async () => {
    expect(await read({ enabled: false })).toEqual({
      notesUsed: null,
      membersUsed: null,
      counted: [],
    })
  })

  it("is refused to a stranger before anything is counted", async () => {
    expect(await read({ role: null })).toEqual({ refused: `GROUP_NOT_FOUND`, counted: [] })
  })

  it("uses the owner's live personal plan for usage counts and skips note counting when uncapped", async () => {
    const cappedUser: Plan = {
      ...TEST_USER_PLAN,
      entitlements: {
        features: { memberRoles: true },
        limits: testLimits(null, { maxNotes: 25, maxMembers: 10 }),
      },
    }
    const uncappedUser: Plan = {
      ...TEST_USER_PLAN,
      id: `personal-unlimited`,
      entitlements: {
        features: { memberRoles: true },
        limits: testLimits(null),
      },
    }
    const live = (id: string): StoredPersonalSubscription => ({
      providerSubscriptionId: `sub_personal`,
      planId: id,
      status: BillingStatus.Active,
      currentPeriodEnd: new Date(NOW.getTime() + 30 * DAY),
      cancelAtPeriodEnd: true,
      cancelAt: new Date(NOW.getTime() + 15 * DAY),
      pastDueSince: null,
      trialEnd: new Date(NOW.getTime() + 7 * DAY),
      quantity: 1,
      period: BillingPeriod.Yearly,
      everActive: true,
      founding: true,
    })
    const plans = [TEST_FREE_PLAN, TEST_PRO_PLAN, cappedUser, uncappedUser]

    for (const role of [GroupRole.OWNER, GroupRole.ADMIN, GroupRole.EDITOR, GroupRole.VIEWER]) {
      const capped = await read({ role, ownerSubscription: live(cappedUser.id), plans, full: true })
      expect(capped.counted).toEqual([`members:${GROUP}`, `owner:${GROUP}`, `notes:${GROUP}`])
      expect(capped.billing).toMatchObject({
        planId: FREE_PLAN_ID,
        ownerPlanId: cappedUser.id,
        notesUsed: 10,
        membersUsed: 2,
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

    const uncapped = await read({ ownerSubscription: live(uncappedUser.id), plans, full: true })
    expect(uncapped.counted).toEqual([`members:${GROUP}`, `owner:${GROUP}`])
    expect(uncapped.billing).toMatchObject({
      ownerPlanId: uncappedUser.id,
      notesUsed: null,
      membersUsed: null,
    })

    const inactive = await read({
      ownerSubscription: { ...live(uncappedUser.id), status: BillingStatus.Canceled },
      plans,
      full: true,
    })
    expect(inactive.counted).toEqual([`members:${GROUP}`, `owner:${GROUP}`, `notes:${GROUP}`])
    expect(inactive.billing).toMatchObject({
      ownerPlanId: null,
      notesUsed: 10,
      membersUsed: 2,
    })
  })
})
