import type postgres from "postgres"
import { ONE_DAY_IN_MILLISECONDS } from "@spy4x/platform/universal/time-constants"
import { BillingNoticeKind, TRIAL_NOTICE_DAYS } from "@domain/billing"
import { currentRequestId, JOB_AGGREGATE } from "@server/jobs/jobs.ts"
import { uuidV7 } from "@spy4x/platform/universal/uuid"

/** The worker's job that mails each billing notice to the group's owner. */
export const BILLING_NOTICE_JOBS: Readonly<Record<BillingNoticeKind, string>> = {
  [BillingNoticeKind.TrialEnding]: "billing.trial-ending-mail",
  [BillingNoticeKind.PaymentFailed]: "billing.payment-failed-mail",
  [BillingNoticeKind.PlanEnding]: "billing.plan-ending-mail",
}

/** The worker's job that mails each personal billing notice to the person paying. */
export const PERSONAL_BILLING_NOTICE_JOBS: Readonly<Record<BillingNoticeKind, string>> = {
  [BillingNoticeKind.TrialEnding]: "billing.personal-trial-ending-mail",
  [BillingNoticeKind.PaymentFailed]: "billing.personal-payment-failed-mail",
  [BillingNoticeKind.PlanEnding]: "billing.personal-plan-ending-mail",
}

/** When the mail that a trial ends soon goes out: {@link TRIAL_NOTICE_DAYS} days before its end. */
export function trialNoticeAt(trialEnd: Date): Date {
  return new Date(trialEnd.getTime() - TRIAL_NOTICE_DAYS * ONE_DAY_IN_MILLISECONDS)
}

async function scheduleNotice(
  sql: postgres.Sql | postgres.TransactionSql,
  job: string,
  kind: BillingNoticeKind,
  aggregateId: string,
  at: Date,
): Promise<void> {
  let version = at.getTime()
  if (kind !== BillingNoticeKind.TrialEnding) {
    const scope = sql`aggregate_type = ${JOB_AGGREGATE} AND aggregate_id = ${aggregateId}
      AND event_kind = ${job}`
    await sql`
      UPDATE outbox_events SET processed_at = now(), cancelled_at = now()
      WHERE ${scope} AND cancelled_at IS NULL
        AND (processed_at IS NULL OR last_error_code IS NOT NULL)
    `
    const [last] = await sql`
      SELECT aggregate_version FROM outbox_events WHERE ${scope} AND aggregate_version >= ${version}
      ORDER BY aggregate_version DESC LIMIT 1
    `
    if (last) version = Number(last.aggregateVersion) + 1
  }
  await sql`
    INSERT INTO outbox_events (
      id, event_kind, aggregate_type, aggregate_id, aggregate_version, available_at, request_id
    ) VALUES (
      ${uuidV7()}, ${job}, ${JOB_AGGREGATE}, ${aggregateId},
      ${version}, ${at}, ${currentRequestId() ?? null}
    )
    ON CONFLICT (aggregate_type, aggregate_id, aggregate_version, event_kind) DO NOTHING
  `
}

/**
 * Queues the mail of one notice for the group, to run at `at`, in the caller's transaction, so the
 * mail is queued exactly when the change that calls for it commits. Trial reminders are keyed by
 * date. Each new payment failure or cancellation supersedes earlier jobs of its kind, even when
 * two distinct changes have the same provider timestamp.
 */
export function scheduleBillingNotice(
  sql: postgres.Sql | postgres.TransactionSql,
  kind: BillingNoticeKind,
  groupId: string,
  at: Date,
): Promise<void> {
  return scheduleNotice(sql, BILLING_NOTICE_JOBS[kind], kind, groupId, at)
}

/**
 * Queues the mail of one personal notice for the subscription `subscriptionId`, to run at `at`,
 * with the same trial-date deduplication and superseding rules as {@link scheduleBillingNotice}.
 */
export function schedulePersonalBillingNotice(
  sql: postgres.Sql | postgres.TransactionSql,
  kind: BillingNoticeKind,
  subscriptionId: string,
  at: Date,
): Promise<void> {
  return scheduleNotice(sql, PERSONAL_BILLING_NOTICE_JOBS[kind], kind, subscriptionId, at)
}
