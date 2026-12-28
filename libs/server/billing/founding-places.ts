import type postgres from "postgres"
import { type SubscriptionEvent, SubscriptionStatus } from "@spy4x/billing"
import {
  FOUNDING_OFFER,
  type FoundingCount,
  type FoundingOffer,
  type FoundingPlaces,
  type FoundingReservation,
} from "@domain/billing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"

/** How long a checkout holds its place. Stripe takes no deadline under 30 minutes. */
export const FOUNDING_HOLD_MS = 40 * 60_000

interface PlaceRow extends postgres.Row {
  id: string
  checkoutKey: string | null
  expiresAt: Date
  /** It was subscribed to, so only a subscription still on the rate may check out with it. */
  used: boolean
  live: boolean
}

/** The group's place on the plan, if any. */
async function placeOf(
  sql: postgres.Sql | postgres.TransactionSql,
  planId: string,
  groupId: string,
): Promise<PlaceRow | undefined> {
  const [row] = await sql<PlaceRow[]>`
    SELECT p.id, p.checkout_key, p.expires_at,
      (p.subscription_id IS NOT NULL OR p.settled_at IS NOT NULL) AS used,
      EXISTS (
        SELECT 1 FROM subscriptions s
        WHERE s.group_id = p.group_id AND s.provider_subscription_id = p.subscription_id
          AND s.founding AND s.status <> ${SubscriptionStatus.Canceled}
      ) AS live
    FROM billing_founding_places p
    WHERE p.plan_id = ${planId} AND p.group_id = ${groupId}
  `
  return row
}

async function usedPlaces(
  sql: postgres.Sql | postgres.TransactionSql,
  planId: string,
): Promise<number> {
  const [{ count }] = await sql<{ count: number }[]>`
    SELECT count(*)::int AS count FROM billing_founding_places WHERE plan_id = ${planId}
  `
  return count
}

export class PostgresFoundingPlaces implements FoundingPlaces {
  constructor(private readonly sql: postgres.Sql, private readonly now = () => new Date()) {}

  async reserve(
    { planId, places, groupId, checkoutKey }: Parameters<FoundingPlaces["reserve"]>[0],
  ): Promise<FoundingReservation | null> {
    return await this.sql.begin(async (tx) => {
      // Counting and inserting must not interleave between two checkouts.
      await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`founding:${planId}`}, 0))`
      const deadline = new Date(this.now().getTime() + FOUNDING_HOLD_MS)
      const own = await placeOf(tx, planId, groupId)
      if (own) {
        if (own.used && !own.live) return null
        // A retried request must reach the provider with the same parameters.
        if (checkoutKey !== null && own.checkoutKey === checkoutKey) {
          return { id: own.id, deadline: own.expiresAt }
        }
        await tx`
          UPDATE billing_founding_places
          SET expires_at = ${deadline}, checkout_key = ${checkoutKey}
          WHERE id = ${own.id}
        `
        return { id: own.id, deadline }
      }
      if (await usedPlaces(tx, planId) >= places) return null
      const id = uuidV7()
      await tx`
        INSERT INTO billing_founding_places (id, plan_id, group_id, checkout_key, expires_at)
        VALUES (${id}, ${planId}, ${groupId}, ${checkoutKey}, ${deadline})
      `
      return { id, deadline }
    })
  }

  async recordCheckout(reservationId: string, checkoutId: string): Promise<boolean> {
    const rows = await this.sql`
      UPDATE billing_founding_places
      SET checkout_ids = array_append(array_remove(checkout_ids, ${checkoutId}), ${checkoutId})
      WHERE id = ${reservationId}
      RETURNING id
    `
    return rows.length > 0
  }

  async release({ id, deadline }: FoundingReservation): Promise<void> {
    await this.sql`
      DELETE FROM billing_founding_places
      WHERE id = ${id} AND expires_at = ${deadline} AND checkout_ids = '{}'
        AND subscription_id IS NULL AND settled_at IS NULL
    `
  }

  async offerFor(planId: string, places: number, groupId: string): Promise<FoundingOffer | null> {
    const [own, used] = await Promise.all([
      placeOf(this.sql, planId, groupId),
      usedPlaces(this.sql, planId),
    ])
    if (own?.used && !own.live) return null
    const remaining = Math.max(0, places - used + (own && !own.used ? 1 : 0))
    return own || remaining > 0 ? { places, remaining } : null
  }

  async counts(): Promise<Map<string, FoundingCount>> {
    const rows = await this.sql<(FoundingCount & { planId: string })[]>`
      SELECT plan_id,
        count(*) FILTER (WHERE subscription_id IS NOT NULL OR settled_at IS NOT NULL)::int AS taken,
        count(*) FILTER (WHERE subscription_id IS NULL AND settled_at IS NULL)::int AS reserved
      FROM billing_founding_places
      GROUP BY plan_id
    `
    return new Map(rows.map(({ planId, taken, reserved }) => [planId, { taken, reserved }]))
  }
}

/**
 * Writes what an applied subscription event means for the group's rate and place, in the event's
 * transaction. `true` when a paying subscription had no place reserved: one is added even past the
 * limit, since the person pays the rate.
 */
export async function recordFoundingSubscription(
  tx: postgres.TransactionSql,
  groupId: string,
  event: SubscriptionEvent,
  /** The event's price maps to no plan, so the held subscription keeps what it had. */
  keepRate: boolean,
): Promise<boolean> {
  const { id, offer, planId, status } = event.subscription
  const founding = offer === FOUNDING_OFFER
  if (!keepRate) {
    await tx`UPDATE subscriptions SET founding = ${founding} WHERE group_id = ${groupId}`
  }
  // A refreshed webhook can show cancellation even for the first payment. Keep the hold
  // until the worker checks payment history and every other checkout sharing this place.
  if (status === SubscriptionStatus.Canceled) {
    if (founding && planId !== null) {
      await tx`
        UPDATE billing_founding_places SET subscription_id = ${id}
        WHERE group_id = ${groupId} AND plan_id = ${planId}
          AND subscription_id IS NULL AND settled_at IS NULL
      `
    }
    return false
  }
  if (!founding || planId === null) return false
  const settledAt = status === SubscriptionStatus.Active ? event.occurredAt : null
  const [{ added }] = await tx<{ added: boolean }[]>`
    INSERT INTO billing_founding_places AS place (
      id, plan_id, group_id, expires_at, subscription_id, settled_at
    ) VALUES (${uuidV7()}, ${planId}, ${groupId}, ${event.occurredAt}, ${id}, ${settledAt})
    ON CONFLICT (plan_id, group_id) DO UPDATE SET
      subscription_id = EXCLUDED.subscription_id,
      settled_at = COALESCE(place.settled_at, EXCLUDED.settled_at)
    RETURNING (xmax = 0) AS added
  `
  return added
}
