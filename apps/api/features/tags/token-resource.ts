/**
 * The tags' part of the personal-token API (`/api/v1`, docs/token-api.md), in the token API's
 * resource list whatever `NOTES` says (`features/token-api-resources.ts`): tags stay on without the
 * notes, as their REST route does (`routes.ts`).
 *
 * - `GET /groups/:groupId/tags` lists the group's tags.
 * - `GET /groups/:groupId/tags/:tagId` reads one tag.
 * - `POST /groups/:groupId/tags` creates `{ id, name, color }`: 201, or 200 for a retry of the
 *   same create. Accepts an `Idempotency-Key` header.
 * - `PATCH /groups/:groupId/tags/:tagId` updates `{ name, color, version }`, refused with
 *   `VERSION_CONFLICT` when the tag is at another version. Accepts an `Idempotency-Key`.
 * - `DELETE /groups/:groupId/tags/:tagId?version=<n>` deletes a tag at that version, refused with
 *   `VERSION_CONFLICT` at another one. Accepts an `Idempotency-Key`.
 *
 * The group and tag ids come from the path only: a body naming another group never moves a write.
 * The tags have no MCP tools.
 *
 * @module
 */

import { Hono } from "hono"
import type { Context } from "hono"
import { parseBoundedInteger } from "@spy4x/platform/universal/bounded-integer"
import { isUuid } from "@spy4x/platform/universal/uuid"
import {
  parseTagRequest,
  TagCreateCommand,
  tagCreatePayloadSchema,
  TagDeleteCommand,
  TagGetQuery,
  TagListQuery,
  TagUpdateCommand,
  tagUpdatePayloadSchema,
} from "@domain/tags"
import type { APIContext } from "../../_types.ts"
import { type MessageConstructor, TokenNeed } from "../../cqrs/token-scope.ts"
import {
  tokenActorOf,
  type TokenApiContext,
  type TokenApiResource,
} from "../../routes/token-api.ts"
import { readFeatureJson } from "../../services/json-body.ts"
import { tagErrorResponse, TagFeatureError } from "./errors.ts"

/** The tag messages a token may send: reads with any token, writes with a read-write one. */
export const TAG_TOKEN_MESSAGES: ReadonlyMap<MessageConstructor, TokenNeed> = new Map<
  MessageConstructor,
  TokenNeed
>([
  [TagListQuery, TokenNeed.READ],
  [TagGetQuery, TokenNeed.READ],
  [TagCreateCommand, TokenNeed.WRITE],
  [TagUpdateCommand, TokenNeed.WRITE],
  [TagDeleteCommand, TokenNeed.WRITE],
])

/** The largest tag version: the database keeps it in a 4-byte integer (`tags.version INT4`). */
const MAX_TAG_VERSION = 2_147_483_647

/** The tags' token resource. */
export const TAGS_TOKEN_RESOURCE: TokenApiResource = {
  messages: TAG_TOKEN_MESSAGES,
  // The tag answers read only `requestId`, which both contexts carry.
  errorResponse: (c, error) => tagErrorResponse(c as unknown as Context<APIContext>, error),
  routes: ({ commandBus, queryBus }) =>
    new Hono<TokenApiContext>()
      .get(`/groups/:groupId/tags`, async (c) =>
        c.json(
          await queryBus.execute(
            new TagListQuery({ actor: tokenActorOf(c), groupId: groupIdOf(c) }),
          ),
        ))
      .get(`/groups/:groupId/tags/:tagId`, async (c) => {
        const id = tagIdOf(c)
        return c.json(
          await queryBus.execute(
            new TagGetQuery({ actor: tokenActorOf(c), groupId: groupIdOf(c), id }),
          ),
        )
      })
      .post(`/groups/:groupId/tags`, async (c) => {
        const groupId = groupIdOf(c)
        const input = parseTagRequest(tagCreatePayloadSchema, { ...await readBody(c), groupId })
        const result = await commandBus.execute(
          new TagCreateCommand({
            actor: tokenActorOf(c),
            ...input,
            requestId: c.get(`requestId`),
            idempotencyKey: c.req.header(`idempotency-key`),
          }),
        )
        return c.json({ tag: result.tag }, result.created ? 201 : 200)
      })
      .patch(`/groups/:groupId/tags/:tagId`, async (c) => {
        const groupId = groupIdOf(c)
        const id = tagIdOf(c)
        const input = parseTagRequest(tagUpdatePayloadSchema, { ...await readBody(c), groupId, id })
        return c.json(
          await commandBus.execute(
            new TagUpdateCommand({
              actor: tokenActorOf(c),
              ...input,
              requestId: c.get(`requestId`),
              idempotencyKey: c.req.header(`idempotency-key`),
            }),
          ),
        )
      })
      .delete(`/groups/:groupId/tags/:tagId`, async (c) => {
        const groupId = groupIdOf(c)
        const id = tagIdOf(c)
        const version = parseBoundedInteger(c.req.query(`version`) ?? ``, {
          fallback: 1,
          max: MAX_TAG_VERSION,
        })
        if (version === null) throw new TagFeatureError(`INVALID_REQUEST`, `Tag version is invalid`)
        return c.json(
          await commandBus.execute(
            new TagDeleteCommand({
              actor: tokenActorOf(c),
              groupId,
              id,
              version,
              requestId: c.get(`requestId`),
              idempotencyKey: c.req.header(`idempotency-key`),
            }),
          ),
        )
      }),
}

function tagIdOf(c: Context<TokenApiContext>): string {
  const tagId = c.req.param(`tagId`)
  if (!tagId || !isUuid(tagId)) throw new TagFeatureError(`INVALID_REQUEST`, `Tag id is invalid`)
  return tagId
}

function groupIdOf(c: Context<TokenApiContext>): string {
  const groupId = c.req.param(`groupId`)
  if (!groupId || !isUuid(groupId)) {
    throw new TagFeatureError(`INVALID_REQUEST`, `Group id is invalid`)
  }
  return groupId
}

/** The JSON body, which must be an object: its fields are spread under the path's ids. */
async function readBody(c: Context<TokenApiContext>): Promise<Record<string, unknown>> {
  const body = await readFeatureJson(
    c,
    (message) => new TagFeatureError(`INVALID_REQUEST`, message),
  )
  if (typeof body !== `object` || body === null || Array.isArray(body)) {
    throw new TagFeatureError(`INVALID_REQUEST`, `Request body must be a JSON object`)
  }
  return body as Record<string, unknown>
}
