import type { CommandHandler, QueryHandler } from "@spy4x/platform/cqrs"
import { InFlightLimit } from "@spy4x/platform/universal/concurrency"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import type { GroupRole } from "@domain/groups"
import {
  assertCanSeeImport,
  IMPORT_REVIEW_ROWS_MAX,
  ImportCancelCommand,
  ImportCheckQuery,
  ImportCommitCommand,
  ImportCreateCommand,
  ImportError,
  ImportGetQuery,
  ImportListQuery,
  ImportMayCreateQuery,
  ImportOptionsCommand,
  ImportStatus,
  type ImportSummary,
  ImportUndoCommand,
} from "@domain/imports"
import {
  assertChoices,
  assertKeep,
  assertMapping,
  checkRows,
  columnCount,
  type ImportKind,
  kindOf,
} from "@server/imports/import-kind.ts"
import {
  assertMayAct,
  noOptions,
  type PostgresImportRepository,
} from "@server/imports/postgres-import-repository.ts"

/** What the import handlers run on. */
export interface ImportHandlerDependencies {
  /** The actor's role in the group, from Postgres; `null` for a stranger. */
  roleOf(groupId: string, userId: number): Promise<GroupRole | null>
  imports: Pick<
    PostgresImportRepository,
    | "assertRoom"
    | "create"
    | "get"
    | "listForUser"
    | "read"
    | "review"
    | "requestCommit"
    | "requestRead"
    | "undo"
    | "cancel"
  >
  kinds: readonly ImportKind[]
  /**
   * Caps the stored-file reads of checks and saves: one check and one save per import at a time,
   * at most {@link IMPORT_READS_MAX} in the process. Keys are `check:<id>` and `commit:<id>`.
   */
  readLimit: InFlightLimit
}

/**
 * Most import files the API reads at once, per process. Each read holds a whole file's rows in
 * memory (up to ~60 MiB for a heavy file); four keep the worst case near a quarter of a 512 MiB
 * container while letting a few households preview at the same time.
 */
export const IMPORT_READS_MAX = 4

/** The read gate of {@link ImportHandlerDependencies}: one per key, {@link IMPORT_READS_MAX} in all. */
export function importReadLimit(): InFlightLimit {
  return new InFlightLimit({ perKey: 1, total: IMPORT_READS_MAX })
}

/**
 * Takes a read slot for one step of an import, or refuses with `IMPORT_BUSY` (429) when that step
 * of that import already runs or the process reads {@link IMPORT_READS_MAX} files.
 */
function enterRead(
  limit: InFlightLimit,
  step: `check` | `commit`,
  importId: string,
): () => void {
  const key = `${step}:${importId}`
  const release = limit.tryEnter(key)
  if (release) return release
  throw new ImportError(
    "IMPORT_BUSY",
    limit.holders(key) > 0
      ? `This import is already being ${
        step === `check` ? `checked` : `saved`
      }. Try again in a moment.`
      : `Too many imports are being read right now. Try again in a moment.`,
  )
}

/** Refuses unsupported options or a wrong file ending before reading or storing the upload. */
function assertUploadInput(
  kind: ImportKind,
  fileName?: string,
  options?: Record<string, string>,
): void {
  if (options !== undefined && !kind.readOptions) throw noOptions(kind)
  if (fileName !== undefined) {
    const name = fileName.toLowerCase()
    if (!kind.accept.some((ending) => name.endsWith(ending))) {
      throw new ImportError(
        "IMPORT_REFUSED",
        `${kind.label} import takes ${kind.accept.join(`, `)} files`,
      )
    }
  }
}

/**
 * Stores an upload: the kind must exist, take the file's ending and size, and the actor must be a
 * member whose role may create its records (checked again inside the write). Options for a kind
 * that reads none are refused before anything is written.
 */
