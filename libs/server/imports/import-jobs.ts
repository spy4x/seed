import type postgres from "postgres"
import { PlanError } from "@domain/billing"
import {
  IMPORT_EVENTS,
  IMPORT_SAMPLE_ROWS,
  IMPORT_STALE_MS,
  type ImportChoices,
  ImportError,
  type ImportMapping,
  ImportStatus,
} from "@domain/imports"
import type { JobHandler } from "@server/jobs/jobs.ts"
import {
  assertMapping,
  checkInputRequest,
  checkRows,
  columnCount,
  type ImportKind,
  type ImportReadContext,
  type ImportRow,
  readRows,
  reviewValues,
  valuesToSave,
} from "./import-kind.ts"
import { openUpload, rowBatches, withRows } from "./import-stream.ts"
import { passRowSequences } from "@server/groups/group-changes.ts"
import { type ImportPlanSetup, planCapsOf, storedRefusalOf } from "./import-plan.ts"
import {
  announceImport,
  assertMayAct,
  lockRole,
  refusalText,
} from "./postgres-import-repository.ts"

/** The longest failure text kept, as `imports.failure` holds it. */
const FAILURE_MAX = 500

/** What the commit job needs to read the group's caps; billing off when `provider` is false. */
export interface ImportJobSetup extends ImportPlanSetup {
  kinds: readonly ImportKind[]
}

/**
 * Reads the file of the import the job names with its kind's `read`, given the import's own group
 * and options, and stores the columns, a sample, the row count and the guessed mapping (`READY`),
 * what the kind asks the person for (`NEEDS_INPUT`, the file kept), or why it cannot be read
 * (`FAILED`, the file dropped), which is also the end of a question the kind badly formed (a
 * reason that is no code, a payload over the cap). It runs only on a `READING` import, so a rerun
 * finds the work done and stops. A file sent in parts is read through the kind's `readStream`, its
 * rows counted one by one.
 */
export function importReadJob(sql: postgres.Sql, kinds: readonly ImportKind[]): JobHandler {
  return async (event) => {
    await sql.begin(async (tx) => {
      const row = await lockImport(tx, event.aggregateId)
      if (!row || row.status !== ImportStatus.READING) return
      const kind = kinds.find((one) => one.id === row.kind)
      const read = !kind
        ? { ok: false as const, error: `Nothing can be imported as ${row.kind}.` }
        : row.byteSize !== null
        ? await readUploaded(tx, kind, event.aggregateId, row, row.byteSize)
        : !row.file
        ? { ok: false as const, error: `The file is gone.` }
        : row.file.byteLength > kind.maxBytes
        ? { ok: false as const, error: `The file is larger than ${kind.label} allow.` }
        : await kind.read(row.file, readContext(tx, event.aggregateId, row))
      if (`needsInput` in read) {
        let asked: ReturnType<typeof checkInputRequest>
        try {
          asked = checkInputRequest(kind!, read.needsInput)
        } catch {
          // A fault in the kind, the same on every try: fail now instead of retrying.
          await fail(tx, event.aggregateId, `This file could not be read.`)
          await announceImport(tx, row.groupId, row.userId, IMPORT_EVENTS.failed)
          return
        }
        const { reason, payload } = asked
        await tx`
          UPDATE imports SET status = ${ImportStatus.NEEDS_INPUT}, input_reason = ${reason},
            input_payload = ${tx.json(payload)}, read_at = CURRENT_TIMESTAMP
          WHERE id = ${event.aggregateId}
        `
        await announceImport(tx, row.groupId, row.userId, IMPORT_EVENTS.needsInput)
        return
      }
      if (!read.ok) {
        await fail(tx, event.aggregateId, read.error)
        await announceImport(tx, row.groupId, row.userId, IMPORT_EVENTS.failed)
        return
      }
      const { columns, mapping, sample, rowCount, columnCount } = `rows` in read.value
        ? {
          ...read.value,
          sample: read.value.rows.slice(0, IMPORT_SAMPLE_ROWS),
          rowCount: read.value.rows.length,
          columnCount: null,
        }
        : read.value
      await tx`
        UPDATE imports SET status = ${ImportStatus.READY},
          columns = ${columns === null ? null : tx.json(columns)},
          sample = ${tx.json(sample as string[][])},
          mapping = ${tx.json(mapping)}, row_count = ${rowCount},
          column_count = ${columnCount}, read_at = CURRENT_TIMESTAMP
        WHERE id = ${event.aggregateId}
      `
      await announceImport(tx, row.groupId, row.userId, IMPORT_EVENTS.read)
    })
  }
}

