import type postgres from "postgres"
import { type } from "arktype"
import { Zip, ZipDeflate } from "fflate"
import type { LimitKey } from "@domain/billing"
import {
  GROUP_EXPORT_FORMAT,
  GROUP_EXPORT_VERSION,
  GROUP_IMPORT_ENTRIES_MAX,
  GROUP_IMPORT_PROBLEMS_MAX,
  type GroupExportSettings,
  type GroupFilePart,
  GroupImportError,
  type GroupImportIssue,
  type GroupImportPlace,
  type GroupImportProblem,
  isExportDateInRange,
  legacyExportColor,
  parseGroupColor,
  parseGroupDescription,
  parseGroupEmoji,
  parseGroupName,
  parseGroupTimeZone,
} from "@domain/groups"
import {
  CSV_BYTE_ORDER_MARK,
  type CsvColumn,
  csvHeaderRow,
  csvRow,
} from "@spy4x/platform/universal/csv"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { isRecord } from "@spy4x/platform/universal/is-record"
import { FORM_FIELD } from "@spy4x/validation"

/** Every entity in an export file has an id, which the file's other entities name it by. */
export interface PortableEntry {
  id: string
}

/** What an aggregate's import needs, in the import's own transaction. */
export interface PortableContext {
  /** The new group. */
  groupId: string
  /** The importer, who owns the new group and is written as every entity's creator. */
  actorId: number
  /**
   * The sequence of the change recorded for the import, which every written row is stamped with. An
   * aggregate of large rows gives each `LARGE_ROWS_PER_SEQUENCE` of them the next one.
   */
  changeSequence: string
  /**
   * The new id of the entity of `kind` that the file named `fileId`, for an aggregate imported
   * before this one; `undefined` when the file had none.
   */
  newIdOf(kind: string, fileId: string): string | undefined
}

/**
 * An aggregate's spreadsheet, `<kind>.csv` in the ZIP export. Each column's `header` is an `app`
 * catalog key, translated into the person's language, and its `format` turns the row's field into
 * the cell (a `Date` into its ISO 8601 text). The writer guards every text cell against spreadsheet
 * formulas. Its rows come from `read` when it has one, else from the aggregate's own `read`, so a
 * row type `R` the export entry `E` does not satisfy requires `read`.
 */
export type PortableSpreadsheet<E, R> =
  & {
    columns: readonly CsvColumn<R>[]
    /**
     * The group's rows for the spreadsheet, in pages, when the export entry is not enough: names
     * instead of ids, values worked out at export time, a fixed value in the person's words (`t`).
     */
    read?(
      sql: postgres.Sql,
      groupId: string,
      context: SpreadsheetTranslator,
    ): AsyncIterable<readonly R[]>
  }
  & ([E] extends [R] ? unknown : { read: unknown })

/**
 * An aggregate that joins export and import (`docs/aggregate-lifecycle.md`, "Make it
 * exportable"). The exporter reads it into the file, the importer checks every entry with `parse`
 * and `check` before anything is written, then calls `write` in one transaction, in the order of
 * the registry, so an aggregate other aggregates point at is written first. `R` is the row of its
 * spreadsheet, the entry itself unless the spreadsheet reads its own rows.
 */
export interface PortableAggregate<E extends PortableEntry = PortableEntry, R = E> {
  /** Its key in the file's `aggregates`, such as `notes`. Never rename it: files keep it. */
  kind: string
  /** The nouns its count is said with: `note`, `notes`. */
  one: string
  other: string
  /** The plan cap its count goes under, when a plan limits it; a new group's plan is checked. */
  limit?: LimitKey
  /** Checks one entry of a file and returns it. Throws with a message that says what is wrong. */
  parse(value: unknown): E
  /**
   * `write` may be called several times, each with part of the list, so a large upload never holds
   * the whole list. Ignored for an aggregate with a `check`, which reads every entry at once.
   */
  inBatches?: boolean
  /**
   * Problems by index (`null`: the whole list). `has` finds parsed ids of active kinds in
   * the file, including later lists. Only require references that `write` cannot do without.
   */
  check?(
    entries: readonly E[],
    has: (kind: string, fileId: string) => boolean,
  ): readonly { index: number | null; problem: string; issue?: GroupImportIssue }[]
  /** The group's entities, in pages, for the file. Never a person, a secret or a deleted row. */
  read(sql: postgres.Sql, groupId: string): AsyncIterable<readonly E[]>
  /** Its spreadsheet; left out, the aggregate is not in the ZIP and its `README.txt` says so. */
  csv?: PortableSpreadsheet<E, R>
  /**
   * Writes the entries into the new group under new UUID v7 ids, mapping what they name through
   * `context.newIdOf`, and answers the new id of each by its id in the file.
   */
  write(
    sql: postgres.TransactionSql,
    entries: readonly E[],
    context: PortableContext,
  ): Promise<ReadonlyMap<string, string>>
}

