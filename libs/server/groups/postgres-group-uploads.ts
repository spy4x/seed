import type postgres from "postgres"
import { assertRoomFor, type LimitKey } from "@domain/billing"
import {
  GROUP_FILE_EVENTS,
  GroupError,
  type GroupFilePart,
  type GroupImportResult,
  type GroupImportSummary,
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
import {
  notFound,
  oneRead,
  PostgresImportParts,
  type UploadRow,
} from "../imports/postgres-import-parts.ts"

/**
 * Group previews and restores lock the owner's group upload. The result commits with the
 * imported group so a retry returns the same group.
 */
export class PostgresGroupUploads extends PostgresImportParts implements GroupUploadPorter {
  constructor(
    sql: postgres.Sql,
    private readonly aggregates: readonly PortableAggregate[],
    private readonly ignored: readonly PortableAggregate[] = [],
  ) {
    super(sql, "group")
  }

  async check(
    userId: number,
    uploadId: string,
    allowances: MoveAllAllowances,
  ): Promise<GroupImportSummary> {
    return await this.sql.begin(async (sql: postgres.TransactionSql) => {
      const upload = await this.lockUpload(sql, userId, uploadId)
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
        WHERE id = ${uploadId} AND user_id = ${userId} AND purpose = 'group'
      `
      return preview
    }) as GroupImportSummary
  }

  async finished(userId: number, uploadId: string): Promise<GroupImportResult | null> {
    if (!isUuid(uploadId)) throw notFound()
    const [upload] = await this.sql<Pick<UploadRow, "result">[]>`
      SELECT result FROM group_import_uploads
      WHERE id = ${uploadId} AND user_id = ${userId} AND purpose = 'group'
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
        const upload = await this.lockUpload(sql, userId, uploadId)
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
          WHERE id = ${uploadId} AND user_id = ${userId} AND purpose = 'group'
        `
        return result
      }) as GroupImportResult
    )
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
    await this.requireComplete(sql, uploadId, byteSize)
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
