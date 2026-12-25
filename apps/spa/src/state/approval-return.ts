/**
 * Sends a person who opens a sign-in page while signed in on to the app's approval the page was
 * opened for (`next`), at most once per approval and tab.
 *
 * The app and the server can disagree: the app remembers a user the server no longer lets in, and
 * the approval page sends the browser straight back here. The tab therefore keeps the address it
 * last went on to. The second arrival for the same one stays on the page and shows the form, which
 * replaces the session. The kept address is only ever compared, never opened.
 */
import { useEffect, useState } from "preact/hooks"
import { GUEST_PATHS } from "@ui/auth/guest-keep-screens.tsx"
import { isApprovalPath, readNext } from "@ui/shell/progressive.tsx"

const WENT_ON_KEY = `sign-in:went-on-to`

/**
 * The app's approval a checked `next` leads to, checked again: `next` itself, or the one inside the
 * `/keep?…&next=` address a guest's e-mail step carries (`withKept`). `null` for any other page.
 */
export function approvalIn(next: string | null): string | null {
  const inner = next?.startsWith(`${GUEST_PATHS.keep}?`)
    ? readNext(new URLSearchParams(next.slice(GUEST_PATHS.keep.length)))
    : next
  return isApprovalPath(inner) ? inner : null
}

/**
 * Whether this tab may go on to `next`: not when it just did, and not when blocked storage cannot
 * tell, since that could go round for ever. Says yes once, and keeps that it did.
 */
function mayGoOn(next: string): boolean {
  try {
    if (sessionStorage.getItem(WENT_ON_KEY) === next) return false
    sessionStorage.setItem(WENT_ON_KEY, next)
    return true
  } catch (_blocked) {
    return false
  }
}

/** The approval this page load is signing in for: the form itself goes on to it, once. */
let signingInFor: string | null = null

/** Forgets the sign-in under way, as a page load does; for tests, which share one page. */
export function forgetApprovalSignIn(): void {
  signingInFor = null
}

/**
 * Whether the page should show `signedIn` for a person arriving with `next` (checked). It decides
 * once, as the page opens. The app mounts the page again when the person signs in on it: the form
 * is on its way to `next` by then, so that mount only shows the link.
 */
export function useApprovalReturn(next: string | null, signedIn: boolean): boolean {
  const [goes] = useState(() => {
    if (!isApprovalPath(next)) return null
    if (!signedIn) signingInFor = next
    return signedIn && signingInFor !== next ? mayGoOn(next) : null
  })
  useEffect(() => {
    if (goes) location.replace(next!)
  }, [])
  return signedIn && goes !== false
}