/** Registers a typed aggregate in the registry, which holds them all under one type. */
export function portable<E extends PortableEntry, R = E>(
  aggregate: PortableAggregate<E, R>,
): PortableAggregate {
  return aggregate as unknown as PortableAggregate
}

/** A file that passed every check: the group's settings and each aggregate's entries. */
export interface ParsedGroupFile {
  settings: GroupExportSettings
  /** By kind, in the order of the registry; a kind the file left out has no entries. */
  entries: ReadonlyMap<string, readonly PortableEntry[]>
  /** The switched-off kinds the file holds entries of, counted but never read. */
  skipped: GroupFilePart[]
}

export const FILE_KEYS = ["format", "version", "exportedAt", "group", "aggregates"]
const SETTINGS_KEYS = ["name", "description", "color", "emoji", "timeZone"]
const isoDate = type("string.date.iso")

/** `Note`, from `note`. */
function capitalized(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1)
}

/** The first line of an error's message: arktype puts one problem on each line. */
function messageOf(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error)
  return text.split("\n")[0]
}

/** The first failed field a domain error names, as an import issue; `undefined` for none. */
function issueOf(error: unknown): GroupImportIssue | undefined {
  const fields = error instanceof Error
    ? (error as { fields?: Record<string, { code: string; values?: Record<string, unknown> }> })
      .fields
    : undefined
  const [first] = Object.entries(fields ?? {})
  if (!first) return undefined
  const [path, { code, values = {} }] = first
  const named: Record<string, string | number> = {}
  for (const [name, value] of Object.entries(values)) {
    if (typeof value === "string" || typeof value === "number") named[name] = value
  }
  return {
    code,
    ...(path !== FORM_FIELD && { field: path }),
    ...(Object.keys(named).length > 0 && { values: named }),
  }
}

const FILE: GroupImportPlace = { part: "file" }
const SETTINGS: GroupImportPlace = { part: "settings" }

/**
 * Checks a whole export file against every registered aggregate and answers it parsed, or throws
 * {@link GroupImportError} with the problems found. Reading stops at
 * {@link GROUP_IMPORT_PROBLEMS_MAX} problems, and a list longer than
 * {@link GROUP_IMPORT_ENTRIES_MAX} is refused unread. A file that is not an export, or is from a
 * newer version, is refused before its parts are read. A part of an aggregate in `ignored` (one
 * this app has switched off, such as the notes with `NOTES=false`) is not read: only its length
 * is counted into `skipped`, and a part that is empty or not a list adds nothing there.
 * Nothing here reads the database.
 */
export function parseGroupFile(
  value: unknown,
  aggregates: readonly PortableAggregate[],
  ignored: readonly PortableAggregate[] = [],
): ParsedGroupFile {
  const problems: GroupImportProblem[] = []
  const report = createReport(problems)
  const settings = checkHeader(value, aggregates, ignored, report)
  const parts = (value as Record<string, unknown>).aggregates
  const entries = new Map<string, readonly PortableEntry[]>()
  const skipped: GroupFilePart[] = []
  if (isRecord(parts)) {
    const checkers = new Map<string, ReturnType<typeof entryChecker>>()
    let count = problems.length
    for (const aggregate of aggregates) {
      if (count >= GROUP_IMPORT_PROBLEMS_MAX) break
      const checker = entryChecker(aggregate, true, count)
      checkers.set(aggregate.kind, checker)
      const value = parts[aggregate.kind] ?? []
      if (!Array.isArray(value)) reportNotList(aggregate, checker.report)
      else if (value.length > GROUP_IMPORT_ENTRIES_MAX) {
        reportTooMany(aggregate, value.length, checker.report)
      } else {
        for (const [index, item] of value.entries()) checker.add(item, index)
      }
      count += checker.problems.length
      entries.set(aggregate.kind, checker.parsed)
    }
    finishChecks(checkers, problems)
    for (const { kind, one, other } of ignored) {
      const part = parts[kind]
      const count = Array.isArray(part) ? part.length : 0
      if (count > 0) skipped.push({ kind, count, one, other })
    }
  }

  // Checking stops at GROUP_IMPORT_PROBLEMS_MAX (20) so huge invalid files stay bounded,
  // capping `total` at 20 and the UI's "and k more" line at 15.
  if (problems.length > 0) throw new GroupImportError(problems)
  return { settings: settings!, entries, skipped }
}

