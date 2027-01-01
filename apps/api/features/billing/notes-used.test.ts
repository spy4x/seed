/** Who gets usage counts and which counts the billing read requests. */
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { BillingProvider } from "@spy4x/billing"
import { BillingGetQuery, FREE_PLAN_ID, PRO_PLAN_ID } from "@domain/billing"
import { GroupRole } from "@domain/groups"
import { TEST_PLANS } from "../../../../libs/domain/billing/test-plans.ts"
import { createBillingGetHandler } from "./handlers.ts"

const GROUP = `0190a000-0000-7000-8000-0000000000a1`
const NOW = new Date(`2026-12-01T00:00:00Z`)
const unused = () => Promise.reject(new Error(`not part of this test`))

/**
 * Reads the billing of a group that holds 10 notes and is on `planId`, given to it as a gift, for a
 * person of `role` (`null` for a stranger). Returns the counts or refusal and the reads made.
 */
async function read(
  { role = GroupRole.OWNER, planId = FREE_PLAN_ID, enabled = true }: {
    role?: GroupRole | null
    planId?: string
    enabled?: boolean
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
      ownerSubscriptionOf: () => Promise.resolve(null),
      giftOf: () =>
        Promise.resolve(planId === FREE_PLAN_ID ? null : { planId, endsAt: null, endedAt: null }),
      lockedRoleOf: unused,
      claimTrial: unused,
      trialOf: unused,
      referralCodeOf: unused,
      purchasesOf: () => Promise.resolve([]),
      purchasedProductsOf: () => Promise.resolve([]),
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
    plans: TEST_PLANS,
  })
  const actor = { userId: 1 } as BillingGetQuery["data"]["actor"]
  try {
    const { billing } = await handler(new BillingGetQuery({ actor, groupId: GROUP }))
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
        counted: [`members:${GROUP}`, `notes:${GROUP}`],
      })
    }
  })

  it("counts only members when the gift caps members but not notes", async () => {
    expect(await read({ planId: PRO_PLAN_ID })).toEqual({
      notesUsed: null,
      membersUsed: 2,
      counted: [`members:${GROUP}`],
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
})
