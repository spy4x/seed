import type postgres from "postgres"
import { safeRedirectPath } from "@spy4x/net/redirect-path"
import {
  NotificationError,
  NotificationKind,
  type NotificationPayload,
} from "@domain/notifications"
import { enqueuePushNotification } from "../jobs/push-notification.ts"
import { enqueueTelegramNotification } from "../jobs/telegram-notification.ts"
import { announceNotificationChange } from "./notification-hint.ts"

/** What a notification is made of. */
export interface NotificationInput {
  userId: number
  kind: string
  payload: NotificationPayload
  /** An in-app path: one leading `/`, no scheme, no second slash, no backslash. */
  link: string
}

/**
 * Writes one notification and announces the new unread count's change, in the caller's
 * transaction: the row exists exactly when the change it tells about does, and the announcement,
 * which Postgres delivers at commit, is never sent for a change that rolled back. A person with a
 * Telegram account linked also gets it in the chat, from a job queued in the same transaction.
 * With `push`, a job queued there too sends it as a web push to every device of the person
 * (`push-notification.ts`); without it, nothing is pushed. Only the first three invitations
 * per recipient in a rolling hour can queue either job. Every invitation stays in the inbox.
 *
 * A link that leaves the app is a programming error here, not a request error: it throws before it
 * writes, so no row ever sends a person off the site.
 */
export async function createNotification(
  sql: postgres.Sql | postgres.TransactionSql,
  input: NotificationInput,
  options: { push?: boolean } = {},
): Promise<void> {
  // Stored as the checked path: spaces are encoded and `..` segments are resolved.
  const link = safeRedirectPath(input.link, { fallback: `` })
  if (link === ``) {
    throw new NotificationError("INVALID_REQUEST", "A notification links to a page of the app")
  }
  const invitation = input.kind === NotificationKind.InvitationReceived
  let limited = false
  if (invitation) {
    // Different groups lock different rows. Take one recipient lock before the next statement
    // gets its snapshot, so it sees the last sender's commit. A rollback leaves no quota spent.
    await sql`SELECT pg_advisory_xact_lock(hashtextextended(${`invitation.alert:${input.userId}`}, 0))`
    const recent = await sql`
      SELECT 1 FROM notifications
      WHERE user_id = ${input.userId} AND kind = ${input.kind}
        AND created_at > statement_timestamp() - interval '1 hour'
      LIMIT 3
    `
    limited = recent.length === 3
  }
  const [row] = await sql<{ id: string }[]>`
    INSERT INTO notifications (user_id, kind, payload, link, created_at)
    VALUES (${input.userId}, ${input.kind}, ${sql.json(input.payload)}, ${link},
      ${invitation ? sql`statement_timestamp()` : sql`DEFAULT`})
    RETURNING id::text
  `
  if (!limited) {
    await enqueueTelegramNotification(sql, input.userId, row.id)
    if (options.push) await enqueuePushNotification(sql, input.userId, row.id)
  }
  await announceNotificationChange(sql, input.userId)
}
