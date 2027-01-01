import type postgres from "postgres"
import { NOTE_RESTORE_DAYS } from "@domain/notes"

/** What one purge run did. */
export interface PurgeNotesResult {
  /** Notes removed for good. */
  removed: number
}

/**
 * Removes for good every note that was deleted more than {@link NOTE_RESTORE_DAYS} days before
 * `now`. Its audit rows stay: they hold no note body. A note deleted exactly on the boundary stays
 * until the next run.
 *
 * Use the same database clock that sets deleted_at unless a test supplies `now`.
 */
export async function purgeDeletedNotes(
  sql: postgres.Sql,
  now?: Date,
): Promise<PurgeNotesResult> {
  const removed = await sql`
    DELETE FROM notes
    WHERE deleted_at < COALESCE(${now ?? null}::timestamptz, CURRENT_TIMESTAMP)
      - make_interval(days => ${NOTE_RESTORE_DAYS})
    RETURNING id
  `
  return { removed: removed.length }
}
