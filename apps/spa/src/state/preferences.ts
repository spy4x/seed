import { computed, effect, signal } from "@preact/signals"
import {
  createSettingsStore,
  type SettingsSaveOutcome,
  type SettingsSignals,
} from "@spy4x/preact-signals/settings"
import { syncThemeWithSettings, type ThemeStore } from "@spy4x/preact-signals/theme"
import type {
  SettingsSaveResult,
  StoredSettings,
  VersionedSettings,
} from "@spy4x/platform/universal/settings"
import { createFormatters, type DeviceFormat, deviceFormat } from "@spy4x/time/format"
import { isLanguage, LANGUAGES, type Preferences, preferencesDefinition } from "@domain/identity"
import { type KeptLanguage, pickLanguage } from "@platform/i18n.ts"
import { seedAutomaticLocale } from "@platform/automatic-locale.ts"
import { kept as keptLanguage, viewOnlyRefusal } from "../i18n.ts"
import { callCommand, callQuery, network } from "../modules.ts"
import { themeStore } from "./theme.ts"

/** What a screen reader hears when another device changed the preferences on screen. */
export const PREFERENCES_UPDATED_ELSEWHERE = `Preferences updated from another device.`

/** The fields the "Language and region" dialog saves together. */
export type RegionDraft = Pick<Preferences, `locale` | `timeZone` | `hourCycle` | `firstDay`>

/**
 * What a save from the dialog came to. `offline`: the device has no connection, so nothing was
 * sent. `failed`: the server could not be reached in time; the save may still arrive, and it lands
 * only on the version it was based on.
 */
export type DraftSaveOutcome =
  | { ok: true }
  | { ok: false; reason: `conflict`; current: VersionedSettings<Preferences> }
  | { ok: false; reason: `invalid` | `offline` | `failed` | `viewOnly` }

/** What the preferences store needs from the outside. Injected so tests need no socket. */
export interface PreferencesDependencies {
  query<T>(name: string): Promise<T>
  command<T>(name: string, payload: unknown): Promise<T>
  /** The page's theme store; the stored theme follows the person to every device through it. */
  theme: ThemeStore
  /** The language this device kept from before sign-in; a record never saved takes it. */
  language: Pick<KeptLanguage, `read`>
  /** This device's region format and zone, read again on every refresh (a traveller's moves). */
  device(): DeviceFormat
  /** The browser's languages, most preferred first (`navigator.languages`). */
  requested(): readonly string[]
  /**
   * The device zone the person chose to ignore ("Keep Berlin time"), so the row stops offering it
   * until the device moves to yet another zone. Kept on this device only, and cleared on sign-out.
   */
  keptZone: { read(): string | null; write(zone: string | null): void }
  /** Whether the device has a connection now; a dialog save is refused at once without one. */
  online(): boolean
}

/**
 * The person's display preferences: theme, region format, time zone, clock and first day of the
 * week, kept on the server and followed by every device. preact-components' settings store holds
 * the record and saves optimistically; the theme store keeps its own copy for the paint before
 * sign-in and syncs through it. {@link format} is the one formatter every screen reads.
 *
 * A hint that the person changed something in another tab reads the record again; when that brings
 * a newer version this device did not save, {@link announcement} says so for a screen reader.
 */