export function createImportCreateHandler(
  { imports, kinds }: ImportHandlerDependencies,
): CommandHandler<ImportCreateCommand> {
  return async ({ data }) => {
    const kind = kindOf(kinds, data.kind)
    assertUploadInput(kind, data.fileName, data.options)
    if (data.file.bytes.byteLength === 0) {
      throw new ImportError("IMPORT_REFUSED", `The file is empty`)
    }
    if (data.file.bytes.byteLength > kind.maxBytes) {
      throw new ImportError(
        "FILE_TOO_LARGE",
        `The file is larger than ${Math.floor(kind.maxBytes / 1024)} KiB`,
      )
    }
    return await imports.create(
      {
        id: uuidV7(),
        groupId: data.groupId,
        kind: kind.id,
        fileName: data.fileName,
        file: data.file.bytes,
        options: data.options,
      },
      data.actor.userId,
      kind,
    )
  }
}

/**
 * The kind, role and plan checks of {@link createImportCreateHandler} on their own, for the upload
 * route to ask before it reads the file. The role comes first: only a member who may import learns
 * what the group's plan allows.
 */
export function createImportMayCreateHandler(
  { roleOf, kinds, imports }: Pick<ImportHandlerDependencies, "roleOf" | "kinds" | "imports">,
): QueryHandler<ImportMayCreateQuery> {
  return async ({ data: { actor: { userId }, groupId, kind: id, fileName, options } }) => {
    const kind = kindOf(kinds, id)
    const role = assertMayAct(await roleOf(groupId, userId), kind, userId, userId)
    assertUploadInput(kind, fileName, options)
    await imports.assertRoom(kind, groupId, role)
  }
}

/** One import, to its starter and the group's admins; anyone else is told it does not exist. */
export function createImportGetHandler(
  dependencies: ImportHandlerDependencies,
): QueryHandler<ImportGetQuery> {
  return async ({ data }) =>
    await visible(dependencies, data.groupId, data.importId, data.actor.userId)
}

/** The actor's own imports in a group they belong to. */
export function createImportListHandler(
  { roleOf, imports }: ImportHandlerDependencies,
): QueryHandler<ImportListQuery> {
  return async ({ data }) => {
    assertCanSeeImport(
      await roleOf(data.groupId, data.actor.userId),
      data.actor.userId,
      data.actor.userId,
    )
    return { imports: await imports.listForUser(data.groupId, data.actor.userId) }
  }
}

/**
 * Checks every row of a read import under a mapping and answers the refused ones, capped; saves
 * nothing. A kind with a `review` also answers the first valid rows with its review of each, in a
 * read-only transaction. Only someone who could save it may check it.
 */
export function createImportCheckHandler(
  dependencies: ImportHandlerDependencies,
): QueryHandler<ImportCheckQuery> {
  return async ({ data }) => {
    const role = await dependencies.roleOf(data.groupId, data.actor.userId)
    const found = await visible(dependencies, data.groupId, data.importId, data.actor.userId, role)
    const kind = kindOf(dependencies.kinds, found.kind)
    if (!kind.canCreate(role!)) {
      throw new ImportError("ROLE_INSUFFICIENT", `Your role cannot add ${kind.label.toLowerCase()}`)
    }
    if (found.status !== ImportStatus.READY) {
      throw new ImportError(
        "VERSION_CONFLICT",
        `Only a read import that is not saved can be checked`,
      )
    }
    // The file's rows stay in memory until the answer is built, so the slot is held until then.
    const release = enterRead(dependencies.readLimit, `check`, found.id)
    try {
      const read = await dependencies.imports.read(kind, found)
      if (!read.ok) throw new ImportError("IMPORT_REFUSED", read.error)
      assertMapping(kind, data.mapping, columnCount(read.value))
      const { values, valueRows, result } = checkRows(
        kind,
        read.value.rows,
        data.mapping,
        found.options,
      )
      if (!kind.review) return result
      const shown = values.slice(0, IMPORT_REVIEW_ROWS_MAX)
      const reviews = shown.length === 0 ? [] : await dependencies.imports.review(kind, shown, {
        importId: found.id,
        groupId: data.groupId,
        actorId: data.actor.userId,
        role: role!,
        options: found.options,
      })
      return {
        ...result,
        reviews: reviews.map(({ skip, suggestions, overridable }, index) => ({
          row: valueRows[index],
          cells: [...read.value.rows[valueRows[index] - 1]],
          skip,
          suggestions,
          overridable: overridable === true,
        })),
      }
    } finally {
      release()
    }
  }
}

