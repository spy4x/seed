import { homePath, TAG_PATHS } from "@ui/progressive.tsx"
import { notesOn, reviewConflicts } from "../modules.ts"
import { selectionStore } from "../state/selection.ts"

/**
 * "Review changes", in the sign-out dialog and on a line of the sync strip: selects `groupId`,
 * whose conflict chooser then takes focus, and opens the page that shows its conflicts with their
 * choices: the notes list, or the tags list with the notes off, where only tags are queued. With
 * no group named, it only opens that page.
 */
export function reviewChanges(groupId: string | null, navigate: (href: string) => void): void {
  if (groupId) {
    reviewConflicts(groupId)
    void selectionStore.select(groupId)
  }
  navigate(notesOn() ? homePath() : TAG_PATHS.list)
}