export function createPreferencesState(dependencies: PreferencesDependencies) {
  const store: SettingsSignals<Preferences> = createSettingsStore<Preferences>(
    preferencesDefinition,
    {
      load: () => dependencies.query<StoredSettings | null>(`preferences.get`),
      save: (request) => {
        const signedIn = person
        // The store built `request` on the record it holds now; what it changed is the difference.
        const base = store.record.peek().value
        const patch = Object.fromEntries(
          Object.entries(request.value as Preferences).filter(([key, value]) =>
            value !== base[key as keyof Preferences]
          ),
        )
        const turn = queue.then(async () => {
          if (signedIn !== person) throw new Error(`The preferences were reset.`)
          // Sent on the record after the dialog saves ahead of it, with only this save's change.
          const now = store.record.peek()
          const answer = await dependencies.command<SettingsSaveResult<unknown>>(
            `preferences.save`,
            { version: now.version, value: { ...now.value, ...patch } },
          )
          if (answer.ok && signedIn === person) {
            const record = preferencesDefinition.resolve(answer.settings)
            own.add(record.version)
            saved.set(now.version, record.version)
          }
          return answer
        })
        queue = turn.catch(() => {})
        return turn
      },
    },
  )
  /** The device's language as a patch while the record was never saved; else `{}`. */
  const firstLanguage = (): Partial<Preferences> => {
    const language = dependencies.language.read()
    return store.record.peek().version === 0 && isLanguage(language) ? { language } : {}
  }
  // The theme's save to a record never saved carries this device's language too, in one request.
  // Sign-in loads the page again right after the first save leaves: a language save queued behind
  // the theme's would be lost, and the next page would find a saved record without a language.
  syncThemeWithSettings(dependencies.theme, {
    ...store,
    save: (patch) => store.save({ ...firstLanguage(), ...patch }),
  }, `theme`)

  const device = signal<DeviceFormat>(dependencies.device())
  const kept = signal<string | null>(dependencies.keptZone.read())
  const announcement = signal(``)
  /** The record that won when a dialog save was refused: its draft was made on an older one. */
  const draftConflict = signal<VersionedSettings<Preferences> | null>(null)
  /**
   * The versions this device saved. A hint for one of them is this device's own change, whatever
   * order the hint and the save's answer arrive in, so it is never announced.
   */
  const own = new Set<number>()
  /** Dialog saves on their way or waiting their turn: a record read meanwhile may be one of them. */
  let drafting = 0
  /** The last dialog draft not yet answered: shown at once, as the store shows its own saves. */
  const draft = signal<RegionDraft | null>(null)
  /**
   * Every save of this device goes out one at a time, each after the answer to the one before: the
   * dialog's and the store's (the theme, "Use Tokyo time"), so none is sent on a version another of
   * them is about to change.
   */
  let queue: Promise<unknown> = Promise.resolve()
  /**
   * The version each of this device's saves was sent on, mapped to the version its answer made. A
   * draft made while an earlier save was on its way was built on what that one saved, so it is sent
   * on the version that one made, not refused as if another device had saved meanwhile. The store's
   * saves add to it; it is emptied when the last dialog save is answered.
   */
  const saved = new Map<number, number>()
  let wasSaving = false
  // Every save of the store (the theme, "Use Tokyo time") ends with the version it made held.
  effect(() => {
    const saving = store.saving.value
    if (wasSaving && !saving) own.add(store.record.peek().version)
    wasSaving = saving
  })

  /** The record with every change still on its way: the store's own saves and the dialog's. */
  const shown = computed<Preferences>(() =>
    draft.value ? { ...store.value.value, ...draft.value } : store.value.value
  )

  /**
   * The region format "Automatic" means now: the device's own locale or one of the browser's in
   * the interface language, else that language's own region, so a German page on an English
   * device still writes German dates. The language is the one the language sync shows.
   */
  const automatic = computed(() => {
    const requested = dependencies.requested()
    const language = pickLanguage(
      LANGUAGES,
      shown.value.language,
      dependencies.language.read(),
      requested,
    )
    return seedAutomaticLocale(language, [device.value.locale, ...requested])
  })

  /** Every date and time on screen, in the person's settings. */
  const format = computed(() =>
    createFormatters({ ...shown.value, locale: shown.value.locale ?? automatic.value }, {
      device: device.value,
    })
  )

  /**
   * This device's zone when the person pinned another one and has not chosen to keep it: the Time
   * zone row then offers to switch. `null` when the zone is automatic, or the two agree.
   */
  const otherZone = computed(() => {
    const chosen = shown.value.timeZone
    const here = device.value.timeZone
    if (chosen === null || chosen === here || kept.value === here) return null
    return here
  })

  /** Counts the sign-outs, so a read sent for the person before never touches the next one. */
  let person = 0

  /**
   * Reads the record again: at start-up, after a reconnect, and after a hint that the person
   * changed something in another tab. Rejects when the server cannot be reached.
   */
  async function refresh(): Promise<void> {
    const signedIn = person
    const wasLoaded = store.loaded.peek()
    const before = store.record.peek().version
    device.value = dependencies.device()
    await store.load()
    if (signedIn !== person) return
    // Only a newer record this device did not make, read while nothing of it was waiting, came
    // from another device.
    const now = store.record.peek().version
    if (wasLoaded && now > before && !own.has(now) && !store.saving.peek() && drafting === 0) {
      announcement.value = PREFERENCES_UPDATED_ELSEWHERE
    }
  }

  /**
   * The person signed in: tell the server this device's zone, which it keeps from the first device
   * only (the sign-up device), to show operators. The pull that follows the start reads the record.
   */
  function start(): void {
    kept.value = dependencies.keptZone.read()
    void dependencies.command(`preferences.device`, dependencies.device()).catch(() => {})
  }

  /** Saves a change. Shown at once; the outcome says whether the server kept it. */
  function save(patch: Partial<Preferences>): Promise<SettingsSaveOutcome<Preferences>> {
    announcement.value = ``
    return store.save(patch)
  }

  /**
   * Saves the dialog's draft on the version it was made on, so a change another device saved
   * meanwhile is never overwritten: the server refuses it, and {@link conflict} holds the record
   * that won. Without a connection nothing is sent. The draft shows at once; a second one made
   * before the first is answered waits for that answer and is sent on the version it made. A save
   * of the store (the theme) made meanwhile waits in the same line.
   */
  function saveDraft(baseVersion: number, next: RegionDraft): Promise<DraftSaveOutcome> {
    announcement.value = ``
    draftConflict.value = null
    if (!dependencies.online()) return Promise.resolve({ ok: false, reason: `offline` })
    const checked = preferencesDefinition.parse({ ...store.value.peek(), ...next })
    if (!checked.ok) return Promise.resolve({ ok: false, reason: `invalid` })
    const signedIn = person
    drafting++
    draft.value = next
    const turn = queue.then(() => sendDraft(signedIn, baseVersion, checked.value)).finally(() => {
      if (--drafting > 0 || signedIn !== person) return
      draft.value = null
      saved.clear()
    })
    queue = turn.catch(() => {})
    return turn
  }

  /** Sends one dialog draft; {@link saveDraft} runs these one after another. */
  async function sendDraft(
    signedIn: number,
    baseVersion: number,
    value: Preferences,
  ): Promise<DraftSaveOutcome> {
    if (signedIn !== person) return { ok: false, reason: `failed` }
    let version = baseVersion
    while (saved.has(version)) version = saved.get(version)!
    let answer: SettingsSaveResult<unknown>
    try {
      answer = await dependencies.command<SettingsSaveResult<unknown>>(`preferences.save`, {
        version,
        value,
      })
    } catch (error) {
      return { ok: false, reason: viewOnlyRefusal(error) ? `viewOnly` : `failed` }
    }
    if (signedIn !== person) return { ok: false, reason: `failed` }
    if (answer.ok) {
      const record = preferencesDefinition.resolve(answer.settings)
      own.add(record.version)
      saved.set(version, record.version)
      store.apply(answer.settings)
      return { ok: true }
    }
    if (answer.reason === `conflict`) {
      const current = preferencesDefinition.resolve(answer.current)
      store.apply(answer.current)
      draftConflict.value = current
      return { ok: false, reason: `conflict`, current }
    }
    return { ok: false, reason: `invalid` }
  }

  /** "Use Tokyo time": this device's zone becomes the person's zone on every device. */
  function useDeviceZone(): Promise<SettingsSaveOutcome<Preferences>> {
    return save({ timeZone: device.value.timeZone })
  }

  /** "Keep Berlin time": stop offering this device's zone until the device moves again. */
  function keepZone(): void {
    kept.value = device.value.timeZone
    dependencies.keptZone.write(kept.value)
  }

  /** A support view leaves the device's zone choice alone. Ordinary sign-out removes it. */
  function reset({ keepCache = false } = {}): void {
    person++
    store.reset()
    own.clear()
    saved.clear()
    draft.value = null
    draftConflict.value = null
    announcement.value = ``
    kept.value = null
    if (!keepCache) dependencies.keptZone.write(null)
  }

  return {
    /** The record with any change still on its way: what the screen shows. */
    value: shown,
    loaded: store.loaded,
    saving: store.saving,
    /** The version the shown record has; a dialog's draft is saved on it. */
    version: computed(() => store.record.value.version),
    /** The record that won when this device's save was refused; cleared by the next save. */
    conflict: computed(() => draftConflict.value ?? store.conflict.value),
    dismissConflict: () => {
      draftConflict.value = null
      store.dismissConflict()
    },
    device,
    /** The region format "Automatic" stands for in the person's language. */
    automatic,
    otherZone,
    format,
    announcement,
    start,
    refresh,
    save,
    saveDraft,
    useDeviceZone,
    keepZone,
    reset,
  }
}

export type PreferencesState = ReturnType<typeof createPreferencesState>

const KEPT_ZONE_KEY = `preferences:kept-zone`

/** The device's copy of "Keep Berlin time": `localStorage`, or nothing when the browser blocks it. */
const browserKeptZone = {
  read(): string | null {
    try {
      return localStorage.getItem(KEPT_ZONE_KEY)
    } catch (_error) {
      return null
    }
  },
  write(zone: string | null): void {
    try {
      if (zone === null) localStorage.removeItem(KEPT_ZONE_KEY)
      else localStorage.setItem(KEPT_ZONE_KEY, zone)
    } catch (_error) {
      // Blocked storage: the row offers the device's zone again on the next start.
    }
  },
}

/** The page's own store, over the socket. */
export const preferencesState = createPreferencesState({
  query: (name) => callQuery(name),
  command: (name, payload) => callCommand(name, payload),
  theme: themeStore,
  language: keptLanguage,
  device: deviceFormat,
  requested: () => globalThis.navigator?.languages ?? [],
  keptZone: browserKeptZone,
  online: () => network.online.peek(),
})
