/**
 * The products a group buys once, with no subscription. A product built on Seed edits
 * {@link PRODUCTS}; what a purchase grants is its own business. Seed records each paid purchase for
 * the group that bought it (`billing_purchases`), and that record is the grant (`docs/billing.md`,
 * "One-time purchases").
 *
 * @module
 */

/** The sample product. Its provider price comes from `STRIPE_PRICE_CREDITS`. */
export const CREDITS_PRODUCT_ID = "credits"

/** One product of the catalog. */
export interface Product {
  id: string
  /** The price of one unit, in the currency's smallest unit: `500` is €5.00. */
  amount: number
  currency: string
}

/** Every product a purchase may name. */
export const PRODUCTS: readonly Product[] = [
  { id: CREDITS_PRODUCT_ID, amount: 500, currency: "EUR" },
]
