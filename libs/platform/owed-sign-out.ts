import { browserStorage } from "@spy4x/platform/browser/storage"
import type { KeyValueStore } from "@spy4x/platform/universal/key-value-store"

/**
 * How settling an owed sign-out ended: nothing was owed; the server ended the session; the server
 * refused it because the session now belongs to another user, so nothing was ended and nothing is
 * owed any more; or it is still owed, the server being unreachable or failing.
 */
export type OwedSignOutOutcome = `none` | `ended` | `refused` | `kept`

/** Minimal response shape needed to decide whether an owed sign-out settled. */
export interface OwedSignOutResult {
  ok: boolean
  status: number
}

/** Event target that notifies when the browser comes back online. */
export type OwedSignOutTarget = Pick<EventTarget, `addEventListener` | `removeEventListener`>

/** Configuration for {@link createOwedSignOut}. */
export interface OwedSignOutOptions {
  /** Storage key where this app keeps its owed sign-out flag. */
  key: string
  /** Sends the sign-out request, naming `userId` when known. */
  send: (userId: number | undefined) => Promise<OwedSignOutResult>
  /** Where the flag is kept, or a getter for it. Defaults to `browserStorage()`. */
  storage?: KeyValueStore | (() => KeyValueStore)
}

/**
 * Reads the sign-out owed to the server from `storage` under `key`: `undefined` when none is, and
 * `userId: undefined` when it names nobody (the second-factor step or a legacy `"1"` flag). A
 * stored value of any other shape is still owed, unnamed: dropping it would leave the session of a
 * real offline sign-out alive on the server.
 */
export function owedSignOut(
  storage: KeyValueStore,
  key: string,
): { userId: number | undefined } | undefined {
  const stored = storage.getItem(key)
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
 * Tracks a sign-out the server has not accepted yet, settles it on demand, and retries it whenever
 * the browser comes back online.
 */
export function createOwedSignOut(options: OwedSignOutOptions) {
  const storageOrGetter = options.storage ?? browserStorage()
  const store = (): KeyValueStore =>
    typeof storageOrGetter === `function` ? storageOrGetter() : storageOrGetter

  /**
   * Records a sign-out the server has not accepted, as `{"userId":5}`: it names the user it signs
   * out, so the server refuses it once the cookie belongs to someone else. With no user (the
   * second-factor step) it is the unnamed `"1"`, the form older pages wrote.
   */
  function owe(userId: number | undefined): void {
    store().setItem(options.key, userId === undefined ? `1` : JSON.stringify({ userId }))
  }

  /** Clears any sign-out debt once the server accepted a sign-out or a new session signed in. */
  function forget(): void {
    store().removeItem(options.key)
  }

  /**
   * Ends the server's session if an earlier sign-out could not reach it, naming the user it was
   * made for. The flag is cleared when the server ends the session or refuses it with 401; while
   * the server is unreachable or failing, the flag stays.
   */
  async function settle(): Promise<OwedSignOutOutcome> {
    const owed = owedSignOut(store(), options.key)
    if (!owed) return `none`
    try {
      const result = await options.send(owed.userId)
      if (!result.ok && result.status !== 401) return `kept`
      forget()
      return result.ok ? `ended` : `refused`
    } catch (_unreachable) {
      return `kept`
    }
  }

  /**
   * Listens for the `online` event on `target` (defaults to `globalThis`) and settles any owed
   * sign-out. Returns a cleanup function that removes the listener.
   */
  function watchOnline(target: OwedSignOutTarget = globalThis): () => void {
    const onOnline = () => void settle()
    target.addEventListener(`online`, onOnline)
    return () => target.removeEventListener(`online`, onOnline)
  }

  return { owe, forget, settle, watchOnline }
}
