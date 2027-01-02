import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { GroupRole } from "@domain/groups"
import {
  type GroupBilling,
  type GroupPurchase,
  type ProductOffer,
  purchaseLanded,
  readGroupBilling,
  toGroupBilling,
} from "./+lib.ts"

const PRODUCT: ProductOffer = { id: "credits", amount: 500, currency: "EUR" }
const OLDER = "0199c3a0-0000-7000-8000-000000000001"
const NEWER = "0199c3a1-0000-7000-8000-000000000001"

function purchase(over: Partial<GroupPurchase> = {}): GroupPurchase {
  return {
    id: OLDER,
    productId: "credits",
    quantity: 3,
    amount: 1500,
    currency: "eur",
    purchasedAt: "2026-12-24T10:00:00.000Z",
    refundedAt: null,
    ...over,
  }
}

function billing(over: Partial<GroupBilling> = {}): GroupBilling {
  const now = new Date("2026-12-25T10:00:00.000Z")
  return { ...toGroupBilling(null, GroupRole.OWNER, true, false, now, 7, 1), ...over }
}

/** What a client reads of `sent`, after JSON. */
function read(sent: Record<string, unknown> | GroupBilling): GroupBilling | null {
  return readGroupBilling(JSON.parse(JSON.stringify(sent)))
}

describe("one-time purchases in a group's billing", () => {
  it("reads the products and the purchases back from the API's JSON", () => {
    const sent = billing({ products: [PRODUCT], purchases: [purchase({ id: NEWER }), purchase()] })

    expect(read(sent)).toEqual(sent)
  })

  it("reads a device's copy made before purchases existed, with empty lists", () => {
    const { products: _, purchases: __, ...old } = billing()

    expect(read(old)).toEqual(
      billing({ products: [], purchases: [], withdrawableContracts: [], withdrawals: [] }),
    )
    expect(read({ ...old, products: "x", purchases: { id: OLDER } })).toEqual(billing())
  })

  it("leaves a bad entry out and keeps the plan and the other entries", () => {
    const badPurchases = [
      null,
      "x",
      { ...purchase(), id: undefined },
      { ...purchase(), productId: 1 },
      { ...purchase(), quantity: 0 },
      { ...purchase(), amount: "1500" },
      { ...purchase(), amount: 1.5 },
      { ...purchase(), currency: "euros" },
      { ...purchase(), purchasedAt: "yesterday" },
    ]
    for (const bad of badPurchases) {
      const copy = { ...billing(), purchases: [bad, purchase()] }
      expect({ bad, read: read(copy)?.purchases }).toEqual({ bad, read: [purchase()] })
    }
    for (const bad of [null, {}, { ...PRODUCT, amount: "500" }, { ...PRODUCT, currency: "" }]) {
      const copy = { ...billing(), products: [bad, PRODUCT] }
      expect({ bad, read: read(copy)?.products }).toEqual({ bad, read: [PRODUCT] })
    }
  })

  it("drops any other field an entry carries", () => {
    const copy = { ...billing(), purchases: [{ ...purchase(), customerId: "cus_1" }] }

    expect(read(copy)?.purchases).toEqual([purchase()])
  })
})

describe("purchaseLanded", () => {
  it("is true once a purchase newer than the one named in the address is listed", () => {
    expect(purchaseLanded([purchase()], OLDER)).toBe(false)
    expect(purchaseLanded([purchase({ id: NEWER }), purchase()], OLDER)).toBe(true)
  })

  it("is true with the first purchase of a group that had none", () => {
    expect(purchaseLanded([], null)).toBe(false)
    expect(purchaseLanded([purchase()], null)).toBe(true)
  })

  it("only compares a forged id as text", () => {
    expect(purchaseLanded([purchase()], "zzz")).toBe(false)
    expect(purchaseLanded([purchase()], "")).toBe(true)
  })
})

describe("a plan's offer in a group's billing", () => {
  const offer: ProductOffer = {
    id: "plan_launch",
    amount: 9900,
    currency: "EUR",
    grantsPlan: "pro",
    availableUntil: "2027-01-11T00:00:00.000Z",
    then: { amount: 14900, currency: "EUR" },
  }

  it("reads an offer's end, its next price and a refunded purchase back from the API's JSON", () => {
    const sent = billing({
      owned: true,
      products: [offer],
      purchases: [purchase({ refundedAt: "2026-12-25T09:00:00.000Z" })],
    })

    expect(read(sent)).toEqual(sent)
  })

  it("keeps boughtTwice only when true and drops entries where it is not a boolean", () => {
    const flagged = purchase({ id: NEWER, boughtTwice: true })
    const sent = {
      ...billing(),
      purchases: [flagged, purchase({ boughtTwice: false }), { ...purchase(), boughtTwice: "yes" }],
    }

    expect(read(sent)?.purchases).toEqual([flagged, purchase()])
  })
})
