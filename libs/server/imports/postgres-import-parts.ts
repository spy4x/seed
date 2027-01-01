import type postgres from "postgres"
import {
  GROUP_IMPORT_PART_BYTES,
  GroupError,
  type GroupImportResult,
  type GroupImportSummary,
  type GroupImportUpload,
} from "@domain/groups"
import { isUuid, uuidV7 } from "@spy4x/platform/universal/uuid"

/** Whether this process is reading a whole upload: one at a time keeps its memory bounded. */
let reading = false

function busy(): GroupError {
  return new GroupError("IMPORT_BUSY", "Another import is being read. Try again shortly")
}

export function notFound(): GroupError {
  return new GroupError("UPLOAD_NOT_FOUND", "Upload not found")
}

export async function oneRead<T>(run: () => Promise<T>): Promise<T> {
  if (reading) throw busy()
  reading = true
  try {
    return await run()
  } finally {
    reading = false
  }
}

/** A row another transaction holds is refused at once (`55P03`), as a busy import. */
async function orBusy<T>(query: PromiseLike<T>): Promise<T> {
  try {
    return await query
  } catch (error) {
    if ((error as { code?: string }).code === "55P03") throw busy()
    throw error
  }
}

export interface UploadRow {
  byteSize: string
  preview: GroupImportSummary | null
  result: GroupImportResult | null
}

/**
 * The owner and purpose are fixed before a reader can lock, replace or delete a file. An upload an
 * import has claimed (`import_id`) is no longer the person's to change: it goes with the import.
 */
export abstract class PostgresImportParts {
  constructor(protected readonly sql: postgres.Sql, private readonly purpose: "group" | "job") {}

  /** Preview and import both need a stable file until their result is committed. */
  protected async lockUpload(sql: postgres.TransactionSql, userId: number, uploadId: string) {
    if (!isUuid(uploadId)) throw notFound()
    const [upload] = await orBusy(sql<UploadRow[]>`
    SELECT byte_size, preview, result FROM group_import_uploads
    WHERE id = ${uploadId} AND user_id = ${userId} AND purpose = ${this.purpose}
      AND import_id IS NULL
    FOR UPDATE NOWAIT
  `)
    if (!upload) throw notFound()
    return upload
  }

  /** Starts an upload and drops the previous file for this purpose. */
  async start(userId: number, byteSize: number): Promise<GroupImportUpload> {
    if (!Number.isSafeInteger(byteSize) || byteSize <= 0) {
      throw new GroupError("INVALID_REQUEST", "The file size must be a positive integer")
    }
    const id = uuidV7()
    await this.sql.begin(async (sql: postgres.TransactionSql) => {
      await sql`SELECT pg_advisory_xact_lock(hashtext('group_import_uploads'), ${userId})`
      await orBusy(
        sql`SELECT id FROM group_import_uploads
            WHERE user_id = ${userId} AND purpose = ${this.purpose} AND import_id IS NULL
            FOR UPDATE NOWAIT`,
      )
      await sql`DELETE FROM group_import_uploads
                WHERE user_id = ${userId} AND purpose = ${this.purpose} AND import_id IS NULL`
      await sql`
        INSERT INTO group_import_uploads (id, user_id, byte_size, purpose)
        VALUES (${id}, ${userId}, ${byteSize}, ${this.purpose})
      `
    })
    return { id, partBytes: GROUP_IMPORT_PART_BYTES }
  }

