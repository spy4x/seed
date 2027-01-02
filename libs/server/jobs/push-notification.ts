import type postgres from "postgres"
import type { PushNotificationMessage } from "@spy4x/platform/model"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { SessionStatus } from "@spy4x/server/sign-in"
import { notificationSentence, type SentenceRow } from "../notifications/sentence.ts"
import type { WebPushService } from "../push/web-push-service.ts"
import { enqueueJob, JOB_AGGREGATE, type JobHandler, OUTBOX_RETENTION_DAYS } from "./jobs.ts"

/**
 * The job that sends one notification as a web push to every device of its person. Its aggregate
 * id is a row of `push_messages`.
 */
export const PUSH_NOTIFICATION_JOB = `push.notification`

/** The most pushes that wait for one person, the one being sent included. */
export const MAX_WAITING_PUSHES = 3

/**
 * How long one job may take to reach all of its person's devices. They are sent to at the same
 * time, so a device whose push service is slow takes nothing from the others.
 */
const PUSH_DEADLINE_MS = 5_000

/**
 * Queues notification `notificationId` as a web push to the devices of `userId`, in the caller's
 * transaction, the notification's own: only when the person has a live device, so an account
 * without one gets no row and no job. A person with {@link MAX_WAITING_PUSHES} waiting gets no
 * further push, only the notification in the app, so everybody's pushes get their turn.
 *
 * The lock, held until the caller commits, lets one transaction at a time count and queue for a
 * person. Another one meanwhile skips its push instead of waiting: a wait would hold up the
 * caller's change, and two callers that each notify several people could deadlock.
 */
export async function enqueuePushNotification(
  tx: postgres.Sql | postgres.TransactionSql,
  userId: number,
  notificationId: string,
): Promise<void> {
  // A statement of its own: the count below must see what the lock's last holder committed.
  const [{ locked }] = await tx<{ locked: boolean }[]>`
    SELECT pg_try_advisory_xact_lock(hashtextextended(${`push.notification:${userId}`}, 0))
      AS locked
  `
  if (!locked) return
  const id = uuidV7()
  const queued = await tx`
    INSERT INTO push_messages (id, user_id, notification_id)
    SELECT ${id}, ${userId}, ${notificationId}
    WHERE EXISTS (
      SELECT 1 FROM user_push_tokens p
      WHERE p.user_id = ${userId} AND p.deleted_at IS NULL
        AND (
          p.session_id IS NULL OR EXISTS (
            SELECT 1 FROM auth_sessions s
            WHERE s.id = p.session_id AND s.user_id = p.user_id
              AND s.status = ${SessionStatus.Active} AND s.expires_at > NOW()
          )
        )
    ) AND (
      SELECT count(*) FROM push_messages m
      JOIN outbox_events o ON o.aggregate_type = ${JOB_AGGREGATE} AND o.aggregate_id = m.id
        AND o.event_kind = ${PUSH_NOTIFICATION_JOB} AND o.processed_at IS NULL
      WHERE m.user_id = ${userId}
    ) < ${MAX_WAITING_PUSHES}
    RETURNING id
  `
  if (queued.length > 0) await enqueueJob(tx, PUSH_NOTIFICATION_JOB, id, { inMs: 0 })
}

/** What the push notification job needs. */
export interface PushNotificationDeps {
  sql: postgres.Sql
  /** `null` while the worker has no push service: nothing is sent. */
  push: Pick<WebPushService, `send`> | null
  /** Told when a push reaches not every device; gets no endpoint and no text. */
  log: (line: string) => void
}

interface PushRow extends postgres.Row, SentenceRow {
  userId: number
  link: string
}

/** The longest title and body a push may carry (`PushNotificationMessage`). */
const TITLE_MAX = 120
const BODY_MAX = 500

/**
 * The push of a notification whose sentence is `sentence`, opening `url`. The sentence is the
 * title; one longer than a title may be is cut there with `…`, and the body carries it whole, up
 * to the body's own limit.
 */
export function pushMessage(sentence: string, url: string): PushNotificationMessage {
  if (sentence.length <= TITLE_MAX) return { title: sentence, body: null, url }
  return { title: `${sentence.slice(0, TITLE_MAX - 1)}…`, body: sentence.slice(0, BODY_MAX), url }
}

/**
 * Pushes the notification the row names to every live device of its person, as the inbox writes it
 * and in their language, opening its page. A person deleted or blocked by then, a
 * notification gone, or push off: nothing is sent. The row goes once the job is done. A device the
 * push service refuses, or does not accept within {@link PUSH_DEADLINE_MS}, is logged and not
 * retried, since a retry would push again to the devices that already got it.
 */
export function pushNotificationJob(deps: PushNotificationDeps): JobHandler {
  const { sql, push } = deps
  return async (event) => {
    const done = () => sql`DELETE FROM push_messages WHERE id = ${event.aggregateId}`
    if (!push) return void await done()
    const [row] = await sql<PushRow[]>`
      SELECT m.user_id AS "userId", n.kind, n.payload, n.link,
        p.value->>'language' AS language, p.value->>'locale' AS locale,
        p.first_locale AS "firstLocale"
      FROM push_messages m
      JOIN notifications n ON n.id = m.notification_id
      JOIN users u ON u.id = m.user_id AND u.deleted_at IS NULL AND u.blocked_at IS NULL
      LEFT JOIN user_preferences p ON p.user_id = m.user_id
      WHERE m.id = ${event.aggregateId}
    `
    if (!row) return void await done()
    const { text } = notificationSentence(row)
    const result = await push.send(row.userId, pushMessage(text, row.link), {
      signal: AbortSignal.timeout(PUSH_DEADLINE_MS),
    })
    if (!result.success) {
      deps.log(`warn: a web push notification reached not every device and is not retried`)
    }
    await done()
  }
}

/**
 * Removes the rows of pushes whose job was given up or cancelled, {@link OUTBOX_RETENTION_DAYS}
 * days on; a sent push's row is gone already. Answers how many went.
 */
export async function removeStalePushMessages(sql: postgres.Sql): Promise<number> {
  const removed = await sql`
    DELETE FROM push_messages
    WHERE created_at < now() - make_interval(days => ${OUTBOX_RETENTION_DAYS})
  `
  return removed.count
}
