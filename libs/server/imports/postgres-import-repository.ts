import type postgres from "postgres"
import { UNLIMITED } from "@domain/billing"
import type { GroupRole } from "@domain/groups"
import {
  assertCanSeeImport,
  IMPORT_EVENTS,
  IMPORT_LIST_MAX,
  IMPORT_PENDING_BYTES_MAX,
  IMPORT_PENDING_MAX,
  IMPORT_STALE_MS,
  type ImportChoices,
  ImportError,
  type ImportMapping,
  ImportStatus,
  type ImportSummary,
  type StoredImportRefusal,
} from "@domain/imports"
import {
  GroupNotActiveError,
  lockActorRole,
  recordGroupChange,
} from "@server/groups/group-change-log.ts"
import { enqueueJob } from "@server/jobs/jobs.ts"
import type { Result } from "@spy4x/platform/universal/result"
import { isUuid } from "@spy4x/platform/universal/uuid"
import {
  type ImportKind,
  type ImportRead,
  type ImportReview,
  type ImportReviewContext,
  type ImportStreamRead,
  kindOf,
  readRows,
  reviewValues,
} from "./import-kind.ts"
import { openUpload, withRows } from "./import-stream.ts"
import { PostgresJobUploads } from "./postgres-import-parts.ts"
import {
  assertPlanLimitsCounted,
  assertUploadRoom,
  type ImportPlanSetup,
  refusalCleared,
} from "./import-plan.ts"

/** The job that reads an uploaded file. Its row's `aggregateId` is the import's id. */
export const IMPORT_READ_JOB = "imports.read"

/** The job that saves an import's rows. Its row's `aggregateId` is the import's id. */
export const IMPORT_COMMIT_JOB = "imports.commit"

/** Every column of an import but the file, as {@link toSummary} reads them. */
interface ImportRow extends postgres.Row {
  id: string
  groupId: string
  kind: string
  status: ImportStatus
  userId: number
  fileName: string
  fileSize: number
  columnsJson: string | null
  sampleJson: string | null
  mappingJson: string | null
  rowCount: number | null
  savedCount: number | null
  errorCount: number | null
  skippedCount: number | null
  optionsJson: string | null
  inputReason: string | null
  inputPayloadJson: string | null
  choicesJson: string | null
  keepJson: string | null
  refusalJson: string | null
  failure: string | null
  createdAt: Date
  readAt: Date | null
  failedAt: Date | null
  commitRequestedAt: Date | null
  committedAt: Date | null
  undoneAt: Date | null
}

/** What an upload stores. */
export interface ImportCreateInput {
  id: string
  groupId: string
  kind: string
  fileName: string
  file: Uint8Array
  /** The upload's options, for the kind's `readOptions`; `undefined` when there are none. */
  options?: Record<string, string>
}

/** What completes an upload sent in parts: `id` is the upload's, and becomes the import's. */
export type ImportUploadInput = Omit<ImportCreateInput, "file">

/**
 * The columns {@link ImportRow} names. The JSON columns are read as text: the pool's camel-case
 * transform would rename the keys inside them, and a field key is the kind's, not ours.
 */
function columns(sql: postgres.Sql | postgres.TransactionSql) {
  return sql`
    imports.id, imports.group_id AS "groupId", imports.kind, imports.status,
    imports.user_id AS "userId", imports.file_name AS "fileName", imports.file_size::float8 AS "fileSize",
    imports.columns::text AS "columnsJson", imports.sample::text AS "sampleJson",
    imports.mapping::text AS "mappingJson", imports.row_count AS "rowCount",
    imports.saved_count AS "savedCount", imports.error_count AS "errorCount",
    imports.skipped_count AS "skippedCount", imports.options::text AS "optionsJson",
    imports.input_reason AS "inputReason", imports.input_payload::text AS "inputPayloadJson",
    imports.choices::text AS "choicesJson", imports.keep::text AS "keepJson",
    imports.refusal::text AS "refusalJson", imports.failure,
    imports.created_at AS "createdAt", imports.read_at AS "readAt", imports.failed_at AS "failedAt",
    imports.commit_requested_at AS "commitRequestedAt", imports.committed_at AS "committedAt",
    imports.undone_at AS "undoneAt"
  `
}

