import { type ArkErrors, type } from "arktype"
import type { Command, Query } from "@spy4x/platform/cqrs"
import type { Actor } from "@domain/identity"
import { type GroupColor, GroupError, GroupRole, type GroupSummary } from "./group.ts"
import { canRead } from "./permissions.ts"
import type { MoveAllAllowances } from "./move-all.ts"

/**
 * Exporting a group to one JSON file, and importing such a file as a new group. The owner
 * downloads the file; anyone who may create a group imports it. An import never touches an
 * existing group: it creates a new one, with a new id for every entity in the file. Each aggregate
 * joins by registering itself (`docs/aggregate-lifecycle.md`, "Make it exportable").
 */

/** What the `format` field of every export file says, so an import can tell it is one. */
export const GROUP_EXPORT_FORMAT = "seed.group-export"

/**
 * The version of the file this code writes and reads. A file with a higher number comes from a
 * newer app and is refused; raise it only when an older reader would misread the new file.
 */
export const GROUP_EXPORT_VERSION = 1

/** The earliest timestamp an export file may carry (`1970-01-01T00:00:00.000Z`). */
export const GROUP_EXPORT_DATE_MIN = Date.UTC(1970, 0, 1)

/** The latest timestamp an export file may carry (`2100-01-01T00:00:00.000Z`). */
export const GROUP_EXPORT_DATE_MAX = Date.UTC(2100, 0, 1)

/** Whether a date or ISO string is finite and within the export date bounds. */
export function isExportDateInRange(value: Date | string): boolean {
  const ms = typeof value === "string" ? Date.parse(value) : value.getTime()
  return Number.isFinite(ms) && ms >= GROUP_EXPORT_DATE_MIN && ms <= GROUP_EXPORT_DATE_MAX
}

/**
 * The first own key on `value` not in `allowed`, stopping on the first hit without allocating
 * an `Object.keys` array. Returns `undefined` for non-objects, `null`, arrays, or valid objects.
 */
export function firstUnknownKey(
  value: unknown,
  allowed: ReadonlySet<string>,
): string | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined
  for (const key in value) {
    if (Object.hasOwn(value, key) && !allowed.has(key)) return key
  }
  return undefined
}

/**
 * The six colour names tags and groups had before any `#rrggbb` was allowed, with the hex
 * the migration `2026_11_27_0001_hex_colours.sql` gave each. A version 1 file written before then
 * names its colours this way, so an import reads them through {@link legacyExportColor}.
 */
export const LEGACY_COLORS: Readonly<Record<string, string>> = {
  gray: "#4b5563",
  red: "#b91c1c",
  orange: "#c2410c",
  green: "#15803d",
  blue: "#1d4ed8",
  purple: "#7e22ce",
}

/** A colour from an export file: an old colour name becomes its hex; anything else is unchanged. */
export function legacyExportColor(value: unknown): unknown {
  return typeof value === "string" && Object.hasOwn(LEGACY_COLORS, value)
    ? LEGACY_COLORS[value]
    : value
}

/**
 * The largest file an import takes in one request, in bytes: the 5 MiB ceiling of the API's bounded body reader
 * (`DEFAULT_MAX_BYTES` of `@spy4x/net/bounded-body`), which no other route goes beyond.
 */
export const GROUP_IMPORT_MAX_BYTES = 5 * 1024 * 1024

/**
 * The most problems a refused file reports. The check stops reading the file at this many, so a
 * file of a million bad entries costs no more than one of twenty.
 */
export const GROUP_IMPORT_PROBLEMS_MAX = 20

/**
 * The most entries of one kind a file may hold. A longer list is refused before any entry of it is
 * read: the entries are checked one by one on the API's only thread, and a 5 MiB file can hold
 * about 1.7 million empty ones.
 */
export const GROUP_IMPORT_ENTRIES_MAX = 50_000

/**
 * A large import's file is sent in parts of this many bytes (the last one shorter): within the
 * 1 MB body limit nginx has by default, and small enough for a slow link inside a proxy's 60 s.
 */
export const GROUP_IMPORT_PART_BYTES = 1024 * 1024

/** The most bytes one value of a large file may take, such as one note. */
export const GROUP_IMPORT_VALUE_MAX_BYTES = GROUP_IMPORT_MAX_BYTES

/** The most entries one write of a large import takes, for an aggregate written in batches. */
export const GROUP_IMPORT_BATCH_ENTRIES = 1_000

/** The most source bytes one such write takes, unless a single entry is larger. */
export const GROUP_IMPORT_BATCH_BYTES = 4 * 1024 * 1024

/**
 * Whether this installation imports files of any size. `setting` is `LARGE_IMPORTS`; unset or
 * empty, it is on where there is no billing to sell storage and no public demo to fill the disk.
 */
