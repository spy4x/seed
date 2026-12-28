import { Hono } from "hono"
import type { Context, MiddlewareHandler } from "hono"
import {
  GROUP_IMPORT_MAX_BYTES,
  GroupExportCommand,
  type GroupExportResult,
  GroupImportCheckQuery,
  GroupImportCommand,
  GroupImportError,
  type GroupImportResult,
  type GroupImportSummary,
  parseGroupExportQuery,
  parseGroupId,
  parseGroupImportBody,
} from "@domain/groups"
import { JSON_BODY_WRONG_TYPE, readJsonBody } from "@spy4x/server/http/bounded-body"
import { createSameOriginMutationGuard } from "@spy4x/server/http/same-origin"
import { GuestRefusalError } from "@domain/identity"
import { actorFromAuth } from "../cqrs/actor.ts"
import { assertSecondFactorSatisfied } from "../cqrs/session-gate.ts"
import type { APIContext } from "../_types.ts"
import type { OpenUploads } from "../middlewares/open-uploads.ts"
import { groupErrorResponse, GroupFeatureError } from "../features/groups/errors.ts"
import { exportFileResponse } from "../features/groups/export-response.ts"
import type { GroupFileRateLimits } from "../features/groups/file-rate-limits.ts"

/** Room for the name beside the file in an import's body. */
const IMPORT_BODY_EXTRA_BYTES = 4 * 1024

export interface GroupFilesRouteDependencies {
  exportGroup(command: GroupExportCommand): Promise<GroupExportResult>
  check(query: GroupImportCheckQuery): Promise<GroupImportSummary>
  importGroup(command: GroupImportCommand): Promise<GroupImportResult>
  rateLimits: GroupFileRateLimits
  uploads: OpenUploads
  isGuest(userId: number): Promise<boolean>
  /** See `GroupsRouteDependencies.expectedOrigin`. */
  expectedOrigin?: string
}

/**
 * A group's export file and the import of one, under `/api/groups`. HTTP only, never the
 * socket: a file is a download or an upload.
 *
 * - `GET /:groupId/export` streams the owner's file as an attachment: the JSON file an import reads
 *   back, or with `?format=csv` a ZIP of one spreadsheet per aggregate (`&language=` names the
 *   page's language for its headings). Any other `format` is 400 `INVALID_REQUEST`.
 * - `POST /import/check` takes the file as the body and answers what it holds; it writes nothing.
 * - `POST /import` takes `{ name, file }` and creates the new group; 201 with it.
 *
 * A file over `GROUP_IMPORT_MAX_BYTES`, or one that is not JSON, is refused as the import refuses
 * any bad file: 422 `IMPORT_REFUSED` with its `problems`.
 */
