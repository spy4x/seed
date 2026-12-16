import { signal } from "@preact/signals"
import {
  WEEKLY_DIGEST_TOKEN_MAX_LENGTH,
  type WeeklyDigestSetting,
  type WeeklyDigestState,
} from "@domain/notifications"
import { RealtimeRequestError } from "@spy4x/realtime"
import type { Message } from "@ui/message.ts"
import { failureMessage } from "../i18n.ts"
import { callCommand, callQuery } from "../modules.ts"
import { publicFetch, type SubscribersFetch } from "./subscribers.ts"

/** What the digest's unsubscribe link ended in; see `DigestUnsubscribeState` for the page. */
export type DigestUnsubscribeResult = "done" | "not-recognised" | "unavailable"

/** Whether `token` is worth posting: the API reads no token longer than this, and none is empty. */
export function digestTokenUsable(token: string): boolean {
  return token !== `` && token.length <= WEEKLY_DIGEST_TOKEN_MAX_LENGTH
}

/** The call behind the weekly digest's unsubscribe page. */
export function createWeeklyDigestApi(fetcher: SubscribersFetch = publicFetch) {
  return {
    /**
     * Turns the digest off for the person a link's token names. The token goes in the form body,
     * not the URL. A 404 is a link nobody recognises; a 503 (links off), any other answer and a
     * network failure are `unavailable`, which a retry may fix.
     */
    async unsubscribe(token: string): Promise<DigestUnsubscribeResult> {
      if (!digestTokenUsable(token)) return `not-recognised`
      try {
        const response = await fetcher(`/api/weekly-digest/unsubscribe`, {
          method: `POST`,
          credentials: `include`,
          body: new URLSearchParams({ token }),
        })
        if (response.status === 404) return `not-recognised`
        if (!response.ok) return `unavailable`
        const body = await response.json() as { state?: unknown }
        return body.state === `done` ? `done` : `unavailable`
      } catch {
        return `unavailable`
      }
    },
  }
}

export const weeklyDigestApi = createWeeklyDigestApi()

/** What the digest setting store needs from the outside. Injected so tests need no network. */
export interface WeeklyDigestDependencies {
  get(): Promise<WeeklyDigestState>
  save(setting: WeeklyDigestSetting): Promise<WeeklyDigestState>
}

/**
 * The profile's digest setting: what the server holds, whether a save is in flight and why the
 * last read or save failed. A failed read leaves no setting, so no control stands for one nobody
 * knows; a failed save keeps the saved one.
 */
export function createWeeklyDigestStore(dependencies: WeeklyDigestDependencies) {
  const state = signal<WeeklyDigestState | null>(null)
  const error = signal<Message | null>(null)
  const pending = signal(false)

  /** The server's own sentence when it refused, else the generic one for `fallback`. */
  const failed = (cause: unknown, key: string): Message =>
    cause instanceof RealtimeRequestError && cause.message
      ? { text: cause.message }
      : failureMessage(cause, { key })

  async function load(): Promise<void> {
    try {
      state.value = await dependencies.get()
      error.value = null
    } catch (cause) {
      state.value = null
      error.value = failed(cause, `ProfileWeeklyDigest.loadFailed`)
    }
  }

  async function save(setting: WeeklyDigestSetting): Promise<void> {
    if (pending.value) return
    pending.value = true
    error.value = null
    try {
      state.value = await dependencies.save(setting)
    } catch (cause) {
      error.value = failed(cause, `ProfileWeeklyDigest.saveFailed`)
    } finally {
      pending.value = false
    }
  }

  return { state, error, pending, load, save }
}

/** The digest operations over the app's calls port. */
export const weeklyDigestCalls: WeeklyDigestDependencies = {
  get: () => callQuery(`weekly-digest.get`),
  save: (setting) => callCommand(`weekly-digest.save`, setting),
}