/** A report that keeps the first {@link GROUP_IMPORT_PROBLEMS_MAX} problems in `problems`. */
export function createReport(problems: GroupImportProblem[], previous = 0): Report {
  const report: Report = (where, problem, place, issue) => {
    if (!report.full()) {
      problems.push({ kind: "invalid", where, problem, place, ...(issue && { issue }) })
    }
  }
  report.full = () => previous + problems.length >= GROUP_IMPORT_PROBLEMS_MAX
  return report
}

/**
 * Refuses what is not an export this app reads, then reports what is wrong outside the entries:
 * unknown keys, the date, the settings (answered, `null` when unusable) and `aggregates`.
 */
export function checkHeader(
  value: unknown,
  aggregates: readonly PortableAggregate[],
  ignored: readonly PortableAggregate[],
  report: Report,
): GroupExportSettings | null {
  if (!isRecord(value) || value.format !== GROUP_EXPORT_FORMAT) {
    throw new GroupImportError([{ kind: "not_export" }])
  }
  const { version } = value
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) {
    throw new GroupImportError([{ kind: "not_export" }])
  }
  if (version > GROUP_EXPORT_VERSION) throw new GroupImportError([{ kind: "newer_version" }])

  for (const key in value) {
    if (!Object.hasOwn(value, key)) continue
    if (!FILE_KEYS.includes(key)) {
      report("The file", `it holds "${key}", which this app does not know`, FILE, {
        code: "unknownKey",
        values: { key },
      })
      if (report.full()) break
    }
  }
  if (
    isoDate(value.exportedAt) instanceof type.errors ||
    !isExportDateInRange(value.exportedAt as string)
  ) {
    report("The file", "exportedAt must be a date and time", FILE, {
      code: "notDate",
      field: "exportedAt",
    })
  }

  const settings = parseSettings(value.group, report)

  const parts = value.aggregates
  if (!isRecord(parts)) {
    report("The file", "aggregates must be an object", FILE, {
      code: "notObject",
      field: "aggregates",
    })
  } else {
    const known = new Set([...aggregates, ...ignored].map((aggregate) => aggregate.kind))
    for (const kind in parts) {
      if (!Object.hasOwn(parts, kind)) continue
      if (!known.has(kind)) {
        report("The file", `it holds "${kind}", which this app does not know`, FILE, {
          code: "unknownKey",
          values: { key: kind },
        })
        if (report.full()) break
      }
    }
  }
  return settings
}

/**
 * Records one problem: in English (`where`, `problem`) and by code (`place`, `issue`). `full` says
 * the file has as many as it reports, so reading may stop.
 */
export interface Report {
  (where: string, problem: string, place: GroupImportPlace, issue?: GroupImportIssue): void
  full(): boolean
}

