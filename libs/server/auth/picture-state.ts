import type postgres from "postgres"
import { type } from "arktype"
import { announceJson, listenJson } from "@spy4x/server/db/notify"

/**
 * The Postgres channel the worker announces a person's picture on once it is ready or refused.
 * Sent inside the job's transaction, so it arrives only after that commits. The API
 * listens and sends the person's open pages the hint to read their profile again.
 */
export const PICTURE_STATE_CHANNEL = `user_picture`

/** Announces that `userId`'s picture changed state. Call it in the transaction of the change. */
export async function announcePictureState(
  sql: postgres.Sql | postgres.TransactionSql,
  userId: number,
): Promise<void> {
  await announceJson(sql, PICTURE_STATE_CHANNEL, { userId })
}

/** Reports picture changes and, after a gap, asks the caller to recover missed announcements. */
export async function listenForPictureStates(
  sql: postgres.Sql,
  onChange: (userId: number) => void,
  onReconnect: () => void,
): Promise<() => Promise<void>> {
  let subscribed = false
  return await listenJson(sql, PICTURE_STATE_CHANNEL, {
    schema: type({ userId: `number.integer & number.safe >= 1` }),
    onMessage: ({ userId }) => onChange(userId),
    onListen() {
      if (subscribed) onReconnect()
      subscribed = true
    },
  })
}
