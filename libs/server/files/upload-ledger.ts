import type postgres from "postgres"
import {
  ATTACHMENT_PENDING_MAX,
  ATTACHMENT_PENDING_MINUTES,
  type AttachmentUploadBudget,
} from "@domain/attachments"

/**
 * One signed upload in `file_uploads`, the ledger every feature's uploads share (docs/files.md), so
 * one person's waiting uploads and hourly budget count them all. An attachment's names its record
 * by kind and id (`note` and the note's id); a profile picture's has `null` for both.
 */
export interface LedgerUpload {
  id: string
  recordKind: string | null
  recordId: string | null
  userId: number
  stagingKey: string
  name: string
  contentType: string
  size: number
}

/** Why {@link reserveUpload} kept nothing: too many uploads wait, or the hour's budget is spent. */
export type UploadRefusal = `UPLOADS_PENDING` | `UPLOAD_BUDGET`

/**
 * Which feature's uploads a settle may take: a profile picture's, or an attachment's of one kind
 * whose record is a row of `recordTable` in `groupId`, so a command of one group never settles an
 * upload to another group's record.
 */
export type UploadPurpose = { recordKind: string; recordTable: string; groupId: string } | `picture`

/** The `WHERE` condition that keeps only the uploads of `purpose`. */
function ofPurpose(sql: postgres.Sql, purpose: UploadPurpose) {
  return purpose === `picture` ? sql`record_kind IS NULL` : sql`record_kind = ${purpose.recordKind}
    AND record_id IN (
      SELECT id FROM ${sql(purpose.recordTable)} WHERE group_id = ${purpose.groupId}
    )`
}

/**
 * How many uploads the person signed in the last {@link ATTACHMENT_PENDING_MINUTES} minutes and
 * neither confirmed nor cancelled.
 */
export async function countPendingUploads(
  sql: postgres.Sql | postgres.TransactionSql,
  userId: number,
): Promise<number> {
  const [{ count }] = await sql<{ count: number }[]>`
    SELECT count(*)::int AS count FROM file_uploads
    WHERE user_id = ${userId} AND settled_at IS NULL
      AND created_at > now() - make_interval(mins => ${ATTACHMENT_PENDING_MINUTES})
  `
  return count
}

/** The uploads the person signed in the last hour, settled or not, and their declared bytes. */
export async function uploadsInLastHour(
  sql: postgres.Sql | postgres.TransactionSql,
  userId: number,
): Promise<{ files: number; bytes: number }> {
  const [row] = await sql<{ files: number; bytes: string }[]>`
    SELECT count(*)::int AS files, coalesce(sum(size_bytes), 0)::text AS bytes
    FROM file_uploads
    WHERE user_id = ${userId} AND created_at > now() - interval '1 hour'
  `
  return { files: row.files, bytes: Number(row.bytes) }
}

/**
 * Whether a person's counts refuse a new upload of `size` bytes under `budget`: too many waiting
 * uploads ({@link ATTACHMENT_PENDING_MAX}) first, then the hourly file or byte cap, or `null`
 * when it fits.
 */
export function uploadLimitRefusal(
  counts: { pending: number; hourlyFiles: number; hourlyBytes: number },
  size: number,
  budget: AttachmentUploadBudget,
): UploadRefusal | null {
  if (counts.pending >= ATTACHMENT_PENDING_MAX) return `UPLOADS_PENDING`
  if (counts.hourlyFiles >= budget.files || counts.hourlyBytes + size > budget.bytes) {
    return `UPLOAD_BUDGET`
  }
  return null
}

/**
 * Keeps the person's new signed upload, or answers why not. It locks the person's row first and
 * counts after the lock, so signs sent at once wait for each other and each counts the ones before
 * it. Nothing is written when it refuses. A burst of signs once left this transaction open on a
 * busy pool (spy4x/seed#1003); postgres.js 4's `sql.begin` waits for a connection of its own.
 */
