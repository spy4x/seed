/**
 * The products a group buys once, with no subscription. A product built on Seed edits
 * {@link PRODUCTS}. Seed records each paid purchase for the group that bought it
 * (`billing_purchases`), and that record is the grant (`docs/billing.md`, "One-time purchases"). A
 * product with {@link Product.grantsPlan} sells a plan for one payment (`plan-purchases.ts`); what
 * any other purchase grants is the product's own business.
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
  /**
   * The group plan one purchase gives the group for good, or left out. Such a product is bought
   * once, one unit, and stays in the catalog for as long as anyone who bought it keeps the plan.
   */
  grantsPlan?: string
  /** The first moment it can be bought (UTC); left out, it has no start. */
  availableFrom?: Date
  /** The first moment it can no longer be bought (UTC); left out, it has no end. */
  availableUntil?: Date
}

/** A product as a billing manager is offered it now (`productOffers`). */
export interface ProductOffer {
  id: string
  amount: number
  currency: string
  grantsPlan?: string
  /** ISO date and time: the price is gone from this moment. */
  availableUntil?: string
  /** The price of the plan from {@link availableUntil} on, when the catalog names one. */
  then?: { amount: number; currency: string }
}

/** Every product a purchase may name. */
export const PRODUCTS: readonly Product[] = [
  { id: CREDITS_PRODUCT_ID, amount: 500, currency: "EUR" },
]