/** The statuses whose import still has its file, which the nightly cleanup drops with it. */
const UNSAVED: ReadonlySet<ImportStatus> = new Set([
  ImportStatus.READING,
  ImportStatus.NEEDS_INPUT,
  ImportStatus.READY,
  ImportStatus.COMMITTING,
])

/** The refusal a ready import waits under. Any later status has left it behind. */
function refusalOf(row: ImportRow): ImportSummary["refusal"] {
  if (row.status !== ImportStatus.READY || row.refusalJson === null) return null
  return { ...JSON.parse(row.refusalJson) as StoredImportRefusal, cleared: false }
}

/**
 * An import as the API answers it, with the kind's fields. Only a read of one import takes the
 * preview: it can be large, and no page draws it from a list or from the answer to a write.
 */
export function toSummary(
  row: ImportRow,
  kinds: readonly ImportKind[],
  withPreview = false,
): ImportSummary {
  const kind = kinds.find((one) => one.id === row.kind)
  return {
    id: row.id,
    groupId: row.groupId,
    kind: row.kind,
    status: row.status,
    userId: row.userId,
    fileName: row.fileName,
    fileSize: row.fileSize,
    fields: kind ? kind.fields.map((field) => ({ ...field })) : [],
    preview: withPreview && row.mappingJson !== null
      ? {
        columns: JSON.parse(row.columnsJson ?? `null`),
        sample: JSON.parse(row.sampleJson ?? `[]`),
        mapping: JSON.parse(row.mappingJson),
        choices: JSON.parse(row.choicesJson ?? `{}`),
        keep: JSON.parse(row.keepJson ?? `[]`),
      }
      : null,
    rowCount: row.rowCount,
    savedCount: row.savedCount,
    errorCount: row.errorCount,
    skippedCount: row.skippedCount,
    options: JSON.parse(row.optionsJson ?? `null`),
    input: row.inputReason === null
      ? null
      : { reason: row.inputReason, payload: JSON.parse(row.inputPayloadJson ?? `null`) },
    failure: row.failure,
    refusal: refusalOf(row),
    keptUntil: UNSAVED.has(row.status)
      ? new Date((row.commitRequestedAt ?? row.createdAt).getTime() + IMPORT_STALE_MS)
      : null,
    createdAt: row.createdAt,
    readAt: row.readAt,
    failedAt: row.failedAt,
    commitRequestedAt: row.commitRequestedAt,
    committedAt: row.committedAt,
    undoneAt: row.undoneAt,
  }
}

/**
 * Records an import's step on its group's change log, so every member's socket gets a hint and
 * the import's screen reads it again. A deleted group takes no change, and nobody is left to tell.
 */
export async function announceImport(
  tx: postgres.TransactionSql,
  groupId: string,
  actorId: number,
  eventKind: string,
): Promise<string | null> {
  try {
    return await recordGroupChange(tx, groupId, actorId, eventKind)
  } catch (error) {
    if (error instanceof GroupNotActiveError) return null
    throw error
  }
}

/**
 * Locks the group for a write and reads the actor's role in it, in the write's own transaction
 * (`lockActorRole`). A deleted group is `GROUP_NOT_FOUND`; a person outside it gets `null`.
 */
export async function lockRole(
  tx: postgres.TransactionSql,
  groupId: string,
  actorId: number,
): Promise<GroupRole | null> {
  try {
    return await lockActorRole(tx, groupId, actorId)
  } catch (error) {
    if (error instanceof GroupNotActiveError) {
      throw new ImportError("GROUP_NOT_FOUND", "Group not found")
    }
    throw error
  }
}

/**
 * Refuses unless the person with `role` may see the import (`assertCanSeeImport`) and create the
 * kind's records. Answers the role, known to be a member's.
 */
export function assertMayAct(
  role: GroupRole | null,
  kind: ImportKind,
  importUserId: number,
  actorId: number,
): GroupRole {
  assertCanSeeImport(role, importUserId, actorId)
  if (!kind.canCreate(role!)) {
    throw new ImportError("ROLE_INSUFFICIENT", `Your role cannot add ${kind.label.toLowerCase()}`)
  }
  return role!
}

