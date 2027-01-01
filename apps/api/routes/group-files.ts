import { Hono } from "hono"
import type { Context, MiddlewareHandler } from "hono"
import {
  GROUP_IMPORT_MAX_BYTES,
  GROUP_IMPORT_PART_BYTES,
  GroupError,
  GroupExportCommand,
  type GroupExportResult,
  GroupImportCheckQuery,
  GroupImportCommand,
  GroupImportError,
  GroupImportLimitsQuery,
  type GroupImportResult,
  type GroupImportSummary,
  type GroupImportUpload,
  GroupImportUploadCheckQuery,
  GroupImportUploadDeleteCommand,
  GroupImportUploadImportCommand,
  GroupImportUploadPartCommand,
  GroupImportUploadStartCommand,
  parseGroupExportQuery,
  parseGroupId,
  parseGroupImportBody,
} from "@domain/groups"
import { readBoundedBody } from "@spy4x/net/bounded-body"
import { JSON_BODY_WRONG_TYPE, readJsonBody } from "@spy4x/server/http/bounded-body"
import { createSameOriginMutationGuard } from "@spy4x/server/http/same-origin"
import { isRecord } from "@spy4x/platform/universal/is-record"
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
  limits(query: GroupImportLimitsQuery): Promise<{ maxBytes: number | null }>
  startUpload(command: GroupImportUploadStartCommand): Promise<GroupImportUpload>
  putPart(command: GroupImportUploadPartCommand): Promise<void>
  checkUpload(query: GroupImportUploadCheckQuery): Promise<GroupImportSummary>
  importUpload(command: GroupImportUploadImportCommand): Promise<GroupImportResult>
  deleteUpload(command: GroupImportUploadDeleteCommand): Promise<void>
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
 * A large file goes in parts instead, where `LARGE_IMPORTS` allows it: `GET /import/limits`,
 * `POST /import/uploads` `{ byteSize }`, `PUT /import/uploads/:id/parts/:part` (raw bytes, from 0),
 * `POST /import/uploads/:id/check`, `POST /import/uploads/:id/import` `{ name }` and
 * `DELETE /import/uploads/:id`.
 *
 * `/import/check` and `/import` refuse a file over `GROUP_IMPORT_MAX_BYTES`, or one that is not
 * JSON, as the import refuses any bad file: 422 `IMPORT_REFUSED` with its `problems`.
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
    .get("/import/limits", requireAuthentication, requireSecondFactor, async (c) =>
      c.json(
        await dependencies.limits(
          new GroupImportLimitsQuery({ actor: actorFromAuth(c.get("auth")!) }),
        ),
      ))
    .post(
      "/import/uploads",
      requireAuthentication,
      requireSameOrigin,
      requireSecondFactor,
      refuseGuest,
      uploads.limit,
      // An upload makes at most one group, so starting one is what counts as an import.
      dependencies.rateLimits.importByUser,
      async (c) => {
        const { byteSize } = await readFields(c, ["byteSize"], uploads.deadlineMs)
        if (!Number.isSafeInteger(byteSize) || (byteSize as number) < 1) {
          throw new GroupError("INVALID_REQUEST", "byteSize must be a whole number of at least 1")
        }
        const upload = await dependencies.startUpload(
          new GroupImportUploadStartCommand({
            actor: actorFromAuth(c.get("auth")!),
            byteSize: byteSize as number,
          }),
        )
        return c.json(upload, 201)
      },
    )
    .put(
      "/import/uploads/:id/parts/:part",
      requireAuthentication,
      requireSameOrigin,
      requireSecondFactor,
      refuseGuest,
      uploads.limit,
      async (c) => {
        const part = c.req.param("part")
        if (!/^\d+$/.test(part) || !Number.isSafeInteger(Number(part) * GROUP_IMPORT_PART_BYTES)) {
          throw new GroupError("INVALID_REQUEST", "The part must be a number from 0")
        }
        await dependencies.putPart(
          new GroupImportUploadPartCommand({
            actor: actorFromAuth(c.get("auth")!),
            uploadId: c.req.param("id"),
            part: Number(part),
            bytes: await readPart(c, uploads.deadlineMs),
          }),
        )
        return c.body(null, 204)
      },
    )
    .post(
      "/import/uploads/:id/check",
      requireAuthentication,
      requireSameOrigin,
      requireSecondFactor,
      uploads.limit,
      dependencies.rateLimits.checkByUser,
      async (c) =>
        c.json(
          await dependencies.checkUpload(
            new GroupImportUploadCheckQuery({
              actor: actorFromAuth(c.get("auth")!),
              uploadId: c.req.param("id"),
            }),
          ),
        ),
    )
    .post(
      "/import/uploads/:id/import",
      requireAuthentication,
      requireSameOrigin,
      requireSecondFactor,
      refuseGuest,
      uploads.limit,
      // The app asks again while a long import runs, so asking spends the larger budget.
      dependencies.rateLimits.checkByUser,
      async (c) => {
        const { name } = await readFields(c, ["name"], uploads.deadlineMs)
        if (name !== undefined && typeof name !== "string") {
          throw new GroupError("INVALID_REQUEST", "Group name must be a string")
        }
        const result = await dependencies.importUpload(
          new GroupImportUploadImportCommand({
            actor: actorFromAuth(c.get("auth")!),
            uploadId: c.req.param("id"),
            name: name ?? null,
            requestId: c.get("requestId"),
          }),
        )
        return c.json(result, 201)
      },
    )
    .delete(
      "/import/uploads/:id",
      requireAuthentication,
      requireSameOrigin,
      requireSecondFactor,
      async (c) => {
        await dependencies.deleteUpload(
          new GroupImportUploadDeleteCommand({
            actor: actorFromAuth(c.get("auth")!),
            uploadId: c.req.param("id"),
          }),
        )
        return c.body(null, 204)
      },
    )
}

/** A small JSON object holding at most the keys in `allowed`. */
async function readFields(
  c: Context<APIContext>,
  allowed: readonly string[],
  deadlineMs: number,
): Promise<Record<string, unknown>> {
  const invalid = new GroupError("INVALID_REQUEST", `Expected ${allowed.join(", ")} as JSON`)
  let value: unknown
  try {
    value = await readJsonBody(c, {
      maxBytes: IMPORT_BODY_EXTRA_BYTES,
      deadlineMs,
      requireJsonContentType: true,
      toError: () => invalid,
    })
  } catch (_error) {
    throw invalid
  }
  if (!isRecord(value) || !Object.keys(value).every((key) => allowed.includes(key))) throw invalid
  return value
}

/** One part's bytes. The deadline is inside the proxy's 60 s, and a slow link may pause. */
async function readPart(c: Context<APIContext>, deadlineMs: number): Promise<Uint8Array> {
  if (c.req.header("content-type") !== "application/octet-stream") {
    throw new GroupError("INVALID_REQUEST", "Send the part as application/octet-stream")
  }
  try {
    return await readBoundedBody(c.req.raw, {
      maxBytes: GROUP_IMPORT_PART_BYTES,
      timeoutMs: 55_000,
      deadlineMs: Math.min(deadlineMs, 55_000),
    })
  } catch (_error) {
    throw new GroupError("INVALID_REQUEST", "The part is too long or did not arrive whole")
  }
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
          : status === 408
          ? new GroupFeatureError("UPLOAD_TIMEOUT", "The upload took too long. Try again.")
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
