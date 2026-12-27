import { createLeaveGuard } from "@spy4x/preact-ui/unsaved-guard"

/**
 * The shell asks the active page's `UnsavedGuard` before a shortcut, palette choice or sign-out
 * leaves the page, or a group switch could discard a draft even on the same page.
 * The note, tag and group editors, blog comment form, app connection,
 * API token and invitation pages all use this guard.
 */
export const leaveGuard = createLeaveGuard()