/** Why a save stopped, in words, or `null` for a fault worth another try. */
export function refusalText(error: unknown): string | null {
  if (error instanceof ImportError) return error.message
  return null
}

/**
 * Imports in Postgres: the uploads, their reads and their saves (`docs/imports.md`). Every write
 * checks the actor's role again in its own transaction and records the step on the group's change
 * log. The jobs are in `./import-jobs.ts`.
 */
export class PostgresImportRepository {
  /** The files people send in parts, until an import claims one. */
  readonly uploads: PostgresJobUploads

  constructor(
    private readonly sql: postgres.Sql,
    private readonly kinds: readonly ImportKind[],
    private readonly plan: ImportPlanSetup,
  ) {
    assertPlanLimitsCounted(kinds)
    this.uploads = new PostgresJobUploads(sql)
  }

  /**
   * Throws a `PlanError` when the group's plan has no room for even one record of `kind`: asked
   * before an upload's body is read, and again when it is stored. The caller has checked `role`.
   */
  async assertRoom(kind: ImportKind, groupId: string, role: GroupRole): Promise<void> {
    await assertUploadRoom(this.sql, kind, groupId, role, this.plan)
  }

  /**
   * Stores an upload with its file and queues its read. A kind with `readOptions` reads the
   * options here, after the role check, and its answer is stored; it may refuse them.
   */
  async create(
    input: ImportCreateInput,
    actorId: number,
    kind: ImportKind,
  ): Promise<ImportSummary> {
    return await this.sql.begin(async (tx) => {
      const role = assertMayAct(await lockRole(tx, input.groupId, actorId), kind, actorId, actorId)
      return await this.insert(tx, input, input.file, input.file.byteLength, actorId, role, kind)
    })
  }

  /**
   * Makes the import of an upload whose every part has arrived, and queues its read, after the
   * checks of {@link create}. The import takes the upload's id, so completing again answers it as it
   * is, and a cancelled one is not found.
   */
  async completeUpload(
    input: ImportUploadInput,
    actorId: number,
    kind: ImportKind,
  ): Promise<ImportSummary> {
    return await this.sql.begin(async (tx) => {
      const role = assertMayAct(await lockRole(tx, input.groupId, actorId), kind, actorId, actorId)
      const [done] = isUuid(input.id)
        ? await tx<ImportRow[]>`
          SELECT ${columns(tx)} FROM imports
          WHERE id = ${input.id} AND group_id = ${input.groupId} AND user_id = ${actorId}
        `
        : []
      if (done) return toSummary(done, this.kinds)
      const byteSize = await this.uploads.claim(tx, actorId, input.id)
      const summary = await this.insert(tx, input, null, byteSize, actorId, role, kind)
      await tx`UPDATE group_import_uploads SET import_id = ${input.id} WHERE id = ${input.id}`
      return summary
    })
  }

