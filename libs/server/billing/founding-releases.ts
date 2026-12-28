import type postgres from "postgres"
import { type BillingProvider, CheckoutStatus, SubscriptionStatus } from "@spy4x/billing"

/** The job that frees the places of checkouts nobody paid. */
export const FOUNDING_RELEASES_JOB = "billing.founding-releases"

interface ExpiredPlace extends postgres.Row {
  id: string
  checkoutIds: string[]
  expiresAt: Date
}

/** Whether no checkout of the place was paid or still can be. A provider failure throws. */
async function unpaid(provider: BillingProvider, checkoutIds: string[]): Promise<boolean> {
  for (const checkoutId of checkoutIds) {
    const checkout = await provider.readCheckout!({ checkoutId })
    if (!checkout.ok) throw new Error(checkout.error.message)
    if (checkout.value.status === CheckoutStatus.Expired) continue
    const { status, subscriptionId } = checkout.value
    if (status !== CheckoutStatus.Complete || !subscriptionId) return false
    // Paid, then cancelled: a refunded duplicate. Otherwise the webhook is only late.
    const subscription = await provider.readSubscription!({ subscriptionId })
    if (!subscription.ok) throw new Error(subscription.error.message)
    if (subscription.value.status !== SubscriptionStatus.Canceled) return false
  }
  return true
}

/**
 * Looks at a batch of places past their deadline with no subscription, and frees each whose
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
  const places = await sql<ExpiredPlace[]>`
    SELECT id, checkout_ids, expires_at FROM billing_founding_places
    WHERE expires_at < ${now} AND subscription_id IS NULL AND settled_at IS NULL
    ORDER BY checked_at NULLS FIRST, expires_at
    LIMIT ${batch}
  `
  for (const place of places) {
    let free = false
    try {
      free = await unpaid(provider, place.checkoutIds)
    } catch (error) {
      log?.("error: founding place check failed", error)
    }
    if (free) {
      await sql`
        DELETE FROM billing_founding_places
        WHERE id = ${place.id} AND expires_at = ${place.expiresAt}
          AND checkout_ids = ${place.checkoutIds}
          AND subscription_id IS NULL AND settled_at IS NULL
      `
    } else {
      await sql`UPDATE billing_founding_places SET checked_at = ${now} WHERE id = ${place.id}`
    }
  }
}
