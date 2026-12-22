/**
 * The group's own part of the personal-token API (`/api/v1`, docs/token-api.md), in the token API's
 * resource list always (`features/token-api-resources.ts`): every route reads, so a read-only token
 * may use each.
 *
 * - `GET /groups/:groupId` reads the group's details.
 * - `GET /groups/:groupId/members` lists its members.
 * - `GET /groups/:groupId/changes?after=<n>` answers a page of the changes after a sequence, as a
 *   signed-in device pulls them (docs/offline-data.md).
 * - `GET /groups/:groupId/activity?limit=&cursor=` pages the activity log; only an admin or the
 *   owner may, as the handler decides.
 * - `GET /groups/:groupId/export?format=&language=` streams the export file; only the owner may, as
 *   the handler decides. It spends the owner's export budget, the one their session's exports spend.
 *
 * The group id comes from the path only. Governance (rename, members' roles, invitations, delete…)
 * stays refused: no message of it is named here.
 *
 * @module
 */

import { Hono } from "hono"
import type { Context, MiddlewareHandler } from "hono"
import { type } from "arktype"
import { changesAfterSchema } from "@spy4x/realtime/changes"
import {
  GroupActivityQuery,
  GroupChangesQuery,
  GroupError,
  GroupExportCommand,
  GroupGetQuery,
  GroupMembersQuery,
  parseChangesWindowParam,
  parseGroupExportQuery,
  parseGroupId,
} from "@domain/groups"
import type { APIContext } from "../../_types.ts"
import { type MessageConstructor, TokenNeed } from "../../cqrs/token-scope.ts"
import {
  tokenActorOf,
  type TokenApiContext,
  type TokenApiResource,
} from "../../routes/token-api.ts"
import {
  type GroupActivityDependencies,
  listActivityPage,
  parseActivityLimitParam,
} from "./activity.ts"
import { groupErrorResponse } from "./errors.ts"
import { exportFileResponse } from "./export-response.ts"

/** The group messages a token may send: reads only, the export included (spy4x/seed#708). */
export const GROUP_TOKEN_MESSAGES: ReadonlyMap<MessageConstructor, TokenNeed> = new Map<
  MessageConstructor,
  TokenNeed
>([
  [GroupGetQuery, TokenNeed.READ],
  [GroupMembersQuery, TokenNeed.READ],
  [GroupChangesQuery, TokenNeed.READ],
  [GroupActivityQuery, TokenNeed.READ],
  [GroupExportCommand, TokenNeed.READ],
])

/** What the group's routes need from the app. */
export interface GroupsTokenResourceSetup {
  /** Signs the activity's paging cursors, as for the session's activity route. */
  activityCursor: GroupActivityDependencies[`cursor`]
  /** The per-person export budget the session's export route spends too. */
  exportByUser: MiddlewareHandler<APIContext>
}

/** The group's token resource. */
export function createGroupsTokenResource(
  { activityCursor, exportByUser }: GroupsTokenResourceSetup,
): TokenApiResource {
  return {
    messages: GROUP_TOKEN_MESSAGES,
    // The group answers read only `requestId`, which both contexts carry.
    errorResponse: (c, error) => groupErrorResponse(c as unknown as Context<APIContext>, error),
    routes: ({ commandBus, queryBus }) =>
      new Hono<TokenApiContext>()
        .get(`/groups/:groupId`, async (c) =>
          c.json(
            await queryBus.execute(
              new GroupGetQuery({ actor: tokenActorOf(c), groupId: groupIdOf(c) }),
            ),
          ))
        .get(`/groups/:groupId/members`, async (c) =>
          c.json(
            await queryBus.execute(
              new GroupMembersQuery({ actor: tokenActorOf(c), groupId: groupIdOf(c) }),
            ),
          ))
        .get(`/groups/:groupId/changes`, async (c) => {
          const groupId = groupIdOf(c)
          const after = changesAfterSchema(c.req.query(`after`) ?? ``)
          if (after instanceof type.errors) {
            throw new GroupError(`INVALID_REQUEST`, `after must be a non-negative integer`)
          }
          const window = parseChangesWindowParam(c.req.query(`window`))
          return c.json(
            await queryBus.execute(
              new GroupChangesQuery({ actor: tokenActorOf(c), groupId, after, window }),
            ),
          )
        })
        .get(`/groups/:groupId/activity`, async (c) =>
          c.json(
            await listActivityPage(
              { list: (query) => queryBus.execute(query), cursor: activityCursor },
              tokenActorOf(c),
              groupIdOf(c),
              {
                limit: parseActivityLimitParam(c.req.query(`limit`)),
                cursor: c.req.query(`cursor`),
              },
            ),
          ))
        .get(
          `/groups/:groupId/export`,
          exportByUser,
          async (c) => {
            const groupId = groupIdOf(c)
            const { format, language } = parseGroupExportQuery({
              format: c.req.query(`format`),
              language: c.req.query(`language`),
            })
            const file = await commandBus.execute(
              new GroupExportCommand({
                actor: tokenActorOf(c),
                groupId,
                format,
                language,
                requestId: c.get(`requestId`),
              }),
            )
            return await exportFileResponse(c, file)
          },
        ),
  }
}

function groupIdOf(c: Context<TokenApiContext>): string {
  return parseGroupId(c.req.param(`groupId`))
}
