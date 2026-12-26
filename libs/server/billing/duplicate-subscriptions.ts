import type postgres from "postgres"
import type { BillingProvider, Subscription } from "@spy4x/billing"
import { currentRequestId, JOB_AGGREGATE, type JobHandler } from "@server/jobs/jobs.ts"
import { uuidV7 } from "@spy4x/platform/universal/uuid"

/**
 * The worker's job that cancels and refunds a subscription the webhook refused: a group's or
 * person's second paying one, or one paid for a group after its payer gave the group away.
 */
export const DUPLICATE_SUBSCRIPTION_JOB = "billing.duplicate-subscription"

/**
 * Records `subscription` as a duplicate of the one the group or person pays with, or as paid by a
 * group's former owner after a transfer of ownership, and queues the job that cancels and refunds it, in the caller's transaction. A subscription already recorded
 * writes nothing, so a resent or later event queues no second job.
 */
export async function recordDuplicateSubscription(
  sql: postgres.TransactionSql,
  holder: { key: "group_id"; id: string } | { key: "user_id"; id: number },
  subscription: Pick<Subscription, "id" | "customerId">,
): Promise<void> {
  const [row] = await sql<{ id: string }[]>`
    INSERT INTO billing_duplicate_subscriptions (
      id, ${sql(holder.key)}, provider_subscription_id, provider_customer_id
    ) VALUES (${uuidV7()}, ${holder.id}, ${subscription.id}, ${subscription.customerId})
    ON CONFLICT (provider_subscription_id) DO NOTHING
    RETURNING id
  `
  if (!row) return
  await sql`
    INSERT INTO outbox_events (
      id, event_kind, aggregate_type, aggregate_id, aggregate_version, request_id
    ) VALUES (
      ${uuidV7()}, ${DUPLICATE_SUBSCRIPTION_JOB}, ${JOB_AGGREGATE}, ${row.id}, 1,
      ${currentRequestId() ?? null}
    )
    ON CONFLICT (aggregate_type, aggregate_id, aggregate_version, event_kind) DO NOTHING
  `
}

interface DuplicateRow extends postgres.Row {
  id: string
  providerSubscriptionId: string
  canceledAt: Date | null
  refundId: string | null
}

/**
 * Cancels a recorded duplicate subscription at once, then refunds its newest payment in full. Each
 * step is stamped on the row when it succeeds, so a retry skips it, and each provider call carries
 * a key made from the row's id, so a call that went through before a crash is not made twice. A
 * failed call throws, so the outbox tries again with backoff. A duplicate with no payment yet, as
 * in a trial, or one already refunded, is only cancelled. A provider without these calls cannot
 * act: the job logs an error and ends, since a retry would fail the same way.
 */
export function duplicateSubscriptionJob(
  { sql, provider, log }: {
    sql: postgres.Sql
    provider: BillingProvider
    log: (line: string) => void
  },
): JobHandler {
  return async (event) => {
    const [row] = await sql<DuplicateRow[]>`
      SELECT id, provider_subscription_id, canceled_at, refund_id
      FROM billing_duplicate_subscriptions WHERE id = ${event.aggregateId}
    `
    if (!row) return
    const subscriptionId = row.providerSubscriptionId
    if (!provider.cancelNow || !provider.readLastPayment || !provider.refundPayment) {
      log(
        `error: duplicate subscription ${subscriptionId} was neither cancelled nor refunded: ` +
          `the billing provider cannot cancel or refund`,
      )
      return
    }
    if (row.canceledAt === null) {
      const canceled = await provider.cancelNow({
        subscriptionId,
        idempotencyKey: `duplicate-cancel:${row.id}`,
      })
      if (!canceled.ok) {
        throw new Error(
          `cancelling duplicate subscription ${subscriptionId} failed: ` +
            `${canceled.error.code} ${canceled.error.message}`,
        )
      }
      await sql`
        UPDATE billing_duplicate_subscriptions SET canceled_at = CURRENT_TIMESTAMP
        WHERE id = ${row.id}
      `
    }
    if (row.refundId !== null) return
    const read = await provider.readLastPayment({ subscriptionId })
    if (!read.ok) {
      throw new Error(
        `reading the payment of duplicate subscription ${subscriptionId} failed: ` +
          `${read.error.code} ${read.error.message}`,
      )
    }
    const payment = read.value
    if (payment === null || payment.refunded) return
    const refund = await provider.refundPayment({
      paymentId: payment.id,
      idempotencyKey: `duplicate-refund:${row.id}`,
    })
    if (!refund.ok) {
      throw new Error(
        `refunding duplicate subscription ${subscriptionId} failed: ` +
          `${refund.error.code} ${refund.error.message}`,
      )
    }
    await sql`
      UPDATE billing_duplicate_subscriptions
      SET refund_id = ${refund.value.id}, refunded_at = CURRENT_TIMESTAMP
      WHERE id = ${row.id}
    `
  }
}
