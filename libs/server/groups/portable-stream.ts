import {
  GROUP_IMPORT_BATCH_BYTES,
  GROUP_IMPORT_BATCH_ENTRIES,
  GROUP_IMPORT_ENTRIES_MAX,
  GROUP_IMPORT_VALUE_MAX_BYTES,
  type GroupExportSettings,
  type GroupFilePart,
  GroupImportError,
  type GroupImportProblem,
} from "@domain/groups"
import { isRecord } from "@spy4x/platform/universal/is-record"
import { JsonStreamError, readJsonStream } from "@spy4x/platform/universal/json-stream"
import {
  checkHeader,
  createReport,
  entryChecker,
  FILE_KEYS,
  type PortableAggregate,
  reportNotList,
  reportTooMany,
} from "./portable.ts"

/** What the check of a large file keeps: no entry, only where each list starts and its length. */
export interface CheckedGroupStream {
  settings: GroupExportSettings
  /** By kind, each list the file holds, switched-off kinds included. */
  lists: ReadonlyMap<string, { offset: number; count: number }>
  /** The switched-off kinds the file holds entries of, counted but never read. */
  skipped: GroupFilePart[]
}

/** Whether `aggregate` may be written in several calls; a check across entries needs them all. */
export function writtenInBatches(aggregate: PortableAggregate): boolean {
  return Boolean(aggregate.inBatches) && !aggregate.check
}

/** A malformed document is not an export; the refusal never quotes the file. */
async function* events(
  chunks: AsyncIterable<Uint8Array>,
  walk: (path: readonly string[]) => boolean,
  trailing: "refuse" | "ignore",
) {
  try {
    yield* readJsonStream(chunks, {
      walk,
      trailing,
      maxValueBytes: GROUP_IMPORT_VALUE_MAX_BYTES,
    })
  } catch (error) {
    if (error instanceof JsonStreamError) throw new GroupImportError([{ kind: "not_export" }])
    throw error
  }
}

/** Sets an own property, so that a key such as `__proto__` stays a key. */
function setKey(target: object, key: string, value: unknown): void {
  Object.defineProperty(target, key, { value, enumerable: true, writable: true })
}

/**
 * `parseGroupFile` for a file read as a stream: the same rules and the same problems in the same
 * order, without holding the file. A list written in batches has no limit on its entries.
 */
export async function checkGroupStream(
  chunks: AsyncIterable<Uint8Array>,
  aggregates: readonly PortableAggregate[],
  ignored: readonly PortableAggregate[] = [],
): Promise<CheckedGroupStream> {
  const states = new Map(aggregates.map((aggregate) => {
    const problems: GroupImportProblem[] = []
    const report = createReport(problems)
    const held = !writtenInBatches(aggregate)
    const checker = entryChecker(aggregate, report, Boolean(aggregate.check))
    return [aggregate.kind, { aggregate, problems, report, held, checker }]
  }))
  const lists = new Map<string, { offset: number; count: number }>()
  const known = new Set([...states.keys(), ...ignored.map(({ kind }) => kind)])
  // The file without its entries, for the checks `parseGroupFile` makes outside them.
  let file: unknown
  let parts: unknown

  const walk = (path: readonly string[]) =>
    path.length === 0 || (path[0] === "aggregates" && path.length <= 2)
  for await (const event of events(chunks, walk, "refuse")) {
    const { path } = event
    if (event.kind === "item") {
      const list = path.length === 2 ? lists.get(path[1]) : undefined
      if (!list) continue
      list.count++
      const state = states.get(path[1])
      if (!state || (state.held && event.index >= GROUP_IMPORT_ENTRIES_MAX)) continue
      state.checker.add(event.value, event.index)
      continue
    }
    const value = event.kind === "value" ? event.value : event.container === "list" ? [] : {}
    if (path.length === 0) file = value
    else if (path.length === 1) {
      if (path[0] === "aggregates") parts = value
      // Unknown names are reported by checkHeader. Never retain their potentially large values.
      if (isRecord(file)) setKey(file, path[0], FILE_KEYS.includes(path[0]) ? value : undefined)
    } else if (path.length === 2 && isRecord(parts)) {
      if (!known.has(path[1])) {
        setKey(parts, path[1], undefined)
        continue
      }
      setKey(parts, path[1], value)
      if (event.kind === "open" && event.container === "list") {
        lists.set(path[1], { offset: event.offset, count: 0 })
      }
    }
  }

  const problems: GroupImportProblem[] = []
  const report = createReport(problems)
  const settings = checkHeader(file, aggregates, ignored, report)
  const skipped: GroupFilePart[] = []
  if (isRecord(parts)) {
    for (const { aggregate, checker, held, report: own, problems: found } of states.values()) {
      if (report.full()) break
      const { kind } = aggregate
      const count = lists.get(kind)?.count ?? 0
      if (!Array.isArray(parts[kind] ?? [])) reportNotList(aggregate, own)
      else if (held && count > GROUP_IMPORT_ENTRIES_MAX) {
        found.length = 0
        reportTooMany(aggregate, count, own)
      } else checker.finish()
      for (const problem of found) {
        if (problem.kind !== "invalid") continue
        report(problem.where, problem.problem, problem.place!, problem.issue)
      }
    }
    for (const { kind, one, other } of ignored) {
      const count = lists.get(kind)?.count ?? 0
      if (count > 0) skipped.push({ kind, count, one, other })
    }
  }
  if (problems.length > 0) throw new GroupImportError(problems)
  return { settings: settings!, lists, skipped }
}

/**
 * The entries of the list that `chunks` start with, in the batches they are written in: at most
 * `GROUP_IMPORT_BATCH_ENTRIES` of them and `GROUP_IMPORT_BATCH_BYTES` of source, or all at once
 * unless `batched`. Always at least one batch, empty for an empty list.
 */
export async function* readGroupBatches(
  chunks: AsyncIterable<Uint8Array>,
  batched: boolean,
): AsyncGenerator<unknown[]> {
  let batch: unknown[] = []
  let size = 0
  let yielded = false
  for await (const event of events(chunks, (path) => path.length === 0, "ignore")) {
    if (event.kind !== "item") continue
    if (
      batched && batch.length > 0 &&
      (batch.length === GROUP_IMPORT_BATCH_ENTRIES ||
        size + event.bytes > GROUP_IMPORT_BATCH_BYTES)
    ) {
      yield batch
      yielded = true
      batch = []
      size = 0
    }
    batch.push(event.value)
    size += event.bytes
  }
  if (batch.length > 0 || !yielded) yield batch
}
