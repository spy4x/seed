import type postgres from "postgres"
import { createPostgresSessionStore } from "@spy4x/server/auth/postgres"
import { ONE_DAY_IN_MILLISECONDS } from "@spy4x/platform/universal/time-constants"

/** How long signed-out and expired sessions stay after their last use before cleanup removes them. */
export const ENDED_SESSION_RETENTION_DAYS = 90

/**
 * Deletes signed-out and expired sessions not used for {@link ENDED_SESSION_RETENTION_DAYS} days
 * and marks deleted any live push subscriptions left without a session row, in one transaction.
 * Returns how many sessions were deleted.
 */
export async function removeEndedSessions(
  sql: postgres.Sql,
  now: Date = new Date(),
): Promise<number> {
  const cutoff = new Date(now.getTime() - ENDED_SESSION_RETENTION_DAYS * ONE_DAY_IN_MILLISECONDS)
  return await sql.begin(async (tx) => {
    const removed = await createPostgresSessionStore(tx).deleteEnded(cutoff)
    await tx`
      UPDATE user_push_tokens
      SET deleted_at = NOW(), updated_at = NOW()
      WHERE deleted_at IS NULL
        AND session_id IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM auth_sessions WHERE auth_sessions.id = user_push_tokens.session_id
        )
    `
    return removed
  })
}
