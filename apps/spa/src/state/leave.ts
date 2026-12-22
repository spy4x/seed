import { createLeaveGuard } from "@spy4x/preact-ui/unsaved-guard"

/**
 * The one leave guard of the SPA, shared by the shell, whose shortcuts, palette and group switch
 * navigate from code, and by the note editor's `UnsavedGuard`, which asks through it.
 */
export const leaveGuard = createLeaveGuard()
