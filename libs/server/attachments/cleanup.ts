import type postgres from "postgres"
import { ATTACHMENT_UPLOAD_HOURS, attachmentObjectKey } from "@domain/attachments"
import { pictureObjectKey } from "@domain/identity"
import { type ServerFiles, STAGING_PREFIX } from "@server/files/files.ts"
import { NOTES_ON } from "../notes/setup.ts"
import type { AttachmentKind } from "./kind.ts"
import { attachmentKinds } from "./registry.ts"

/** What one clean-up run did. */
export interface AttachmentCleanupResult {
  /** Uploads forgotten, confirmed or not. */
  uploads: number
  /** Staging objects deleted from the store. */
  staging: number
  /** Queued objects deleted from the store: removed files' and those no row uses. */
  deleted: number
}

/** How many queued deletions one batch takes. */
const DELETION_BATCH = 500

/** Up to `limit` queued deletions, oldest first. */
async function queuedDeletions(sql: postgres.Sql, limit: number): Promise<string[]> {
  const rows = await sql<{ objectKey: string }[]>`
    SELECT object_key FROM file_deletions
    WHERE NOT EXISTS (SELECT 1 FROM image_variants v WHERE v.object_key = file_deletions.object_key)
    ORDER BY queued_at, object_key LIMIT ${limit}
  `
  return rows.map((row) => row.objectKey)
}

/**
 * Forgets the uploads last signed or settled more than {@link ATTACHMENT_UPLOAD_HOURS} hours
 * before `now`, so a confirm still running is left alone, and those of deleted accounts, and
 * returns how many. A settled one may have left its file at the final key with no row (the server
 * stopped between the two, or the save's answer was lost), so in the same transaction the key of
 * each one no row uses is queued for deletion. An upload of a kind not in `kinds` is only
 * forgotten: nothing here says whether a row uses it.
 */
async function removeStaleUploads(
  sql: postgres.Sql,
  now: Date,
  kinds: readonly AttachmentKind[],
): Promise<number> {
  return await sql.begin(async (tx) => {
    const rows = await tx<{ id: string; recordKind: string | null; settledAt: Date | null }[]>`
      DELETE FROM file_uploads
      WHERE greatest(created_at, settled_at)
          < ${now}::timestamptz - make_interval(hours => ${ATTACHMENT_UPLOAD_HOURS})
        OR user_id IS NULL
      RETURNING id, record_kind AS "recordKind", settled_at AS "settledAt"
    `
    const settled = (kind: string | null) =>
      rows.filter((row) => row.settledAt !== null && row.recordKind === kind).map((row) => row.id)
    for (const { name, table } of kinds) {
      const ids = settled(name)
      await tx`
        INSERT INTO file_deletions (object_key)
        SELECT u.key FROM unnest(${ids}::uuid[], ${ids.map(attachmentObjectKey)}::text[])
          AS u(id, key)
        WHERE NOT EXISTS (
          SELECT 1 FROM ${tx(table)} a WHERE a.id = u.id OR a.object_key = u.key
        )
        ON CONFLICT DO NOTHING
      `
    }
    const pictures = settled(null)
    await tx`
      INSERT INTO file_deletions (object_key)
      SELECT u.key FROM unnest(${pictures}::uuid[], ${pictures.map(pictureObjectKey)}::text[])
        AS u(id, key)
      WHERE NOT EXISTS (SELECT 1 FROM users WHERE picture_id = u.id)
      ON CONFLICT DO NOTHING
    `
    return rows.length
  })
}

/**
 * The nightly clean-up of uploaded files, of every attachment kind and the profile pictures. It
 * forgets uploads last signed or settled over {@link ATTACHMENT_UPLOAD_HOURS} hours before `now`,
 * and those of deleted accounts, queueing the file of a confirmed one that no row uses. It deletes
 * staging objects older than that, and deletes the queued objects (`file_deletions`, which the
 * database also fills whenever a file's row goes, a record's or group's purge and an account's
 * deletion included). Running it twice deletes nothing more.
 *
 * `now` is a parameter so a test sets the clock. The worker passes the current time. `kinds` is
 * every kind that may own a file, whether the product serves it or not. Passing `files = null`
 * (storage off) still forgets stale and deleted-account uploads and queues orphaned settled keys
 * in Postgres, while skipping object-store deletions and returning `staging: 0, deleted: 0`.
 */
export async function cleanUpAttachments(
  sql: postgres.Sql,
  files: Pick<ServerFiles, "delete" | "deleteOlderThan"> | null,
  now: Date = new Date(),
  kinds: readonly AttachmentKind[] = attachmentKinds(NOTES_ON),
): Promise<AttachmentCleanupResult> {
  const uploads = await removeStaleUploads(sql, now, kinds)
  if (!files) return { uploads, staging: 0, deleted: 0 }
  const staging = await files.deleteOlderThan(
    STAGING_PREFIX,
    new Date(now.getTime() - ATTACHMENT_UPLOAD_HOURS * 60 * 60_000),
  )
  let deleted = 0
  while (true) {
    const keys = await queuedDeletions(sql, DELETION_BATCH)
    if (keys.length === 0) break
    for (const key of keys) {
      await files.delete(key)
      await sql`DELETE FROM file_deletions WHERE object_key = ${key}`
      deleted++
    }
  }
  return { uploads, staging, deleted }
}
