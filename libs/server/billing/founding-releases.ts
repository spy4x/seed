import type postgres from "postgres"
import { type BillingProvider, CheckoutStatus, SubscriptionStatus } from "@spy4x/billing"

/** The job that frees the places of checkouts nobody paid. */
export const FOUNDING_RELEASES_JOB = "billing.founding-releases"

interface ExpiredPlace extends postgres.Row {
  id: string
  checkoutIds: string[]
  subscriptionId: string | null
  expiresAt: Date
}

/** A canceled subscription may have paid before the first webhook reached us. */
async function reconcile(
  sql: postgres.Sql,
  provider: BillingProvider,
  place: ExpiredPlace,
): Promise<"free" | "hold" | Date> {
  const subscriptions = new Set<string>()
  if (place.subscriptionId) subscriptions.add(place.subscriptionId)
  for (const checkoutId of place.checkoutIds) {
    const checkout = await provider.readCheckout!({ checkoutId })
    if (!checkout.ok) throw new Error(checkout.error.message)
    if (checkout.value.status === CheckoutStatus.Expired) continue
    const { status, subscriptionId } = checkout.value
    if (status !== CheckoutStatus.Complete || !subscriptionId) return "hold"
    subscriptions.add(subscriptionId)
  }
  for (const subscriptionId of subscriptions) {
    const subscription = await provider.readSubscription!({ subscriptionId })
    if (!subscription.ok) throw new Error(subscription.error.message)
    if (subscription.value.status !== SubscriptionStatus.Canceled) return "hold"
    if (!provider.readLastPayment) return "hold"
    const payment = await provider.readLastPayment({ subscriptionId })
    if (!payment.ok) throw new Error(payment.error.message)
    if (!payment.value) continue
    const [duplicate] = await sql`
      SELECT refunded_at FROM billing_duplicate_subscriptions
      WHERE provider_subscription_id = ${subscriptionId}
    `
    if (!duplicate) return payment.value.paidAt
    if (!duplicate.refundedAt || !payment.value.refunded) return "hold"
  }
  return "free"
}

/**
 * Looks at a batch of places past their deadline with no live subscription, and frees each whose
 * checkouts were never paid. A kept one goes to the back of the queue. A renewal or a webhook that
 * lands while the provider is asked wins over the release.
 */
export async function releaseFoundingPlaces(
  sql: postgres.Sql,
  provider: BillingProvider,
  { now = new Date(), batch = 50, log }: {
    now?: Date
    batch?: number
    log?: (message: string, detail?: unknown) => void
  } = {},
): Promise<void> {
  const unsettled = sql`settled_at IS NULL AND NOT EXISTS (
    SELECT 1 FROM subscriptions s
    WHERE s.provider_subscription_id = p.subscription_id AND s.status <> ${SubscriptionStatus.Canceled}
  )`
  const places = await sql<ExpiredPlace[]>`
    SELECT id, checkout_ids, subscription_id, expires_at FROM billing_founding_places p
    WHERE expires_at < ${now} AND ${unsettled}
    ORDER BY checked_at NULLS FIRST, expires_at
    LIMIT ${batch}
  `
  for (const place of places) {
    let result: "free" | "hold" | Date = "hold"
    try {
      result = await reconcile(sql, provider, place)
    } catch (error) {
      log?.("error: founding place check failed", error)
    }
    if (result === "hold") {
      await sql`UPDATE billing_founding_places SET checked_at = ${now} WHERE id = ${place.id}`
      continue
    }
    const unchanged = sql`id = ${place.id} AND expires_at = ${place.expiresAt}
      AND checkout_ids = ${place.checkoutIds}
      AND subscription_id IS NOT DISTINCT FROM ${place.subscriptionId} AND ${unsettled}`
    if (result === "free") {
      await sql`DELETE FROM billing_founding_places p WHERE ${unchanged}`
    } else {
      await sql`UPDATE billing_founding_places p SET settled_at = ${result} WHERE ${unchanged}`
    }
  }
}
