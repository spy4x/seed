import type postgres from "postgres"
import {
  buildWithdrawalStatement,
  type RecordedWithdrawal,
  type RecordWithdrawalInput,
  type WithdrawalContractKind,
} from "@domain/billing"
import { enqueueJob } from "@server/jobs/jobs.ts"
import { WITHDRAWAL_RECEIPT_MAIL_JOB } from "../jobs/withdrawal-receipt-mail.ts"
import { WITHDRAWAL_ALERT_JOB } from "./withdrawal-alerts.ts"

/**
 * Persistence helpers for 14-day statutory contract withdrawals (`billing_withdrawals`).
 *
 * @module
 */

interface WithdrawalRow extends postgres.Row {
  id: string
  contractKind: WithdrawalContractKind
  contractId: string
  buyerName: string
  buyerEmail: string
  statement: string
  submittedAt: Date
}

function toRecordedWithdrawal(row: WithdrawalRow): RecordedWithdrawal {
  return {
    id: row.id,
    contractKind: row.contractKind,
    contractId: row.contractId,
    buyerName: row.buyerName,
    buyerEmail: row.buyerEmail,
    statement: row.statement,
    submittedAt: row.submittedAt,
  }
}

/**
 * Reads the group subscription's earliest positive payment timestamp from `billing_invoices`,
 * falling back to `subscriptions.active_since` when `ever_active` is true.
 */
export async function readSubscriptionPaidAt(
  sql: postgres.Sql,
  groupId: string,
): Promise<Date | null> {
  const [row] = await sql<{ paidAt: Date | null }[]>`
    SELECT COALESCE(
      (
        SELECT MIN(i.occurred_at)
        FROM billing_invoices i
        WHERE i.subscription_id = s.provider_subscription_id AND i.amount > 0
      ),
      CASE WHEN s.ever_active THEN s.active_since ELSE NULL END
    ) AS paid_at
    FROM subscriptions s
    WHERE s.group_id = ${groupId}
  `
  return row?.paidAt ?? null
}

/**
 * Reads recorded withdrawals for `groupId`, newest first. Pass `userId` for group-facing reads so
 * one owner never sees another user's buyer details; omit it only for operator views.
 */
export async function readWithdrawalsOf(
  sql: postgres.Sql,
  groupId: string,
  userId?: number,
): Promise<RecordedWithdrawal[]> {
  const rows = await sql<WithdrawalRow[]>`
    SELECT id, contract_kind, contract_id, buyer_name, buyer_email, statement, submitted_at
    FROM billing_withdrawals
    WHERE group_id = ${groupId}
    ${userId === undefined ? sql`` : sql`AND user_id = ${userId}`}
    ORDER BY submitted_at DESC, id DESC
  `
  return rows.map(toRecordedWithdrawal)
}

/** Reads only the `(contract_kind, contract_id)` pairs already withdrawn for `groupId`. */
export async function readWithdrawnContractsOf(
  sql: postgres.Sql,
  groupId: string,
): Promise<Pick<RecordedWithdrawal, "contractKind" | "contractId">[]> {
  const rows = await sql<{ contractKind: WithdrawalContractKind; contractId: string }[]>`
    SELECT contract_kind, contract_id
    FROM billing_withdrawals
    WHERE group_id = ${groupId}
    ORDER BY contract_kind, contract_id
  `
  return rows.map((row) => ({ contractKind: row.contractKind, contractId: row.contractId }))
}

/**
 * Records a withdrawal and queues its receipt email and operator alert in one transaction. On
 * conflict for `(group_id, contract_kind, contract_id)`, returns the existing row without queueing
 * duplicate jobs when submitted by the same user, or `null` when submitted by someone else.
 */
export function recordWithdrawal(
  sql: postgres.Sql,
  input: RecordWithdrawalInput,
): Promise<RecordedWithdrawal | null> {
  return sql.begin(async (tx) => {
    const [group] = await tx<{ name: string }[]>`
      SELECT name FROM groups WHERE id = ${input.groupId}
    `
    const statement = buildWithdrawalStatement({
      buyerName: input.buyerName,
      contractKind: input.contractKind,
      contractId: input.contractId,
      contractLabel: input.contractLabel,
      groupName: group?.name ?? input.groupId,
    })
    const [inserted] = await tx<WithdrawalRow[]>`
      INSERT INTO billing_withdrawals (
        id, group_id, user_id, contract_kind, contract_id, buyer_name, buyer_email,
        statement, submitted_at
      ) VALUES (
        ${input.id}, ${input.groupId}, ${input.userId}, ${input.contractKind},
        ${input.contractId}, ${input.buyerName}, ${input.buyerEmail}, ${statement},
        ${input.submittedAt}
      )
      ON CONFLICT (group_id, contract_kind, contract_id) DO NOTHING
      RETURNING id, contract_kind, contract_id, buyer_name, buyer_email, statement, submitted_at
    `
    if (inserted) {
      await enqueueJob(tx, WITHDRAWAL_RECEIPT_MAIL_JOB, inserted.id, { inMs: 0 })
      await enqueueJob(tx, WITHDRAWAL_ALERT_JOB, inserted.id, { inMs: 0 })
      return toRecordedWithdrawal(inserted)
    }
    const [existing] = await tx<(WithdrawalRow & { userId: number | null })[]>`
      SELECT id, user_id, contract_kind, contract_id, buyer_name, buyer_email, statement,
        submitted_at
      FROM billing_withdrawals
      WHERE group_id = ${input.groupId}
        AND contract_kind = ${input.contractKind}
        AND contract_id = ${input.contractId}
    `
    if (existing.userId !== input.userId) return null
    return toRecordedWithdrawal(existing)
  })
}
