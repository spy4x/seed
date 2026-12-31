/**
 * What the import kinds read from the SPA (`ImportKindApp` in `libs/ui/imports/import-kinds.ts`). Both
 * import views call it first, so a product's kind adds its data here, read with hooks or stores,
 * and the views stay the same (`docs/imports.md`, "Add a kind").
 *
 * @module
 */
import type { ImportKindApp } from "@ui/imports/import-kinds.ts"
import { notesStore } from "../state/notes.ts"
import { notesOn } from "../modules.ts"

/** The modules, data and steps the import kinds need, for the import views. */
export function useImportKindApp(): ImportKindApp {
  return {
    notes: notesOn(),
    showDeletedNotes: () => notesStore.setShowDeleted(true),
  }
}
