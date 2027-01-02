import type postgres from "postgres"
import type { LimitKey } from "@domain/billing"
import type { GroupRole } from "@domain/groups"
import {
  IMPORT_CHECK_ROWS_MAX,
  IMPORT_FILE_MAX_BYTES,
  IMPORT_INPUT_PAYLOAD_MAX_BYTES,
  IMPORT_INPUT_REASON_MAX_LENGTH,
  IMPORT_ROW_ERRORS_MAX,
  type ImportCheckResult,
  type ImportChoices,
  ImportError,
  type ImportField,
  type ImportInputRequest,
  type ImportMapping,
  type ImportPlanLimits,
} from "@domain/imports"
import type { Result } from "@spy4x/platform/universal/result"

/** One row of a file: its cells as text, in column order. */
export type ImportRow = readonly string[]

/** What a kind read from a file: the header's cells or `null`, every row, and a guessed mapping. */
export interface ImportRead {
  columns: string[] | null
  rows: ImportRow[]
  mapping: ImportMapping
}

/**
 * What a kind's `read` is given besides the bytes: the import it reads, in a transaction of the
 * flow's. The group is always the import's own, so a kind that reads the group's data (formats it
 * learned, say) filters by `groupId` and never sees another group's. A check reads in a read-only
 * transaction, so a write in `read` fails there: a read only looks.
 */
export interface ImportReadContext {
  tx: postgres.TransactionSql
  importId: string
  groupId: string
  /** The uploader. */
  actorId: number
  /** What `readOptions` answered, `null` for none. */
  options: unknown
}

/**
 * A read that stops to ask the person for something instead of failing: the import keeps its file
 * and waits in `NEEDS_INPUT` until new options read it again ({@link ImportInputRequest}).
 */
export interface ImportNeedsInput {
  needsInput: ImportInputRequest
}

/** What a kind's `readStream` read: the header's cells or `null`, a guessed mapping, and the rows. */
export interface ImportStreamRead {
  columns: string[] | null
  mapping: ImportMapping
  /** Every row in file order, read on demand. Throws `ImportError` at a fault further down. */
  rows: AsyncIterable<ImportRow>
}

/** What a kind's `read` answers: the file read, why it cannot be read, or what it needs first. */
export type ImportReadAnswer = Result<ImportRead, string> | ImportNeedsInput

/** A read's answer that asks the person for `reason`, with `payload` for the kind's form. */
export function needsInput(reason: string, payload: unknown = null): ImportNeedsInput {
  return { needsInput: { reason, payload } }
}

const REASON = new RegExp(`^[a-z][a-z0-9_-]{0,${IMPORT_INPUT_REASON_MAX_LENGTH - 1}}$`)

/**
 * The request of a read that asked for input, checked: a reason code and a payload within
 * {@link IMPORT_INPUT_PAYLOAD_MAX_BYTES} as JSON, returned as the JSON value it stores as.
 *
 * @throws Error naming the kind, a fault in the kind rather than in the file.
 */
export function checkInputRequest(kind: ImportKind, request: ImportInputRequest): {
  reason: string
  payload: postgres.JSONValue
} {
  if (!REASON.test(request.reason)) {
    throw new Error(`import kind ${kind.id}: needsInput reason is not a code: ${request.reason}`)
  }
  const payloadJson = JSON.stringify(request.payload ?? null)
  if (new TextEncoder().encode(payloadJson).byteLength > IMPORT_INPUT_PAYLOAD_MAX_BYTES) {
    throw new Error(`import kind ${kind.id}: needsInput payload is over the limit`)
  }
  return { reason: request.reason, payload: JSON.parse(payloadJson) }
}

/** Why a check or a save refuses a file whose read asks the person for something. */
export const NEEDS_ANSWER = `The file needs an answer from you before it can be imported.`

/**
 * Reads the file for a check or a save, which need its rows: a read that asks for input here is
 * refused in words, since the options it was read with are the ones the job read.
 */
export async function readRows(
  kind: ImportKind,
  bytes: Uint8Array,
  context: ImportReadContext,
): Promise<Result<ImportRead, string>> {
  const read = await kind.read(bytes, context)
  return `needsInput` in read ? { ok: false, error: NEEDS_ANSWER } : read
}

/** Who uploads, for a kind's `readOptions`, in the upload's transaction. */
export interface ImportOptionsContext {
  groupId: string
  actorId: number
  /** Their role, read in this transaction, known to create the kind's records. */
  role: GroupRole
}