export function largeImportsOn(
  { setting, billingEnabled, demo }: { setting?: string; billingEnabled: boolean; demo: boolean },
): boolean {
  return setting ? setting === "true" : !billingEnabled && !demo
}

/** The audit and change events an export and an import write. */
export const GROUP_FILE_EVENTS = {
  exported: "group.exported",
  imported: "group.imported",
} as const

/** The group's own settings, as the file holds them: no member, invitation, plan or secret. */
export interface GroupExportSettings {
  name: string
  description: string
  color: GroupColor | null
  emoji: string | null
  /**
   * The group's zone. An export always writes it; a file written before groups had zones has none,
   * and its import takes the importer's zone.
   */
  timeZone?: string
}

/** Why a file cannot be imported. The app words each one; see `libs/ui/groups/group-import-screen.tsx`. */
export type GroupImportProblem =
  /** Not JSON, or JSON that is not a group export. */
  | { kind: "not_export" }
  /** A version this app does not know yet. */
  | { kind: "newer_version" }
  /** Over {@link GROUP_IMPORT_MAX_BYTES}. */
  | { kind: "too_large"; maxBytes: number }
  /**
   * One part of the file is wrong. `where` names it ("Note 3", "Group settings", "Tags") and
   * `problem` says what is wrong with it, both in English for API clients and logs. `place` and
   * `issue` say the same by code, so a screen words them in the person's language.
   */
  | {
    kind: "invalid"
    where: string
    problem: string
    place?: GroupImportPlace
    issue?: GroupImportIssue
  }

/**
 * Where in a file a problem is: the file itself, the group's settings, or one aggregate's list
 * (`part` is its kind, such as `notes`), with `index` counting its entries from 1 when the problem
 * is in one entry.
 */
export interface GroupImportPlace {
  part: string
  index?: number
}

/**
 * What is wrong, by code: an import's own (`unknownKey`, `notList`, `duplicateId`…) or a failed
 * field's (`required`, `maxLength`…), with the values its sentence names and, for a field, its
 * path in the entry.
 */
export interface GroupImportIssue {
  code: string
  field?: string
  values?: Record<string, string | number>
}

/**
 * A file the import refuses. Nothing is written. `problems` holds at most
 * {@link GROUP_IMPORT_PROBLEMS_MAX}, the first ones found; `total` is how many were found before
 * the check stopped reading.
 */
export class GroupImportError extends Error {
  readonly code = "IMPORT_REFUSED"
  constructor(
    public readonly problems: readonly GroupImportProblem[],
    public readonly total: number = problems.length,
  ) {
    super("The file cannot be imported")
    this.name = "GroupImportError"
  }
}

/** One kind of entity in a file, and how many of it, with the nouns its count is said with. */
export interface GroupFilePart {
  kind: string
  count: number
  /** The noun for one, such as `note`. */
  one: string
  /** The noun for any other count, such as `notes`. */
  other: string
}

/**
 * What a checked file holds: the group's name and how many of each kind, in display order.
 * `skipped` lists the kinds this app has switched off (such as the notes with `NOTES=false`) that
 * the file holds entries of: the import leaves them out. It is empty when nothing is left out.
 */
export interface GroupImportSummary {
  name: string
  parts: GroupFilePart[]
  skipped: GroupFilePart[]
}

/**
 * The group an import created, and what went into it. `skipped` lists what it left out, as in
 * {@link GroupImportSummary}.
 */
export interface GroupImportResult {
  group: GroupSummary
  parts: GroupFilePart[]
  skipped: GroupFilePart[]
}

/** Only the owner exports: the file holds everything the group keeps. */
export function canExportGroup(role: GroupRole): boolean {
  return canRead(role) && role === GroupRole.OWNER
}

/**
 * Throws unless `role` may export the group. `null` is a stranger, who is told the group does not
 * exist, so a stranger cannot learn that it does.
 */
export function assertCanExportGroup(role: GroupRole | null): void {
  if (role === null) throw new GroupError("GROUP_NOT_FOUND", "Group not found")
  if (!canExportGroup(role)) {
    throw new GroupError("ROLE_INSUFFICIENT", "Only the owner can export the group")
  }
}

/**
 * The file name of an export: the group's name in lower-case letters and digits joined by dashes,
 * then the UTC date, such as `family-2026-10-21.json`, or `.zip` for the spreadsheets. A name with
 * no such character gives `group-…`. Only those characters reach the name, so it is safe in a
 * `content-disposition` header.
 */
export function groupExportFileName(
  name: string,
  at: Date,
  format: GroupExportFormat = "json",
): string {
  const slug = name.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(
    /[^a-z0-9]+/g,
    "-",
  )
    .replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "")
  return `${slug || "group"}-${at.toISOString().slice(0, 10)}.${format === "csv" ? "zip" : "json"}`
}

