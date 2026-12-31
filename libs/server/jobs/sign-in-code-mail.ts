import type postgres from "postgres"
import type { AuthStore } from "@spy4x/server/auth"
import type { EmailSender } from "@spy4x/email/sender"
import type { EmailTrace } from "@spy4x/email/message"
import {
  SIGN_IN_CODE_REQUEST_RETENTION_HOURS,
  SIGN_IN_CODES,
  signInCodeRequests,
} from "../auth/sign-in-codes.ts"
import { minutesLeft } from "../auth/mailed-codes.ts"
import { type MailBrand, signInCodeMail } from "../mail/mail.ts"
import { readMailReader, requestReader } from "../mail/reader.ts"
import { accountUsing } from "../auth/sign-up-requests.ts"
import { enqueueJob, type JobHandler } from "./jobs.ts"

export const SIGN_IN_CODE_MAIL_JOB = "auth.sign-in-code-mail"

/**
 * Queues a code mail for the sign-in request `id`, written before. `sql` is a pool or a
 * transaction; given a transaction, the request and its job commit together.
 */
export async function enqueueSignInCodeMail(
  sql: postgres.Sql,
  id: string,
  trace?: EmailTrace,
): Promise<void> {
  await enqueueJob(sql, SIGN_IN_CODE_MAIL_JOB, id, { inMs: 0 }, trace)
}

/** What the sign-in code mail job needs. */
export interface SignInCodeMailDeps {
  sql: postgres.Sql
  store: AuthStore
  /** `null` when mail is off: nothing is issued or sent. */
  sender: EmailSender | null
  brand: MailBrand
  /**
   * Told when a send fails (the job is then retried) and when a request expired before its mail.
   * Gets no address or code.
   */
  log: (line: string) => void
}

/**
 * Handles one request: issues a new code for it, ending any earlier one, and mails it. The same
 * mail for every address, whether or not an account uses it: the code decides, once entered. The
 * code is made here, next to the send, so it is never stored. The mail says how many minutes the
 * request still has. A request that no longer works (its code was used, or it expired) sends
 * nothing; an expired one also logs a warning. A failed send throws, so the job is retried with a
 * fresh code.
 */
export function signInCodeMailJob(deps: SignInCodeMailDeps): JobHandler {
  const { sql } = deps
  return async (event) => {
    if (!deps.sender) return
    const now = new Date()
    const requests = signInCodeRequests(sql)
    const request = await requests.find(event.aggregateId, now)
    if (!request) {
      // Asked as of 1970, `find` also returns an expired request; one that is gone stays `null`.
      if (await requests.find(event.aggregateId, new Date(0))) {
        deps.log("warning: a sign-in code was not sent: its request expired first")
      }
      return
    }
    const code = await SIGN_IN_CODES.issue(deps.store, request, request.expiresAt)
    // The address's account, when one uses it, speaks its saved language; else the asking page's.
    // The answer reaches only the mailbox, so it tells the asker nothing.
    const account = await accountUsing(deps.store, request.email)
    const reader = account
      ? await readMailReader(sql, account.userId, request.language)
      : requestReader(request.language)
    const result = await deps.sender.send(
      signInCodeMail(deps.brand, {
        to: request.email,
        code,
        validMinutes: minutesLeft(request.expiresAt, now),
        at: new Date(),
        reader,
      }),
    )
    if (!result.ok) {
      deps.log("error: a sign-in code was not sent and will be retried")
      throw new Error("sign-in code not sent")
    }
  }
}

/**
 * Deletes requests made more than {@link SIGN_IN_CODE_REQUEST_RETENTION_HOURS} ago: their codes
 * stopped working long before. Returns how many.
 */
export async function removeStaleSignInCodeRequests(sql: postgres.Sql): Promise<number> {
  const removed = await sql`
    DELETE FROM sign_in_code_requests
    WHERE created_at < now() - make_interval(hours => ${SIGN_IN_CODE_REQUEST_RETENTION_HOURS})
  `
  return removed.count
}
