import type postgres from "postgres"
import { assertRoomFor, type LimitKey } from "@domain/billing"
import {
  GROUP_FILE_EVENTS,
  GROUP_IMPORT_PART_BYTES,
  GroupError,
  type GroupFilePart,
  type GroupImportResult,
  type GroupImportSummary,
  type GroupImportUpload,
  GroupRole,
  type GroupUploadPorter,
  type MoveAllAllowances,
  parseGroupName,
} from "@domain/groups"
import { isUuid, uuidV7 } from "@spy4x/platform/universal/uuid"
import { writeAuditEvent } from "./audit.ts"
import { PostgresGroupRepository } from "./postgres-group-repository.ts"
import { type PortableAggregate, type PortableContext } from "./portable.ts"
import {
  type CheckedGroupStream,
  checkGroupStream,
  readGroupBatches,
  writtenInBatches,
} from "./portable-stream.ts"

/** Whether this process is reading a whole upload: one at a time keeps its memory bounded. */
let reading = false

function busy(): GroupError {
  return new GroupError("IMPORT_BUSY", "Another import is being read. Try again shortly")
}

function notFound(): GroupError {
  return new GroupError("UPLOAD_NOT_FOUND", "Upload not found")
}

async function oneRead<T>(run: () => Promise<T>): Promise<T> {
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

interface UploadRow {
  byteSize: string
  preview: GroupImportSummary | null
  result: GroupImportResult | null
}

/** Preview and import both need a stable file until their result is committed. */
async function lockUpload(sql: postgres.TransactionSql, userId: number, uploadId: string) {
  const [upload] = await orBusy(sql<UploadRow[]>`
    SELECT byte_size, preview, result FROM group_import_uploads
    WHERE id = ${uploadId} AND user_id = ${userId} FOR UPDATE NOWAIT
  `)
  if (!upload) throw notFound()
  return upload
}

/**
 * The files of large imports, kept in Postgres in parts, and the import of one. Every query names
 * the owner, so another person's upload is one that does not exist. The upload's row is what makes
 * a retried import safe: it is locked while the group is written and then holds the result.
 */
export class PostgresGroupUploads implements GroupUploadPorter {
  constructor(
    private readonly sql: postgres.Sql,
    private readonly aggregates: readonly PortableAggregate[],
    private readonly ignored: readonly PortableAggregate[] = [],
  ) {}

  /** Starts an upload and drops the person's earlier ones: one person stages one file. */
  async start(userId: number, byteSize: number): Promise<GroupImportUpload> {
    const id = uuidV7()
    await this.sql.begin(async (sql: postgres.TransactionSql) => {
      await sql`SELECT pg_advisory_xact_lock(hashtext('group_import_uploads'), ${userId})`
      await orBusy(
        sql`SELECT id FROM group_import_uploads WHERE user_id = ${userId} FOR UPDATE NOWAIT`,
      )
      await sql`DELETE FROM group_import_uploads WHERE user_id = ${userId}`
      await sql`
        INSERT INTO group_import_uploads (id, user_id, byte_size)
        VALUES (${id}, ${userId}, ${byteSize})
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
        WHERE id = ${uploadId} AND user_id = ${userId} FOR KEY SHARE NOWAIT
      `)
      if (!upload) throw notFound()
      if (upload.result) {
        throw new GroupError("IMPORT_UPLOAD_FINISHED", "This upload was already imported")
      }
      if (upload.preview) {
        throw new GroupError("INVALID_REQUEST", "A checked file cannot be changed")
      }
      const left = Number(upload.byteSize) - part * GROUP_IMPORT_PART_BYTES
      if (left <= 0 || bytes.length !== Math.min(left, GROUP_IMPORT_PART_BYTES)) {
        throw new GroupError("INVALID_REQUEST", "The part's number or length is wrong")
      }
      await sql`
        INSERT INTO group_import_upload_parts (upload_id, part, data)
        VALUES (${uploadId}, ${part}, ${bytes})
        ON CONFLICT (upload_id, part) DO UPDATE SET data = EXCLUDED.data
      `
      await sql`
        UPDATE group_import_uploads SET updated_at = clock_timestamp()
        WHERE id = ${uploadId} AND user_id = ${userId}
      `
    })
  }

  async check(
    userId: number,
    uploadId: string,
    allowances: MoveAllAllowances,
  ): Promise<GroupImportSummary> {
    if (!isUuid(uploadId)) throw notFound()
    return await this.sql.begin(async (sql: postgres.TransactionSql) => {
      const upload = await lockUpload(sql, userId, uploadId)
      if (upload.result) {
        throw new GroupError("IMPORT_UPLOAD_FINISHED", "This upload was already imported")
      }
      const preview = upload.preview ?? await oneRead(async () => {
        const file = await this.read(sql, userId, uploadId, upload, allowances)
        return { name: file.settings.name, parts: this.parts(file), skipped: file.skipped }
      })
      await sql`
        UPDATE group_import_uploads
        SET preview = ${sql.json(preview as never)}, updated_at = clock_timestamp()
        WHERE id = ${uploadId} AND user_id = ${userId}
      `
      return preview
    }) as GroupImportSummary
  }

  async finished(userId: number, uploadId: string): Promise<GroupImportResult | null> {
    if (!isUuid(uploadId)) throw notFound()
    const [upload] = await this.sql<Pick<UploadRow, "result">[]>`
      SELECT result FROM group_import_uploads WHERE id = ${uploadId} AND user_id = ${userId}
    `
    if (!upload) throw notFound()
    return upload.result
  }

  async importUpload(
    input: { uploadId: string; name: string | null; requestId?: string },
    userId: number,
    allowances: MoveAllAllowances,
  ): Promise<GroupImportResult> {
    const { uploadId } = input
    if (!isUuid(uploadId)) throw notFound()
    const given = input.name === null ? null : parseGroupName(input.name)
    return await oneRead(async () =>
      await this.sql.begin(async (sql: postgres.TransactionSql) => {
        const upload = await lockUpload(sql, userId, uploadId)
        if (upload.result) return upload.result

        const file = await this.read(sql, userId, uploadId, upload, allowances)
        const parts = this.parts(file)
        const { group, changeSequence } = await new PostgresGroupRepository(sql)
          .createImported(
            { ...file.settings, id: uuidV7(), name: given ?? file.settings.name },
            userId,
          )
        await this.write(sql, userId, uploadId, Number(upload.byteSize), file, {
          groupId: group.id,
          actorId: userId,
          changeSequence,
        })
        await writeAuditEvent(sql, {
          eventKind: GROUP_FILE_EVENTS.imported,
          actorId: userId,
          groupId: group.id,
          requestId: input.requestId,
          details: {
            ...Object.fromEntries(parts.map((part) => [part.kind, part.count])),
            count: parts.reduce((sum, part) => sum + part.count, 0),
          },
        })
        const result: GroupImportResult = { group, parts, skipped: file.skipped }
        await sql`DELETE FROM group_import_upload_parts WHERE upload_id = ${uploadId}`
        await sql`
          UPDATE group_import_uploads
          SET result = ${sql.json(result as never)}, updated_at = clock_timestamp()
          WHERE id = ${uploadId} AND user_id = ${userId}
        `
        return result
      }) as GroupImportResult
    )
  }

  async remove(userId: number, uploadId: string): Promise<void> {
    if (!isUuid(uploadId)) return
    await this.sql`
      DELETE FROM group_import_uploads WHERE id = ${uploadId} AND user_id = ${userId}
    `
  }

  /** The file's bytes from `offset`, one part per query. */
  private async *bytes(
    sql: postgres.TransactionSql,
    userId: number,
    uploadId: string,
    byteSize: number,
    offset = 0,
  ): AsyncGenerator<Uint8Array> {
    const first = Math.floor(offset / GROUP_IMPORT_PART_BYTES)
    for (let part = first; part * GROUP_IMPORT_PART_BYTES < byteSize; part++) {
      const [row] = await sql<{ data: Uint8Array }[]>`
        SELECT parts.data FROM group_import_upload_parts AS parts
        JOIN group_import_uploads AS uploads ON uploads.id = parts.upload_id
        WHERE parts.upload_id = ${uploadId} AND parts.part = ${part}
          AND uploads.user_id = ${userId}
      `
      if (!row) throw notFound()
      yield part === first ? row.data.subarray(offset % GROUP_IMPORT_PART_BYTES) : row.data
    }
  }

  /** The upload, checked whole and counted against a new group's plan. */
  private async read(
    sql: postgres.TransactionSql,
    userId: number,
    uploadId: string,
    upload: UploadRow,
    allowances: MoveAllAllowances,
  ): Promise<CheckedGroupStream> {
    const byteSize = Number(upload.byteSize)
    const [{ count }] = await sql<{ count: string }[]>`
      SELECT count(*) AS count FROM group_import_upload_parts WHERE upload_id = ${uploadId}
    `
    if (Number(count) < Math.ceil(byteSize / GROUP_IMPORT_PART_BYTES)) {
      throw new GroupError("IMPORT_UPLOAD_INCOMPLETE", "Not every part of the file has arrived")
    }
    const file = await checkGroupStream(
      this.bytes(sql, userId, uploadId, byteSize),
      this.aggregates,
      this.ignored,
    )
    const counts = new Map<LimitKey, number>()
    for (const { kind, limit } of this.aggregates) {
      if (limit) counts.set(limit, (counts.get(limit) ?? 0) + (file.lists.get(kind)?.count ?? 0))
    }
    for (const [limit, total] of counts) {
      const max = allowances[limit] ?? null
      if (total > 0) assertRoomFor(limit, max, total - 1, GroupRole.OWNER)
    }
    return file
  }

  /** As `groupFileParts`, from the counts: display order is the registry's reversed. */
  private parts(file: CheckedGroupStream): GroupFilePart[] {
    return [...this.aggregates].reverse().map(({ kind, one, other }) => ({
      kind,
      count: file.lists.get(kind)?.count ?? 0,
      one,
      other,
    }))
  }

  /** Writes each aggregate in the registry's order, reading its list again from where it starts. */
  private async write(
    sql: postgres.TransactionSql,
    userId: number,
    uploadId: string,
    byteSize: number,
    file: CheckedGroupStream,
    target: Omit<PortableContext, "newIdOf">,
  ): Promise<void> {
    const newIds = new Map<string, Map<string, string>>()
    const context: PortableContext = {
      ...target,
      newIdOf: (kind, fileId) => newIds.get(kind)?.get(fileId),
    }
    for (const [position, aggregate] of this.aggregates.entries()) {
      // Only a later aggregate can ask for these ids, so the last one's are not kept.
      const ids = position < this.aggregates.length - 1 ? new Map<string, string>() : null
      const list = file.lists.get(aggregate.kind)
      const batches = list
        ? readGroupBatches(
          this.bytes(sql, userId, uploadId, byteSize, list.offset),
          writtenInBatches(aggregate),
        )
        // An aggregate the file leaves out is still written once, as the small import does.
        : [[]]
      for await (const batch of batches) {
        const entries = batch.map((entry) => aggregate.parse(entry))
        for (const [from, to] of await aggregate.write(sql, entries, context)) ids?.set(from, to)
      }
      if (ids) newIds.set(aggregate.kind, ids)
    }
  }
}
