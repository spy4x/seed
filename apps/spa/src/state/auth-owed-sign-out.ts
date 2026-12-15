import type { ApiSuccessResponse } from "@domain/identity"
import { browserStorage } from "@spy4x/platform/browser/storage"
import type { KeyValueStore } from "@spy4x/platform/universal/key-value-store"
import { apiFetch } from "./api.ts"
import { asUser } from "./realtime-call.ts"

const SIGN_OUT_OWED = `auth:sign-out-owed`

/**
 * The browser's storage for the flag. It never throws: while the browser blocks storage, the flag
 * is remembered until the page closes.
 */
const browserFlags = browserStorage()

let flagStorage: KeyValueStore | undefined

/** Where the owed sign-out is kept. Tests pass their own; `undefined` means the browser's. */
export function useFlagStorage(storage: KeyValueStore | undefined): void {
  flagStorage = storage
}

function flags(): KeyValueStore {
  return flagStorage ?? browserFlags
}

/**
 * Records a sign-out the server has not accepted, as `{"userId":5}`: it names the user it signs
 * out, so the server refuses it once the cookie belongs to someone else. With no user (the
 * second-factor step) it is the unnamed `"1"`, the form a page older than this one wrote.
 */
export function oweSignOut(userId: number | undefined): void {
  flags().setItem(SIGN_OUT_OWED, userId === undefined ? `1` : JSON.stringify({ userId }))
}

/** Clears any sign-out debt once the server accepted a sign-out or a new session signed in. */
export function forgetOwedSignOut(): void {
  flags().removeItem(SIGN_OUT_OWED)
}

/**
 * The sign-out owed to the server: `undefined` when none is, and `userId: undefined` when it names
 * nobody. A stored value of any other shape is still owed, unnamed: dropping it would leave the
 * session of a real offline sign-out alive on the server.
 */
function owedSignOut(): { userId: number | undefined } | undefined {
  const stored = flags().getItem(SIGN_OUT_OWED)
  if (stored === null) return undefined
  try {
    const value: unknown = JSON.parse(stored)
    const userId = typeof value === `object` && value !== null && `userId` in value
      ? value.userId
      : undefined
    return { userId: Number.isSafeInteger(userId) ? userId as number : undefined }
  } catch (_notJson) {
    return { userId: undefined }
  }
}

/**
 * How {@link settleOwedSignOut} ended: nothing was owed; the server ended the session; the server
 * refused it because the session now belongs to another user, so nothing was ended and nothing is
 * owed any more; or it is still owed, the server being unreachable or failing.
 */
export type OwedSignOutOutcome = "none" | "ended" | "refused" | "kept"

/**
 * Ends the server's session if an earlier sign-out could not reach it, naming the user it was made
 * for (`requireBoundUser` refuses it with 401 when the session is someone else's). The flag is
 * cleared when the server ends the session or refuses it that way; while the server is
 * unreachable or failing, the flag stays.
 */
export async function settleOwedSignOut(): Promise<OwedSignOutOutcome> {
  const owed = owedSignOut()
  if (!owed) return `none`
  try {
    // Named explicitly: at a start nobody is signed in on the page, and the `online` event also
    // runs in a tab still showing a user, whose id must not replace this one (`apiAsUser`).
    const headers = owed.userId === undefined ? undefined : asUser(owed.userId)
    const result = await apiFetch<ApiSuccessResponse>(`/api/auth/sign-out`, {
      method: `POST`,
      headers,
    })
    if (!result.ok && result.status !== 401) return `kept`
    forgetOwedSignOut()
    return result.ok ? `ended` : `refused`
  } catch (_unreachable) {
    return `kept`
  }
}