function parseSettings(
  value: unknown,
  report: Report,
): GroupExportSettings | null {
  const where = "Group settings"
  if (!isRecord(value)) {
    report(where, "group must be an object", SETTINGS, { code: "notObject", field: "group" })
    return null
  }
  for (const key in value) {
    if (!Object.hasOwn(value, key)) continue
    if (!SETTINGS_KEYS.includes(key)) {
      report(where, `"${key}" is not a setting this app knows`, SETTINGS, {
        code: "unknownKey",
        values: { key },
      })
      if (report.full()) break
    }
  }
  const read = <T>(parse: () => T): T | null => {
    try {
      return parse()
    } catch (error) {
      report(where, messageOf(error), SETTINGS, issueOf(error))
      return null
    }
  }
  const name = read(() => parseGroupName(value.name))
  const description = read(() => parseGroupDescription(value.description ?? ""))
  const color = read(() => parseGroupColor(legacyExportColor(value.color ?? null)))
  const emoji = read(() => parseGroupEmoji(value.emoji ?? null))
  const timeZone = "timeZone" in value ? read(() => parseGroupTimeZone(value.timeZone)) : null
  return name === null
    ? null
    : { name, description: description ?? "", color, emoji, ...(timeZone ? { timeZone } : {}) }
}

/**
 * Checks one aggregate's list entry by entry. `keep` holds the parsed entries, which the checks
 * across entries need. The ids seen are held either way: about 100 MB for a million of them.
 */
export function entryChecker(aggregate: PortableAggregate, keep: boolean, previous = 0) {
  const problems: GroupImportProblem[] = []
  const report = createReport(problems, previous)
  const label = capitalized(aggregate.one)
  const list: GroupImportPlace = { part: aggregate.kind }
  const at = (index: number): GroupImportPlace => ({ part: aggregate.kind, index: index + 1 })
  const parsed: PortableEntry[] = []
  const ids = new Set<string>()
  return {
    ids,
    report,
    problems,
    parsed,
    add(item: unknown, index: number): void {
      if (report.full()) return
      try {
        const entry = aggregate.parse(item)
        if (ids.has(entry.id)) {
          report(
            `${label} ${index + 1}`,
            `another ${aggregate.one} in the file has the same id`,
            at(index),
            { code: "duplicateId" },
          )
        }
        ids.add(entry.id)
        if (keep) parsed.push(entry)
      } catch (error) {
        report(`${label} ${index + 1}`, messageOf(error), at(index), issueOf(error))
      }
    },
    /** The checks across entries read every entry, so they run only once each one is valid. */
    finish(has: (kind: string, fileId: string) => boolean): void {
      if (problems.length) return
      for (const { index, problem, issue } of aggregate.check?.(parsed, has) ?? []) {
        report(
          index === null ? capitalized(aggregate.other) : `${label} ${index + 1}`,
          problem,
          index === null ? list : at(index),
          issue,
        )
      }
    },
  }
}

/**
 * Resolve forward references and collect problems in registry order. At the problem cap a
 * target list may have been cut short, so its missing ids would be misleading.
 */
export function finishChecks(
  checkers: ReadonlyMap<string, ReturnType<typeof entryChecker>>,
  problems: GroupImportProblem[],
): void {
  let count = problems.length
  for (const checker of checkers.values()) count += checker.problems.length
  const has = (kind: string, id: string) => checkers.get(kind)?.ids.has(id) ?? false
  for (const checker of checkers.values()) {
    if (count < GROUP_IMPORT_PROBLEMS_MAX) checker.finish(has)
    problems.push(...checker.problems.slice(0, GROUP_IMPORT_PROBLEMS_MAX - problems.length))
    if (problems.length >= GROUP_IMPORT_PROBLEMS_MAX) break
  }
}

/** Reports a list over {@link GROUP_IMPORT_ENTRIES_MAX}. */
export function reportTooMany(aggregate: PortableAggregate, count: number, report: Report): void {
  report(
    capitalized(aggregate.other),
    `the file holds ${count} ${aggregate.other}, and an import takes at most ` +
      `${GROUP_IMPORT_ENTRIES_MAX}`,
    { part: aggregate.kind },
    { code: "tooManyEntries", values: { count, max: GROUP_IMPORT_ENTRIES_MAX } },
  )
}

/** Reports a part of the file that should hold a list and does not. */
export function reportNotList(aggregate: PortableAggregate, report: Report): void {
  report(
    capitalized(aggregate.other),
    `${aggregate.kind} must be a list`,
    { part: aggregate.kind },
    { code: "notList" },
  )
}

/**
 * What a parsed file holds, in display order: the registry's order reversed, so the entities a
 * person works with (notes) come before the ones they are sorted by (tags).
 */
