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
  let reads = 0
  let person = 0
  let watching = false

  /** The server's own sentence when it refused, else the generic one for `fallback`. */
  const failed = (cause: unknown, key: string): Message =>
    cause instanceof RealtimeRequestError && cause.message
      ? { text: cause.message }
      : failureMessage(cause, { key })

  async function load(): Promise<void> {
    if (pending.value) return
    const read = ++reads
    const signedIn = person
    try {
      const next = await dependencies.get()
      if (read !== reads || pending.value || signedIn !== person) return
      state.value = next
      error.value = null
    } catch (cause) {
      if (read !== reads || pending.value || signedIn !== person) return
      state.value = null
      error.value = failed(cause, `ProfileWeeklyDigest.loadFailed`)
    }
  }

  /** The profile page opened: read, and follow hints until {@link close}. */
  function open(): Promise<void> {
    watching = true
    return load()
  }

  /** The profile page closed: stop reading on hints. */
  function close(): void {
    watching = false
  }

  /** A hint that the person's setting may have changed elsewhere: read again while open. */
  function hint(): Promise<void> {
    return watching ? load() : Promise.resolve()
  }

  async function save(setting: WeeklyDigestSetting): Promise<void> {
    if (pending.value) return
    const signedIn = person
    reads++
    pending.value = true
    error.value = null
    try {
      const next = await dependencies.save(setting)
      if (signedIn === person) state.value = next
    } catch (cause) {
      if (signedIn === person) error.value = failed(cause, `ProfileWeeklyDigest.saveFailed`)
    } finally {
      if (signedIn === person) pending.value = false
    }
  }

  /** Session change: forgets the person and drops every read and save still on its way. */
  function reset(): void {
    reads++
    person++
    watching = false
    state.value = null
    error.value = null
    pending.value = false
  }

  return { state, error, pending, load, open, close, hint, save, reset }
}

/** The digest operations over the app's calls port. */
export const weeklyDigestCalls: WeeklyDigestDependencies = {
  get: () => callQuery(`weekly-digest.get`),
  save: (setting) => callCommand(`weekly-digest.save`, setting),
}

/** The profile page's own store, over the app's calls port. */
export const weeklyDigestStore = createWeeklyDigestStore(weeklyDigestCalls)
