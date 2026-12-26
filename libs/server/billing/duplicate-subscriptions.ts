import type postgres from "postgres"
import { type BillingProvider, RefundStatus, type Subscription } from "@spy4x/billing"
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
 * step is stamped on the row when it succeeds, so a retry skips it. A failed call throws, so the
 * outbox tries again with backoff. Each call carries a new key, because Stripe answers a repeated
 * one with its first answer, an error included, for at least 24 hours. Never the attempt's number:
 * an operator's retry counts from 0 again. Repeating a call that went through before a crash is
 * safe: Stripe refuses a second cancel or full refund, and the adapter then reads the first back.
 *
 * A duplicate with no payment yet, as in a trial, is only cancelled. One already refunded still
 * asks for the refund, which answers the one made, so its id is recorded, or that it failed. A
 * failed refund records nothing, logs an error and throws: it can go through later, such as after
 * a top-up of the Stripe balance. A provider without these calls cannot act: the job logs an error
 * and ends, since a retry would fail the same way.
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
        idempotencyKey: `duplicate-cancel:${row.id}:${uuidV7()}`,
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
    if (payment === null) return
    const refund = await provider.refundPayment({
      paymentId: payment.id,
      idempotencyKey: `duplicate-refund:${row.id}:${uuidV7()}`,
    })
    if (!refund.ok) {
      throw new Error(
        `refunding duplicate subscription ${subscriptionId} failed: ` +
          `${refund.error.code} ${refund.error.message}`,
      )
    }
    if (refund.value.status === RefundStatus.Failed) {
      const failed = `refund ${refund.value.id} of duplicate subscription ${subscriptionId} ` +
        `failed, so no money went back`
      // The outbox logs the failed attempt without its message.
      log(`error: ${failed}: if it keeps failing, refund payment ${payment.id} by hand in Stripe`)
      throw new Error(failed)
    }
    await sql`
      UPDATE billing_duplicate_subscriptions
      SET refund_id = ${refund.value.id}, refunded_at = CURRENT_TIMESTAMP
      WHERE id = ${row.id}
    `
  }
}
