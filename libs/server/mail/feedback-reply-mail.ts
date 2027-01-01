import type { EmailMessage } from "@spy4x/email/message"
import { compose, hostOf, type MailBrand, type MailReader, writerFor } from "./mail.ts"

/** What the mail with an operator's reply to feedback holds. */
export interface FeedbackReplyMailInput {
  to: string
  /** The operator's text. */
  reply: string
  /** The feedback the person sent, quoted under the reply. */
  message: string
  reader: MailReader
}

/**
 * The mail that brings an operator's reply to the person who sent feedback, in the person's
 * language: the reply, then their own message as a quotation. Both texts stay plain text, and
 * neither reaches the subject.
 */
export function feedbackReplyMail(
  brand: MailBrand,
  { to, reply, message, reader }: FeedbackReplyMailInput,
): EmailMessage {
  const { t } = writerFor(reader)
  const values = { host: hostOf(brand) }
  return compose(brand, t, to, t.t(`FeedbackReplyMail.subject`, values), [
    { key: `FeedbackReplyMail.intro`, values },
    { userText: reply },
    { key: `FeedbackReplyMail.yours` },
    { userText: message, quote: true },
  ])
}
