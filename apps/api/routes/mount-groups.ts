import type { Hono, MiddlewareHandler } from "hono"
import type { CommandBus, QueryBus } from "@spy4x/platform/cqrs"
import type { APIContext } from "../_types.ts"
import type { OpenUploads } from "../middlewares/open-uploads.ts"
import { groupFileRateLimits } from "../services/group-file-rate-limits.ts"
import { groupListCursor } from "../services/list-cursors.ts"
import { createGroupFilesRoute } from "./group-files.ts"
import { createGroupsRoute, type GroupsRouteDependencies } from "./groups.ts"

/** What the `/groups` file and group management routes need from `index.ts`. */
export interface GroupRoutesMount {
  commandBus: CommandBus
  queryBus: QueryBus
  uploads: OpenUploads
  isGuest: (userId: number) => Promise<boolean>
  passwordLimit: MiddlewareHandler<APIContext>
  confirmedByProvider: GroupsRouteDependencies["confirmedByProvider"]
  expectedOrigin: string
}

/**
 * Builds the group file and group management routers. Mount `files` before `groups` on `/groups`:
 * they share the prefix, and `files` matches none of `groups`'s paths.
 */
export function createGroupRoutes(
  options: GroupRoutesMount,
): { files: Hono<APIContext>; groups: Hono<APIContext> } {
  const { commandBus, queryBus, expectedOrigin } = options
  const files = createGroupFilesRoute({
    exportGroup: (command) => commandBus.execute(command),
    check: (query) => queryBus.execute(query),
    importGroup: (command) => commandBus.execute(command),
    limits: (query) => queryBus.execute(query),
    startUpload: (command) => commandBus.execute(command),
    putPart: (command) => commandBus.execute(command),
    checkUpload: (query) => queryBus.execute(query),
    importUpload: (command) => commandBus.execute(command),
    deleteUpload: (command) => commandBus.execute(command),
    rateLimits: groupFileRateLimits,
    uploads: options.uploads,
    isGuest: options.isGuest,
    expectedOrigin,
  })
  const groups = createGroupsRoute({
    create: (command) => commandBus.execute(command),
    list: (query) => queryBus.execute(query),
    get: (query) => queryBus.execute(query),
    select: (command) => commandBus.execute(command),
    selected: (query) => queryBus.execute(query),
    rename: (command) => commandBus.execute(command),
    updateDetails: (command) => commandBus.execute(command),
    delete: (command) => commandBus.execute(command),
    restore: (command) => commandBus.execute(command),
    deleted: (query) => queryBus.execute(query),
    members: (query) => queryBus.execute(query),
    changes: (query) => queryBus.execute(query),
    setRole: (command) => commandBus.execute(command),
    removeMember: (command) => commandBus.execute(command),
    leave: (command) => commandBus.execute(command),
    transfer: (command) => commandBus.execute(command),
    moveAll: (command) => commandBus.execute(command),
    passwordLimit: options.passwordLimit,
    confirmedByProvider: options.confirmedByProvider,
    cursor: groupListCursor,
    expectedOrigin,
  })
  return { files, groups }
}