/** What a kind's `review` needs: the import, who acts and the stored options. */
export interface ImportReviewContext {
  importId: string
  groupId: string
  /** The person who checks, or the uploader on a save. */
  actorId: number
  role: GroupRole
  /** What `readOptions` answered at the upload, `null` for none. */
  options: unknown
}

/** What a kind's review says of one checked value. */
export interface ImportReview {
  /** Why a save leaves the row out, in words (such as "Saved before"), or `null` to save it. */
  skip: string | null
  /** Values proposed for the kind's choice fields; the person's choices override them. */
  suggestions: Record<string, string>
  /**
   * Whether the person may save a skipped row anyway, by naming it in the save's `keep`: for a
   * guess that can be wrong, such as "Matches a transfer". Default `false`: the skip is final.
   * Ignored on a row that is not skipped.
   */
  overridable?: boolean
}

/** What a kind's `commit` and `undo` need, in the flow's own transaction. */
export interface ImportContext {
  importId: string
  groupId: string
  /** The person who acts: the uploader on a save, the person who asked on an undo. */
  actorId: number
  /** Their role, read again in this transaction. */
  role: GroupRole
  /** What `readOptions` answered at the upload, `null` for none. */
  options: unknown
  /**
   * On a save, one entry per value, in the same order: the review's suggestions overlaid with the
   * person's choices for that row. The kind checks them itself. Empty on an undo.
   */
  choices: readonly Readonly<Record<string, string>>[]
  /**
   * The group change recorded for this step; stamp every written row with it. A kind of large rows
   * gives each `LARGE_ROWS_PER_SEQUENCE` of them the next one, as `insertNoteRows` does.
   */
  changeSequence: string
  /**
   * The group plan's caps, `null` for none: a kind whose records a plan counts checks its own. An
   * undo adds nothing and gets none.
   */
  allowances: Readonly<Record<LimitKey, number | null>>
}

/**
 * An import kind: what one kind of file becomes in a group (`docs/imports.md`). The flow owns the
 * upload, the jobs, the records, who may see what, the preview, the save and the undo; a kind says
 * only which files it takes, the fields a row maps to, and how a row is read, checked, written and
 * removed. A product adds one by writing it and listing it in `importKinds` (`./registry.ts`).
 *
 * `V` is one checked row, as `commit` writes it.
 */
export interface ImportKind<V = unknown> {
  /** Its id in the upload and on the stored import, such as `notes`. Never rename it. */
  id: string
  /** What the screens call the records, such as "Notes". */
  label: string
  /** File name endings it takes, lower case with the dot, as `<input accept>` reads them. */
  accept: readonly string[]
  /** The largest file it takes, at most {@link IMPORT_FILE_MAX_BYTES}. */
  maxBytes: number
  /**
   * The plan limits its records count against; none for a kind no plan limits. `commit` still
   * asserts each one itself, against `allowances`.
   */
  planLimits?: ImportPlanLimits
  /** The fields a row can map to. A required one must be mapped before a check or a save. */
  fields: readonly ImportField[]
  /** Whether a member with `role` may create these records in the group. */
  canCreate(role: GroupRole): boolean
  /**
   * Reads the file: its header, its rows and a guessed mapping, or why it cannot be read, in words
   * the person can act on. The bytes are a stranger's: refuse what is past the kind's limits.
   * `context` names the import, its group and its options, in a transaction of the flow's; a kind
   * that needs only the bytes ignores it. Instead of failing, a read may answer
   * {@link needsInput}: the import waits for the person, keeping its file, and new options read it
   * again. The read job, every check and the save all call it, so it answers the same for the same
   * file, options and group data.
   */
  read(
    bytes: Uint8Array,
    context: ImportReadContext,
  ): ImportReadAnswer | Promise<ImportReadAnswer>
  /**
   * Optional. Reads a file sent in parts, of any size, where the installation takes them
   * (`LARGE_IMPORTS`); a kind without it takes only files up to `maxBytes`. As `read`, but holding
   * neither the file nor its rows in memory: `open` starts the bytes again from the first one, so
   * a kind may look through the file before it answers. Throws `ImportError` (`IMPORT_REFUSED`) in
   * words to refuse the file, here or while the rows are read.
   *
   * A save then calls `review` and `commit` once per batch of rows, in one transaction. A `review`
   * must not count the records of earlier batches as saved before: `import_records` lists them
   * under `context.importId`.
   */
  readStream?(
    open: () => AsyncIterable<Uint8Array>,
    context: ImportReadContext,
  ): Promise<ImportStreamRead | ImportNeedsInput>
  /**
   * Checks one row under `mapping`: the value to write, or each problem in words. `options` is
   * what `readOptions` answered, `null` for none.
   */
  check(row: ImportRow, mapping: ImportMapping, options?: unknown): Result<V, string[]>
  /**
   * Optional. Reads the upload's `options` query inside the upload's transaction, after the role
   * check, and answers what is stored and handed to every later step. Throws `ImportError` to
   * refuse, such as `ITEM_NOT_FOUND` for a record of another group. Without it, an upload with
   * options is refused.
   */
  readOptions?(
    tx: postgres.TransactionSql,
    raw: Readonly<Record<string, string>>,
    context: ImportOptionsContext,
  ): Promise<unknown>
  /**
   * Optional. Looks at the database for every checked value: one {@link ImportReview} per value,
   * in the same order. A check answers them; the save runs it again in its own transaction and
   * leaves out the skipped rows, so a second save of the same file can skip what the first wrote.
   * A check runs it in a read-only transaction.
   */
  review?(
    tx: postgres.TransactionSql,
    values: readonly V[],
    context: ImportReviewContext,
  ): Promise<ImportReview[]>
  /**
   * Writes every value, in the flow's transaction, and answers the new records' ids. Throwing
   * rolls the whole save back, so a batch is saved whole or not at all.
   */
  commit(
    tx: postgres.TransactionSql,
    values: readonly V[],
    context: ImportContext,
  ): Promise<string[]>
  /**
   * Removes the records the save made, through the kind's own delete (to the trash where it has
   * one). An id already gone is skipped.
   */
  undo(tx: postgres.TransactionSql, ids: readonly string[], context: ImportContext): Promise<void>
}