export function createGroupFilesRoute(dependencies: GroupFilesRouteDependencies): Hono<APIContext> {
  const requireSameOrigin = createSameOriginMutationGuard<APIContext>({
    expectedOrigin: dependencies.expectedOrigin,
    onReject: (c) =>
      groupErrorResponse(
        c,
        new GroupFeatureError("REQUEST_ORIGIN_INVALID", "Mutation origin check failed"),
      ),
  })
  const { uploads } = dependencies
  const refuseGuest: MiddlewareHandler<APIContext> = async (c, next) => {
    if (await dependencies.isGuest(c.get("auth")!.user.id)) throw new GuestRefusalError("upload")
    await next()
  }
  return new Hono<APIContext>()
    .onError((error, c) => groupErrorResponse(c, error))
    // Each route names the session check itself: this app shares `/api/groups` with the groups
    // route, and a middleware for all its paths would run in front of that route's too.
    .get(
      "/:groupId/export",
      requireAuthentication,
      // Before the budget, so another site cannot spend a person's exports.
      requireAppPage,
      dependencies.rateLimits.exportByUser,
      async (c) => {
        const groupId = parseGroupId(c.req.param("groupId"))
        const { format, language } = parseGroupExportQuery({
          format: c.req.query("format"),
          language: c.req.query("language"),
        })
        const file = await dependencies.exportGroup(
          new GroupExportCommand({
            actor: actorFromAuth(c.get("auth")!),
            groupId,
            format,
            language,
            requestId: c.get("requestId"),
          }),
        )
        return await exportFileResponse(c, file)
      },
    )
    .post(
      "/import/check",
      requireAuthentication,
      requireSameOrigin,
      requireSecondFactor,
      // Before the budget, so a file refused for another in progress does not spend it.
      uploads.limit,
      dependencies.rateLimits.checkByUser,
      async (c) => {
        const file = await readFile(c, GROUP_IMPORT_MAX_BYTES, uploads.deadlineMs)
        return c.json(
          await dependencies.check(
            new GroupImportCheckQuery({ actor: actorFromAuth(c.get("auth")!), file }),
          ),
        )
      },
    )
    .post(
      "/import",
      requireAuthentication,
      requireSameOrigin,
      requireSecondFactor,
      refuseGuest,
      uploads.limit,
      dependencies.rateLimits.importByUser,
      async (c) => {
        const { name, file } = parseGroupImportBody(
          await readFile(
            c,
            GROUP_IMPORT_MAX_BYTES + IMPORT_BODY_EXTRA_BYTES,
            uploads.deadlineMs,
          ),
        )
        const result = await dependencies.importGroup(
          new GroupImportCommand({
            actor: actorFromAuth(c.get("auth")!),
            file,
            name,
            requestId: c.get("requestId"),
            idempotencyKey: c.req.header("idempotency-key"),
          }),
        )
        return c.json(result, 201)
      },
    )
}

/**
 * The JSON body, capped at `maxBytes`. Too large is the "too large" problem and anything that is
 * not JSON the "not an export" problem, so the page words them as it words a bad file. A body not
 * declared as JSON is `INVALID_REQUEST`, which only a client other than the app sends.
 */
async function readFile(
  c: Context<APIContext>,
  maxBytes: number,
  deadlineMs: number,
): Promise<unknown> {
  let refused: Error | undefined
  try {
    return await readJsonBody(c, {
      maxBytes,
      deadlineMs,
      requireJsonContentType: true,
      toError: ({ status }) =>
        refused = status === 413
          ? new GroupImportError([{ kind: "too_large", maxBytes: GROUP_IMPORT_MAX_BYTES }])
          : status === 415
          ? new GroupFeatureError("INVALID_REQUEST", JSON_BODY_WRONG_TYPE)
          : new GroupImportError([{ kind: "not_export" }]),
    })
  } catch (_error) {
    throw refused ?? new GroupImportError([{ kind: "not_export" }])
  }
}

/** A session at all; its strength is the session gate's on the buses, as for every group route. */
/**
 * A GET the mutation guards let through, yet the export writes an audit event in the person's name
 * and hands out the group's data: only the app's own page may ask for it. A missing header is
 * refused too.
 */
const requireAppPage: MiddlewareHandler<APIContext> = async (c, next) => {
  if (c.req.header("sec-fetch-site") !== "same-origin") {
    return groupErrorResponse(
      c,
      new GroupFeatureError("REQUEST_ORIGIN_INVALID", "Export must come from the app"),
    )
  }
  return await next()
}

/** The buses' session check, asked here too so that the file of a session it refuses is not read. */
const requireSecondFactor: MiddlewareHandler<APIContext> = async (c, next) => {
  assertSecondFactorSatisfied(actorFromAuth(c.get("auth")!))
  await next()
}

const requireAuthentication: MiddlewareHandler<APIContext> = async (c, next) => {
  if (!c.get("auth")) {
    return groupErrorResponse(c, new GroupFeatureError("AUTH_REQUIRED", "Missing session"))
  }
  return await next()
}
