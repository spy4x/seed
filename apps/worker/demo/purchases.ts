/**
 * The demo's one-time purchases: a few by a paying group, for its billing page in the admin app,
 * and one by a group with no billing page, whose own page lists it.
 *
 * @module
 */
import type postgres from "postgres"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { BillingStatus, type Product, PRODUCTS } from "@domain/billing"
import type { FakeDemoData } from "./fake-data.ts"
import type { At } from "./history.ts"

/** When the paying group bought, as a share of its age, and how many of the product. */
const PAYING_GROUP_BOUGHT = [
  { age: 0.6, quantity: 1 },
  { age: 0.3, quantity: 3 },
  { age: 0.1, quantity: 1 },
]

/** A purchase of `product` by a group, by its index in `groups`; `ago` is when, in minutes. */
export interface FakePurchase {
  group: number
  product: Product
  quantity: number
  ago: number
}

/**
 * The first paying group's purchases and one by the first group that never had a subscription,
 * oldest first, each made after its group. None when `products` sells nothing but plans: a group
 * with a running subscription would show a second plan.
 */
export function fakePurchases(
  data: Pick<FakeDemoData, "groups" | "subscriptions">,
  products: readonly Product[] = PRODUCTS,
): FakePurchase[] {
  const product = products.find(({ grantsPlan }) => grantsPlan === undefined)
  if (!product) return []
  const paying = data.subscriptions.find((s) => s.status === BillingStatus.Active)?.group
  const subscribed = new Set(data.subscriptions.map((s) => s.group))
  const free = data.groups.findIndex((_, index) => !subscribed.has(index))
  const purchase = (group: number, age: number, quantity: number): FakePurchase => ({
    group,
    product,
    quantity,
    ago: Math.floor(data.groups[group].createdAgo * age),
  })
  return [
    ...(paying === undefined
      ? []
      : PAYING_GROUP_BOUGHT.map(({ age, quantity }) => purchase(paying, age, quantity))),
    ...(free === -1 ? [] : [purchase(free, 0.5, 1)]),
  ].sort((a, b) => b.ago - a.ago)
}

/**
 * Writes the purchases of the groups that were seeded, oldest first: lists sort by the row's id,
 * which only grows.
 */
export async function writePurchases(
  sql: postgres.Sql,
  data: Pick<FakeDemoData, "groups" | "subscriptions">,
  groupIds: readonly (string | null)[],
  at: At,
): Promise<void> {
  const rows = fakePurchases(data).filter(({ group }) => groupIds[group]).map((purchase) => {
    const id = uuidV7()
    return {
      id,
      groupId: groupIds[purchase.group]!,
      checkoutId: `cs_fake_${id}`,
      productId: purchase.product.id,
      quantity: purchase.quantity,
      amount: purchase.product.amount * purchase.quantity,
      currency: purchase.product.currency,
      decimals: 2,
      purchasedAt: at(purchase.ago),
      createdAt: at(purchase.ago),
    }
  })
  if (rows.length > 0) await sql`INSERT INTO billing_purchases ${sql(rows)}`
}