/**
 * What an export may be asked for in the query: `format` (`json`, the default, is the file an
 * import reads back; `csv` is a ZIP of one spreadsheet per aggregate) and `language`, the asking
 * page's, which a spreadsheet's headings use when the person saved none. As for a mail, any short
 * tag is accepted and only a known language is used.
 */
const groupExportQuerySchema = type({
  "format?": "'json' | 'csv'",
  "language?": "string <= 35",
})

/** The file an export writes: `json`, or `csv` for the spreadsheets. */
export type GroupExportFormat = "json" | "csv"

/** The export's query, checked: `INVALID_REQUEST` for a format it does not write. */
export function parseGroupExportQuery(
  query: { format?: string; language?: string },
): { format: GroupExportFormat; language?: string } {
  const given = Object.fromEntries(Object.entries(query).filter(([, value]) => value !== undefined))
  const parsed = groupExportQuerySchema(given)
  if (parsed instanceof type.errors) {
    throw new GroupError("INVALID_REQUEST", "format must be json or csv, and language a short tag")
  }
  return { format: parsed.format ?? "json", ...(parsed.language && { language: parsed.language }) }
}

/** The body of `POST /api/groups/import`: the new group's name and the file, as one JSON value. */
export function parseGroupImportBody(value: unknown): { name: string | null; file: unknown } {
  if (
    typeof value !== "object" || value === null || Array.isArray(value) || !("file" in value) ||
    !Object.keys(value).every((key) => key === "file" || key === "name")
  ) {
    throw new GroupError("INVALID_REQUEST", "Expected file, and at most name")
  }
  const { name, file } = value as { name?: unknown; file: unknown }
  if (name !== undefined && typeof name !== "string") {
    throw new GroupError("INVALID_REQUEST", "Group name must be a string")
  }
  return { name: name ?? null, file }
}

/** What an export writes, besides the group: the file's format and the asking page's language. */
export interface GroupExportOptions {
  /** `json` when left out. */
  format?: GroupExportFormat
  /** The asking page's language; the person's saved one wins. Unknown tags are English. */
  language?: string
}

export interface GroupExportPayload extends GroupExportOptions {
  actor: Actor
  groupId: string
  requestId?: string
}

/**
 * The file of an export: its name, its media type, and its content in the pieces it is read in:
 * JSON text, or a ZIP's bytes.
 */
export interface GroupExportResult {
  fileName: string
  contentType: string
  chunks: AsyncIterable<string | Uint8Array>
}

/**
 * Exports a group to one file, JSON or a ZIP of spreadsheets. Only the owner may. It writes the
 * `group.exported` audit event, with the format, before the file starts, so the log says who took
 * the group's data even when the download stops halfway.
 */
export class GroupExportCommand implements Command<GroupExportPayload, GroupExportResult> {
  __resultType?: GroupExportResult
  constructor(public data: GroupExportPayload) {}
}

export interface GroupImportCheckPayload {
  actor: Actor
  /** The file, parsed from JSON; anything else is refused as not an export. */
  file: unknown
}

/**
 * Checks a file the way an import would and says what it holds. It writes nothing. A file the
 * import would refuse is refused with {@link GroupImportError}, and one that does not fit a new
 * group's plan with the plan's refusal.
 */
export class GroupImportCheckQuery implements Query<GroupImportCheckPayload, GroupImportSummary> {
  __resultType?: GroupImportSummary
  constructor(public data: GroupImportCheckPayload) {}
}

export interface GroupImportPayload {
  actor: Actor
  file: unknown
  /** The new group's name; `null` keeps the name in the file. */
  name: string | null
  requestId?: string
  /** Makes a retry of this command safe; see the idempotency middleware on the command bus. */
  idempotencyKey?: string
}

/**
 * Creates a new group from a file, owned by the actor, in one transaction: the group, then each
 * registered aggregate's entities under new ids, with the references between them mapped. It checks
 * the file again first, and refuses as {@link GroupImportCheckQuery} does.
 */
export class GroupImportCommand implements Command<GroupImportPayload, GroupImportResult> {
  __resultType?: GroupImportResult
  constructor(public data: GroupImportPayload) {}
}

/** What an import is given, besides the actor. */
export interface GroupImportInput {
  file: unknown
  /** The new group's name; `null` keeps the name in the file. */
  name: string | null
  requestId?: string
}

/**
 * Where a group's file is made and read. The handler checks who may export first; anyone may
 * import. `allowances` are the caps of the plan a new group starts on (`null`: no cap).
 */
