/**
 * Plans sold for one payment: a product with {@link Product.grantsPlan}. A group owns a plan while
 * it has a purchase of such a product that was not refunded in full. The product is looked up in
 * the whole catalog, not only among those on sale now, so a launch price that ended stays in the
 * catalog, or its buyers lose the plan (`docs/billing.md`, "A plan for one payment").
 *
 * @module
 */

import { findPlan, FREE_PLAN_ID, isGroupPlan, type Plan, PLANS } from "./plans.ts"
import { type Product, type ProductOffer, PRODUCTS } from "./products.ts"
import type { GroupPurchase } from "./purchases.ts"

/** Whether a buyer can start a checkout for `product` at `now`. */
export function isOnSale(product: Product, now: Date): boolean {
  return (product.availableFrom === undefined || now >= product.availableFrom) &&
    (product.availableUntil === undefined || now < product.availableUntil)
}

/** Where a plan stands in the catalog; a later plan outranks an earlier one. Free and unknown: -1. */
export function planRank(planId: string | null, plans: readonly Plan[] = PLANS): number {
  if (planId === null || planId === FREE_PLAN_ID || !isGroupPlan(findPlan(planId, plans))) return -1
  return plans.findIndex((plan) => plan.id === planId)
}

/** The plan the bought products grant, the highest one of several, or `null` for none. */
export function ownedPlanId(
  boughtProductIds: readonly string[],
  plans: readonly Plan[] = PLANS,
  products: readonly Product[] = PRODUCTS,
): string | null {
  let owned: string | null = null
  for (const product of products) {
    const planId = product.grantsPlan ?? null
    if (!boughtProductIds.includes(product.id)) continue
    if (planRank(planId, plans) > planRank(owned, plans)) owned = planId
  }
  return owned
}

/**
 * Whether the bought plan `owned` makes a subscription to `planId` unneeded: it is that plan or a
 * later one of the catalog.
 */
export function ownedCovers(
  owned: string | null,
  planId: string | null,
  plans: readonly Plan[] = PLANS,
): boolean {
  const rank = planRank(planId, plans)
  return rank >= 0 && planRank(owned, plans) >= rank
}

/**
 * Ids of unrefunded purchases that grant a plan already covered by an earlier unrefunded purchase,
 * walking in ascending UUID version 7 `id` order — the same rule as `recordPurchase` on the server.
 * Non-plan products, free plans and unknown plans are never marked.
 */
export function duplicatePlanPurchaseIds(
  purchases: readonly Pick<GroupPurchase, "id" | "productId" | "grantsPlan" | "refundedAt">[],
  plans: readonly Plan[] = PLANS,
  products: readonly Product[] = PRODUCTS,
  alreadyOwned: string | null = null,
): Set<string> {
  const ordered = [...purchases].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const duplicates = new Set<string>()
  let owned: string | null = alreadyOwned
  for (const purchase of ordered) {
    if (purchase.refundedAt !== null) continue
    const granted = purchase.grantsPlan ??
      products.find((product) => product.id === purchase.productId)?.grantsPlan ?? null
    if (planRank(granted, plans) < 0) continue
    if (ownedCovers(owned, granted, plans)) {
      duplicates.add(purchase.id)
    } else if (planRank(granted, plans) > planRank(owned, plans)) {
      owned = granted
    }
  }
  return duplicates
}

/** The bought ids the catalog no longer names: they grant nothing, and the caller logs them. */
export function unknownProductIds(
  boughtProductIds: readonly string[],
  products: readonly Product[] = PRODUCTS,
): string[] {
  return boughtProductIds.filter((id) => !products.some((product) => product.id === id))
}

/** Throws when two products grant one plan at the same moment: an offer would have two prices. */
export function assertOneSalePerPlan(products: readonly Product[]): void {
  const from = (product: Product) => product.availableFrom?.getTime() ?? -Infinity
  const until = (product: Product) => product.availableUntil?.getTime() ?? Infinity
  for (const [index, first] of products.entries()) {
    for (const second of products.slice(index + 1)) {
      if (first.grantsPlan === undefined || first.grantsPlan !== second.grantsPlan) continue
      if (from(first) < until(second) && from(second) < until(first)) {
        throw new Error(
          `Products ${first.id} and ${second.id} both sell plan ${first.grantsPlan} at once: ` +
            "set availableUntil of the earlier one to availableFrom of the later one",
        )
      }
    }
  }
}

/**
 * What a group's billing manager may buy at `now`: the products on sale, without a plan the group
 * already owns or is given (or a lower one), and without one below the plan it subscribes to. A
 * plan's price names the one that follows it.
 */
export function productOffers(
  products: readonly Product[],
  now: Date,
  { ownedPlan, giftPlan, subscribedPlan = null, plans = PLANS }: {
    ownedPlan: string | null
    giftPlan: string | null
    subscribedPlan?: string | null
    plans?: readonly Plan[]
  },
): ProductOffer[] {
  const has = Math.max(
    planRank(ownedPlan, plans),
    planRank(giftPlan, plans),
    planRank(subscribedPlan, plans) - 1,
  )
  return products.flatMap((product) => {
    const { id, amount, currency, grantsPlan, availableUntil } = product
    if (!isOnSale(product, now)) return []
    if (grantsPlan === undefined) return [{ id, amount, currency }]
    if (planRank(grantsPlan, plans) <= has) return []
    const next = availableUntil && products.find((other) =>
      other.grantsPlan === grantsPlan &&
      other.availableFrom?.getTime() === availableUntil.getTime()
    )
    return [{
      id,
      amount,
      currency,
      grantsPlan,
      ...(availableUntil ? { availableUntil: availableUntil.toISOString() } : {}),
      ...(next ? { then: { amount: next.amount, currency: next.currency } } : {}),
    }]
  })
}