/** Reads a file sent in parts to its end, keeping what the preview shows, or says why it cannot. */
async function readUploaded(
  tx: postgres.TransactionSql,
  kind: ImportKind,
  id: string,
  row: LockedImport,
  byteSize: number,
) {
  try {
    const read = await openUpload(kind, byteSize, readContext(tx, id, row))
    if (`needsInput` in read) return read
    const sample: ImportRow[] = []
    let rowCount = 0
    let columnCount = read.columns?.length ?? 0
    for await (const cells of read.rows) {
      if (rowCount++ < IMPORT_SAMPLE_ROWS) sample.push(cells)
      columnCount = Math.max(columnCount, cells.length)
    }
    const { columns, mapping } = read
    return { ok: true as const, value: { columns, mapping, sample, rowCount, columnCount } }
  } catch (error) {
    if (error instanceof ImportError) return { ok: false as const, error: error.message }
    throw error
  }
}

/**
 * Saves a `COMMITTING` import: reads its file again, checks every row under the saved mapping and
 * writes every valid row through the kind's `commit`, its batch in `import_records`, in one
 * transaction, then drops the file and its preview rows (`sample`). Rows with errors are left out and counted. A kind with a
 * `review` is asked again here, in this transaction, and the rows it skips are left out and
 * counted too, unless the review marks the skip overridable and the person kept the row; each value
 * goes to `commit` with its suggestions overlaid with the person's choices. A plan with no room
 * for the rows saves nothing and makes the import `READY` again, with its file, its choices and the
 * refusal. Any other refusal (the uploader lost the role, the file no longer reads) saves nothing
 * and marks the import `FAILED` with why; any other fault rolls back and the job is tried again. A
 * rerun on a saved import finds it `COMMITTED` and stops, so no row is written twice. The rows of a
 * file sent in parts go through the same steps in batches, all in the one transaction.
 */
