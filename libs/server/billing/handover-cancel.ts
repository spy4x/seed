import type postgres from "postgres"
import type { BillingProvider } from "@spy4x/billing"
import { BillingStatus } from "@domain/billing"
import { currentRequestId, JOB_AGGREGATE, type JobHandler } from "@server/jobs/jobs.ts"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { notHandedOver } from "./seat-sync.ts"

/**
 * The worker's job that cancels, at the end of its paid period, the subscription the previous
 * owner of a transferred group still pays with.
 */
export const HANDOVER_CANCEL_JOB = "billing.handover-cancel"

/**
 * Queues the cancel of the group's handed-over subscription, in the transfer's transaction, so a
 * transfer that rolls back leaves no job. The queue time is the row's version, so two transfers in
 * one millisecond queue one job; each run reads the subscription when it runs, so one is enough.
 */
export async function queueHandoverCancel(
  sql: postgres.TransactionSql,
  groupId: string,
  at = new Date(),
): Promise<void> {
  await sql`
    INSERT INTO outbox_events (
      id, event_kind, aggregate_type, aggregate_id, aggregate_version, available_at, request_id
    ) VALUES (
      ${uuidV7()}, ${HANDOVER_CANCEL_JOB}, ${JOB_AGGREGATE}, ${groupId}, ${at.getTime()}, ${at},
      ${currentRequestId() ?? null}
    )
    ON CONFLICT (aggregate_type, aggregate_id, aggregate_version, event_kind) DO NOTHING
  `
}

/**
 * Cancels a handed-over subscription at its period's end so the previous owner stops paying.
 * Leaves ended subscriptions and the new owner's alone. If a renewing subscription has no
 * customer, the operator must check who pays before cancelling it.
 * Requests the cancel even for a subscription stored as ending, in case the payer turned renewal
 * back on at the provider. The provider's webhook records the cancel.
 * A failed call throws, so the outbox tries again with backoff. Each call carries a new
 * key, because Stripe answers a repeated one with its first answer, an error included, for at least
 * 24 hours; setting the cancel twice changes nothing. With billing off, or a provider without the
 * call, the job logs an error and ends, since a retry would fail the same way.
 */
export function handoverCancelJob(
  { sql, provider, log }: {
    sql: postgres.Sql
    provider: BillingProvider | null
    log: (line: string) => void
  },
): JobHandler {
  return async (event) => {
    const groupId = event.aggregateId
    const row = (
      await sql<{ providerSubscriptionId: string; missingCustomer: boolean }[]>`
        SELECT provider_subscription_id, provider_customer_id IS NULL AS missing_customer
        FROM subscriptions
        WHERE group_id = ${groupId}
          AND status <> ${BillingStatus.Canceled}
          AND (
            NOT ${notHandedOver(sql)}
            OR (provider_customer_id IS NULL AND NOT cancel_at_period_end)
          )
      `
    )[0]
    if (!row) return
    const subscriptionId = row.providerSubscriptionId
    if (row.missingCustomer) {
      log(
        `error: renewing subscription ${subscriptionId} of group ${groupId} was not cancelled: ` +
          `the provider customer is missing`,
      )
      return
    }
    if (!provider?.setCancelAtPeriodEnd) {
      log(
        `error: the handed-over subscription ${subscriptionId} of group ${groupId} was not ` +
          `cancelled: billing is off, or its provider cannot cancel at a period's end`,
      )
      return
    }
    const result = await provider.setCancelAtPeriodEnd({
      subscriptionId,
      cancelAtPeriodEnd: true,
      idempotencyKey: `handover-cancel:${event.id}:${uuidV7()}`,
    })
    if (!result.ok) {
      throw new Error(
        `cancelling the handed-over subscription of group ${groupId} failed: ` +
          `${result.error.code} ${result.error.message}`,
      )
    }
  }
}
