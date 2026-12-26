import { createLeaveGuard } from "@spy4x/preact-ui/unsaved-guard"

/**
 * The one leave guard of the SPA, shared by the shell, whose shortcuts, palette and group switch
 * navigate from code and whose sign-out leaves the page, and by the `UnsavedGuard` of the note
 * editor, of the blog comment page and of the page that connects an app, which ask through it.
 */
export const leaveGuard = createLeaveGuard()
