/**
 * The review of a person's other ways in after a password reset: the time of the reset on their
 * `users` row, the passkeys and linked providers added up to it, and the Telegram chat, which acts
 * as the person too. The reset ends an older chat, so the one listed was linked while the review
 * waited, perhaps from one of those ways in.
 *
 * A review waits while {@link listReviewedKeys} lists something. The time alone means nothing.
 *
 * @module
 */

import type postgres from "postgres"
import { OAUTH_PROVIDERS, TELEGRAM_METHOD } from "@domain/identity"
import { PASSKEY_METHOD, type PasskeySummary } from "./passkeys.ts"

/** The methods a review asks about; a provider this server has turned off is one of them. */
const REVIEWED_METHODS = [PASSKEY_METHOD, ...OAUTH_PROVIDERS.map((id) => `oauth:${id}`)]

/** One way in the review asks about, with the time of the reset. */
export interface ReviewedKey {
  resetAt: Date
  id: number
  /** One of {@link REVIEWED_METHODS}, or {@link TELEGRAM_METHOD}. */
  method: string
  email: string | null
  createdAt: Date
  /** `null` for anything but a passkey. */
  passkeyName: PasskeySummary["name"] | null
  lastUsedAt: PasskeySummary["lastUsedAt"]
}

/** Marks the password of `userId` as reset now, which asks for a review. Again moves the time. */
export async function startSignInReview(sql: postgres.Sql, userId: number): Promise<void> {
  await sql`UPDATE users SET sign_in_review_since = clock_timestamp() WHERE id = ${userId}`
}

/** Ends the review of `userId`. */
export async function endSignInReview(sql: postgres.Sql, userId: number): Promise<void> {
  await sql`UPDATE users SET sign_in_review_since = NULL WHERE id = ${userId}`
}

/**
 * Forgets the reset of `userId` once nothing it asked about is left, so the chat about to be linked
 * starts no review. Inside the link's transaction, before the chat's key is written.
 */
export async function dropEndedSignInReview(sql: postgres.Sql, userId: number): Promise<void> {
  if ((await listReviewedKeys(sql, userId)).length === 0) await endSignInReview(sql, userId)
}

/**
 * The passkeys and linked providers of `userId` added up to the reset and the linked Telegram chat,
 * newest first; none when no review waits. The keys of mailed codes are left out: a code goes to whoever holds the account's
 * proven address, which is what the reset itself asked for.
 */
export async function listReviewedKeys(sql: postgres.Sql, userId: number): Promise<ReviewedKey[]> {
  return await sql<ReviewedKey[]>`
    SELECT users.sign_in_review_since AS reset_at, keys.id, keys.method, keys.email, keys.created_at,
      passkeys.name AS passkey_name, passkeys.last_used_at
    FROM users
    JOIN auth_keys AS keys ON keys.user_id = users.id
      AND users.sign_in_review_since IS NOT NULL
      AND (keys.method = ${TELEGRAM_METHOD}
        OR keys.created_at <= users.sign_in_review_since
          AND keys.method IN ${sql(REVIEWED_METHODS)})
    LEFT JOIN auth_passkeys AS passkeys ON passkeys.key_id = keys.id
    WHERE users.id = ${userId}
    ORDER BY keys.created_at DESC, keys.id DESC
  `
}
