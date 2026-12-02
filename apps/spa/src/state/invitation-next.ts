/**
 * The invitation page (`/invite/<token>`) the sign-in or sign-up page was opened for, kept in this
 * tab's `sessionStorage` across a provider's round trip: the API brings the browser back to "Create
 * a new account?" without `next`, and that page must still send the invitation and open its page.
 * Each sign-in or sign-up page writes what it was opened for, so a later page without an invitation
 * forgets it. Blocked storage only loses the invitation, as a sign-up without the link would.
 */

import { checkedNext, isInvitationPath } from "@ui/progressive.tsx"

/** Kept by a sign-out's wipe (`KEPT_SESSION_KEYS` in `modules.ts`): the round trip reloads signed out. */
export const INVITATION_NEXT_KEY = `sign-up:invitation-next`

/** Keeps `next` when it is an invitation's page, and forgets any kept one otherwise. */
export function keepInvitationNext(next: string | null): void {
  try {
    if (isInvitationPath(next)) globalThis.sessionStorage?.setItem(INVITATION_NEXT_KEY, next!)
    else globalThis.sessionStorage?.removeItem(INVITATION_NEXT_KEY)
  } catch (_blocked) {
    // Nothing kept: the provider's sign-up goes on without the invitation.
  }
}

/** The kept invitation page, or `null`; anything else stored there is not trusted. */
export function readInvitationNext(): string | null {
  try {
    const kept = globalThis.sessionStorage?.getItem(INVITATION_NEXT_KEY) ?? null
    const path = kept === null ? null : checkedNext(kept, ``)
    return isInvitationPath(path) ? path : null
  } catch (_blocked) {
    return null
  }
}
