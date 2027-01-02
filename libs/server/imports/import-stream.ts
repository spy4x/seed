import {
  IMPORT_CHECK_ROWS_MAX,
  IMPORT_REVIEW_ROWS_MAX,
  type ImportCheckResult,
  ImportError,
  type ImportMapping,
} from "@domain/imports"
import {
  checkRows,
  type ImportKind,
  type ImportNeedsInput,
  type ImportReadContext,
  type ImportRow,
  type ImportStreamRead,
  NEEDS_ANSWER,
} from "./import-kind.ts"
import { jobParts } from "./postgres-import-parts.ts"

/** The most rows of a file sent in parts that are in memory at once. */
export const IMPORT_BATCH_ROWS = 1_000

/** The most characters those rows hold together, unless one row alone holds more. */
export const IMPORT_BATCH_CHARACTERS = 4 * 1024 * 1024

/** Reads the upload of `byteSize` bytes that import `context.importId` claimed, with its kind. */
export async function openUpload(
  kind: ImportKind,
  byteSize: number,
  context: ImportReadContext,
): Promise<ImportStreamRead | ImportNeedsInput> {
  if (!kind.readStream) {
    throw new ImportError("IMPORT_REFUSED", `${kind.label} no longer take a file sent in parts.`)
  }
  const { tx, actorId, importId } = context
  return await kind.readStream(() => jobParts(tx, actorId, importId, byteSize), context)
}

/** The read for a check or a save, which need its rows: one that asks for input is refused. */
export function withRows(read: ImportStreamRead | ImportNeedsInput): ImportStreamRead {
  if (`needsInput` in read) throw new ImportError("IMPORT_REFUSED", NEEDS_ANSWER)
  return read
}

const charactersOf = (row: ImportRow) => row.reduce((sum, cell) => sum + cell.length, 0)

/** `rows` in file order, in batches within {@link IMPORT_BATCH_ROWS} and {@link IMPORT_BATCH_CHARACTERS}. */
export async function* rowBatches(rows: AsyncIterable<ImportRow>): AsyncGenerator<ImportRow[]> {
  let batch: ImportRow[] = []
  let characters = 0
  for await (const row of rows) {
    const size = charactersOf(row)
    if (
      batch.length === IMPORT_BATCH_ROWS ||
      (batch.length > 0 && characters + size > IMPORT_BATCH_CHARACTERS)
    ) {
      yield batch
      batch = []
      characters = 0
    }
    batch.push(row)
    characters += size
  }
  if (batch.length > 0) yield batch
}

/** A valid row kept for the kind's review: its value, its number in the file and its cells. */
export interface ReviewableRow {
  value: unknown
  row: number
  cells: ImportRow
}

/**
 * Checks every row as `checkRows` does, a batch at a time. Keeps the first valid rows for a review:
 * at most {@link IMPORT_REVIEW_ROWS_MAX}, and fewer when their cells pass
 * {@link IMPORT_BATCH_CHARACTERS}.
 */
export async function checkRowStream(
  kind: ImportKind,
  rows: AsyncIterable<ImportRow>,
  mapping: ImportMapping,
  options: unknown,
): Promise<{ shown: ReviewableRow[]; result: ImportCheckResult }> {
  const shown: ReviewableRow[] = []
  const result: ImportCheckResult = { rowCount: 0, valid: 0, withErrors: 0, rows: [] }
  let room = kind.review ? IMPORT_BATCH_CHARACTERS : 0
  for await (const batch of rowBatches(rows)) {
    const before = result.rowCount
    const checked = checkRows(kind, batch, mapping, options, before)
    result.rowCount += batch.length
    result.valid += checked.result.valid
    result.withErrors += checked.result.withErrors
    result.rows.push(...checked.result.rows.slice(0, IMPORT_CHECK_ROWS_MAX - result.rows.length))
    for (const [index, row] of checked.valueRows.entries()) {
      if (room <= 0 || shown.length === IMPORT_REVIEW_ROWS_MAX) break
      const cells = batch[row - before - 1]
      room -= charactersOf(cells)
      shown.push({ value: checked.values[index], row, cells })
    }
  }
  return { shown, result }
}
