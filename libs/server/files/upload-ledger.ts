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

/** Which feature's uploads a settle may take: an attachment's of one kind, or a profile picture's. */
export type UploadPurpose = { recordKind: string } | `picture`

/**
 * How many uploads the person signed in the last {@link ATTACHMENT_PENDING_MINUTES} minutes and
 * neither confirmed nor cancelled.
 */
export async function countPendingUploads(sql: postgres.Sql, userId: number): Promise<number> {
  const [{ count }] = await sql<{ count: number }[]>`
    SELECT count(*)::int AS count FROM file_uploads
    WHERE user_id = ${userId} AND settled_at IS NULL
      AND created_at > now() - make_interval(mins => ${ATTACHMENT_PENDING_MINUTES})
  `
  return count
}

/** The uploads the person signed in the last hour, settled or not, and their declared bytes. */
export async function uploadsInLastHour(
  sql: postgres.Sql,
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
 * it. Nothing is written when it refuses.
 */
export async function reserveUpload(
  sql: postgres.Sql,
  upload: LedgerUpload,
  budget: AttachmentUploadBudget,
): Promise<UploadRefusal | null> {
  return await onOwnConnection(sql, async (tx) => {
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
 * Runs `body` in a transaction on a connection reserved for it. postgres.js 3's `sql.begin` sends
 * its `BEGIN` behind other queries on a busy connection, and when that connection's pipeline is
 * full it never reserves it: the `BEGIN` is refused with `UNSAFE_TRANSACTION`, and the connection
 * goes back to the pool inside the open transaction. A burst of signs fills the pipeline
 * (spy4x/seed#1003). `sql.reserve` waits for an idle connection instead. postgres.js 4 fixes it.
 */
async function onOwnConnection<T>(
  sql: postgres.Sql,
  body: (tx: postgres.Sql) => Promise<T>,
): Promise<T> {
  const reserved = await sql.reserve()
  try {
    await reserved`BEGIN`
    try {
      const result = await body(reserved)
      await reserved`COMMIT`
      return result
    } catch (error) {
      await reserved`ROLLBACK`
      throw error
    }
  } finally {
    reserved.release()
  }
}

/**
 * Settles the person's waiting upload of `purpose` and answers it, so a second confirm or cancel
 * finds nothing. The row stays for the hourly budget. `null` when it is not there, is settled
 * already, is another person's or is another feature's: another kind's, or a picture's for an
 * attachment and the other way round.
 */
export async function settleUpload(
  sql: postgres.Sql,
  id: string,
  userId: number,
  purpose: UploadPurpose,
): Promise<LedgerUpload | null> {
  const ofPurpose = purpose === `picture`
    ? sql`record_kind IS NULL`
    : sql`record_kind = ${purpose.recordKind}`
  const [row] = await sql<LedgerUpload[]>`
    UPDATE file_uploads SET settled_at = now()
    WHERE id = ${id} AND user_id = ${userId} AND settled_at IS NULL AND ${ofPurpose}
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
  const ofPurpose = purpose === `picture`
    ? sql`record_kind IS NULL`
    : sql`record_kind = ${purpose.recordKind}`
  await sql`
    UPDATE file_uploads
    SET settled_at = coalesce(settled_at, now()),
        cancelled_at = coalesce(cancelled_at, now())
    WHERE id = ${id} AND user_id = ${userId} AND ${ofPurpose}
  `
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
