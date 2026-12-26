import type postgres from "postgres"
import { assertRoomFor, type LimitKey } from "@domain/billing"
import {
  GROUP_FILE_EVENTS,
  GroupError,
  groupExportFileName,
  type GroupExportOptions,
  type GroupExportResult,
  type GroupExportSettings,
  type GroupFilePorter,
  type GroupImportInput,
  type GroupImportResult,
  type GroupImportSummary,
  GroupRole,
  type MoveAllAllowances,
  parseGroupName,
} from "@domain/groups"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { translatorFor } from "../mail/mail.ts"
import { readMailReader } from "../mail/reader.ts"
import { writeAuditEvent } from "./audit.ts"
import { PostgresGroupRepository } from "./postgres-group-repository.ts"
import {
  groupFileParts,
  type ParsedGroupFile,
  parseGroupFile,
  type PortableAggregate,
  writeGroupFile,
  writeGroupSpreadsheets,
} from "./portable.ts"

/**
 * A group's export file and the import of one, over the registered aggregates
 * (`PORTABLE_AGGREGATES` in `apps/api/services/db-base.ts`). The handlers check who may do what
 * first; this checks the file, counts it against a new group's plan and writes the import in one
 * transaction. A part of a file whose aggregate is in `ignored` (one switched off, such as the
 * notes with `NOTES=false`) is neither checked nor written; the check and the import list its
 * count under `skipped`.
 */
export class PostgresGroupPorter implements GroupFilePorter {
  constructor(
    private readonly sql: postgres.Sql,
    private readonly aggregates: readonly PortableAggregate[],
    private readonly ignored: readonly PortableAggregate[] = [],
    private readonly now: () => Date = () => new Date(),
  ) {}

  async exportGroup(
    groupId: string,
    actorId: number,
    requestId?: string,
    { format = "json", language }: GroupExportOptions = {},
  ): Promise<GroupExportResult> {
    const [settings] = await this.sql<GroupExportSettings[]>`
      SELECT name, description, color, emoji, time_zone FROM groups
      WHERE id = ${groupId} AND deleted_at IS NULL
    `
    if (!settings) throw new GroupError("GROUP_NOT_FOUND", "Group not found")
    const now = this.now()
    await writeAuditEvent(this.sql, {
      eventKind: GROUP_FILE_EVENTS.exported,
      actorId,
      groupId,
      requestId,
      details: { format },
    })
    const { name, description, color, emoji, timeZone } = settings
    const fileName = groupExportFileName(name, now, format)
    if (format === "csv") {
      // The headings follow the person's language as their mails do: the saved one, else the page's.
      const reader = await readMailReader(this.sql, actorId, language)
      return {
        fileName,
        contentType: "application/zip",
        chunks: writeGroupSpreadsheets(
          this.sql,
          groupId,
          this.aggregates,
          translatorFor(reader.language),
          now,
        ),
      }
    }
    return {
      fileName,
      contentType: "application/json; charset=utf-8",
      chunks: writeGroupFile(
        this.sql,
        groupId,
        { name, description, color, emoji, timeZone },
        this.aggregates,
        now,
      ),
    }
  }

  check(file: unknown, allowances: MoveAllAllowances): GroupImportSummary {
    const parsed = this.parse(file, allowances)
    return {
      name: parsed.settings.name,
      parts: groupFileParts(parsed, this.aggregates),
      skipped: parsed.skipped,
    }
  }

  async importGroup(
    input: GroupImportInput,
    actorId: number,
    allowances: MoveAllAllowances,
  ): Promise<GroupImportResult> {
    const file = this.parse(input.file, allowances)
    const name = input.name === null ? file.settings.name : parseGroupName(input.name)
    const parts = groupFileParts(file, this.aggregates)
    return await this.sql.begin(async (transaction: postgres.TransactionSql) => {
      const { group, changeSequence } = await new PostgresGroupRepository(transaction)
        .createImported({ ...file.settings, id: uuidV7(), name }, actorId)
      const newIds = new Map<string, ReadonlyMap<string, string>>()
      for (const aggregate of this.aggregates) {
        newIds.set(
          aggregate.kind,
          await aggregate.write(transaction, file.entries.get(aggregate.kind) ?? [], {
            groupId: group.id,
            actorId,
            changeSequence,
            newIdOf: (kind, fileId) => newIds.get(kind)?.get(fileId),
          }),
        )
      }
      await writeAuditEvent(transaction, {
        eventKind: GROUP_FILE_EVENTS.imported,
        actorId,
        groupId: group.id,
        requestId: input.requestId,
        details: {
          ...Object.fromEntries(parts.map((part) => [part.kind, part.count])),
          count: parts.reduce((sum, part) => sum + part.count, 0),
        },
      })
      return { group, parts, skipped: file.skipped }
    })
  }

  /**
   * The file, checked whole, then counted against a new group's plan: a new group starts on the
   * plan whose caps `allowances` holds, and the importer would be its owner. Aggregates under one
   * cap count together, so a file cannot hold the cap's full count of each.
   */
  private parse(file: unknown, allowances: MoveAllAllowances): ParsedGroupFile {
    const parsed = parseGroupFile(file, this.aggregates, this.ignored)
    const counts = new Map<LimitKey, number>()
    for (const aggregate of this.aggregates) {
      if (!aggregate.limit) continue
      const count = parsed.entries.get(aggregate.kind)?.length ?? 0
      counts.set(aggregate.limit, (counts.get(aggregate.limit) ?? 0) + count)
    }
    for (const [limit, count] of counts) {
      const max = allowances[limit] ?? null
      if (count > 0) assertRoomFor(limit, max, count - 1, GroupRole.OWNER)
    }
    return parsed
  }
}
