import { Hono } from "hono"
import { isUuid } from "@spy4x/platform/universal/uuid"
import type { Context, MiddlewareHandler } from "hono"
import { type Note, NoteGetQuery } from "@domain/notes"
import { actorFromAuth } from "../cqrs/actor.ts"
import type { APIContext } from "../_types.ts"
import { noteErrorResponse, NoteFeatureError } from "../features/notes/errors.ts"
import {
  DEFAULT_NOTE_LIST_LIMIT,
  listNotesPage,
  type NoteListDependencies,
} from "../features/notes/list.ts"
import { parseListLimit } from "@api/services/list-limit.ts"

export interface NotesRouteDependencies extends NoteListDependencies {
  get(query: NoteGetQuery): Promise<{ note: Note }>
}

/**
 * The REST reads of a group's notes, mounted at `/api/groups/:groupId/notes`. Like the socket, it
 * parses, names the actor from the session and dispatches on the query bus; who may read is
 * decided by the handlers, never here.
 *
 * - `GET /` lists the notes, newest first: `?limit=1..100&cursor=…`; `deleted=true` lists the
 *   deleted ones instead.
 * - `GET /:noteId` reads one note.
 *
 * No write is here: the session's writes are the `note.*` commands, over the socket or
 * `POST /api/call/<name>` (`features/notes/operations.ts`).
 */
export function createNotesRoute(dependencies: NotesRouteDependencies): Hono<APIContext> {
  return new Hono<APIContext>()
    .onError((error, c) => noteErrorResponse(c, error))
    .use(requireAuthentication)
    .get("/", async (c) => {
      const page = await listNotesPage(dependencies, actorOf(c), groupIdOf(c), {
        limit: parseLimit(c.req.query("limit")),
        cursor: c.req.query("cursor"),
        deleted: parseDeleted(c.req.query("deleted")),
      })
      return c.json(page)
    })
    .get("/:noteId", async (c) => {
      const result = await dependencies.get(
        new NoteGetQuery({ actor: actorOf(c), groupId: groupIdOf(c), id: noteIdOf(c) }),
      )
      return c.json(result)
    })
}

/** Authentication only; the session gate on the buses decides whether the session is strong enough. */
const requireAuthentication: MiddlewareHandler<APIContext> = async (c, next) => {
  if (!c.get("auth")) {
    return noteErrorResponse(c, new NoteFeatureError("AUTH_REQUIRED", "Missing session"))
  }
  return await next()
}

function actorOf(c: Context<APIContext>) {
  return actorFromAuth(c.get("auth")!)
}

function groupIdOf(c: Context<APIContext>): string {
  const groupId = c.req.param("groupId")
  if (!isUuid(groupId)) throw new NoteFeatureError("INVALID_REQUEST", "Group id is invalid")
  return groupId
}

function noteIdOf(c: Context<APIContext>): string {
  const noteId = c.req.param("noteId")
  if (!isUuid(noteId)) throw new NoteFeatureError("INVALID_REQUEST", "Note id is invalid")
  return noteId
}

function parseDeleted(value: string | undefined): boolean {
  if (value === undefined || value === "false") return false
  if (value === "true") return true
  throw new NoteFeatureError("INVALID_REQUEST", "Note list filter is invalid")
}

function parseLimit(value: string | undefined): number {
  return parseListLimit(
    value,
    DEFAULT_NOTE_LIST_LIMIT,
    () => new NoteFeatureError("INVALID_REQUEST", "Note list limit is invalid"),
  )
}
