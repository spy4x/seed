import type postgres from "postgres"
import type { EmailSender } from "@spy4x/email/sender"
import { replyAddress } from "../feedback/reply-address.ts"
import { feedbackReplyMail } from "../mail/feedback-reply-mail.ts"
import type { MailBrand } from "../mail/mail.ts"
import { readMailReader } from "../mail/reader.ts"
import type { JobHandler } from "./jobs.ts"

/** The job that mails an operator's reply to feedback. Its aggregate id is the reply's id. */
export const FEEDBACK_REPLY_MAIL_JOB = "feedback.reply-mail"

/** What the feedback reply mail job needs. */
export interface FeedbackReplyMailDeps {
  sql: postgres.Sql
  /** `null` when mail is off: the job fails, so the Jobs page shows it. */
  sender: EmailSender | null
  brand: MailBrand
  /** Told when a mail is not sent; gets ids only, never a text or an address. */
  log: (line: string) => void
}

interface ReplyRow extends postgres.Row {
  reply: string
  message: string
  userId: number
  email: string | null
}

/**
 * Mails the reply the job names to the person who sent the feedback, at the address they have proven
 * by now, and marks the reply sent. A reply that is gone or already sent does nothing, so running
 * the job again is safe. A person without a proven address any more gets nothing. With mail off or a
 * failed send it throws: the run shows as failed, and "Run again" sends the reply.
 *
 * A worker that dies between the send and the mark sends the mail a second time on the retry. Two
 * copies are better than a reply that never came.
 */
export function feedbackReplyMailJob(deps: FeedbackReplyMailDeps): JobHandler {
  const { sql } = deps
  return async (event) => {
    const [row] = await sql<ReplyRow[]>`
      SELECT r.message AS reply, f.message, f.user_id AS "userId", ${replyAddress(sql)} AS email
      FROM feedback_replies r
      JOIN feedback f ON f.id = r.feedback_id
      WHERE r.id = ${event.aggregateId} AND r.sent_at IS NULL
    `
    if (!row) return
    if (!row.email) {
      deps.log(
        `warn: feedback reply ${event.aggregateId} was not sent: user ${row.userId} has no proven address`,
      )
      return
    }
    if (!deps.sender) throw new Error("Feedback reply not sent: mail is off")
    const result = await deps.sender.send(feedbackReplyMail(deps.brand, {
      to: row.email,
      reply: row.reply,
      message: row.message,
      reader: await readMailReader(sql, row.userId),
    }))
    if (!result.ok) {
      deps.log(`error: feedback reply ${event.aggregateId} was not sent and will be retried`)
      throw new Error("Feedback reply not sent")
    }
    await sql`UPDATE feedback_replies SET sent_at = now() WHERE id = ${event.aggregateId}`
  }
}
