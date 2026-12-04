/**
 * The notes example behind its switch (`NOTES`, `readNotesSetup`): its operations and its routes.
 * Off, none is built, so a note or note-widget operation is refused as an unknown one and their
 * paths answer 404. The buses refuse their commands and queries too (`cqrs/+init.ts`).
 * Tags are no part of it: they stay on whatever `NOTES` says (`index.ts`, `realtimeHub.ts`).
 * Nor are attachments: `attachmentKinds` leaves the notes' kind out while off (`realtimeHub.ts`).
 * Nor is the personal-token API: it stays on, and its list leaves the notes' resource out while off
 * (`features/token-api-resources.ts`).
 *
 * @module
 */

import type { Hono } from "hono"
import type { CommandBus, QueryBus } from "@spy4x/platform/cqrs"
import type { Operations } from "@spy4x/realtime/operations"
import type { Actor } from "@domain/identity"
import type { NotesSetup } from "@server/notes/setup.ts"
import type { APIContext } from "../../_types.ts"
import { createNotesRoute } from "../../routes/notes.ts"
import type { NoteListDependencies } from "./list.ts"
import { createNoteOperations } from "./operations.ts"
import { createNoteWidgetOperations } from "./widgets.ts"

/** What the notes' operations and routes dispatch through. */
export interface NotesFeatureDependencies {
  commandBus: Pick<CommandBus, `execute`>
  queryBus: Pick<QueryBus, `execute`>
  cursor: NoteListDependencies[`cursor`]
  /** Runs after a note is created: a guest's first note gets the reminder to keep it. */
  noteCreated(userId: number): Promise<void>
}

/** What the routes need beside the buses. */
export interface NotesRoutesDependencies extends NotesFeatureDependencies {
  expectedOrigin?: string
}

/**
 * Every note and note-widget operation while the notes are on; none while off.
 * The socket and `POST /api/call` serve the table this joins (`services/realtimeHub.ts`).
 */
export function createNotesOperations(
  setup: NotesSetup,
  { commandBus, queryBus, cursor, noteCreated }: NotesFeatureDependencies,
): Operations<Actor> {
  if (!setup.on) return {}
  return {
    ...createNoteOperations({
      create: async (command) => {
        const created = await commandBus.execute(command)
        await noteCreated(command.data.actor.userId)
        return created
      },
      update: (command) => commandBus.execute(command),
      delete: (command) => commandBus.execute(command),
      restore: (command) => commandBus.execute(command),
      move: (command) => commandBus.execute(command),
      list: (query) => queryBus.execute(query),
      get: (query) => queryBus.execute(query),
      locate: (query) => queryBus.execute(query),
      search: (query) => queryBus.execute(query),
      cursor,
    }),
    ...createNoteWidgetOperations({
      total: (query) => queryBus.execute(query),
      added: (query) => queryBus.execute(query),
      series: (query) => queryBus.execute(query),
    }),
  }
}

/**
 * Mounts the note routes on `app` while the notes are on, and nothing while off. Call it before
 * `/groups`, whose authentication would answer for `/groups/:groupId/notes` otherwise.
 */
export function mountNotesRoutes(
  app: Hono<APIContext>,
  setup: NotesSetup,
  dependencies: NotesRoutesDependencies,
): void {
  if (!setup.on) return
  const { commandBus, queryBus, cursor, noteCreated, expectedOrigin } = dependencies
  app.route(
    "/groups/:groupId/notes",
    createNotesRoute({
      create: async (command) => {
        const created = await commandBus.execute(command)
        await noteCreated(command.data.actor.userId)
        return created
      },
      update: (command) => commandBus.execute(command),
      delete: (command) => commandBus.execute(command),
      restore: (command) => commandBus.execute(command),
      move: (command) => commandBus.execute(command),
      list: (query) => queryBus.execute(query),
      get: (query) => queryBus.execute(query),
      cursor,
      expectedOrigin,
    }),
  )
}