const KIND_ID = /^[a-z][a-z0-9-]{0,63}$/
const FIELD_KEY = /^[a-zA-Z][a-zA-Z0-9_]*$/

/**
 * A kind, checked: its id is lower case words joined by `-`, it accepts at least one ending, its
 * size cap is a whole number up to {@link IMPORT_FILE_MAX_BYTES}, its field keys are unique, and no
 * required field is a choice.
 *
 * @throws RangeError naming what is wrong.
 */
export function importKind<V>(kind: ImportKind<V>): ImportKind {
  if (!KIND_ID.test(kind.id)) throw new RangeError(`import kind id is not valid: ${kind.id}`)
  if (kind.accept.length === 0 || kind.accept.some((ending) => !/^\.[a-z0-9]+$/.test(ending))) {
    throw new RangeError(`import kind ${kind.id}: accept must list endings such as ".csv"`)
  }
  if (
    !Number.isSafeInteger(kind.maxBytes) || kind.maxBytes < 1 ||
    kind.maxBytes > IMPORT_FILE_MAX_BYTES
  ) {
    throw new RangeError(`import kind ${kind.id}: maxBytes must be 1 to ${IMPORT_FILE_MAX_BYTES}`)
  }
  const keys = kind.fields.map((field) => field.key)
  if (
    keys.length === 0 || new Set(keys).size !== keys.length ||
    !keys.every((key) => FIELD_KEY.test(key))
  ) {
    throw new RangeError(`import kind ${kind.id}: fields need unique keys such as "title"`)
  }
  const both = kind.fields.find((field) => field.required && field.choice)
  if (both) {
    throw new RangeError(`import kind ${kind.id}: required field ${both.key} cannot be a choice`)
  }
  return Object.freeze({ ...kind }) as ImportKind
}

/** The kind of `id` in `kinds`, or `INVALID_REQUEST`. */
export function kindOf(kinds: readonly ImportKind[], id: string): ImportKind {
  const kind = kinds.find((one) => one.id === id)
  if (!kind) throw new ImportError("INVALID_REQUEST", `Nothing can be imported as ${id}`)
  return kind
}

/** The cell of `row` that `mapping` gives `key`, trimmed; `""` for an unmapped field or a short row. */
export function cellOf(row: ImportRow, mapping: ImportMapping, key: string): string {
  const column = mapping[key]
  return column === undefined ? `` : (row[column] ?? ``).trim()
}

/**
 * Refuses a mapping that names a field the kind lacks or a column past the file's widest row, or
 * leaves a required field unmapped, with `INVALID_REQUEST` in words.
 */
export function assertMapping(kind: ImportKind, mapping: ImportMapping, columns: number): void {
  for (const [key, column] of Object.entries(mapping)) {
    if (!kind.fields.some((field) => field.key === key)) {
      throw new ImportError("INVALID_REQUEST", `${kind.label} have no field "${key}"`)
    }
    if (column >= columns) {
      throw new ImportError("INVALID_REQUEST", `The file has no column ${column + 1}`)
    }
  }
  const missing = kind.fields.find((field) => field.required && mapping[field.key] === undefined)
  if (missing) {
    throw new ImportError("INVALID_REQUEST", `Choose the column that holds ${missing.label}`)
  }
}

