import { type } from "arktype"
import type { Product } from "./products.ts"

/**
 * What a person sees of one-time purchases: the products on sale and the group's purchases, and
 * their JSON decoders.
 *
 * @module
 */

/** How many purchases a list shows, the newest first; older ones are only in Stripe. */
export const PURCHASE_LIST_LIMIT = 20

/**
 * One paid purchase, as the app and the admin app receive it. The customer, payment and checkout
 * ids of its row stay on the server.
 */
export interface GroupPurchase {
  /** A version 7 UUID, so a purchase recorded later has a greater id. */
  id: string
  productId: string
  quantity: number
  /** What was paid in total, in the currency's smallest unit. */
  amount: number
  currency: string
  /** ISO date and time. */
  purchasedAt: string
}

const currency = "/^[A-Za-z]{3}$/" as const

const productSchema = type({ id: "string", amount: "number.integer >= 0", currency })

const purchaseSchema = type({
  id: "string",
  productId: "string",
  quantity: "number.integer >= 1",
  amount: "number.integer >= 0",
  currency,
  purchasedAt: "string.date.iso",
})

/** Reads the products on sale from the API's JSON or a device's copy, without any bad entry. */
export function readProducts(value: unknown): Product[] {
  return entries(value).flatMap((entry) => {
    const product = productSchema(entry)
    if (product instanceof type.errors) return []
    return [{ id: product.id, amount: product.amount, currency: product.currency }]
  })
}

/** Reads a group's purchases from the API's JSON or a device's copy, without any bad entry. */
export function readPurchases(value: unknown): GroupPurchase[] {
  return entries(value).flatMap((entry) => {
    const purchase = purchaseSchema(entry)
    if (purchase instanceof type.errors) return []
    const { id, productId, quantity, amount, currency, purchasedAt } = purchase
    return [{ id, productId, quantity, amount, currency, purchasedAt }]
  })
}

/** A copy made before purchases existed has no list at all. */
function entries(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

/**
 * Whether the purchase a person comes back from paying for is in the list: one with an id greater
 * than `after`, the newest purchase when they pressed Buy, or any purchase when there was none.
 * `after` comes from the address, so it is only compared as text.
 */
export function purchaseLanded(purchases: readonly GroupPurchase[], after: string | null): boolean {
  return purchases.some((purchase) => after === null || purchase.id > after)
}
