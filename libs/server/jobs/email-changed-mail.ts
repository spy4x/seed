import type postgres from "postgres"
import type { EmailTrace } from "@spy4x/email/message"
import type { EmailSender } from "@spy4x/email/sender"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { emailChangedMail, type MailBrand } from "../mail/mail.ts"
import { readMailReader } from "../mail/reader.ts"
import { enqueueJob, type JobHandler } from "./jobs.ts"

/**
 * The job that tells a person's old proven address that their sign-in email changed. Its
 * aggregate id is a row of `email_change_notices`.
 */
export const EMAIL_CHANGED_MAIL_JOB = "auth.email-changed-mail"

/**
 * Stores `oldEmail` for user `userId` and queues its notice mail, both in the caller's
 * transaction, the change's own. The new address has already replaced `auth_keys.proven_email`
 * before the job runs, so the old address is kept here until the mail is sent.
 */
export async function scheduleEmailChangedMail(
  tx: postgres.Sql,
  userId: number,
  oldEmail: string,
  trace?: EmailTrace,
): Promise<void> {
  const id = uuidV7()
  await tx`
    INSERT INTO email_change_notices (id, user_id, old_email)
    VALUES (${id}, ${userId}, ${oldEmail})
  `
  await enqueueJob(tx, EMAIL_CHANGED_MAIL_JOB, id, { inMs: 0 }, trace)
}

/** What the email-changed notice job needs. */
export interface EmailChangedMailDeps {
  sql: postgres.Sql
  /** `null` when mail is off: nothing is sent. */
  sender: EmailSender | null
  brand: MailBrand
  /** Told when a send fails; gets no address. */
  log: (line: string) => void
}

interface NoticeRow extends postgres.Row {
  oldEmail: string
  changedAt: Date
  userId: number
}

/**
 * Mails the previous proven address stored in `email_change_notices`. The row goes once the job
 * is done; a failed send logs without the address, keeps the row and throws, so the job is
 * retried.
 */
export function emailChangedMailJob(deps: EmailChangedMailDeps): JobHandler {
  const { sql } = deps
  return async (event) => {
    const [notice] = await sql<NoticeRow[]>`
      SELECT old_email AS "oldEmail", changed_at AS "changedAt", user_id AS "userId"
      FROM email_change_notices
      WHERE id = ${event.aggregateId}
    `
    if (!notice) return
    if (deps.sender) {
      const result = await deps.sender.send(emailChangedMail(deps.brand, {
        to: notice.oldEmail,
        at: notice.changedAt,
        reader: await readMailReader(sql, notice.userId),
      }))
      if (!result.ok) {
        deps.log("error: an email change notice was not sent and will be retried")
        throw new Error("email change notice not sent")
      }
    }
    await sql`DELETE FROM email_change_notices WHERE id = ${event.aggregateId}`
  }
}
