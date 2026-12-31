import type postgres from "postgres"
import type { DisputeEvent } from "@spy4x/billing"
import type { JobHandler } from "@server/jobs/jobs.ts"
import type { Notice, Notifier } from "../signals/notify.ts"

/** The worker's job that tells the operators a chargeback opened or closed. */
export const DISPUTE_ALERT_JOB = `billing.dispute-alert`

/** What the bank's answer means, by the statuses Stripe closes a dispute with. */
const OUTCOMES = new Map([
  [`won`, `The bank decided for you. Nothing is left to do.`],
  [`lost`, `The bank decided for the customer. Nobody's access was changed.`],
  [`warning_closed`, `The inquiry ended without a chargeback. Nothing is left to do.`],
])

/**
 * The alert's words. They name the dispute and nothing about the customer or the payment, since the
 * channel may be a topic other people read.
 */
export function disputeAlert(
  { disputeId, phase, status, evidenceDueBy }: Pick<
    DisputeEvent,
    `disputeId` | `phase` | `status` | `evidenceDueBy`
  >,
): Notice {
  if (phase === `closed`) {
    const outcome = OUTCOMES.get(status) ?? `Check the outcome in Stripe.`
    return { title: `Chargeback closed: ${status}`, body: `${outcome} Dispute: ${disputeId}` }
  }
  const deadline = evidenceDueBy
    ? `by ${evidenceDueBy.toISOString().slice(0, 16).replace(`T`, ` `)} UTC`
    : `soon: Stripe gave no deadline`
  return {
    title: `Chargeback opened`,
    body: `Submit evidence in Stripe ${deadline}. Dispute: ${disputeId}`,
  }
}

/**
 * Sends the alert of the dispute event whose `alert_id` the job is about. An opening whose dispute
 * has closed sends nothing, so it never contradicts the closure. With the channel off, it logs a
 * warning and ends. A failed send throws, so the outbox tries again; one that was cut off after the
 * channel accepted it arrives twice, which is better than a missed deadline.
 */
export function disputeAlertJob(
  { sql, notifier, log }: {
    sql: postgres.Sql
    notifier: Notifier | null
    log: (line: string) => void
  },
): JobHandler {
  return async ({ aggregateId }) => {
    const [dispute] = await sql<Parameters<typeof disputeAlert>[0][]>`
      SELECT dispute_id, phase, status, evidence_due_by
      FROM billing_dispute_events e
      WHERE alert_id = ${aggregateId} AND (phase = 'closed' OR NOT EXISTS (
        SELECT 1 FROM billing_dispute_events c
        WHERE c.dispute_id = e.dispute_id AND c.phase = 'closed'
      ))
    `
    if (!dispute) return
    if (!notifier) {
      log(`warn: a chargeback alert was not sent: SIGNALS_NOTIFY is empty`)
      return
    }
    const sent = await notifier.send(disputeAlert(dispute))
    if (!sent.success) {
      // The outbox logs an error's name only, so the reason is logged here.
      const reason = `the chargeback alert was not delivered: ${sent.error}`
      log(`warn: ${reason}`)
      throw new Error(reason)
    }
  }
}
