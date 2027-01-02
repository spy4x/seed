import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import {
  assertOneSalePerPlan,
  duplicatePlanPurchaseIds,
  isOnSale,
  ownedPlanId,
  productOffers,
  unknownProductIds,
} from "./plan-purchases.ts"
import { GroupRole } from "@domain/groups"
import { toGroupBilling } from "./group-billing.ts"
import type { Product } from "./products.ts"
import { effectivePlanId, groupPlanId } from "./subscription.ts"
import { BillingStatus, type StoredGift, type StoredSubscription } from "./subscription.ts"
import { FREE_PLAN_ID, PRO_PLAN_ID } from "./plans.ts"
import { TEST_PLANS, TEST_PRO_PLAN } from "./test-plans.ts"

const NOW = new Date("2027-01-05T12:00:00Z")
const END = new Date("2027-01-11T00:00:00Z")
const PREMIUM = { ...TEST_PRO_PLAN, id: "premium", name: "Premium" }
const TIERS = [...TEST_PLANS, PREMIUM]

const credits: Product = { id: "credits", amount: 500, currency: "EUR" }
const launch: Product = {
  id: "pro-launch",
  amount: 4900,
  currency: "EUR",
  grantsPlan: PRO_PLAN_ID,
  availableUntil: END,
}
const regular: Product = {
  id: "pro-once",
  amount: 9900,
  currency: "EUR",
  grantsPlan: PRO_PLAN_ID,
  availableFrom: END,
}
const premium: Product = {
  id: "premium-once",
  amount: 19900,
  currency: "EUR",
  grantsPlan: "premium",
}
const PRODUCTS = [credits, launch, regular, premium]

const gift = (patch: Partial<StoredGift> = {}): StoredGift => ({
  planId: PRO_PLAN_ID,
  endsAt: null,
  endedAt: null,
  ...patch,
})

const subscription: StoredSubscription = {
  groupId: "g",
  providerSubscriptionId: "sub_1",
  planId: PRO_PLAN_ID,
  status: BillingStatus.Active,
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  cancelAt: null,
  pastDueSince: null,
  trialEnd: null,
  quantity: 1,
  period: null,
  everActive: true,
}

describe("the plan a purchase owns", () => {
  it("is the plan the bought product grants, also once the product is no longer on sale", () => {
    expect(ownedPlanId(["pro-launch"], TIERS, PRODUCTS)).toBe(PRO_PLAN_ID)
  })

  it("is nothing for a product that grants no plan or left the catalog", () => {
    expect(ownedPlanId(["credits", "gone"], TIERS, PRODUCTS)).toBeNull()
    expect(unknownProductIds(["credits", "gone"], PRODUCTS)).toEqual(["gone"])
  })

  it("is nothing when the granted plan left the catalog", () => {
    expect(ownedPlanId(["premium-once"], TEST_PLANS, PRODUCTS)).toBeNull()
  })

  it("is the latest plan of the catalog when the group bought two", () => {
    expect(ownedPlanId(["premium-once", "pro-once"], TIERS, PRODUCTS)).toBe("premium")
  })

  it("outranks a lower gift and a lower subscription", () => {
    const given = gift({ planId: PRO_PLAN_ID })
    expect(effectivePlanId(subscription, NOW, 7, TIERS, given, "premium")).toBe("premium")
    expect(effectivePlanId(subscription, NOW, 7, TIERS, null, "premium")).toBe("premium")
  })

  it("gives way to a higher subscription or gift, which the view then reads as not owned", () => {
    const higher = { ...subscription, planId: "premium" }
    expect(effectivePlanId(higher, NOW, 7, TIERS, null, PRO_PLAN_ID)).toBe("premium")
    expect(effectivePlanId(higher, NOW, 7, TIERS, gift(), PRO_PLAN_ID)).toBe("premium")
    expect(effectivePlanId(null, NOW, 7, TIERS, gift({ planId: "premium" }), PRO_PLAN_ID))
      .toBe("premium")

    const view = (stored: StoredSubscription) =>
      toGroupBilling(
        stored,
        GroupRole.OWNER,
        true,
        true,
        NOW,
        7,
        2,
        false,
        TIERS,
        null,
        PRO_PLAN_ID,
      )
    expect([view(higher).planId, view(higher).owned, view(higher).seatPrice?.seats])
      .toEqual(["premium", false, 2])
    // On a tie the purchase is the reason, and nothing is priced per member.
    expect([view(subscription).owned, view(subscription).seatPrice]).toEqual([true, null])
  })

  it("stays when a gift of the group has ended and there is no subscription", () => {
    const ended = gift({ endsAt: new Date("2027-01-01T00:00:00Z") })
    expect(effectivePlanId(null, NOW, 7, TEST_PLANS, ended, PRO_PLAN_ID)).toBe(PRO_PLAN_ID)
    expect(effectivePlanId(null, NOW, 7, TEST_PLANS, ended)).toBe(FREE_PLAN_ID)
  })

  it("is read by every plan check through the repository's bought products", async () => {
    const billing = {
      get: () => Promise.resolve(null),
      giftOf: () => Promise.resolve(null),
      purchasedProductsOf: () => Promise.resolve(["pro-launch"]),
    }
    expect(await groupPlanId(billing, "g", NOW, 7, TEST_PLANS, PRODUCTS)).toBe(PRO_PLAN_ID)
  })
})

