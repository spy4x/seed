import { homePath, TAG_PATHS } from "@ui/shell/progressive.tsx"
import { notesOn, reviewConflicts } from "../modules.ts"
import { selectionStore } from "../state/selection.ts"

/** What "Review changes" acts on; a test passes its own. */
export interface ReviewPorts {
  /** Asks the group's conflict chooser to take focus the next time it shows. */
  review: (groupId: string) => void
  select: (groupId: string) => Promise<void>
  notesOn: () => boolean
}

const appPorts: ReviewPorts = {
  review: reviewConflicts,
  select: (groupId) => selectionStore.select(groupId),
  notesOn,
}

/**
 * "Review changes", in the sign-out dialog and on a line of the sync strip: selects `groupId`,
 * whose conflict chooser then takes focus, and opens the page that shows its conflicts with their
 * choices: the notes list, or the tags list with the notes off, where only tags are queued. With
 * no group named, it only opens that page.
 */
export function reviewChanges(
  groupId: string | null,
  navigate: (href: string) => void,
  ports: ReviewPorts = appPorts,
): void {
  if (groupId) {
    ports.review(groupId)
    void ports.select(groupId)
  }
  navigate(ports.notesOn() ? homePath() : TAG_PATHS.list)
}