  /**
   * Stores a new import in `tx`, which holds the group's lock, and queues its read. `file` is `null`
   * for an upload sent in parts, which counts towards the group's waiting imports but not their
   * bytes: only an installation that takes files of any size has one.
   */
  private async insert(
    tx: postgres.TransactionSql,
    input: ImportUploadInput,
    file: Uint8Array | null,
    byteSize: number,
    actorId: number,
    role: GroupRole,
    kind: ImportKind,
  ): Promise<ImportSummary> {
    await assertUploadRoom(tx, kind, input.groupId, role, this.plan)
    // The group row is locked, so uploads to one group count one after the other.
    const [waiting] = await tx<{ count: number; bytes: number }[]>`
      SELECT count(*)::int AS count,
        coalesce(sum(file_size) FILTER (WHERE file IS NOT NULL), 0)::float8 AS bytes
      FROM imports WHERE group_id = ${input.groupId} AND (
        file IS NOT NULL
        OR EXISTS (SELECT 1 FROM group_import_uploads WHERE import_id = imports.id)
      )
    `
    if (waiting.count >= IMPORT_PENDING_MAX) {
      throw new ImportError(
        "UPLOADS_PENDING",
        `This group already has ${IMPORT_PENDING_MAX} imports waiting. Finish or cancel one first.`,
      )
    }
    if (file && waiting.bytes + byteSize > IMPORT_PENDING_BYTES_MAX) {
      throw new ImportError(
        "UPLOADS_PENDING",
        `The group's waiting imports would pass ${
          IMPORT_PENDING_BYTES_MAX / 1024 / 1024
        } MiB. Finish or cancel one first.`,
      )
    }
    if (input.options !== undefined && !kind.readOptions) throw noOptions(kind)
    const options = kind.readOptions
      ? await kind.readOptions(tx, input.options ?? {}, { groupId: input.groupId, actorId, role })
      : null
    const [row] = await tx<ImportRow[]>`
      INSERT INTO imports (
        id, group_id, user_id, kind, status, file_name, file_size, file, options
      )
      VALUES (
        ${input.id}, ${input.groupId}, ${actorId}, ${input.kind}, ${ImportStatus.READING},
        ${input.fileName}, ${byteSize}, ${file},
        ${options == null ? null : tx.json(options as postgres.JSONValue)}
      )
      RETURNING ${columns(tx)}
    `
    await enqueueJob(tx, IMPORT_READ_JOB, input.id, { inMs: 0 })
    await announceImport(tx, input.groupId, actorId, IMPORT_EVENTS.created)
    return toSummary(row, this.kinds)
  }

  /** The import `id` of the group, or `null`. Never its file. */
  async get(groupId: string, id: string): Promise<ImportSummary | null> {
    const [row] = await this.sql<ImportRow[]>`
      SELECT ${columns(this.sql)} FROM imports WHERE id = ${id} AND group_id = ${groupId}
    `
    return row ? await this.withPlan(toSummary(row, this.kinds, true)) : null
  }

  /** `summary` with its refusal checked against the plan and the counts the group has now. */
  private async withPlan(summary: ImportSummary): Promise<ImportSummary> {
    const { refusal } = summary
    if (!refusal) return summary
    const cleared = await refusalCleared(this.sql, summary.groupId, refusal, this.plan)
    return { ...summary, refusal: { ...refusal, cleared } }
  }

  /** The person's own imports in the group, newest first, without previews. */
  async listForUser(groupId: string, userId: number): Promise<ImportSummary[]> {
    const rows = await this.sql<ImportRow[]>`
      SELECT ${columns(this.sql)} FROM imports
      WHERE group_id = ${groupId} AND user_id = ${userId}
      ORDER BY created_at DESC, id DESC
      LIMIT ${IMPORT_LIST_MAX}
    `
    return await Promise.all(rows.map((row) => this.withPlan(toSummary(row, this.kinds))))
  }

  /**
   * Reads the stored file of `found` with its kind, for a check or a save's request, in a
   * read-only transaction and with the import's own group and options. A file already gone, or a
   * read that asks for input, is a refusal in words.
   */
  async read(kind: ImportKind, found: ImportSummary): Promise<Result<ImportRead, string>> {
    return await this.sql.begin(`read only`, async (tx) => {
      const [row] = await tx<{ file: Uint8Array | null }[]>`
        SELECT file FROM imports WHERE id = ${found.id} AND group_id = ${found.groupId}
      `
      if (!row?.file) return { ok: false as const, error: `The file is gone` }
      return await readRows(kind, row.file, {
        tx,
        importId: found.id,
        groupId: found.groupId,
        actorId: found.userId,
        options: found.options,
      })
    })
  }

  /**
   * The widest row of a read import whose file was sent in parts, or `null` for one stored whole.
   * A mapping is checked against it without reading the file.
   */
  async uploadColumns(id: string): Promise<number | null> {
    const [row] = await this.sql<{ columnCount: number | null }[]>`
      SELECT column_count AS "columnCount" FROM imports
      WHERE id = ${id} AND EXISTS (SELECT 1 FROM group_import_uploads WHERE import_id = ${id})
    `
    return row?.columnCount ?? null
  }

