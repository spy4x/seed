/**
 * The notes' part of the personal-token API (`/api/v1`, docs/token-api.md), in the token API's
 * resource list only while the notes are on (`features/token-api-resources.ts`).
 *
 * - `GET /groups/:groupId/notes` lists the group's notes: `?limit=1..100&cursor=…`.
 * - `GET /groups/:groupId/notes/:noteId` reads one note.
 * - `POST /groups/:groupId/notes` creates `{ id, title, body, tagIds? }` (tag ids the group does
 *   not have are ignored): 201, or 200 for a retry of the same create. Accepts an
 *   `Idempotency-Key` header.
 * - `PATCH /groups/:groupId/notes/:noteId` updates `{ title, body, version, tagIds? }`, refused
 *   with `VERSION_CONFLICT` when the note is at another version. Accepts an `Idempotency-Key`.
 *
 * The same four, without the group, are its MCP tools (`mcp-tools.ts`).
 *
 * @module
 */

import { Hono } from "hono"
import type { Context } from "hono"
import { isUuid } from "@spy4x/platform/universal/uuid"
import {
  NoteCreateCommand,
  noteCreateRequestSchema,
  NoteGetQuery,
  NoteListQuery,
  NoteUpdateCommand,
  noteUpdateRequestSchema,
  parseNoteRequest,
} from "@domain/notes"
import type { APIContext } from "../../_types.ts"
import { type MessageConstructor, TokenNeed } from "../../cqrs/token-scope.ts"
import {
  tokenActorOf,
  type TokenApiContext,
  type TokenApiResource,
} from "../../routes/token-api.ts"
import { readFeatureJson } from "../../services/json-body.ts"
import { parseListLimit } from "../../services/list-limit.ts"
import { noteErrorResponse, NoteFeatureError } from "./errors.ts"
import { DEFAULT_NOTE_LIST_LIMIT, listNotesPage, type NoteListDependencies } from "./list.ts"
import { createNoteMcpTools } from "./mcp-tools.ts"

/** The note messages a token may send: reads with any token, writes with a read-write one. */
export const NOTE_TOKEN_MESSAGES: ReadonlyMap<MessageConstructor, TokenNeed> = new Map<
  MessageConstructor,
  TokenNeed
>([
  [NoteListQuery, TokenNeed.READ],
  [NoteGetQuery, TokenNeed.READ],
  [NoteCreateCommand, TokenNeed.WRITE],
  [NoteUpdateCommand, TokenNeed.WRITE],
])

/** The notes' token resource, signing list pages with `cursor`. */
export function createNotesTokenResource(
  cursor: NoteListDependencies[`cursor`],
): TokenApiResource {
  return {
    messages: NOTE_TOKEN_MESSAGES,
    // The note answers read only `requestId`, which both contexts carry.
    errorResponse: (c, error) => noteErrorResponse(c as unknown as Context<APIContext>, error),
    routes: ({ commandBus, queryBus }) =>
      new Hono<TokenApiContext>()
        .get(`/groups/:groupId/notes`, async (c) => {
          const page = await listNotesPage(
            { list: (query) => queryBus.execute(query), cursor },
            tokenActorOf(c),
            groupIdOf(c),
            { limit: parseLimit(c.req.query(`limit`)), cursor: c.req.query(`cursor`) },
          )
          return c.json(page)
        })
        .get(`/groups/:groupId/notes/:noteId`, async (c) => {
          const noteId = c.req.param(`noteId`)
          if (!isUuid(noteId)) throw new NoteFeatureError(`INVALID_REQUEST`, `Note id is invalid`)
          return c.json(
            await queryBus.execute(
              new NoteGetQuery({ actor: tokenActorOf(c), groupId: groupIdOf(c), id: noteId }),
            ),
          )
        })
        .post(`/groups/:groupId/notes`, async (c) => {
          const input = parseNoteRequest(noteCreateRequestSchema, await readJson(c))
          const result = await commandBus.execute(
            new NoteCreateCommand({
              actor: tokenActorOf(c),
              groupId: groupIdOf(c),
              ...input,
              requestId: c.get(`requestId`),
              idempotencyKey: c.req.header(`idempotency-key`),
            }),
          )
          return c.json({ note: result.note }, result.created ? 201 : 200)
        })
        .patch(`/groups/:groupId/notes/:noteId`, async (c) => {
          const noteId = c.req.param(`noteId`)
          if (!isUuid(noteId)) throw new NoteFeatureError(`INVALID_REQUEST`, `Note id is invalid`)
          const input = parseNoteRequest(noteUpdateRequestSchema, await readJson(c))
          return c.json(
            await commandBus.execute(
              new NoteUpdateCommand({
                actor: tokenActorOf(c),
                groupId: groupIdOf(c),
                id: noteId,
                ...input,
                idempotencyKey: c.req.header(`idempotency-key`),
              }),
            ),
          )
        }),
    mcpTools: (buses) => createNoteMcpTools(buses, cursor),
  }
}

function groupIdOf(c: Context<TokenApiContext>): string {
  const groupId = c.req.param(`groupId`)
  if (!groupId || !isUuid(groupId)) {
    throw new NoteFeatureError(`INVALID_REQUEST`, `Group id is invalid`)
  }
  return groupId
}

async function readJson(c: Context<TokenApiContext>): Promise<unknown> {
  return readFeatureJson(c, (message) => new NoteFeatureError(`INVALID_REQUEST`, message))
}

function parseLimit(value: string | undefined): number {
  return parseListLimit(
    value,
    DEFAULT_NOTE_LIST_LIMIT,
    () => new NoteFeatureError(`INVALID_REQUEST`, `Note list limit is invalid`),
  )
}
