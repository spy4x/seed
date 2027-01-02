import type postgres from "postgres"
import type { WithdrawalContractKind } from "@domain/billing"
import type { JobHandler } from "@server/jobs/jobs.ts"
import type { Notice, Notifier } from "../signals/notify.ts"

/** The worker's job that notifies operators when a contract withdrawal is submitted. */
export const WITHDRAWAL_ALERT_JOB = `billing.withdrawal-alert`

/**
 * The alert's text. It names the withdrawal id, group id, and contract kind with no customer PII,
 * so operators open Admin Billing rather than exposing names or emails on notification channels.
 */
export function withdrawalAlert(
  { id, groupId, contractKind }: {
    id: string
    groupId: string
    contractKind: WithdrawalContractKind
  },
): Notice {
  return {
    title: `Contract withdrawal submitted`,
    body: `Review and refund this ${contractKind} withdrawal in Admin Billing. ` +
      `Group: ${groupId} Withdrawal: ${id}`,
  }
}

/**
 * Sends the operator alert for the withdrawal row named by `aggregateId`. Logs a warning and ends
 * when `notifier` is `null`; throws on send failure so the outbox retries.
 */
export function withdrawalAlertJob(
  { sql, notifier, log }: {
    sql: postgres.Sql
    notifier: Notifier | null
    log: (line: string) => void
  },
): JobHandler {
  return async ({ aggregateId }) => {
    const [withdrawal] = await sql<Parameters<typeof withdrawalAlert>[0][]>`
      SELECT id, group_id, contract_kind
      FROM billing_withdrawals
      WHERE id = ${aggregateId}
    `
    if (!withdrawal) return
    if (!notifier) {
      log(`warn: a withdrawal alert was not sent: SIGNALS_NOTIFY is empty`)
      return
    }
    const sent = await notifier.send(withdrawalAlert(withdrawal))
    if (!sent.success) {
      const reason = `the withdrawal alert was not delivered: ${sent.error}`
      log(`warn: ${reason}`)
      throw new Error(reason)
    }
  }
}