/** The number of columns of the widest row or of the header. */
export function columnCount(read: Pick<ImportRead, "columns" | "rows">): number {
  return read.rows.reduce((widest, row) => Math.max(widest, row.length), read.columns?.length ?? 0)
}

/**
 * Checks every row with the kind's `check`: the values a save writes, in file order, and what the
 * person is shown, with at most {@link IMPORT_CHECK_ROWS_MAX} refused rows of at most
 * {@link IMPORT_ROW_ERRORS_MAX} errors each. `before` is how many rows of the file precede `rows`.
 */
export function checkRows(
  kind: ImportKind,
  rows: readonly ImportRow[],
  mapping: ImportMapping,
  options: unknown = null,
  before = 0,
): { values: unknown[]; valueRows: number[]; result: ImportCheckResult } {
  const values: unknown[] = []
  const valueRows: number[] = []
  const refused: ImportCheckResult["rows"] = []
  let withErrors = 0
  rows.forEach((row, index) => {
    const checked = kind.check(row, mapping, options)
    if (checked.ok) {
      values.push(checked.value)
      valueRows.push(before + index + 1)
      return
    }
    withErrors++
    if (refused.length < IMPORT_CHECK_ROWS_MAX) {
      refused.push({
        row: before + index + 1,
        errors: checked.error.slice(0, IMPORT_ROW_ERRORS_MAX),
      })
    }
  })
  return {
    values,
    valueRows,
    result: { rowCount: rows.length, valid: values.length, withErrors, rows: refused },
  }
}

/**
 * Refuses, with `INVALID_REQUEST` in words, choices for a field the kind does not mark `choice`
 * or for a row past the file's `rowCount` (row numbers below 1 never pass the body's schema).
 */
export function assertChoices(kind: ImportKind, choices: ImportChoices, rowCount: number): void {
  for (const [row, fields] of Object.entries(choices)) {
    if (Number(row) < 1 || Number(row) > rowCount) {
      throw new ImportError("INVALID_REQUEST", `The file has no row ${row}`)
    }
    for (const key of Object.keys(fields)) {
      if (!kind.fields.some((field) => field.key === key && field.choice)) {
        throw new ImportError("INVALID_REQUEST", `${kind.label} have no field "${key}" to choose`)
      }
    }
  }
}

/**
 * Refuses, with `INVALID_REQUEST` in words, a `keep` row past the file's `rowCount` or below 1.
 */
export function assertKeep(keep: readonly number[], rowCount: number): void {
  const wrong = keep.find((row) => row < 1 || row > rowCount)
  if (wrong !== undefined) throw new ImportError("INVALID_REQUEST", `The file has no row ${wrong}`)
}

/**
 * Runs the kind's `review` over `values`: one answer per value, in order.
 *
 * @throws Error when the kind answers a different number of reviews, a fault in the kind.
 */
export async function reviewValues(
  kind: ImportKind,
  tx: postgres.TransactionSql,
  values: readonly unknown[],
  context: ImportReviewContext,
): Promise<ImportReview[]> {
  if (!kind.review) throw new Error(`import kind ${kind.id} has no review`)
  const reviews = await kind.review(tx, values, context)
  if (reviews.length !== values.length) {
    throw new Error(
      `import kind ${kind.id}: review answered ${reviews.length} rows for ${values.length}`,
    )
  }
  return reviews
}

/**
 * The values a save writes and what its kind's `commit` gets with each: the rows the review did
 * not skip, and the skipped rows whose skip is `overridable` and whose row number the person put in
 * `keep`, each with its suggestions overlaid with the person's `choices` for its row. Without
 * reviews nothing is skipped and only the choices count. Choices for other rows, and `keep` of a
 * row not skipped or skipped for good, are ignored.
 */
export function valuesToSave(
  values: readonly unknown[],
  valueRows: readonly number[],
  reviews: readonly ImportReview[] | null,
  choices: ImportChoices,
  keep: readonly number[] = [],
): { values: unknown[]; choices: Record<string, string>[]; skipped: number } {
  const kept: unknown[] = []
  const chosen: Record<string, string>[] = []
  const keepRows = new Set(keep)
  values.forEach((value, index) => {
    const review = reviews?.[index]
    if (review?.skip != null && !(review.overridable && keepRows.has(valueRows[index]))) return
    kept.push(value)
    chosen.push({ ...review?.suggestions, ...choices[String(valueRows[index])] })
  })
  return { values: kept, choices: chosen, skipped: values.length - kept.length }
}