  /**
   * Gives `use` the rows of `found`, whose file was sent in parts, for a check. They are read while
   * `use` runs, from one snapshot, so a cancel or a save meanwhile does not cut the file short.
   */
  async readUpload<T>(
    kind: ImportKind,
    found: ImportSummary,
    use: (read: ImportStreamRead) => Promise<T>,
  ): Promise<T> {
    return await this.sql.begin(`isolation level repeatable read read only`, async (tx) => {
      const upload = await tx`SELECT 1 FROM group_import_uploads WHERE import_id = ${found.id}`
      if (upload.length === 0) throw new ImportError("IMPORT_REFUSED", `The file is gone`)
      return await use(withRows(
        await openUpload(kind, found.fileSize, {
          tx,
          importId: found.id,
          groupId: found.groupId,
          actorId: found.userId,
          options: found.options,
        }),
      ))
    }) as T
  }

  /**
   * Answers what an import's read asked for: the kind's `readOptions` reads `raw` after the role
   * check, as at the upload, its answer replaces the stored options, and the file is read again.
   * Asking again while it is read answers the import as it is.
   */
  async requestRead(
    groupId: string,
    id: string,
    actorId: number,
    raw: Readonly<Record<string, string>>,
  ): Promise<ImportSummary> {
    return await this.sql.begin(async (tx) => {
      const { row, role, kind } = await this.lockVisible(tx, groupId, id, actorId)
      if (row.status === ImportStatus.READING) return toSummary(row, this.kinds)
      if (row.status !== ImportStatus.NEEDS_INPUT) throw notReady(row.status)
      if (!kind.readOptions) throw noOptions(kind)
      const options = await kind.readOptions(tx, raw, { groupId, actorId, role })
      const [updated] = await tx<ImportRow[]>`
        UPDATE imports SET status = ${ImportStatus.READING},
          options = ${options == null ? null : tx.json(options as postgres.JSONValue)},
          input_reason = NULL, input_payload = NULL, read_at = NULL
        WHERE id = ${id}
        RETURNING ${columns(tx)}
      `
      await enqueueJob(tx, IMPORT_READ_JOB, id, { inMs: 0 })
      await announceImport(tx, groupId, actorId, IMPORT_EVENTS.rereading)
      return toSummary(updated, this.kinds)
    })
  }

  /**
   * Runs the kind's `review` over checked values in a read-only transaction: a check's look at the
   * database, which writes nothing.
   */
  async review(
    kind: ImportKind,
    values: readonly unknown[],
    context: ImportReviewContext,
  ): Promise<ImportReview[]> {
    return await this.sql.begin(`read only`, (tx) => reviewValues(kind, tx, values, context))
  }

  /**
   * Saves a read import under `mapping`, the person's `choices` and the rows they `keep`: stores
   * them and queues the commit job. Asking again while it saves, or once it is saved, changes
   * nothing and answers the import as it is.
   */
  async requestCommit(
    groupId: string,
    id: string,
    actorId: number,
    mapping: ImportMapping,
    choices?: ImportChoices,
    keep?: readonly number[],
  ): Promise<ImportSummary> {
    return await this.sql.begin(async (tx) => {
      const { row } = await this.lockVisible(tx, groupId, id, actorId)
      if (row.status === ImportStatus.COMMITTING || row.status === ImportStatus.COMMITTED) {
        return toSummary(row, this.kinds)
      }
      if (row.status !== ImportStatus.READY) throw notReady(row.status)
      const [updated] = await tx<ImportRow[]>`
        UPDATE imports SET status = ${ImportStatus.COMMITTING}, mapping = ${tx.json(mapping)},
          choices = ${choices === undefined ? null : tx.json(choices)},
          keep = ${keep === undefined ? null : tx.json([...keep])},
          commit_requested_at = CURRENT_TIMESTAMP, refusal = NULL
        WHERE id = ${id}
        RETURNING ${columns(tx)}
      `
      await enqueueJob(tx, IMPORT_COMMIT_JOB, id, { inMs: 0 })
      await announceImport(tx, groupId, actorId, IMPORT_EVENTS.committing)
      return toSummary(updated, this.kinds)
    })
  }