export function groupFileParts(
  file: ParsedGroupFile,
  aggregates: readonly PortableAggregate[],
): GroupFilePart[] {
  return [...aggregates].reverse().map((aggregate) => ({
    kind: aggregate.kind,
    count: file.entries.get(aggregate.kind)?.length ?? 0,
    one: aggregate.one,
    other: aggregate.other,
  }))
}

/**
 * The text of a group's export file, in pieces: the header and the settings first, then every
 * registered aggregate's entries page by page, so a large group is never held in memory whole.
 */
export async function* writeGroupFile(
  sql: postgres.Sql,
  groupId: string,
  settings: GroupExportSettings,
  aggregates: readonly PortableAggregate[],
  now: Date,
): AsyncGenerator<string> {
  const header = {
    format: GROUP_EXPORT_FORMAT,
    version: GROUP_EXPORT_VERSION,
    exportedAt: now.toISOString(),
    group: settings,
  }
  yield `${JSON.stringify(header).slice(0, -1)},"aggregates":{`
  for (const [position, aggregate] of aggregates.entries()) {
    yield `${position > 0 ? "," : ""}${JSON.stringify(aggregate.kind)}:[`
    let first = true
    for await (const page of aggregate.read(sql, groupId)) {
      if (page.length === 0) continue
      yield `${first ? "" : ","}${page.map((entry) => JSON.stringify(entry)).join(",")}`
      first = false
    }
    yield "]"
  }
  yield "}}"
}

/** What a spreadsheet ZIP writes its headings and its `README.txt` with: the person's words. */
export type SpreadsheetTranslator = Pick<Translator<string>, "t">

/**
 * A group's spreadsheets, as the bytes of one ZIP in pieces: a `<kind>.csv` for every registered
 * aggregate with a `csv` part (UTF-8 with a byte order mark, so spreadsheets read accents, a
 * heading row in the person's language, CRLF rows), then a `README.txt` that names every aggregate
 * left out. Rows go into the ZIP page by page as the `csv` part's `read` gives them, else the
 * aggregate's own `read`, and the compressed bytes are handed on after each page, so a large group
 * is never held whole. Nothing is handed on before the
 * first page is read: a read that fails at once fails the first piece.
 */
export async function* writeGroupSpreadsheets(
  sql: postgres.Sql,
  groupId: string,
  aggregates: readonly PortableAggregate[],
  { t }: SpreadsheetTranslator,
  now: Date,
): AsyncGenerator<Uint8Array> {
  const ready: Uint8Array[] = []
  let failure: Error | null = null
  const zip = new Zip((error, chunk) => {
    if (error) failure = error
    else ready.push(chunk)
  })
  const encoder = new TextEncoder()
  const file = (name: string) => {
    const entry = new ZipDeflate(name, { level: 6 })
    entry.mtime = now
    zip.add(entry)
    return {
      write: (text: string) => entry.push(encoder.encode(text)),
      end: () => entry.push(new Uint8Array(0), true),
    }
  }
  // The compressed bytes so far; the ZIP writes them synchronously as each push goes in.
  const take = (): Uint8Array[] => {
    if (failure) throw failure
    return ready.splice(0)
  }

  for (const aggregate of aggregates) {
    if (!aggregate.csv) continue
    const columns = aggregate.csv.columns.map((column) => ({ ...column, header: t(column.header) }))
    const csv = file(`${aggregate.kind}.csv`)
    csv.write(`${CSV_BYTE_ORDER_MARK}${csvHeaderRow(columns)}\r\n`)
    const rows = aggregate.csv.read?.(sql, groupId, { t }) ?? aggregate.read(sql, groupId)
    for await (const page of rows) {
      csv.write(page.map((entry) => `${csvRow(columns, entry)}\r\n`).join(""))
      yield* take()
    }
    csv.end()
  }

  const missing = aggregates.filter((aggregate) => !aggregate.csv).map(({ kind }) => kind)
  const readme = file("README.txt")
  readme.write(`${t("GroupSpreadsheets.readme")}\n`)
  if (missing.length > 0) {
    readme.write(`\n${t("GroupSpreadsheets.notSpreadsheets")}\n`)
    readme.write(missing.map((kind) => `- ${kind}\n`).join(""))
  }
  readme.end()
  zip.end()
  yield* take()
}
