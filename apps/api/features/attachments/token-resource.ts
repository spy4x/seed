/**
 * A note's files in the personal-token API (`/api/v1`, docs/token-api.md), in the token API's
 * resource list only while the notes and the files are on (`features/token-api-resources.ts`).
 *
 * - `GET /groups/:groupId/notes/:noteId/attachments` lists the note's files and the group's room.
 * - `POST /groups/:groupId/notes/:noteId/attachments` signs an upload of `{ name, contentType,
 *   size }` and answers `{ id, url, headers }`. Accepts an `Idempotency-Key`.
 * - `POST /groups/:groupId/attachments/:id/confirm` adds the uploaded file once its bytes are at
 *   the signed URL. Accepts an `Idempotency-Key`.
 * - `POST /groups/:groupId/attachments/:id/cancel` drops an upload that will not be confirmed.
 * - `GET /groups/:groupId/attachments/:id/download` answers `{ url }`, a five-minute link.
 * - `DELETE /groups/:groupId/attachments/:id` removes a file. Accepts an `Idempotency-Key`.
 *
 * Each route dispatches the message `/api/call`'s `attachment.*` dispatches, checked by the same
 * schemas (`parseAttachmentRequest`) and answered with the same error codes (`toRequestError`).
 * The group and note ids come from the path only, and the kind from the notes' registration,
 * never the request. The files have no MCP tools.
 *
 * @module
 */

import { Hono } from "hono"
import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import { IdempotencyError } from "@spy4x/server/idempotency"
import {
  AttachmentCancelCommand,
  attachmentCancelPayloadSchema,
  AttachmentConfirmCommand,
  attachmentConfirmPayloadSchema,
  attachmentDownloadPayloadSchema,
  AttachmentDownloadQuery,
  AttachmentError,
  attachmentListPayloadSchema,
  AttachmentListQuery,
  AttachmentRemoveCommand,
  attachmentRemovePayloadSchema,
  AttachmentSignCommand,
  attachmentSignPayloadSchema,
  parseAttachmentRequest,
} from "@domain/attachments"
import { PlanError } from "@domain/billing"
import type { ErrorReason } from "@domain/errors"
import { noteAttachmentKind } from "@server/notes/attachment-kind.ts"
import { type MessageConstructor, TokenNeed } from "../../cqrs/token-scope.ts"
import {
  tokenActorOf,
  type TokenApiContext,
  type TokenApiResource,
} from "../../routes/token-api.ts"
import {
  codeForStatus,
  DemoResetError,
  errorResponse,
  UNEXPECTED_ERROR_MESSAGE,
  unhandledErrorResponse,
} from "../../services/error-response.ts"
import { readFeatureJson } from "../../services/json-body.ts"
import { toRequestError } from "../../services/realtime.ts"

/** The attachment messages a token may send: reads with any token, writes with a read-write one. */
export const ATTACHMENT_TOKEN_MESSAGES: ReadonlyMap<MessageConstructor, TokenNeed> = new Map<
  MessageConstructor,
  TokenNeed
>([
  [AttachmentListQuery, TokenNeed.READ],
  [AttachmentDownloadQuery, TokenNeed.READ],
  [AttachmentSignCommand, TokenNeed.WRITE],
  [AttachmentConfirmCommand, TokenNeed.WRITE],
  [AttachmentCancelCommand, TokenNeed.WRITE],
  [AttachmentRemoveCommand, TokenNeed.WRITE],
])

const { name: kind, recordField } = noteAttachmentKind

/** `payload` checked as `/api/call` checks a note attachment's: the note's id is `noteId`. */
const parse = <S extends Parameters<typeof parseAttachmentRequest>[0]>(
  schema: S,
  payload: unknown,
) => parseAttachmentRequest(schema, payload, recordField)

