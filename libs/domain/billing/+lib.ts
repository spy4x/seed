/**
 * Billing: one subscription per group, paid by the group's owner. A group without a paid
 * subscription is on the free plan. A group may also buy a product once (`products.ts`), and a
 * person may hold one subscription of their own (`personal.ts`). The
 * provider (Stripe, through `@spy4x/billing`) owns the money; this app keeps only what the
 * provider's webhooks report. `docs/billing.md` explains the setup.
 */

export * from "./plans.ts"
export * from "./products.ts"
export * from "./purchases.ts"
export * from "./plan-purchases.ts"
export * from "./subscription.ts"
export * from "./group-billing.ts"
export * from "./errors.ts"
export * from "./commands.ts"
export * from "./personal.ts"
export * from "./group-reference.ts"
export * from "./admin.ts"
export * from "./gift.ts"
export * from "./referral.ts"
export * from "./founding.ts"
export * from "./withdrawals.ts"