export function importCommitJob(sql: postgres.Sql, setup: ImportJobSetup): JobHandler {
  return async (event) => {
    const id = event.aggregateId
    let refused = null as { why: string | PlanError; groupId: string; userId: number } | null
    await sql.begin(async (tx) => {
      const row = await lockImport(tx, id)
      if (!row || row.status !== ImportStatus.COMMITTING) return
      const kind = setup.kinds.find((one) => one.id === row.kind)
      try {
        if (!kind) {
          throw new ImportError("INVALID_REQUEST", `Nothing can be imported as ${row.kind}.`)
        }
        // The uploader's role now: one removed or demoted since the upload saves nothing.
        const role = assertMayAct(
          await lockRole(tx, row.groupId, row.userId),
          kind,
          row.userId,
          row.userId,
        )
        const { batches, columns } = await openRows(tx, kind, id, row)
        const mapping = JSON.parse(row.mappingJson ?? `{}`) as ImportMapping
        const options: unknown = JSON.parse(row.optionsJson ?? `null`)
        const chosen = JSON.parse(row.choicesJson ?? `{}`) as ImportChoices
        const keep = JSON.parse(row.keepJson ?? `[]`) as number[]
        assertMapping(kind, mapping, columns)
        const allowances = await planCapsOf(tx, row.groupId, setup)
        const context = { importId: id, groupId: row.groupId, actorId: row.userId, role, options }
        let sequence = await announceImport(tx, row.groupId, row.userId, IMPORT_EVENTS.committed)
        if (sequence === null) throw new ImportError("GROUP_NOT_FOUND", `The group was deleted.`)
        const total = { rows: 0, saved: 0, errors: 0, skipped: 0 }
        for await (const rows of batches) {
          const checked = checkRows(kind, rows, mapping, options, total.rows)
          // Reviewed now, under the group's lock: a save of the same file that finished first is
          // seen, however the two previews raced.
          const reviews = kind.review && checked.values.length > 0
            ? await reviewValues(kind, tx, checked.values, context)
            : null
          const { values, choices, skipped } = valuesToSave(
            checked.values,
            checked.valueRows,
            reviews,
            chosen,
            keep,
          )
          if (total.rows > 0) sequence = await nextSequence(tx, row.groupId)
          const ids = values.length === 0 ? [] : await kind.commit(tx, values, {
            ...context,
            choices,
            changeSequence: sequence,
            allowances,
          })
          if (ids.length > 0) {
            // The next batch starts past these rows, whether or not the kind moved the counter.
            if (row.byteSize !== null) {
              await passRowSequences(tx, row.groupId, sequence, ids.length)
            }
            await tx`
              INSERT INTO import_records ${tx(ids.map((recordId) => ({ importId: id, recordId })))}
              ON CONFLICT DO NOTHING
            `
          }
          total.rows += rows.length
          // The rows saved, never ids: a kind may also create records its rows need (accounts).
          total.saved += values.length
          total.errors += checked.result.withErrors
          total.skipped += skipped
        }
        await tx`
          UPDATE imports SET status = ${ImportStatus.COMMITTED}, file = NULL, sample = NULL,
            saved_count = ${total.saved}, error_count = ${total.errors},
            skipped_count = ${kind.review ? total.skipped : null},
            committed_at = CURRENT_TIMESTAMP
          WHERE id = ${id}
        `
        await dropUpload(tx, id)
      } catch (error) {
        const why = error instanceof PlanError ? error : refusalText(error)
        if (why === null) throw error
        refused = { why, groupId: row.groupId, userId: row.userId }
        // Rolls back every row the kind wrote; the failure is stored below, on its own.
        throw new Refused()
      }
    }).catch((error) => {
      if (!(error instanceof Refused)) throw error
    })
    if (!refused) return
    const { why, groupId, userId } = refused
    await sql.begin(async (tx) => {
      const row = await lockImport(tx, id)
      if (row?.status !== ImportStatus.COMMITTING) return
      if (why instanceof PlanError) {
        await tx`
          UPDATE imports SET status = ${ImportStatus.READY},
            refusal = ${tx.json({ ...await storedRefusalOf(tx, groupId, why) })}
          WHERE id = ${id}
        `
        await announceImport(tx, groupId, userId, IMPORT_EVENTS.refused)
        return
      }
      await fail(tx, id, why)
      await announceImport(tx, groupId, userId, IMPORT_EVENTS.failed)
    })
  }
}

/**
 * The rows a save writes, in the batches its kind gets them in, and the file's widest row: all of a
 * stored file at once, as its kind expects, and a file sent in parts a bounded batch at a time.
 */
async function openRows(
  tx: postgres.TransactionSql,
  kind: ImportKind,
  id: string,
  row: LockedImport,
): Promise<
  { batches: AsyncIterable<readonly ImportRow[]> | (readonly ImportRow[])[]; columns: number }
> {
  if (row.byteSize !== null) {
    const read = withRows(await openUpload(kind, row.byteSize, readContext(tx, id, row)))
    return { batches: rowBatches(read.rows), columns: row.columnCount ?? 0 }
  }
  if (!row.file) throw new ImportError("IMPORT_REFUSED", `The file is gone.`)
  const read = await readRows(kind, row.file, readContext(tx, id, row))
  if (!read.ok) throw new ImportError("IMPORT_REFUSED", read.error)
  return { batches: [read.value.rows], columns: columnCount(read.value) }
}

