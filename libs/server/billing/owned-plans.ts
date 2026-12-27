/**
 * The storage side of plans sold for one payment (`@domain/billing`, `plan-purchases.ts`): what a
 * group bought, the full refunds of it, and the job that stops a subscription the group no longer
 * needs.
 *
 * @module
 */

import type postgres from "postgres"
import type { BillingProvider } from "@spy4x/billing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import {
  BILLING_EVENTS,
  BillingStatus,
  ownedPlanId,
  type Plan,
  planRank,
  PLANS,
  type Product,
  PRODUCTS,
} from "@domain/billing"
import { recordGroupChange } from "@server/groups/group-change-log.ts"
import { currentRequestId, JOB_AGGREGATE, type JobHandler } from "@server/jobs/jobs.ts"
import { notHandedOver } from "./seat-sync.ts"

type Sql = postgres.Sql | postgres.TransactionSql

/** The ids of the products the group bought and was not refunded in full, each once. */
export async function purchasedProductsOf(sql: Sql, groupId: string): Promise<string[]> {
  const rows = await sql<{ productId: string }[]>`
    SELECT DISTINCT product_id FROM billing_purchases p
    WHERE group_id = ${groupId}
      AND NOT EXISTS (SELECT 1 FROM billing_refunds r WHERE r.payment_id = p.payment_id)
  `
  return rows.map((row) => row.productId)
}

/**
 * Records that a payment was refunded in full, once: a second delivery changes nothing. The row is
 * stored also when no purchase has this payment yet, so a checkout delivered after its refund
 * lands refunded. `ignored` is a payment with no purchase.
 */
export async function recordPurchaseRefund(
  sql: postgres.Sql,
  paymentId: string,
  at: Date,
): Promise<"applied" | "duplicate" | "ignored"> {
  return await sql.begin(async (transaction: postgres.TransactionSql) => {
    const stored = await transaction`
      INSERT INTO billing_refunds (payment_id, refunded_at) VALUES (${paymentId}, ${at})
      ON CONFLICT (payment_id) DO NOTHING
      RETURNING payment_id
    `
    if (stored.length === 0) return "duplicate"
    const groups = await transaction<{ id: string; ownerUserId: number }[]>`
      SELECT g.id, g.owner_user_id FROM groups g
      WHERE g.id IN (SELECT group_id FROM billing_purchases WHERE payment_id = ${paymentId})
      FOR NO KEY UPDATE
    `
    for (const group of groups) {
      await recordGroupChange(
        transaction,
        group.id,
        group.ownerUserId,
        BILLING_EVENTS.purchaseRefunded,
        { allowDeleted: true },
      )
    }
    return groups.length > 0 ? "applied" : "ignored"
  })
}

/**
 * Whether the group owns a plan that makes `planId` unneeded ({@link ownedCovers}), so nothing
 * more is billed or said about that plan's subscription.
 */
export async function ownsCovering(
  sql: Sql,
  groupId: string,
  planId: string | null,
  plans: readonly Plan[] = PLANS,
  products: readonly Product[] = PRODUCTS,
): Promise<boolean> {
  return ownedCovers(
    ownedPlanId(await purchasedProductsOf(sql, groupId), plans, products),
    planId,
    plans,
  )
}

/**
 * The worker's job that cancels, at the end of its paid period, the subscription of a group that
 * now owns its plan.
 */
export const OWNED_PLAN_CANCEL_JOB = "billing.owned-plan-cancel"

/** Queues {@link ownedPlanCancelJob} for the group, in the webhook's transaction. */
export async function queueOwnedPlanCancel(
  sql: postgres.TransactionSql,
  groupId: string,
  at = new Date(),
): Promise<void> {
  await sql`
    INSERT INTO outbox_events (
      id, event_kind, aggregate_type, aggregate_id, aggregate_version, available_at, request_id
    ) VALUES (
      ${uuidV7()}, ${OWNED_PLAN_CANCEL_JOB}, ${JOB_AGGREGATE}, ${groupId}, ${at.getTime()}, ${at},
      ${currentRequestId() ?? null}
    )
    ON CONFLICT (aggregate_type, aggregate_id, aggregate_version, event_kind) DO NOTHING
  `
}

/**
 * Whether the group's owned plan makes the subscription's plan unneeded: the group owns that plan
 * or a later one of the catalog.
 */
export function ownedCovers(
  owned: string | null,
  subscriptionPlanId: string | null,
  plans: readonly Plan[],
): boolean {
  const rank = planRank(subscriptionPlanId, plans)
  return rank >= 0 && planRank(owned, plans) >= rank
}

/**
 * Sets the subscription of a group that owns its plan to cancel at its period's end, so it is not
 * billed another period. It reads what holds when it runs: after a refund, or once the
 * subscription is already ending, it does nothing. The provider's webhook records the cancel. A
 * failed call throws, so the outbox tries again with backoff, each call with a new key (see
 * `handover-cancel.ts`).
 */
export function ownedPlanCancelJob(
  { sql, provider, plans, products, log }: {
    sql: postgres.Sql
    provider: BillingProvider | null
    plans?: readonly Plan[]
    products?: readonly Product[]
    log: (line: string) => void
  },
): JobHandler {
  return async (event) => {
    const groupId = event.aggregateId
    const [row] = await sql<{ providerSubscriptionId: string; planId: string | null }[]>`
      SELECT provider_subscription_id, plan_id FROM subscriptions
      WHERE group_id = ${groupId}
        AND status <> ${BillingStatus.Canceled}
        AND NOT cancel_at_period_end
        AND ${notHandedOver(sql)}
    `
    if (!row || !await ownsCovering(sql, groupId, row.planId, plans, products)) return
    const subscriptionId = row.providerSubscriptionId
    if (!provider?.setCancelAtPeriodEnd) {
      log(
        `error: subscription ${subscriptionId} of group ${groupId}, which owns its plan, was not ` +
          `cancelled: billing is off, or its provider cannot cancel at a period's end`,
      )
      return
    }
    const result = await provider.setCancelAtPeriodEnd({
      subscriptionId,
      cancelAtPeriodEnd: true,
      idempotencyKey: `owned-plan-cancel:${event.id}:${uuidV7()}`,
    })
    if (!result.ok) {
      throw new Error(
        `cancelling the subscription of group ${groupId}, which owns its plan, failed: ` +
          `${result.error.code} ${result.error.message}`,
      )
    }
  }
}
