import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { BillingStatus, type Product, PRODUCTS } from "@domain/billing"
import { fakeDemoData } from "./fake-data.ts"
import { fakePurchases } from "./purchases.ts"

const NOW = new Date(`2026-12-07T12:00:00.000Z`)

describe(`fakePurchases`, () => {
  it(`has a paying group buy a few times, once several at a time, and a group with no subscription once`, () => {
    for (let seed = 1; seed <= 30; seed++) {
      const data = fakeDemoData(seed, NOW)
      const purchases = fakePurchases(data)
      const paying = data.subscriptions.find((s) => s.status === BillingStatus.Active)!.group
      const byPaying = purchases.filter((p) => p.group === paying)
      const others = purchases.filter((p) => p.group !== paying)
      expect({ seed, paying: byPaying.length, others: others.length })
        .toEqual({ seed, paying: 3, others: 1 })
      expect(byPaying.some((p) => p.quantity > 1)).toBe(true)
      expect(data.subscriptions.some((s) => s.group === others[0].group)).toBe(false)
    }
  })

  it(`dates each purchase after its group was made and before now, oldest first`, () => {
    for (let seed = 1; seed <= 30; seed++) {
      const data = fakeDemoData(seed, NOW)
      const purchases = fakePurchases(data)
      const dated = purchases.every((p) => p.ago > 0 && p.ago < data.groups[p.group].createdAgo)
      expect({ seed, dated }).toEqual({ seed, dated: true })
      const agos = purchases.map((p) => p.ago)
      expect(agos).toEqual(agos.toSorted((a, b) => b - a))
    }
  })

  it(`is the same for the same seed`, () => {
    expect(fakePurchases(fakeDemoData(7, NOW))).toEqual(fakePurchases(fakeDemoData(7, NOW)))
  })

  it(`skips a product that sells a plan, and is empty when the catalog has no other`, () => {
    const data = fakeDemoData(7, NOW)
    const plan: Product = { id: `pro-once`, amount: 9900, currency: `EUR`, grantsPlan: `pro` }
    expect(fakePurchases(data, [plan, ...PRODUCTS])).toEqual(fakePurchases(data))
    expect(fakePurchases(data, [plan])).toEqual([])
    expect(fakePurchases(data, [])).toEqual([])
  })
})