export interface GroupFilePorter {
  /** Throws `GROUP_NOT_FOUND` for a group that is gone. Writes the `group.exported` event. */
  exportGroup(
    groupId: string,
    actorId: number,
    requestId?: string,
    options?: GroupExportOptions,
  ): Promise<GroupExportResult>
  /** Throws {@link GroupImportError}, or a `PlanError` when the file does not fit `allowances`. */
  check(file: unknown, allowances: MoveAllAllowances): GroupImportSummary
  /** Throws as {@link GroupFilePorter.check} does, or `INVALID_REQUEST` for a name it refuses. */
  importGroup(
    input: GroupImportInput,
    actorId: number,
    allowances: MoveAllAllowances,
  ): Promise<GroupImportResult>
}

/**
 * One plain sentence for the first problem arktype found in an entry of an export file, for a
 * person who never saw the file's insides: "the text is missing", not "body must be a string (was
 * missing)". `noun` names the entry ("note"); `labels` names its fields ("body": "text"), and
 * `"tagIds[]"` names one item of a list field.
 */
export function plainEntryProblem(
  errors: ArkErrors,
  noun: string,
  labels: Readonly<Record<string, string>>,
): string {
  const error = errors[0]
  const [key, item] = Array.from(error.path, String)
  if (key === undefined) return `it is not a ${noun}`
  const label = (item === undefined ? labels[key] : labels[`${key}[]`]) ?? `"${key}"`
  if (error.code === "required") return `the ${label} is missing`
  if (error.code === "predicate" && error.expected === "removed") {
    return `it holds "${key}", which a ${noun} does not have`
  }
  if (error.expected === "a string") return `the ${label} must be text`
  if (error.expected === "an array") return `the ${label} must be a list`
  if (error.expected?.startsWith("an ISO 8601")) return `the ${label} must be a date and time`
  if (error.code === "predicate" && error.expected) {
    return `the ${label} must be ${error.expected.replaceAll(`"`, "")}`
  }
  return `the ${label} is not valid`
}

/** Asks the largest file this installation imports; `maxBytes` `null` means any size. */
export class GroupImportLimitsQuery
  implements Query<{ actor: Actor }, { maxBytes: number | null }> {
  __resultType?: { maxBytes: number | null }
  constructor(public data: { actor: Actor }) {}
}

/** An upload of a large file that was just started: send it in parts of `partBytes`. */
export interface GroupImportUpload {
  id: string
  partBytes: number
}

/** Starts the upload of a file of `byteSize` bytes, replacing the person's earlier one. */
export class GroupImportUploadStartCommand
  implements Command<{ actor: Actor; byteSize: number }, GroupImportUpload> {
  __resultType?: GroupImportUpload
  constructor(public data: { actor: Actor; byteSize: number }) {}
}

export interface GroupImportUploadPartPayload {
  actor: Actor
  uploadId: string
  /** From 0. */
  part: number
  bytes: Uint8Array
}

/** Stores or replaces one part of an upload until a successful preview freezes the file. */
export class GroupImportUploadPartCommand implements Command<GroupImportUploadPartPayload, void> {
  __resultType?: void
  constructor(public data: GroupImportUploadPartPayload) {}
}

/** {@link GroupImportCheckQuery} for an uploaded file. */
export class GroupImportUploadCheckQuery
  implements Query<{ actor: Actor; uploadId: string }, GroupImportSummary> {
  __resultType?: GroupImportSummary
  constructor(public data: { actor: Actor; uploadId: string }) {}
}

export interface GroupImportUploadImportPayload {
  actor: Actor
  uploadId: string
  /** The new group's name; `null` keeps the name in the file. */
  name: string | null
  requestId?: string
}

/**
 * {@link GroupImportCommand} for an uploaded file. The upload keeps the result, so a retry answers
 * it and creates nothing; this command takes no idempotency key.
 */
export class GroupImportUploadImportCommand
  implements Command<GroupImportUploadImportPayload, GroupImportResult> {
  __resultType?: GroupImportResult
  constructor(public data: GroupImportUploadImportPayload) {}
}

/** Drops an upload and its parts; one that is gone, or someone else's, is left alone. */
export class GroupImportUploadDeleteCommand
  implements Command<{ actor: Actor; uploadId: string }, void> {
  __resultType?: void
  constructor(public data: { actor: Actor; uploadId: string }) {}
}

/** Keeps the uploaded files and imports them; `userId` owns every upload it touches. */
export interface GroupUploadPorter {
  start(userId: number, byteSize: number): Promise<GroupImportUpload>
  putPart(userId: number, uploadId: string, part: number, bytes: Uint8Array): Promise<void>
  check(
    userId: number,
    uploadId: string,
    allowances: MoveAllAllowances,
  ): Promise<GroupImportSummary>
  /** The result of an upload already imported, else `null`. */
  finished(userId: number, uploadId: string): Promise<GroupImportResult | null>
  importUpload(
    input: { uploadId: string; name: string | null; requestId?: string },
    userId: number,
    allowances: MoveAllAllowances,
  ): Promise<GroupImportResult>
  remove(userId: number, uploadId: string): Promise<void>
}
