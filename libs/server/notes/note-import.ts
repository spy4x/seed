import { type } from "arktype"
import { assertRoomFor } from "@domain/billing"
import { canWrite } from "@domain/groups"
import { IMPORT_SAMPLE_ROWS, ImportError, parseImportRequest } from "@domain/imports"
import { NOTE_IMPORT_KIND, NoteError, parseNoteRequest } from "@domain/notes"
import {
  type CsvParseError,
  decodeTextFile,
  parseCsv,
  readCsvStream,
  SINGLE_BYTE_ENCODINGS,
  sniffCsv,
  type TextFileEncoding,
} from "@spy4x/platform/universal/csv"
import { err, ok } from "@spy4x/platform/universal/result"
import { hasUnstorableTextCharacters } from "@spy4x/platform/universal/text"
import { cellOf, importKind } from "@server/imports/import-kind.ts"
import { insertNoteRows, trashNoteRows } from "./note-rows.ts"
import { PostgresNoteRepository } from "./postgres-note-repository.ts"

/** The most rows one notes file holds, the header not counted. */
export const NOTE_IMPORT_MAX_ROWS = NOTE_IMPORT_KIND.maxRows

/** The most columns a notes file may have. */
export const NOTE_IMPORT_MAX_COLUMNS = 50

/** The largest notes file, in bytes. */
export const NOTE_IMPORT_MAX_BYTES = NOTE_IMPORT_KIND.maxBytes

/** The longest cell, in characters: a note's body. */
const MAX_CELL = 10_000

/** Header names, lower case, that guess each field's column. */
const HEADER_GUESSES: Record<string, RegExp> = {
  title: /^(title|name|subject|heading)$/,
  body: /^(body|text|content|note|notes|description)$/,
}

const noteRowSchema = type({ title: `string`, body: `string` })
const noteOptionsSchema = type({
  "header?": `'true' | 'false'`,
  "encoding?": type.enumerated(...SINGLE_BYTE_ENCODINGS),
  "+": `reject`,
})

type NoteImportOptions = typeof noteOptionsSchema.infer

/** How much decoded text `sniffCsv` looks at. */
const SNIFF_CHARACTERS = 65_536

/**
 * Why the review skips a row whose title a live note of the group has. Two notes may share a
 * title, so the person can import it anyway; a second save of the same file then adds nothing.
 */
export const NOTE_TITLE_TAKEN = `A note with this title exists`

/**
 * Seed's own import kind: notes from a CSV file, one note per row (`docs/imports.md`). The file may
 * be UTF-8, UTF-16 with its byte-order mark, or a single-byte encoding; its delimiter and header
 * are guessed by default. A row needs a title; its body is optional. Cells
 * are stored as the text they are: a cell that looks like a formula or HTML stays that text. The
 * review skips a row whose title a live note of the group has ({@link NOTE_TITLE_TAKEN}), which the
 * person may import anyway. Undo moves the batch's notes to the trash.
 */