/** The group's next change sequence, for another batch of a save that holds the group's lock. */
async function nextSequence(tx: postgres.TransactionSql, groupId: string): Promise<string> {
  const [{ next }] = await tx<{ next: string }[]>`
    SELECT next_change_sequence::text AS next FROM groups WHERE id = ${groupId}
  `
  return next
}

/** Deletes the parts an import no longer needs; an import stored whole has none. */
async function dropUpload(tx: postgres.TransactionSql, id: string): Promise<void> {
  await tx`DELETE FROM group_import_uploads WHERE import_id = ${id}`
}

/** An import's row as the jobs read it, with its file and its JSON columns as text. */
interface LockedImport {
  status: ImportStatus
  kind: string
  groupId: string
  userId: number
  file: Uint8Array | null
  /** The size of the upload the import claimed, `null` for a file stored whole. */
  byteSize: number | null
  /** The widest row of a claimed upload, once it is read. */
  columnCount: number | null
  mappingJson: string | null
  optionsJson: string | null
  choicesJson: string | null
  keepJson: string | null
}

/**
 * Locks import `id` for a job's write, or answers `null` when it is gone. The group row is locked
 * first, in the order the API's writes take (group, then import), so a job and a request wait for
 * each other instead of deadlocking.
 */
async function lockImport(tx: postgres.TransactionSql, id: string): Promise<LockedImport | null> {
  const [peek] = await tx<{ groupId: string }[]>`
    SELECT group_id AS "groupId" FROM imports WHERE id = ${id}
  `
  if (!peek) return null
  await tx`SELECT 1 FROM groups WHERE id = ${peek.groupId} FOR NO KEY UPDATE`
  const [row] = await tx<LockedImport[]>`
    SELECT status, kind, group_id AS "groupId", user_id AS "userId", file,
      column_count AS "columnCount",
      (SELECT byte_size::float8 FROM group_import_uploads WHERE import_id = imports.id) AS "byteSize",
      mapping::text AS "mappingJson", options::text AS "optionsJson", choices::text AS "choicesJson",
      keep::text AS "keepJson"
    FROM imports WHERE id = ${id}
    FOR UPDATE
  `
  return row ?? null
}

/** What a kind's `read` is given for the locked import `id`: always the import's own group. */
function readContext(
  tx: postgres.TransactionSql,
  id: string,
  row: LockedImport,
): ImportReadContext {
  return {
    tx,
    importId: id,
    groupId: row.groupId,
    actorId: row.userId,
    options: JSON.parse(row.optionsJson ?? `null`),
  }
}

/** Thrown inside the commit's transaction to roll it back on a refusal. */
class Refused extends Error {}

/**
 * Deletes unsaved imports and their files more than a day after the save request, or the upload
 * if no save was requested. Saved and undone imports stay with their batch. Answers how many
 * imports were deleted.
 */
export async function deleteStaleImports(sql: postgres.Sql, now = new Date()): Promise<number> {
  const before = new Date(now.getTime() - IMPORT_STALE_MS)
  const deleted = await sql`
    DELETE FROM imports
    WHERE committed_at IS NULL AND undone_at IS NULL
      AND COALESCE(commit_requested_at, created_at) < ${before}
    RETURNING id
  `
  return deleted.length
}

/** Marks an import `FAILED` with `text` and drops its file, its upload and its preview rows (`sample`). */
async function fail(tx: postgres.TransactionSql, id: string, text: string): Promise<void> {
  await tx`
    UPDATE imports SET status = ${ImportStatus.FAILED}, file = NULL, sample = NULL,
      failure = ${Array.from(text).slice(0, FAILURE_MAX).join(``)}, failed_at = CURRENT_TIMESTAMP
    WHERE id = ${id}
  `
  await dropUpload(tx, id)
}
