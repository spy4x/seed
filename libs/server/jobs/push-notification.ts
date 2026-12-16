import type postgres from "postgres"
import type { PushNotificationMessage } from "@spy4x/platform/model"
import { notificationSentence, type SentenceRow } from "../notifications/sentence.ts"
import type { WebPushService } from "../push/web-push-service.ts"
import { enqueueJob, type JobHandler } from "./jobs.ts"

/**
 * The job that sends one notification as a web push to every device of its person. Its aggregate
 * id is the notification's id written as a UUID ({@link enqueuePushNotification}).
 */
export const PUSH_NOTIFICATION_JOB = `push.notification`

/**
 * A job's aggregate id is a UUID and a notification's id a number, so the number is written in
 * the last twelve hex digits of a version 8 UUID, the version for a custom layout: enough for
 * 2^48 notifications.
 */
const ABOUT_PREFIX = `00000000-0000-8000-8000-`

/** Queues notification `notificationId` as a web push, in the caller's transaction. */
export async function enqueuePushNotification(
  tx: postgres.Sql | postgres.TransactionSql,
  notificationId: string,
): Promise<void> {
  const aboutId = `${ABOUT_PREFIX}${BigInt(notificationId).toString(16).padStart(12, `0`)}`
  await enqueueJob(tx, PUSH_NOTIFICATION_JOB, aboutId, { inMs: 0 })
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
 * Pushes the notification to every live device of its person, as the inbox writes it and in their
 * saved language, opening its page. A person deleted or blocked by then, a notification gone, or
 * push off: nothing is sent and the job ends. A device the push service refuses is logged and not
 * retried, since a retry would push again to the devices that already got it.
 */
export function pushNotificationJob(deps: PushNotificationDeps): JobHandler {
  const { sql, push } = deps
  return async (event) => {
    if (!push) return
    const id = BigInt(`0x${event.aggregateId.slice(ABOUT_PREFIX.length)}`).toString()
    const [row] = await sql<PushRow[]>`
      SELECT n.user_id AS "userId", n.kind, n.payload, n.link,
        p.value->>'language' AS language, p.value->>'locale' AS locale
      FROM notifications n
      JOIN users u ON u.id = n.user_id AND u.deleted_at IS NULL AND u.blocked_at IS NULL
      LEFT JOIN user_preferences p ON p.user_id = n.user_id
      WHERE n.id = ${id}
    `
    if (!row) return
    const result = await push.send(row.userId, pushMessage(notificationSentence(row), row.link))
    if (!result.success) {
      deps.log(`warn: a web push notification reached not every device and is not retried`)
    }
  }
}
