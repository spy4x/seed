import { Hono } from "hono"
import type { Context, MiddlewareHandler } from "hono"
import { isUuid } from "@spy4x/platform/universal/uuid"
import { PayloadTooLargeError, readBoundedBody } from "@spy4x/net/bounded-body"
import { createSameOriginMutationGuard } from "@spy4x/server/http/same-origin"
import { type Actor, GuestRefusalError } from "@domain/identity"
import {
  IMPORT_FILE_MAX_BYTES,
  ImportCancelCommand,
  ImportCheckQuery,
  type ImportCheckResult,
  importCommitBodySchema,
  ImportCommitCommand,
  ImportCreateCommand,
  ImportError,
  ImportGetQuery,
  ImportListQuery,
  importMappingBodySchema,
  ImportMayCreateQuery,
  ImportOptionsCommand,
  type ImportSummary,
  ImportUndoCommand,
  importUpload,
  importUploadQuerySchema,
  parseImportFileName,
  parseImportOptions,
  parseImportOptionsBody,
  parseImportRequest,
} from "@domain/imports"
import { readFeatureJson } from "@api/services/json-body.ts"
import { actorFromAuth } from "../cqrs/actor.ts"
import type { APIContext } from "../_types.ts"
import type { OpenUploads } from "../middlewares/open-uploads.ts"
import { importErrorResponse, ImportFeatureError } from "../features/imports/errors.ts"

export interface ImportsRouteDependencies {
  uploads: OpenUploads
  isGuest(userId: number): Promise<boolean>
  mayCreate(query: ImportMayCreateQuery): Promise<void>
  create(command: ImportCreateCommand): Promise<ImportSummary>
  list(query: ImportListQuery): Promise<{ imports: ImportSummary[] }>
  get(query: ImportGetQuery): Promise<ImportSummary>
  check(query: ImportCheckQuery): Promise<ImportCheckResult>
  commit(command: ImportCommitCommand): Promise<ImportSummary>
  options(command: ImportOptionsCommand): Promise<ImportSummary>
  undo(command: ImportUndoCommand): Promise<ImportSummary>
  cancel(command: ImportCancelCommand): Promise<void>
  /** The origin the browser sends; see `GroupsRouteDependencies.expectedOrigin`. */
  expectedOrigin?: string
}

/**
 * A group's imports, mounted at `/api/groups/:groupId/imports` (docs/imports.md). HTTP only, never
 * the socket: a file is an upload. Who may see and act is decided by the handlers, never here; the
 * upload asks them before it reads the file.
 *
 * - `POST /?kind=<kind>&name=<file name>&options=<JSON>` takes the file as the body, at most
 *   `IMPORT_FILE_MAX_BYTES`; 201 with the import, which a job then reads. `options` is optional,
 *   for a kind that reads them.
 * - `GET /` lists the person's own imports in the group, newest first.
 * - `GET /:importId` answers one import with its preview.
 * - `POST /:importId/check` takes `{ mapping }` and answers every refused row, capped, and the
 *   kind's review of the valid rows when it has one; saves nothing.
 * - `POST /:importId/commit` takes `{ mapping, choices?, keep? }` and queues the save; 202 with the import.
 * - `POST /:importId/options` takes `{ options }`, the same object an upload's `options` query
 *   takes, answers an import that needs input and queues its read again; 202 with the import.
 * - `POST /:importId/undo` removes the records the save made.
 * - `DELETE /:importId` cancels an import that is read but not saved: deletes it with its file;
 *   204 with no body.
 *
 * Writes need the web app's origin and accept an `Idempotency-Key` header.
 */
