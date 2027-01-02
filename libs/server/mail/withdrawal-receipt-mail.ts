import type { EmailMessage } from "@spy4x/email/message"
import type { WithdrawalContractKind } from "@domain/billing"
import { compose, isolate, type MailBrand, type MailReader, writerFor } from "./mail.ts"

/** Inputs to {@link withdrawalReceiptMail}. */
export interface WithdrawalReceiptMailInput {
  to: string
  buyerName: string
  groupName: string
  contractKind: WithdrawalContractKind
  contractId: string
  statement: string
  submittedAt: Date
  reader: MailReader
}

/**
 * Builds the durable-medium acknowledgement email for a recorded 14-day contract withdrawal: buyer
 * name, contract identifier, full statement content, and exact UTC timestamp.
 */
export function withdrawalReceiptMail(
  brand: MailBrand,
  {
    to,
    buyerName,
    groupName,
    contractKind,
    contractId,
    statement,
    submittedAt,
    reader,
  }: WithdrawalReceiptMailInput,
): EmailMessage {
  const w = writerFor(reader)
  const timestamp = submittedAt.toISOString()
  const values = {
    buyer: isolate(buyerName),
    group: isolate(groupName),
    contractKind,
    contractId: isolate(contractId),
    timestamp,
  }
  return compose(brand, w.t, to, w.t.t(`WithdrawalReceiptMail.subject`, values), [
    { key: `WithdrawalReceiptMail.intro`, values },
    { key: `WithdrawalReceiptMail.details`, values },
    { key: `WithdrawalReceiptMail.statement` },
    { userText: statement, quote: true },
    { key: `WithdrawalReceiptMail.receivedAt`, values },
  ])
}
