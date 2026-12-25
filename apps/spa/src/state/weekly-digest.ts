import { signal } from "@preact/signals"
import {
  WEEKLY_DIGEST_TOKEN_MAX_LENGTH,
  type WeeklyDigestSetting,
  type WeeklyDigestState,
} from "@domain/notifications"
import { RealtimeRequestError } from "@spy4x/realtime"
import type { Message } from "@ui/shell/message.ts"
import type { UnsubscribeText } from "@ui/newsletter/unsubscribe-screen.tsx"
import { failureMessage } from "../i18n.ts"
import { callCommand, callQuery } from "../modules.ts"
import { createUnsubscribeApi } from "./unsubscribe.ts"

/** The words of the weekly digest's unsubscribe page, as i18n keys. */
export const WEEKLY_DIGEST_UNSUBSCRIBE_TEXT: UnsubscribeText = {
  title: `DigestUnsubscribe.title`,
  question: `DigestUnsubscribe.question`,
  submit: `DigestUnsubscribe.submit`,
  unsubscribing: `DigestUnsubscribe.unsubscribing`,
  unavailable: `DigestUnsubscribe.unavailable`,
  doneTitle: `DigestUnsubscribe.doneTitle`,
  doneText: `DigestUnsubscribe.doneText`,
  invalidTitle: `DigestUnsubscribe.invalidTitle`,
  invalidText: `DigestUnsubscribe.invalidText`,
  settings: `DigestUnsubscribe.settings`,
}

/** The call behind the weekly digest's unsubscribe page. */
export const weeklyDigestUnsubscribe = createUnsubscribeApi({
  path: `/api/weekly-digest/unsubscribe`,
  maxLength: WEEKLY_DIGEST_TOKEN_MAX_LENGTH,
})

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