export function createImportsRoute(dependencies: ImportsRouteDependencies): Hono<APIContext> {
  const requireSameOrigin = createSameOriginMutationGuard<APIContext>({
    expectedOrigin: dependencies.expectedOrigin,
    onReject: (c) =>
      importErrorResponse(
        c,
        new ImportFeatureError("REQUEST_ORIGIN_INVALID", "Mutation origin check failed"),
      ),
  })
  const requireMayUpload: MiddlewareHandler<APIContext> = async (c, next) => {
    const actor = actorOf(c)
    if (await dependencies.isGuest(actor.userId)) throw new GuestRefusalError("upload")
    const query = uploadQueryOf(c)
    const fileName = parseImportFileName(query.name)
    const options = parseImportOptions(c.req.query("options"))
    await dependencies.mayCreate(
      new ImportMayCreateQuery({
        actor,
        groupId: groupIdOf(c),
        kind: query.kind,
        fileName,
        options,
      }),
    )
    await next()
  }
  return new Hono<APIContext>()
    .onError((error, c) => importErrorResponse(c, error))
    .use(requireAuthentication)
    .post("/", requireSameOrigin, requireMayUpload, dependencies.uploads.limit, async (c) => {
      const groupId = groupIdOf(c)
      const query = uploadQueryOf(c)
      const fileName = parseImportFileName(query.name)
      const options = parseImportOptions(c.req.query("options"))
      const file = await importUpload(await readFile(c, dependencies.uploads.deadlineMs))
      const created = await dependencies.create(
        new ImportCreateCommand({
          actor: actorOf(c),
          groupId,
          kind: query.kind,
          fileName,
          file,
          options,
          requestId: c.get("requestId"),
          idempotencyKey: c.req.header("idempotency-key"),
        }),
      )
      return c.json(created, 201)
    })
    .get("/", async (c) => {
      return c.json(
        await dependencies.list(new ImportListQuery({ actor: actorOf(c), groupId: groupIdOf(c) })),
      )
    })
    .get("/:importId", async (c) => {
      return c.json(await dependencies.get(new ImportGetQuery(refOf(c))))
    })
    .post("/:importId/check", requireSameOrigin, async (c) => {
      const ref = refOf(c)
      const { mapping } = parseImportRequest(importMappingBodySchema, await readJson(c))
      return c.json(await dependencies.check(new ImportCheckQuery({ ...ref, mapping })))
    })
    .post("/:importId/commit", requireSameOrigin, async (c) => {
      const ref = refOf(c)
      const { mapping, choices, keep } = parseImportRequest(
        importCommitBodySchema,
        await readJson(c),
      )
      const result = await dependencies.commit(
        new ImportCommitCommand({
          ...ref,
          mapping,
          choices,
          keep,
          requestId: c.get("requestId"),
          idempotencyKey: c.req.header("idempotency-key"),
        }),
      )
      return c.json(result, 202)
    })
    .post("/:importId/options", requireSameOrigin, async (c) => {
      const options = parseImportOptionsBody(await readJson(c))
      const result = await dependencies.options(
        new ImportOptionsCommand({
          ...refOf(c),
          options,
          requestId: c.get("requestId"),
          idempotencyKey: c.req.header("idempotency-key"),
        }),
      )
      return c.json(result, 202)
    })
    .post("/:importId/undo", requireSameOrigin, async (c) => {
      const result = await dependencies.undo(
        new ImportUndoCommand({
          ...refOf(c),
          requestId: c.get("requestId"),
          idempotencyKey: c.req.header("idempotency-key"),
        }),
      )
      return c.json(result)
    })
    .delete("/:importId", requireSameOrigin, async (c) => {
      await dependencies.cancel(
        new ImportCancelCommand({
          ...refOf(c),
          requestId: c.get("requestId"),
          idempotencyKey: c.req.header("idempotency-key"),
        }),
      )
      return c.body(null, 204)
    })
}

/** The upload's bytes, at most {@link IMPORT_FILE_MAX_BYTES}; a declared larger body is not read. */
async function readFile(c: Context<APIContext>, deadlineMs: number): Promise<Uint8Array> {
  const tooLarge = () =>
    new ImportError(
      "FILE_TOO_LARGE",
      `The file is larger than ${IMPORT_FILE_MAX_BYTES / 1024 / 1024} MiB`,
    )
  try {
    return await readBoundedBody(c.req.raw, { maxBytes: IMPORT_FILE_MAX_BYTES, deadlineMs })
  } catch (error) {
    if (error instanceof PayloadTooLargeError) throw tooLarge()
    throw new ImportError("IMPORT_REFUSED", `The file did not arrive whole. Try again.`)
  }
}

/** Authentication only; the session gate on the bus decides whether the session is strong enough. */
const requireAuthentication: MiddlewareHandler<APIContext> = async (c, next) => {
  if (!c.get("auth")) {
    return importErrorResponse(c, new ImportFeatureError("AUTH_REQUIRED", "Missing session"))
  }
  return await next()
}

function readJson(c: Context<APIContext>): Promise<unknown> {
  return readFeatureJson(c, (message) => new ImportFeatureError("INVALID_REQUEST", message))
}

function actorOf(c: Context<APIContext>): Actor {
  return actorFromAuth(c.get("auth")!)
}

function uploadQueryOf(c: Context<APIContext>) {
  return parseImportRequest(importUploadQuerySchema, {
    kind: c.req.query("kind"),
    name: c.req.query("name"),
  })
}

function groupIdOf(c: Context<APIContext>): string {
  const groupId = c.req.param("groupId")
  if (!groupId || !isUuid(groupId)) {
    throw new ImportFeatureError("INVALID_REQUEST", "Group id is invalid")
  }
  return groupId
}

function refOf(c: Context<APIContext>): { actor: Actor; groupId: string; importId: string } {
  const importId = c.req.param("importId")
  if (!importId || !isUuid(importId)) {
    throw new ImportFeatureError("INVALID_REQUEST", "Import id is invalid")
  }
  return { actor: actorOf(c), groupId: groupIdOf(c), importId }
}