/** The notes' attachments' token resource. */
export const NOTE_ATTACHMENTS_TOKEN_RESOURCE: TokenApiResource = {
  messages: ATTACHMENT_TOKEN_MESSAGES,
  errorResponse: (c, error) => {
    if (error instanceof IdempotencyError && error.code === `KEY_REUSED`) {
      return errorResponse(c, codeForStatus(422), {
        message: error.message,
        reason: `IDEMPOTENCY_KEY_REUSED`,
        status: 422,
      })
    }
    const typed = toRequestError(error)
    if (!typed) {
      if (error instanceof DemoResetError || error instanceof HTTPException) {
        return unhandledErrorResponse(c, error)
      }
      return errorResponse(c, `internal`, {
        message: UNEXPECTED_ERROR_MESSAGE,
        reason: `INTERNAL_ERROR`,
      })
    }
    return errorResponse(c, typed.code, {
      message: typed.message,
      reason: typed.reason as ErrorReason | undefined,
      fields: typed.fields,
      details: typed.details,
      // A plan refusal is 402 on every token route, as a note's (`features/notes/errors.ts`).
      status: error instanceof PlanError ? 402 : undefined,
    })
  },
  routes: ({ commandBus, queryBus }) =>
    new Hono<TokenApiContext>()
      .get(`/groups/:groupId/notes/:noteId/attachments`, async (c) => {
        const input = parse(attachmentListPayloadSchema, c.req.param())
        return c.json(
          await queryBus.execute(
            new AttachmentListQuery({ actor: tokenActorOf(c), ...input, kind }),
          ),
        )
      })
      .post(`/groups/:groupId/notes/:noteId/attachments`, async (c) => {
        const input = parse(attachmentSignPayloadSchema, { ...await readBody(c), ...c.req.param() })
        return c.json(
          await commandBus.execute(
            new AttachmentSignCommand({
              actor: tokenActorOf(c),
              ...input,
              kind,
              idempotencyKey: c.req.header(`idempotency-key`),
            }),
          ),
        )
      })
      .post(`/groups/:groupId/attachments/:id/confirm`, async (c) => {
        const input = parse(attachmentConfirmPayloadSchema, c.req.param())
        return c.json(
          await commandBus.execute(
            new AttachmentConfirmCommand({
              actor: tokenActorOf(c),
              ...input,
              kind,
              requestId: c.get(`requestId`),
              idempotencyKey: c.req.header(`idempotency-key`),
            }),
          ),
        )
      })
      .post(`/groups/:groupId/attachments/:id/cancel`, async (c) => {
        const input = parse(attachmentCancelPayloadSchema, c.req.param())
        return c.json(
          await commandBus.execute(
            new AttachmentCancelCommand({ actor: tokenActorOf(c), ...input, kind }),
          ),
        )
      })
      .get(`/groups/:groupId/attachments/:id/download`, async (c) => {
        const input = parse(attachmentDownloadPayloadSchema, c.req.param())
        return c.json(
          await queryBus.execute(
            new AttachmentDownloadQuery({ actor: tokenActorOf(c), ...input, kind }),
          ),
        )
      })
      .delete(`/groups/:groupId/attachments/:id`, async (c) => {
        const input = parse(attachmentRemovePayloadSchema, c.req.param())
        return c.json(
          await commandBus.execute(
            new AttachmentRemoveCommand({
              actor: tokenActorOf(c),
              ...input,
              kind,
              requestId: c.get(`requestId`),
              idempotencyKey: c.req.header(`idempotency-key`),
            }),
          ),
        )
      }),
}

/** The JSON body, which must be an object: its fields are spread under the path's ids. */
async function readBody(c: Context<TokenApiContext>): Promise<Record<string, unknown>> {
  const body = await readFeatureJson(
    c,
    (message) => new AttachmentError(`INVALID_REQUEST`, message),
  )
  if (typeof body !== `object` || body === null || Array.isArray(body)) {
    throw new AttachmentError(`INVALID_REQUEST`, `Request body must be a JSON object`)
  }
  return body as Record<string, unknown>
}