describe("when a product is on sale", () => {
  const windowed: Product = { ...launch, availableFrom: NOW, availableUntil: END }
  const at = (date: Date, shift: number) => new Date(date.getTime() + shift)

  it("starts at availableFrom itself", () => {
    expect([isOnSale(windowed, at(NOW, -1)), isOnSale(windowed, NOW)]).toEqual([false, true])
  })

  it("ends before availableUntil", () => {
    expect([isOnSale(windowed, at(END, -1)), isOnSale(windowed, END)]).toEqual([true, false])
  })

  it("refuses a catalog with two products for one plan on sale at once", () => {
    const early = { ...regular, availableFrom: at(END, -1) }
    expect(() => assertOneSalePerPlan([launch, early])).toThrow(/pro-launch.*pro-once/)
    assertOneSalePerPlan(PRODUCTS)
  })
})

describe("what the owner is offered", () => {
  const offer = (
    { now = NOW, ownedPlan = null, giftPlan = null }: {
      now?: Date
      ownedPlan?: string | null
      giftPlan?: string | null
    } = {},
  ) => productOffers(PRODUCTS, now, { ownedPlan, giftPlan, plans: TIERS })

  it("shows the launch price with its end and the price that follows", () => {
    expect(offer()[1]).toEqual({
      id: "pro-launch",
      amount: 4900,
      currency: "EUR",
      grantsPlan: PRO_PLAN_ID,
      availableUntil: "2027-01-11T00:00:00.000Z",
      then: { amount: 9900, currency: "EUR" },
    })
    expect(offer().map((product) => product.id)).toEqual(["credits", "pro-launch", "premium-once"])
  })

  it("shows the regular price from the moment the launch price ends", () => {
    expect(offer({ now: END }).map((product) => product.id))
      .toEqual(["credits", "pro-once", "premium-once"])
  })

  it("names no later price when no product starts where this one ends", () => {
    const [only] = productOffers([launch], NOW, { ownedPlan: null, giftPlan: null, plans: TIERS })
    expect(only.then).toBeUndefined()
  })

  it("offers no plan the group owns or one below it, and still offers the rest", () => {
    expect(offer({ ownedPlan: PRO_PLAN_ID }).map((product) => product.id))
      .toEqual(["credits", "premium-once"])
    expect(offer({ ownedPlan: "premium" }).map((product) => product.id)).toEqual(["credits"])
  })

  it("offers no plan a gift already gives", () => {
    expect(offer({ giftPlan: PRO_PLAN_ID }).map((product) => product.id))
      .toEqual(["credits", "premium-once"])
  })
})

describe("duplicatePlanPurchaseIds", () => {
  const row = (
    n: number,
    productId: string,
    over: { grantsPlan?: string; refundedAt?: string | null } = {},
  ) => ({
    id: `019b0000-0000-7000-8000-${String(n).padStart(12, "0")}`,
    productId,
    refundedAt: null,
    ...over,
  })
  const ids = (
    rows: readonly ReturnType<typeof row>[],
    alreadyOwned: string | null = null,
    plans = TIERS,
  ) => [...duplicatePlanPurchaseIds(rows, plans, PRODUCTS, alreadyOwned)]

  it("marks only the later of two unrefunded purchases of the same plan", () => {
    const earlier = row(1, "pro-once")
    const later = row(2, "pro-once")
    expect(ids([later, earlier])).toEqual([later.id])
  })

  it("treats two different products granting the same plan as one plan", () => {
    const launchRow = row(1, "pro-launch")
    const regularRow = row(2, "pro-once")
    expect(ids([regularRow, launchRow])).toEqual([regularRow.id])
  })

  it("marks every unrefunded purchase after the first of three", () => {
    const p1 = row(1, "pro-once")
    const p2 = row(2, "pro-once")
    const p3 = row(3, "pro-once")
    expect(ids([p3, p2, p1])).toEqual([p2.id, p3.id])
  })

  it("marks none after a refund of either purchase", () => {
    const refunded = "2027-01-06T00:00:00.000Z"
    expect(ids([row(2, "pro-once"), row(1, "pro-once", { refundedAt: refunded })])).toEqual([])
    expect(ids([row(2, "pro-once", { refundedAt: refunded }), row(1, "pro-once")])).toEqual([])
  })

  it("does not mark an upgrade, and marks a later downgrade", () => {
    expect(ids([row(2, "premium-once"), row(1, "pro-once")])).toEqual([])
    const lower = row(2, "pro-once")
    expect(ids([lower, row(1, "premium-once")])).toEqual([lower.id])
  })

  it("never marks products granting no plan, free plans, or unknown plans", () => {
    expect(ids([row(2, "credits"), row(1, "credits")])).toEqual([])
    expect(ids([row(2, "unknown"), row(1, "unknown")])).toEqual([])
    expect(ids([
      row(2, "free-once", { grantsPlan: FREE_PLAN_ID }),
      row(1, "free-once", { grantsPlan: FREE_PLAN_ID }),
    ])).toEqual([])
    expect(ids([
      row(2, "gone", { grantsPlan: "missing" }),
      row(1, "gone", { grantsPlan: "missing" }),
    ])).toEqual([])
  })

  it("uses grantsPlan on the row even when the product left the catalog", () => {
    const earlier = row(1, "old-pro", { grantsPlan: PRO_PLAN_ID })
    const later = row(2, "newer-pro", { grantsPlan: PRO_PLAN_ID })
    expect(ids([later, earlier])).toEqual([later.id])
  })

  it("marks a purchase already covered by alreadyOwned, unless refunded", () => {
    const later = row(1, "pro-once")
    expect(ids([later], PRO_PLAN_ID)).toEqual([later.id])
    expect(ids([later], "premium")).toEqual([later.id])
    expect(ids([row(1, "premium-once")], PRO_PLAN_ID)).toEqual([])
    expect(ids([row(1, "pro-once", { refundedAt: "2027-01-06T00:00:00.000Z" })], PRO_PLAN_ID))
      .toEqual([])
  })
})
