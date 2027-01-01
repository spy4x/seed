import { type } from "arktype"
import type { ProductOffer } from "./products.ts"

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
  /** Plan the full catalog assigns to this product, even after its sale ends. */
  grantsPlan?: string
  quantity: number
  /** What was paid in total, in the currency's smallest unit. */
  amount: number
  currency: string
  /** ISO date and time. */
  purchasedAt: string
  /** When the payment was refunded in full (ISO date and time), or `null`. */
  refundedAt: string | null
  /** Whether an earlier unrefunded purchase already covered this purchase's plan. */
  boughtTwice?: boolean
}

const currency = "/^[A-Za-z]{3}$/" as const

const price = { amount: "number.integer >= 0", currency } as const

const productSchema = type({
  id: "string",
  ...price,
  "grantsPlan?": "string",
  "availableUntil?": "string.date.iso",
  "then?": price,
})

const purchaseSchema = type({
  id: "string",
  productId: "string",
  "grantsPlan?": "string",
  quantity: "number.integer >= 1",
  amount: "number.integer >= 0",
  currency,
  purchasedAt: "string.date.iso",
  /** A copy made before refunds were recorded has no field. */
  "refundedAt?": "string.date.iso | null",
  "boughtTwice?": "boolean",
})

/** Reads the products on sale from the API's JSON or a device's copy, without any bad entry. */
export function readProducts(value: unknown): ProductOffer[] {
  return entries(value).flatMap((entry) => {
    const product = productSchema(entry)
    if (product instanceof type.errors) return []
    const { id, amount, currency, grantsPlan, availableUntil, then } = product
    return [{
      id,
      amount,
      currency,
      ...(grantsPlan !== undefined && { grantsPlan }),
      ...(availableUntil !== undefined && { availableUntil }),
      ...(then && { then: { amount: then.amount, currency: then.currency } }),
    }]
  })
}

/** Reads a group's purchases from the API's JSON or a device's copy, without any bad entry. */
export function readPurchases(value: unknown): GroupPurchase[] {
  return entries(value).flatMap((entry) => {
    const purchase = purchaseSchema(entry)
    if (purchase instanceof type.errors) return []
    const { id, productId, quantity, amount, currency, purchasedAt } = purchase
    const refundedAt = purchase.refundedAt ?? null
    const receipt: GroupPurchase = {
      id,
      productId,
      quantity,
      amount,
      currency,
      purchasedAt,
      refundedAt,
      ...(purchase.grantsPlan !== undefined && { grantsPlan: purchase.grantsPlan }),
      ...(purchase.boughtTwice === true && { boughtTwice: true }),
    }
    return [receipt]
  })
}

/** A copy made before purchases existed has no list at all. */
function entries(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

/**
 * Whether any purchase follows the marker in the address, or any exists if there is no marker.
 * A plan needs an unrefunded grant. The marker alone cannot identify a checkout.
 */
export function purchaseLanded(
  purchases: readonly GroupPurchase[],
  after: string | null,
  plan: string | null = null,
): boolean {
  return purchases.some(({ id, grantsPlan, refundedAt }) =>
    (after === null || id > after) &&
    (plan === null || (grantsPlan === plan && refundedAt === null))
  )
}
