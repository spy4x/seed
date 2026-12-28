/**
 * The one thing the demo's banner asks a guest to try. A product replaces this file with its own
 * task: its page, its sentence and whether the data it needs is there.
 *
 * Seed's: open one of the sample notes. The list is the app's first page, so the task's own page
 * is a note's, not the list.
 *
 * @module
 */

import { NOTE_PATHS } from "@ui/shell/progressive.tsx"
import { notesOn } from "./modules.ts"
import type { GuestTask } from "./state/guest.ts"
import { notesStore } from "./state/notes.ts"
import { selectionStore } from "./state/selection.ts"

export const guestTask: GuestTask = {
  isPage: (path) => path.startsWith(`${NOTE_PATHS.list}/`) && path !== NOTE_PATHS.new,
  read() {
    const groupId = selectionStore.groupId.value
    // Only what the notes pages already loaded: the banner starts no read of its own.
    const note = notesStore.groupId.value === groupId ? notesStore.notes.value[0] : undefined
    if (!notesOn() || !groupId || !note) return null
    return { href: NOTE_PATHS.note(note.id), message: `GuestScreens.demoTask` }
  },
}
