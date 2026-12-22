import { GuestReminderKind } from "@domain/identity"
import { createNoteListCursor, type NoteListCursor } from "@server/notes/note-list-cursor.ts"
import { createNotesRoute } from "../../routes/notes.ts"
import type { FeatureRoute } from "../feature-routes.ts"

/**
 * Builds the note list's cursor codec on first use from `cookieSecret`, so route wiring stays
 * synchronous and tests that never page need no secret.
 */
function createLazyNoteListCursor(cookieSecret: string): NoteListCursor {
  let ready: Promise<NoteListCursor> | null = null
  const cursor = () => (ready ??= createNoteListCursor(cookieSecret))
  return {
    encode: async (userId, groupId, pageKey) => (await cursor()).encode(userId, groupId, pageKey),
    decode: async (token, userId, groupId) => (await cursor()).decode(token, userId, groupId),
  }
}

/**
 * The notes aggregate's REST routes, registered in `apps/api/features/feature-routes.ts`.
 * Off with `NOTES=false`: nothing is mounted, so every note path answers 404.
 */
export const notesFeatureRoute: FeatureRoute = {
  path: `/groups/:groupId/notes`,
  enabled: ({ notes }) => notes.on,
  routes: ({ commandBus, queryBus, cursorSecret, expectedOrigin, remindGuest }) =>
    createNotesRoute({
      create: async (command) => {
        const created = await commandBus.execute(command)
        await remindGuest(command.data.actor.userId, GuestReminderKind.FirstNote)
        return created
      },
      update: (command) => commandBus.execute(command),
      delete: (command) => commandBus.execute(command),
      restore: (command) => commandBus.execute(command),
      move: (command) => commandBus.execute(command),
      list: (query) => queryBus.execute(query),
      get: (query) => queryBus.execute(query),
      cursor: createLazyNoteListCursor(cursorSecret),
      expectedOrigin,
    }),
}
