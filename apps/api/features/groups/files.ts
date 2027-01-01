import type { CommandHandler, QueryHandler } from "@spy4x/platform/cqrs"
import {
  assertCanExportGroup,
  GROUP_IMPORT_MAX_BYTES,
  GroupExportCommand,
  type GroupFilePorter,
  GroupImportCheckQuery,
  GroupImportCommand,
  GroupImportError,
  GroupImportLimitsQuery,
  GroupImportUploadCheckQuery,
  GroupImportUploadDeleteCommand,
  GroupImportUploadImportCommand,
  GroupImportUploadPartCommand,
  GroupImportUploadStartCommand,
  type GroupRole,
  type GroupUploadPorter,
  type MoveAllAllowances,
} from "@domain/groups"
import type { FreeGroupCap } from "./free-group-cap.ts"

/** What the export and import handlers run on. */
export interface GroupFileHandlerDependencies {
  /** The actor's role in the group, from Postgres; `null` for a stranger. */
  roleOf(groupId: string, userId: number): Promise<GroupRole | null>
  porter: GroupFilePorter
  /** The caps an imported file must fit (`importLimitsOf` of `@domain/billing`). */
  newGroupAllowances(): MoveAllAllowances
  /**
   * An imported group starts on the free plan, so the importer must have room for one more: among
   * the Free groups they own, then among their stored Free imports.
   */
  freeGroupCap: FreeGroupCap
}

export interface GroupUploadHandlerDependencies extends GroupFileHandlerDependencies {
  uploads: GroupUploadPorter
  /** Whether files of any size are imported (`largeImportsOn` of `@domain/groups`). */
  largeImports(): boolean
}

/**
 * Only the owner exports. A stranger is told the group does not exist; any other member is refused
 * with `ROLE_INSUFFICIENT`, before anything is read.
 */
export function createGroupExportHandler(
  dependencies: GroupFileHandlerDependencies,
): CommandHandler<GroupExportCommand> {
  return async ({ data }) => {
    assertCanExportGroup(await dependencies.roleOf(data.groupId, data.actor.userId))
    return await dependencies.porter.exportGroup(data.groupId, data.actor.userId, data.requestId, {
      format: data.format,
      language: data.language,
    })
  }
}

/** Anyone who may create a group may check a file: it reads no group and writes nothing. */
export function createGroupImportCheckHandler(
  dependencies: GroupFileHandlerDependencies,
): QueryHandler<GroupImportCheckQuery> {
  return ({ data }) =>
    Promise.resolve(dependencies.porter.check(data.file, dependencies.newGroupAllowances()))
}

/** Anyone who may create a group may import one: the new group is theirs, and nothing else moves. */
export function createGroupImportHandler(
  dependencies: GroupFileHandlerDependencies,
): CommandHandler<GroupImportCommand> {
  return async ({ data }) => {
    await dependencies.freeGroupCap(data.actor.userId)
    return await dependencies.porter.importGroup(
      { file: data.file, name: data.name, requestId: data.requestId },
      data.actor.userId,
      dependencies.newGroupAllowances(),
    )
  }
}

export function createGroupImportLimitsHandler(
  dependencies: GroupUploadHandlerDependencies,
): QueryHandler<GroupImportLimitsQuery> {
  return () =>
    Promise.resolve({ maxBytes: dependencies.largeImports() ? null : GROUP_IMPORT_MAX_BYTES })
}

/** Applies the current setting even if the upload began before large imports were disabled. */
function requireLargeImports(dependencies: GroupUploadHandlerDependencies): void {
  if (!dependencies.largeImports()) {
    throw new GroupImportError([{ kind: "too_large", maxBytes: GROUP_IMPORT_MAX_BYTES }])
  }
}

export function createGroupImportUploadStartHandler(
  dependencies: GroupUploadHandlerDependencies,
): CommandHandler<GroupImportUploadStartCommand> {
  return async ({ data }) => {
    requireLargeImports(dependencies)
    return await dependencies.uploads.start(data.actor.userId, data.byteSize)
  }
}

export function createGroupImportUploadPartHandler(
  dependencies: GroupUploadHandlerDependencies,
): CommandHandler<GroupImportUploadPartCommand> {
  return async ({ data }) => {
    requireLargeImports(dependencies)
    await dependencies.uploads.putPart(data.actor.userId, data.uploadId, data.part, data.bytes)
  }
}

export function createGroupImportUploadCheckHandler(
  dependencies: GroupUploadHandlerDependencies,
): QueryHandler<GroupImportUploadCheckQuery> {
  return async ({ data }) => {
    requireLargeImports(dependencies)
    return await dependencies.uploads.check(
      data.actor.userId,
      data.uploadId,
      dependencies.newGroupAllowances(),
    )
  }
}

/** A finished upload answers its result before the group cap, which its own group may fill. */
export function createGroupImportUploadImportHandler(
  dependencies: GroupUploadHandlerDependencies,
): CommandHandler<GroupImportUploadImportCommand> {
  return async ({ data }) => {
    const { actor: { userId }, uploadId, name, requestId } = data
    const done = await dependencies.uploads.finished(userId, uploadId)
    if (done) return done
    requireLargeImports(dependencies)
    await dependencies.freeGroupCap(userId)
    return await dependencies.uploads.importUpload(
      { uploadId, name, requestId },
      userId,
      dependencies.newGroupAllowances(),
    )
  }
}

export function createGroupImportUploadDeleteHandler(
  dependencies: GroupUploadHandlerDependencies,
): CommandHandler<GroupImportUploadDeleteCommand> {
  return async ({ data }) => await dependencies.uploads.remove(data.actor.userId, data.uploadId)
}