/**
 * Saves a read import under a mapping, the person's choices and the rows they keep: the commit job
 * writes the rows. The mapping, the choices and `keep` are checked against the kind and the file
 * first, so a wrong column, a field that is not a choice or a row past the file is a 400 here and never a failed import; the
 * repository then checks who may save it again, on the locked group.
 */
export function createImportCommitHandler(
  dependencies: ImportHandlerDependencies,
): CommandHandler<ImportCommitCommand> {
  return async ({ data }) => {
    const found = await visible(dependencies, data.groupId, data.importId, data.actor.userId)
    if (found.status === ImportStatus.READY) {
      const kind = kindOf(dependencies.kinds, found.kind)
      const release = enterRead(dependencies.readLimit, `commit`, found.id)
      try {
        const read = await dependencies.imports.read(kind, found)
        if (read.ok) assertMapping(kind, data.mapping, columnCount(read.value))
      } finally {
        release()
      }
      if (data.choices) assertChoices(kind, data.choices, found.rowCount ?? 0)
      if (data.keep) assertKeep(data.keep, found.rowCount ?? 0)
    }
    return await dependencies.imports.requestCommit(
      data.groupId,
      data.importId,
      data.actor.userId,
      data.mapping,
      data.choices,
      data.keep,
    )
  }
}

/**
 * Answers what an import's read asked for with new options, and queues the read again. Who may do
 * it is who may save it: the uploader or a group admin whose role creates the kind's records,
 * checked again on the locked group, where the kind's `readOptions` reads the options as at the
 * upload. A kind that reads no options is refused before anything is written.
 */
export function createImportOptionsHandler(
  dependencies: ImportHandlerDependencies,
): CommandHandler<ImportOptionsCommand> {
  return async ({ data }) => {
    const found = await visible(dependencies, data.groupId, data.importId, data.actor.userId)
    const kind = kindOf(dependencies.kinds, found.kind)
    if (!kind.readOptions) throw noOptions(kind)
    return await dependencies.imports.requestRead(
      data.groupId,
      data.importId,
      data.actor.userId,
      data.options,
    )
  }
}

/**
 * Removes a saved import's records, in the request, in one transaction. The repository checks who
 * may undo it again, on the locked group.
 */
export function createImportUndoHandler(
  dependencies: ImportHandlerDependencies,
): CommandHandler<ImportUndoCommand> {
  return async ({ data }) => {
    await visible(dependencies, data.groupId, data.importId, data.actor.userId)
    return await dependencies.imports.undo(data.groupId, data.importId, data.actor.userId)
  }
}

/**
 * Deletes an unsaved import with its file. The repository checks who may cancel it (who may save
 * it) and its status again, on the locked group.
 */
export function createImportCancelHandler(
  dependencies: ImportHandlerDependencies,
): CommandHandler<ImportCancelCommand> {
  return async ({ data }) => {
    await visible(dependencies, data.groupId, data.importId, data.actor.userId)
    await dependencies.imports.cancel(data.groupId, data.importId, data.actor.userId)
  }
}

/** The import, or the same "not found" for one that does not exist and one the actor may not see. */
async function visible(
  { roleOf, imports }: ImportHandlerDependencies,
  groupId: string,
  importId: string,
  userId: number,
  known?: GroupRole | null,
): Promise<ImportSummary> {
  const role = known === undefined ? await roleOf(groupId, userId) : known
  assertCanSeeImport(role, userId, userId)
  const found = await imports.get(groupId, importId)
  if (!found) throw new ImportError("ITEM_NOT_FOUND", "Import not found")
  assertCanSeeImport(role, found.userId, userId)
  return found
}