export async function reserveUpload(
  sql: postgres.Sql,
  upload: LedgerUpload,
  budget: AttachmentUploadBudget,
): Promise<UploadRefusal | null> {
  return await sql.begin(async (tx) => {
    await tx`SELECT 1 FROM users WHERE id = ${upload.userId} FOR NO KEY UPDATE`
    const pending = await countPendingUploads(tx, upload.userId)
    const signed = await uploadsInLastHour(tx, upload.userId)
    const refusal = uploadLimitRefusal(
      { pending, hourlyFiles: signed.files, hourlyBytes: signed.bytes },
      upload.size,
      budget,
    )
    if (refusal) return refusal
    await tx`
      INSERT INTO file_uploads (
        id, record_kind, record_id, user_id, staging_key, name, content_type, size_bytes
      ) VALUES (
        ${upload.id}, ${upload.recordKind}, ${upload.recordId}, ${upload.userId}, ${upload.stagingKey}, ${upload.name},
        ${upload.contentType}, ${upload.size}
      )
    `
    return null
  })
}

/**
 * Settles the person's waiting upload of `purpose` and answers it, so a second confirm or cancel
 * finds nothing. The row stays for the hourly budget. `null` when it is not there, is settled
 * already, is another person's or is another feature's: another kind's, another group's, or a
 * picture's for an attachment and the other way round.
 */
export async function settleUpload(
  sql: postgres.Sql,
  id: string,
  userId: number,
  purpose: UploadPurpose,
): Promise<LedgerUpload | null> {
  const [row] = await sql<LedgerUpload[]>`
    UPDATE file_uploads SET settled_at = now()
    WHERE id = ${id} AND user_id = ${userId} AND settled_at IS NULL
      AND ${ofPurpose(sql, purpose)}
    RETURNING id, record_kind, record_id, user_id, staging_key, name, content_type, size_bytes AS size
  `
  return row ?? null
}

/**
 * Marks the person's upload of `purpose` as cancelled and settled, whether it still waits or a
 * confirm has already claimed it to check its bytes. A confirm that has not written its attachment
 * yet sees `cancelled_at` and stops before writing the file or its activity row.
 */
export async function cancelUpload(
  sql: postgres.Sql,
  id: string,
  userId: number,
  purpose: UploadPurpose,
): Promise<void> {
  await sql`
    UPDATE file_uploads
    SET settled_at = coalesce(settled_at, now()),
        cancelled_at = coalesce(cancelled_at, now())
    WHERE id = ${id} AND user_id = ${userId} AND ${ofPurpose(sql, purpose)}
  `
}

/**
 * Releases a claimed upload so a retry can settle it again after a transient store error. Never
 * un-settles a cancelled upload, another person's upload, or another feature's.
 */
export async function unclaimUpload(
  sql: postgres.Sql,
  id: string,
  userId: number,
  purpose: UploadPurpose,
): Promise<void> {
  await sql`
    UPDATE file_uploads
    SET settled_at = NULL
    WHERE id = ${id} AND user_id = ${userId} AND settled_at IS NOT NULL AND cancelled_at IS NULL
      AND ${ofPurpose(sql, purpose)}
  `
}

/**
 * How many HTTP `PUT` attempts one signed upload accepts before forwardAuth refuses further
 * writes, leaving room for a dropped upload to be retried.
 */
export const MAX_UPLOAD_PUT_ATTEMPTS = 3

/**
 * Claims one HTTP `PUT` attempt for the open upload at `stagingKey`. One atomic update checks
 * that the upload is neither settled nor cancelled and still below
 * {@link MAX_UPLOAD_PUT_ATTEMPTS}, so concurrent requests cannot exceed the cap.
 */
export async function claimUploadAttempt(
  sql: postgres.Sql | postgres.TransactionSql,
  stagingKey: string,
): Promise<boolean> {
  const [row] = await sql`
    UPDATE file_uploads SET put_attempts = put_attempts + 1
    WHERE staging_key = ${stagingKey} AND settled_at IS NULL AND cancelled_at IS NULL
      AND put_attempts < ${MAX_UPLOAD_PUT_ATTEMPTS}
    RETURNING 1
  `
  return row !== undefined
}

/**
 * Queues `objectKey` in `file_deletions` for the worker to remove later, when an immediate delete
 * could not reach the store. Safe to call more than once for the same key.
 */
export async function queueFileDeletion(sql: postgres.Sql, objectKey: string): Promise<void> {
  await sql`
    INSERT INTO file_deletions (object_key) VALUES (${objectKey}) ON CONFLICT DO NOTHING
  `
}
