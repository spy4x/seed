import { signal } from "@preact/signals"
import type { User } from "@domain/identity"
export type SessionUser = User
/** What the API answers with (202) while the session still owes its one-time code. */
export type PendingSecondFactor = { secondFactor: "Pending" }

export type SessionState = {
  isReady: boolean
  user: SessionUser | null
  /** Only a live /auth/me response can confirm who opened this view. */
  viewAs?: { operatorId: number; operatorName: string | null }
  isMfaRequired: boolean
  wsStatus: "idle" | "connecting" | "open" | "closed"
  /**
   * How the page came back to the app while the socket was not open: "quiet" for the first
   * seconds, when a reconnect is expected and nothing should warn, "slow" once it took longer.
   * "none" at every other time. Read through `connectionDisplay`.
   */
  wsResume: "none" | "quiet" | "slow"
}

export const sessionState = signal<SessionState>({
  isReady: false,
  user: null,
  isMfaRequired: false,
  wsStatus: "idle",
  wsResume: "none",
})

let signInCount = 0

/** Names the page's current sign-in, so a late answer can tell whether its request belongs to it. */
export function currentSignIn(): number {
  return signInCount
}

/**
 * Writes a state that starts or ends a sign-in, also one by the same person: requests sent before
 * it no longer speak for the page. An update of the same sign-in, such as a changed profile,
 * writes `sessionState` directly.
 */
export function replaceSignIn(state: SessionState): void {
  // Before the write: its subscribers send the new sign-in's first requests.
  signInCount++
  sessionState.value = state
}

export function clearSession(): void {
  replaceSignIn({
    ...sessionState.value,
    user: null,
    viewAs: undefined,
    isMfaRequired: false,
  })
}

/**
 * Whether the person ended the last session themselves: a sign-out (also one still owed to the
 * server) or an account deletion. The app then deletes everything it kept on the device, the queue
 * of unsent writes included; a session the server ended (it expired, or was ended elsewhere) keeps
 * that person's queue for their next sign-in. Cleared when someone signs in.
 */
export const signOutChosen = signal(false)

/**
 * Whether the public frame offers "Sign out": a session that owes its one-time code has no user
 * yet, but it still holds a cookie the person must be able to end.
 */
export function canSignOut(state: Pick<SessionState, "user" | "isMfaRequired">): boolean {
  return state.user !== null || state.isMfaRequired
}