export const noteImportKind = importKind<{ title: string; body: string }>({
  id: NOTE_IMPORT_KIND.id,
  label: `Notes`,
  accept: NOTE_IMPORT_KIND.accept,
  maxBytes: NOTE_IMPORT_MAX_BYTES,
  planLimits: NOTE_IMPORT_KIND.planLimits,
  fields: [
    { key: `title`, label: `Title`, required: true },
    { key: `body`, label: `Body` },
  ],
  canCreate: canWrite,
  readOptions(_tx, raw) {
    const options = parseImportRequest(noteOptionsSchema, raw)
    return Promise.resolve(Object.keys(options).length ? options : null)
  },
  read(bytes, context) {
    const options = context.options as NoteImportOptions | null
    const { text } = decodeTextFile(bytes, { fallback: options?.encoding })
    // A binary file named `.csv` decodes to text with NUL bytes, which Postgres cannot store.
    if (hasUnstorableTextCharacters(text)) return err(`The file is not a text file.`)
    const { delimiter, header } = sniffCsv(text)
    const parsed = parseCsv(text, {
      delimiter,
      maxRows: NOTE_IMPORT_MAX_ROWS + 1,
      maxColumns: NOTE_IMPORT_MAX_COLUMNS,
      maxFieldLength: MAX_CELL,
    })
    if (!parsed.ok) return err(csvProblem(parsed.error))
    const { columns, rows } = splitHeader(parsed.value, header, options)
    if (rows.length === 0) return err(`The file has no rows to import.`)
    if (rows.length > NOTE_IMPORT_MAX_ROWS) {
      return err(
        `The file has more than ${NOTE_IMPORT_MAX_ROWS} rows. Split it into smaller files.`,
      )
    }
    return ok({ columns, rows, mapping: guessMapping(columns, rows) })
  },
  async readStream(open, context) {
    const options = context.options as NoteImportOptions | null
    const { encoding, head } = await readHead(open, options?.encoding)
    const { delimiter, header } = sniffCsv(head)
    const all = csvRows(open(), delimiter, encoding)
    const first: string[][] = []
    while (first.length <= IMPORT_SAMPLE_ROWS) {
      const next = await all.next()
      if (next.done) break
      first.push(next.value)
    }
    const { columns, rows } = splitHeader(first, header, options)
    if (rows.length === 0) throw refused(`The file has no rows to import.`)
    return {
      columns,
      mapping: guessMapping(columns, rows),
      rows: (async function* () {
        yield* rows
        yield* all
      })(),
    }
  },
  check(row, mapping) {
    try {
      const note = parseNoteRequest(noteRowSchema, {
        title: cellOf(row, mapping, `title`),
        body: cellOf(row, mapping, `body`),
      })
      return ok({ title: note.title.trim(), body: note.body })
    } catch (error) {
      if (error instanceof NoteError) return err([error.message])
      throw error
    }
  },
  async review(tx, values, context) {
    // Only this group's live notes: a title in another group, or in the trash, skips nothing. Nor
    // does a note an earlier batch of this same save wrote.
    const titles = [...new Set(values.map((value) => value.title))]
    const existing = await tx<{ title: string }[]>`
      SELECT DISTINCT title FROM notes
      WHERE group_id = ${context.groupId} AND deleted_at IS NULL AND title = ANY(${titles})
        AND NOT EXISTS (
          SELECT 1 FROM import_records
          WHERE import_id = ${context.importId} AND record_id = notes.id
        )
    `
    const taken = new Set(existing.map((row) => row.title))
    return values.map((value) =>
      taken.has(value.title)
        ? { skip: NOTE_TITLE_TAKEN, suggestions: {}, overridable: true }
        : { skip: null, suggestions: {} }
    )
  },
  async commit(tx, values, context) {
    const ids = await insertNoteRows(tx, context, values)
    const cap = context.allowances.maxNotes
    if (cap !== null && ids.length > 0) {
      const used = await new PostgresNoteRepository(tx).count(context.groupId) - 1
      assertRoomFor(`maxNotes`, cap, used, context.role)
    }
    return ids
  },
  async undo(tx, ids, context) {
    await trashNoteRows(tx, context, ids)
  },
})

/** The header's cells or `null`, and the rows under it, from the file's first rows or all of them. */
function splitHeader(
  all: string[][],
  sniffed: boolean,
  options: NoteImportOptions | null,
): { columns: string[] | null; rows: string[][] } {
  // The sniffer looks for numbers and dates under a header; a notes file has none, so a first row
  // that names a field is a header too.
  const named = (all[0] ?? []).some((cell) => HEADER_GUESSES.title.test(cell.trim().toLowerCase()))
  const hasHeader = options?.header === undefined ? sniffed || named : options.header === `true`
  const columns = hasHeader ? all[0] ?? null : null
  return { columns, rows: columns ? all.slice(1) : all }
}