  /**
   * Removes every record a saved import made, through the kind's `undo`, in one transaction.
   * Undoing again answers the import as it is.
   */
  async undo(
    groupId: string,
    id: string,
    actorId: number,
  ): Promise<ImportSummary> {
    return await this.sql.begin(async (tx) => {
      const { row, role, kind } = await this.lockVisible(tx, groupId, id, actorId)
      if (row.status === ImportStatus.UNDONE) return toSummary(row, this.kinds)
      if (row.status !== ImportStatus.COMMITTED) throw notReady(row.status)
      const records = await tx<{ recordId: string }[]>`
        SELECT record_id AS "recordId" FROM import_records WHERE import_id = ${id} ORDER BY record_id
      `
      const sequence = await announceImport(tx, groupId, actorId, IMPORT_EVENTS.undone)
      if (sequence === null) throw new ImportError("GROUP_NOT_FOUND", "Group not found")
      await kind.undo(tx, records.map((record) => record.recordId), {
        importId: id,
        groupId,
        actorId,
        role,
        options: JSON.parse(row.optionsJson ?? `null`),
        choices: [],
        changeSequence: sequence,
        // An undo adds nothing, so no cap applies.
        allowances: UNLIMITED.limits,
      })
      const [updated] = await tx<ImportRow[]>`
        UPDATE imports SET status = ${ImportStatus.UNDONE}, undone_at = CURRENT_TIMESTAMP
        WHERE id = ${id}
        RETURNING ${columns(tx)}
      `
      return toSummary(updated, this.kinds)
    })
  }

  /**
   * Deletes a read but unsaved import (`READY` or `NEEDS_INPUT`) with its file, in one transaction,
   * for those who may save it; its `import_records` go by cascade (there are none before a save).
   * Cancelling again finds no import.
   */
  async cancel(groupId: string, id: string, actorId: number): Promise<void> {
    await this.sql.begin(async (tx) => {
      const { row } = await this.lockVisible(tx, groupId, id, actorId)
      if (row.status !== ImportStatus.READY && row.status !== ImportStatus.NEEDS_INPUT) {
        throw notReady(row.status)
      }
      await announceImport(tx, groupId, actorId, IMPORT_EVENTS.cancelled)
      await tx`DELETE FROM imports WHERE id = ${id} AND group_id = ${groupId}`
    })
  }

  /**
   * Locks import `id` for a write after checking, on the locked group, that the actor may see it
   * and create its kind's records. A missing import and one the actor may not see read alike.
   */
  private async lockVisible(
    tx: postgres.TransactionSql,
    groupId: string,
    id: string,
    actorId: number,
  ): Promise<{ row: ImportRow; role: GroupRole; kind: ImportKind }> {
    // The group check comes first, so a stranger learns nothing about which ids exist.
    const role = await lockRole(tx, groupId, actorId)
    assertCanSeeImport(role, actorId, actorId)
    const [row] = await tx<ImportRow[]>`
      SELECT ${columns(tx)} FROM imports WHERE id = ${id} AND group_id = ${groupId} FOR UPDATE
    `
    if (!row) throw new ImportError("ITEM_NOT_FOUND", "Import not found")
    const kind = kindOf(this.kinds, row.kind)
    return { row, role: assertMayAct(role, kind, row.userId, actorId), kind }
  }
}

/** The refusal of options for a kind that reads none. */
export function noOptions(kind: ImportKind): ImportError {
  return new ImportError("INVALID_REQUEST", `${kind.label} import takes no options`)
}

/** The refusal of a step the import's status does not allow. */
function notReady(status: ImportStatus): ImportError {
  const words: Record<ImportStatus, string> = {
    [ImportStatus.READING]: `The file is still being read`,
    [ImportStatus.READY]: `The import is not saved yet`,
    [ImportStatus.FAILED]: `The import failed`,
    [ImportStatus.COMMITTING]: `The import is being saved`,
    [ImportStatus.COMMITTED]: `The import is saved already`,
    [ImportStatus.UNDONE]: `The import was undone`,
    [ImportStatus.NEEDS_INPUT]: `The file needs an answer from you first`,
  }
  return new ImportError("VERSION_CONFLICT", words[status])
}
