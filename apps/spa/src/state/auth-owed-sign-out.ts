import type { ApiSuccessResponse } from "@domain/identity"
import { createOwedSignOut, type OwedSignOutOutcome } from "@platform/owed-sign-out.ts"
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

const owed = createOwedSignOut({
  key: SIGN_OUT_OWED,
  storage: () => flagStorage ?? browserFlags,
  send: (userId) =>
    apiFetch<ApiSuccessResponse>(`/api/auth/sign-out`, {
      method: `POST`,
      // Named explicitly: at a start nobody is signed in on the page, and the `online` event also
      // runs in a tab still showing a user, whose id must not replace this one (`apiAsUser`).
      headers: userId === undefined ? undefined : asUser(userId),
    }),
})

export type { OwedSignOutOutcome }

/**
 * Records a sign-out the server has not accepted, as `{"userId":5}`: it names the user it signs
 * out, so the server refuses it once the cookie belongs to someone else. With no user (the
 * second-factor step) it is the unnamed `"1"`, the form a page older than this one wrote.
 */
export const oweSignOut = owed.owe

/** Clears any sign-out debt once the server accepted a sign-out or a new session signed in. */
export const forgetOwedSignOut = owed.forget

/**
 * Ends the server's session if an earlier sign-out could not reach it, naming the user it was made
 * for (`requireBoundUser` refuses it with 401 when the session is someone else's). The flag is
 * cleared when the server ends the session or refuses it that way; while the server is
 * unreachable or failing, the flag stays.
 */
export const settleOwedSignOut = owed.settle

/** Sends an owed sign-out again whenever the browser comes back online. */
export const watchOwedSignOut = owed.watchOnline
