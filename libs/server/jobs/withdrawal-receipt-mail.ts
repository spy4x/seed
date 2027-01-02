import type postgres from "postgres"
import type { EmailSender } from "@spy4x/email/sender"
import type { WithdrawalContractKind } from "@domain/billing"
import type { MailBrand, MailReader } from "../mail/mail.ts"
import { readMailReader } from "../mail/reader.ts"
import { withdrawalReceiptMail } from "../mail/withdrawal-receipt-mail.ts"
import type { JobHandler } from "./jobs.ts"

/** The worker's job that emails a durable-medium receipt for a submitted contract withdrawal. */
export const WITHDRAWAL_RECEIPT_MAIL_JOB = `billing.withdrawal-receipt-mail`

const DEFAULT_READER: MailReader = {
  language: `en`,
  locale: `en-US`,
  timeZone: `UTC`,
  hourCycle: `h23`,
}

interface WithdrawalMailRow extends postgres.Row {
  groupId: string
  groupName: string
  userId: number | null
  contractKind: WithdrawalContractKind
  contractId: string
  buyerName: string
  buyerEmail: string
  statement: string
  submittedAt: Date
}

/**
 * Emails the durable-medium receipt for the withdrawal row named by `aggregateId` to `buyer_email`.
 * Skips quietly when mail is off (`sender === null`) or the row is gone; throws on send failure so
 * the outbox retries.
 */
export function withdrawalReceiptMailJob(
  { sql, sender, brand, log }: {
    sql: postgres.Sql
    sender: EmailSender | null
    brand: MailBrand
    log: (line: string) => void
  },
): JobHandler {
  return async ({ aggregateId }) => {
    if (!sender) return
    const [row] = await sql<WithdrawalMailRow[]>`
      SELECT w.group_id, g.name AS group_name, w.user_id, w.contract_kind, w.contract_id,
        w.buyer_name, w.buyer_email, w.statement, w.submitted_at
      FROM billing_withdrawals w
      JOIN groups g ON g.id = w.group_id
      WHERE w.id = ${aggregateId}
    `
    if (!row) return
    const reader = row.userId === null ? DEFAULT_READER : await readMailReader(sql, row.userId)
    const result = await sender.send(withdrawalReceiptMail(brand, {
      to: row.buyerEmail,
      buyerName: row.buyerName,
      groupName: row.groupName,
      contractKind: row.contractKind,
      contractId: row.contractId,
      statement: row.statement,
      submittedAt: row.submittedAt,
      reader,
    }))
    if (!result.ok) {
      log(`error: a withdrawal receipt mail was not sent and will be retried`)
      throw new Error(`withdrawal receipt mail not sent`)
    }
  }
}
