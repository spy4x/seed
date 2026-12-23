import { paletteRecent } from "@platform/palette-recent.ts"
import { SINGLE_KEYS_KEY } from "@platform/shortcuts.ts"
import { clearWorkerCache } from "./sw-cache.ts"

/**
 * What a sign-out leaves in `localStorage`. None of it is a person's data: the debts that finish
 * the sign-out (the server's sign-out, a deletion the device could not do yet) and the device's own
 * answers (the theme, the language, the dismissed install offer, the single-key shortcuts choice),
 * plus the masked hint of how someone last signed in here, which the sign-in page shows and "Not
 * you? Forget" drops.
 */
export const KEPT_KEYS: ReadonlySet<string> = new Set([
  `auth:sign-out-owed`, // `state/auth-owed-sign-out.ts`
  `offline:owed-deletion`, // `offline/device-memory.ts`
  `offline:kept-queue`, // `offline/device-memory.ts`: an id, whose queue only that person's next sign-in opens
  `offline:signed-out`, // `offline/device-memory.ts`: a chosen sign-out, which a session end in another tab respects
  `theme`, // `state/theme.ts`, the library's default key
  `language`, // `LANGUAGE_STORAGE_KEY` of `@platform/i18n.ts`: the sign-in page speaks it
  `install-prompt-dismissed`, // `install.ts`
  `last-sign-in`, // `state/last-sign-in.ts`
  `app-sign-in:verifier`, // `app-sign-in.ts`: a signed-out start must not drop the sign-in in flight
  SINGLE_KEYS_KEY, // `@platform/shortcuts.ts`: someone who turned single keys off keeps them off
])

/**
 * What a sign-out leaves in this tab's `sessionStorage`: the sign-in and sign-up codes the tab just
 * asked for, so the code step keeps its wait after the reload of a signed-out page, which wipes the
 * device, and the invitation a provider's sign-up comes back for.
 */
const KEPT_SESSION_KEYS: ReadonlySet<string> = new Set([
  `sign-in-code:sent`, // `state/sign-in-code.ts`
  `sign-up-code:sent`, // `state/sign-in-code.ts`
  `sign-up:invitation-next`, // `state/invitation-next.ts`: survives a provider's round trip
  `app-sign-in:opened`, // `app-sign-in.ts`: the app link this tab already followed
])

/**
 * Deletes every `localStorage` key of the app but {@link KEPT_KEYS}, and every `sessionStorage` key
 * but {@link KEPT_SESSION_KEYS}: the selected group, the socket's cursors, the kept time zone, the
 * remembered user, the palette's recent picks. Blocked storage holds nothing to delete, but the
 * palette's picks are forgotten through its own store, which keeps a refused write in memory.
 * It also deletes what the service worker stored beyond the app shell ({@link clearWorkerCache});
 * the promise settles when that is done and never rejects.
 */
export function clearBrowserStorage(): Promise<void> {
  paletteRecent.forget()
  try {
    const keys: string[] = []
    for (let index = 0; index < localStorage.length; index++) keys.push(localStorage.key(index)!)
    for (const key of keys) if (!KEPT_KEYS.has(key)) localStorage.removeItem(key)
  } catch (_blocked) {
    // Nothing is stored where the browser refuses storage.
  }
  try {
    const keys: string[] = []
    for (let index = 0; index < sessionStorage.length; index++) {
      keys.push(sessionStorage.key(index)!)
    }
    for (const key of keys) if (!KEPT_SESSION_KEYS.has(key)) sessionStorage.removeItem(key)
  } catch (_blocked) {
    // As above.
  }
  return clearWorkerCache()
}