function refused(why: string): ImportError {
  return new ImportError(`IMPORT_REFUSED`, why)
}

/**
 * Looks through the whole file once, a chunk at a time, for its encoding, chosen as `decodeTextFile`
 * chooses it, and answers the start of its text. Refuses a file that is not text.
 */
async function readHead(
  open: () => AsyncIterable<Uint8Array>,
  fallback: TextFileEncoding = `windows-1252`,
): Promise<{ encoding: TextFileEncoding; head: string }> {
  let encoding: TextFileEncoding = `utf-8`
  for await (const chunk of open()) {
    // Only a byte-order mark makes it answer UTF-16.
    const marked = decodeTextFile(chunk.subarray(0, 2)).encoding
    if (marked === `utf-16le` || marked === `utf-16be`) encoding = marked
    break
  }
  const head = await decodeHead(open(), encoding)
  if (head !== null) return { encoding, head }
  if (encoding !== `utf-8`) throw refused(`The file is not a text file.`)
  return { encoding: fallback, head: await decodeHead(open(), fallback) ?? `` }
}

/** The start of the text, or `null` when the bytes are not valid `encoding`. */
async function decodeHead(
  chunks: AsyncIterable<Uint8Array>,
  encoding: TextFileEncoding,
): Promise<string | null> {
  const decoder = new TextDecoder(encoding, { fatal: true })
  let head = ``
  const take = (text: string) => {
    if (hasUnstorableTextCharacters(text)) throw refused(`The file is not a text file.`)
    if (head.length < SNIFF_CHARACTERS) head += text.slice(0, SNIFF_CHARACTERS - head.length)
  }
  try {
    for await (const chunk of chunks) take(decoder.decode(chunk, { stream: true }))
    take(decoder.decode())
  } catch (error) {
    if (error instanceof TypeError) return null
    throw error
  }
  return head
}

/** The file's rows on demand, within the kind's column and cell limits. */
async function* csvRows(
  chunks: AsyncIterable<Uint8Array>,
  delimiter: string,
  encoding: TextFileEncoding,
): AsyncGenerator<string[]> {
  const rows = readCsvStream(chunks, {
    delimiter,
    encoding,
    maxColumns: NOTE_IMPORT_MAX_COLUMNS,
    maxFieldLength: MAX_CELL,
  })
  for await (const row of rows) {
    if (!row.ok) throw refused(csvProblem(row.error))
    yield row.value.fields
  }
}

/**
 * Each field's column: a header cell named like it, else the title in the first column and the
 * body in the second, when the file has one.
 */
function guessMapping(columns: string[] | null, rows: readonly string[][]): Record<string, number> {
  if (columns) {
    const mapping: Record<string, number> = {}
    for (const [key, pattern] of Object.entries(HEADER_GUESSES)) {
      const index = columns.findIndex((cell) => pattern.test(cell.trim().toLowerCase()))
      if (index >= 0) mapping[key] = index
    }
    if (mapping.title !== undefined) return mapping
  }
  const wide = (columns?.length ?? 0) > 1 || rows.some((row) => row.length > 1)
  return wide ? { title: 0, body: 1 } : { title: 0 }
}

/** Why the CSV could not be read, in words, with the line a text editor shows. */
function csvProblem(problem: CsvParseError): string {
  switch (problem.type) {
    case `too-many-rows`:
      return `The file has more than ${NOTE_IMPORT_MAX_ROWS} rows. Split it into smaller files.`
    case `too-many-columns`:
      return `Line ${problem.line} has more than ${problem.maxColumns} columns.`
    case `field-too-long`:
      return `A cell on line ${problem.line} is longer than ${problem.maxFieldLength} characters.`
    case `unclosed-quote`:
      return `A quote on line ${problem.line} is never closed.`
    case `malformed`:
      return `Line ${problem.line} is not valid CSV.`
  }
}