  async putPart(userId: number, uploadId: string, part: number, bytes: Uint8Array): Promise<void> {
    if (!isUuid(uploadId)) throw notFound()
    await this.sql.begin(async (sql: postgres.TransactionSql) => {
      // Concurrent parts can update the timestamp, but preview, import and cleanup need FOR UPDATE.
      const [upload] = await orBusy(sql<UploadRow[]>`
        SELECT byte_size, preview, result FROM group_import_uploads
        WHERE id = ${uploadId} AND user_id = ${userId} AND purpose = ${this.purpose}
          AND import_id IS NULL
        FOR KEY SHARE NOWAIT
      `)
      if (!upload) throw notFound()
      if (upload.result) {
        throw new GroupError("IMPORT_UPLOAD_FINISHED", "This upload was already imported")
      }
      if (upload.preview) {
        throw new GroupError("INVALID_REQUEST", "A checked file cannot be changed")
      }
      const left = Number(upload.byteSize) - part * GROUP_IMPORT_PART_BYTES
      if (
        !Number.isSafeInteger(part) || part < 0 || left <= 0 ||
        bytes.length !== Math.min(left, GROUP_IMPORT_PART_BYTES)
      ) {
        throw new GroupError("INVALID_REQUEST", "The part's number or length is wrong")
      }
      await sql`
        INSERT INTO group_import_upload_parts (upload_id, part, data)
        VALUES (${uploadId}, ${part}, ${bytes})
        ON CONFLICT (upload_id, part) DO UPDATE SET data = EXCLUDED.data
      `
      await sql`
        UPDATE group_import_uploads SET updated_at = clock_timestamp()
        WHERE id = ${uploadId} AND user_id = ${userId} AND purpose = ${this.purpose}
      `
    })
  }

  async remove(userId: number, uploadId: string): Promise<void> {
    if (!isUuid(uploadId)) return
    await this.sql`
      DELETE FROM group_import_uploads
      WHERE id = ${uploadId} AND user_id = ${userId} AND purpose = ${this.purpose}
        AND import_id IS NULL
    `
  }

  /** The file's bytes from `offset`, one part per query. */
  protected bytes(
    sql: postgres.TransactionSql,
    userId: number,
    uploadId: string,
    byteSize: number,
    offset = 0,
  ): AsyncGenerator<Uint8Array> {
    return partsOf(sql, this.purpose, userId, uploadId, byteSize, offset)
  }

  /** Check the locked file before handing any bytes to the reader. */
  protected async requireComplete(
    sql: postgres.TransactionSql,
    uploadId: string,
    byteSize: number,
  ) {
    const [{ count }] = await sql<{ count: string }[]>`
      SELECT count(*) AS count FROM group_import_upload_parts WHERE upload_id = ${uploadId}
    `
    if (Number(count) !== Math.ceil(byteSize / GROUP_IMPORT_PART_BYTES)) {
      throw new GroupError("IMPORT_UPLOAD_INCOMPLETE", "Not every part of the file has arrived")
    }
  }
}

/** The files of import jobs: an import claims a whole upload, then reads it as often as it needs. */
export class PostgresJobUploads extends PostgresImportParts {
  constructor(sql: postgres.Sql) {
    super(sql, "job")
  }

  /**
   * Locks the person's upload for the transaction that gives it to an import, and answers its size.
   * Refuses one that is not theirs, that an import has already, or that misses a part.
   */
  async claim(sql: postgres.TransactionSql, userId: number, uploadId: string): Promise<number> {
    const byteSize = Number((await this.lockUpload(sql, userId, uploadId)).byteSize)
    await this.requireComplete(sql, uploadId, byteSize)
    return byteSize
  }
}

/** A job upload's bytes from the first one, one part in memory at a time. Each call replays them. */
export function jobParts(
  sql: postgres.TransactionSql,
  userId: number,
  uploadId: string,
  byteSize: number,
): AsyncGenerator<Uint8Array> {
  return partsOf(sql, "job", userId, uploadId, byteSize, 0)
}

async function* partsOf(
  sql: postgres.TransactionSql,
  purpose: "group" | "job",
  userId: number,
  uploadId: string,
  byteSize: number,
  offset: number,
): AsyncGenerator<Uint8Array> {
  const first = Math.floor(offset / GROUP_IMPORT_PART_BYTES)
  for (let part = first; part * GROUP_IMPORT_PART_BYTES < byteSize; part++) {
    const [row] = await sql<{ data: Uint8Array }[]>`
      SELECT parts.data FROM group_import_upload_parts AS parts
      JOIN group_import_uploads AS uploads ON uploads.id = parts.upload_id
      WHERE parts.upload_id = ${uploadId} AND parts.part = ${part}
        AND uploads.user_id = ${userId} AND uploads.purpose = ${purpose}
    `
    if (!row) throw notFound()
    yield part === first ? row.data.subarray(offset % GROUP_IMPORT_PART_BYTES) : row.data
  }
}
