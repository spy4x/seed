import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { createThemeStore, ThemeValue } from "@spy4x/preact-signals/theme"
import { RealtimeRequestError } from "@spy4x/realtime"
import {
  saveSettings,
  type SettingsStore,
  type StoredSettings,
} from "@spy4x/platform/universal/settings"
import type { DeviceFormat } from "@spy4x/time/format"
import { DEFAULT_PREFERENCES, preferencesDefinition } from "@domain/identity"
import { createPreferencesState, PREFERENCES_UPDATED_ELSEWHERE } from "./preferences.ts"

const BERLIN: DeviceFormat = { locale: `en-GB`, timeZone: `Europe/Berlin` }
const AT = Date.UTC(2026, 9, 17, 12, 5) // 17 Oct 2026, 12:05 UTC

/**
 * The server in memory: one person's record behind the same compare-and-set the API runs, and the
 * hint it sends every open device after an accepted save. A device that is offline gets a rejected
 * call, like the socket's.
 */
function server({ lateHints = false, racingHints = false } = {}) {
  let row: StoredSettings | null = null
  const store: SettingsStore = {
    read: () => Promise.resolve(row),
    write: (_owner, expected, next) => {
      if ((row?.version ?? 0) !== expected) return Promise.resolve(false)
      row = next
      return Promise.resolve(true)
    },
  }
  const devices: { refresh(): Promise<void> }[] = []
  const told: unknown[] = []
  const refused: { error: Error | null } = { error: null }
  const hint = () => Promise.all(devices.map((device) => device.refresh()))
  return {
    devices,
    /** What every later save is refused with, when set. */
    refused,
    told,
    hint,
    get row() {
      return row
    },
    async call(name: string, payload: unknown): Promise<unknown> {
      if (name === `preferences.get`) {
        // A racing hint's read leaves before the save's answer and comes back after it.
        if (racingHints) await new Promise((resolve) => setTimeout(resolve, 0))
        return row
      }
      if (name === `preferences.save`) {
        if (refused.error) throw refused.error
        const result = await saveSettings(preferencesDefinition, store, `7`, payload)
        // A late hint reaches the devices after the saving one has its answer.
        if (result.ok) {
          if (racingHints) void hint()
          else if (lateHints) setTimeout(() => void hint(), 0)
          else await hint()
        }
        return result
      }
      if (name === `preferences.device`) {
        told.push(payload)
        return null
      }
      throw new Error(`unexpected call ${name}`)
    },
  }
}

/** One device of the person: its own theme store and storage, on the shared server. */
function device(
  backend: ReturnType<typeof server>,
  here: DeviceFormat = BERLIN,
  requested: readonly string[] = [],
) {
  const stored = new Map<string, string>()
  const theme = createThemeStore({
    storage: {
      getItem: (key) => stored.get(key) ?? null,
      setItem: (key, value) => void stored.set(key, value),
    },
    media: null,
    apply: () => {},
  })
  let kept: string | null = null
  const online = { value: true }
  const reach = <T>(name: string, payload?: unknown) =>
    online.value ? backend.call(name, payload) as Promise<T> : Promise.reject(new Error(`offline`))
  const state = createPreferencesState({
    query: (name) => reach(name),
    command: (name, payload) => reach(name, payload),
    theme,
    language: { read: () => null },
    device: () => here,
    requested: () => requested,
    keptZone: { read: () => kept, write: (zone) => void (kept = zone) },
    online: () => online.value,
  })
  backend.devices.push(state)
  return { state, theme, online, kept: () => kept }
}

/** The page opens signed in: it tells the device's zone, and the start's pull reads. */
function open(on: ReturnType<typeof device>): Promise<void> {
  on.state.start()
  return on.state.refresh()
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe(`preferences across devices`, () => {
  it(`a theme changed on one device changes it on the other`, async () => {
    const backend = server()
    const laptop = device(backend)
    const phone = device(backend)
    await open(laptop)
    await open(phone)

    laptop.theme.set(ThemeValue.DARK)
    await settle()
    await settle()

    expect(backend.row?.value).toEqual({ ...DEFAULT_PREFERENCES, theme: `dark` })
    expect(phone.theme.preference.value).toBe(`dark`)
  })

  it(`a time zone changed on one device changes every date on the other`, async () => {
    const backend = server()
    const laptop = device(backend)
    const phone = device(backend)
    await open(laptop)
    await open(phone)
    expect(phone.state.format.value.time(AT)).toBe(`14:05`)

    const outcome = await laptop.state.save({ timeZone: `Asia/Tokyo` })

    expect(outcome.ok).toBe(true)
    expect(phone.state.format.value.timeZone).toBe(`Asia/Tokyo`)
    expect(phone.state.format.value.time(AT)).toBe(`21:05`)
    expect(phone.state.announcement.value).toBe(PREFERENCES_UPDATED_ELSEWHERE)
    // The device that saved announces nothing: the change is its own.
    expect(laptop.state.announcement.value).toBe(``)
  })

  it(`a save made on an older version is refused and shows the record that won`, async () => {
    const backend = server()
    const laptop = device(backend)
    const phone = device(backend)
    await open(laptop)
    await open(phone)
    // The phone misses the hint: it still holds version 0 when it saves.
    phone.online.value = false
    await laptop.state.save({ timeZone: `Asia/Tokyo` })
    phone.online.value = true

    const outcome = await phone.state.save({ hourCycle: `h12` })

    expect(outcome.ok).toBe(false)
    expect(phone.state.conflict.value?.value.timeZone).toBe(`Asia/Tokyo`)
    expect(phone.state.value.value).toEqual({ ...DEFAULT_PREFERENCES, timeZone: `Asia/Tokyo` })
    expect(backend.row?.value).toEqual({ ...DEFAULT_PREFERENCES, timeZone: `Asia/Tokyo` })
  })

  it(`a theme picked offline paints at once and reaches the server on the next read`, async () => {
    const backend = server()
    const phone = device(backend)
    await open(phone)
    phone.online.value = false

    phone.theme.set(ThemeValue.DARK)
    await settle()

    expect(phone.theme.preference.value).toBe(`dark`)
    expect(backend.row).toBeNull()
    phone.online.value = true
    await phone.state.refresh()
    await settle()
    expect(backend.row?.value).toEqual({ ...DEFAULT_PREFERENCES, theme: `dark` })
  })
})

describe(`saving from the dialog`, () => {
  it(`refuses a draft made before another device saved a different field, and shows the record that won`, async () => {
    const backend = server()
    const laptop = device(backend)
    const phone = device(backend)
    await open(laptop)
    await open(phone)
    // Both open the dialog on version 0; the phone saves Formats first.
    const laptopBase = laptop.state.version.value
    const phoneSaved = await phone.state.saveDraft(phone.state.version.value, {
      locale: `it-IT`,
      timeZone: null,
      hourCycle: null,
      firstDay: null,
    })
    expect(phoneSaved.ok).toBe(true)
    expect(laptop.state.value.value.locale).toBe(`it-IT`)

    const outcome = await laptop.state.saveDraft(laptopBase, {
      locale: null,
      timeZone: null,
      hourCycle: `h12`,
      firstDay: null,
    })

    expect(outcome.ok).toBe(false)
    expect(laptop.state.conflict.value?.value.locale).toBe(`it-IT`)
    expect(backend.row?.value).toEqual({ ...DEFAULT_PREFERENCES, locale: `it-IT` })
  })

  it(`keeps a second change made while the first is on its way, and shows both at once`, async () => {
    const backend = server()
    const laptop = device(backend)
    await open(laptop)
    // The person picks Formats, then the clock before the first answer is back: the screen builds
    // each change on what it shows and on the version it holds.
    const base = laptop.state.version.value
    const first = laptop.state.saveDraft(base, {
      locale: `de-DE`,
      timeZone: null,
      hourCycle: null,
      firstDay: null,
    })
    expect(laptop.state.value.value.locale).toBe(`de-DE`)
    const shown = laptop.state.value.value
    const second = laptop.state.saveDraft(laptop.state.version.value, {
      locale: shown.locale,
      timeZone: shown.timeZone,
      hourCycle: `h12`,
      firstDay: shown.firstDay,
    })
    expect(laptop.state.value.value.hourCycle).toBe(`h12`)

    expect(await first).toEqual({ ok: true })
    expect(await second).toEqual({ ok: true })
    expect(laptop.state.conflict.value).toBe(null)
    expect(backend.row?.value).toEqual({
      ...DEFAULT_PREFERENCES,
      locale: `de-DE`,
      hourCycle: `h12`,
    })
    expect(laptop.state.value.value).toEqual(backend.row?.value)
  })

  it(`saves a draft made on the version held, and announces nothing on the saving device`, async () => {
    const backend = server({ lateHints: true })
    const laptop = device(backend)
    const phone = device(backend)
    await open(laptop)
    await open(phone)

    const outcome = await laptop.state.saveDraft(laptop.state.version.value, {
      locale: `de-DE`,
      timeZone: `Europe/Berlin`,
      hourCycle: null,
      firstDay: null,
    })
    await settle()
    await settle()

    expect(outcome.ok).toBe(true)
    expect(backend.row?.version).toBe(1)
    expect(laptop.state.announcement.value).toBe(``)
    expect(phone.state.announcement.value).toBe(PREFERENCES_UPDATED_ELSEWHERE)
  })

  it(`saves a chosen first day of the week to the server and shows it at once`, async () => {
    const backend = server()
    const laptop = device(backend)
    await open(laptop)

    const saving = laptop.state.saveDraft(laptop.state.version.value, {
      locale: null,
      timeZone: null,
      hourCycle: null,
      firstDay: 7,
    })
    expect(laptop.state.value.value.firstDay).toBe(7)

    expect(await saving).toEqual({ ok: true })
    expect(backend.row?.value).toEqual({ ...DEFAULT_PREFERENCES, firstDay: 7 })
  })

  it(`announces nothing after this device's own "Use Tokyo time"`, async () => {
    const backend = server({ lateHints: true })
    const traveller = device(backend, { locale: `en-GB`, timeZone: `Asia/Bangkok` })
    await open(traveller)
    await traveller.state.saveDraft(0, {
      locale: null,
      timeZone: `Europe/Berlin`,
      hourCycle: null,
      firstDay: null,
    })
    await settle()

    await traveller.state.useDeviceZone()
    await settle()
    await settle()

    expect((backend.row?.value as { timeZone?: string })?.timeZone).toBe(`Asia/Bangkok`)
    expect(traveller.state.announcement.value).toBe(``)
  })

  it(`announces nothing when a hint's read returns after this device's own saves`, async () => {
    const backend = server({ racingHints: true })
    const laptop = device(backend)
    const phone = device(backend)
    await open(laptop)
    await open(phone)

    await laptop.state.saveDraft(0, {
      locale: `de-DE`,
      timeZone: null,
      hourCycle: null,
      firstDay: null,
    })
    await settle()
    await settle()
    expect(backend.row?.version).toBe(1)
    expect(laptop.state.announcement.value).toBe(``)
    expect(phone.state.announcement.value).toBe(PREFERENCES_UPDATED_ELSEWHERE)

    phone.state.announcement.value = ``
    laptop.theme.set(ThemeValue.DARK)
    await settle()
    await settle()
    await settle()
    expect(backend.row?.version).toBe(2)
    expect(laptop.state.announcement.value).toBe(``)
    expect(phone.state.announcement.value).toBe(PREFERENCES_UPDATED_ELSEWHERE)
  })

  it(`refuses at once without a connection, and sends nothing`, async () => {
    const backend = server()
    const phone = device(backend)
    await open(phone)
    phone.online.value = false

    const outcome = await phone.state.saveDraft(0, {
      locale: `de-DE`,
      timeZone: null,
      hourCycle: null,
      firstDay: null,
    })

    expect(outcome).toEqual({ ok: false, reason: `offline` })
    expect(backend.row).toBeNull()
  })

  it(`says a support view is read-only when it refuses the save`, async () => {
    const backend = server()
    const phone = device(backend)
    await open(phone)
    backend.refused.error = new RealtimeRequestError(`forbidden`, `no`, undefined, {
      reason: `VIEW_ONLY`,
    })

    const outcome = await phone.state.saveDraft(0, DEFAULT_PREFERENCES)

    expect(outcome).toEqual({ ok: false, reason: `viewOnly` })
  })
})

describe(`the device's own zone`, () => {
  it(`is offered when the person pinned another zone, and not once they keep theirs`, async () => {
    const backend = server()
    const traveller = device(backend, { locale: `en-GB`, timeZone: `Asia/Bangkok` })
    await open(traveller)
    expect(traveller.state.otherZone.value).toBeNull()

    await traveller.state.save({ timeZone: `Europe/Berlin` })
    expect(traveller.state.otherZone.value).toBe(`Asia/Bangkok`)

    traveller.state.keepZone()
    expect(traveller.state.otherZone.value).toBeNull()
    expect(traveller.kept()).toBe(`Asia/Bangkok`)
  })

  it(`"Use it" makes this device's zone the person's zone`, async () => {
    const backend = server()
    const traveller = device(backend, { locale: `en-GB`, timeZone: `Asia/Bangkok` })
    await open(traveller)
    await traveller.state.save({ timeZone: `Europe/Berlin` })

    await traveller.state.useDeviceZone()

    expect(backend.row?.value).toEqual({ ...DEFAULT_PREFERENCES, timeZone: `Asia/Bangkok` })
    expect(traveller.state.otherZone.value).toBeNull()
  })
})

describe(`the region format "Automatic"`, () => {
  const US = { locale: `en-US`, timeZone: `UTC` }
  const DAY = Date.UTC(2026, 9, 29)

  it(`keeps a pinned region format, whatever the language`, async () => {
    const laptop = device(server(), US)
    await open(laptop)
    await laptop.state.save({ language: `de`, locale: `it-IT` })

    expect(laptop.state.format.value.locale).toBe(`it-IT`)
  })

  it(`takes a browser locale in the person's language over the device's own`, async () => {
    const laptop = device(server(), US, [`en-US`, `de-AT`])
    await open(laptop)
    await laptop.state.save({ language: `de` })

    expect(laptop.state.automatic.value).toBe(`de-AT`)
    expect(laptop.state.format.value.locale).toBe(`de-AT`)
  })

  it(`writes German dates for German on an English device`, async () => {
    const laptop = device(server(), US, [`en-US`])
    await open(laptop)
    await laptop.state.save({ language: `de` })

    expect(laptop.state.format.value.locale).toBe(`de-DE`)
    expect(laptop.state.format.value.date(DAY, `medium`)).toBe(`29.10.2026`)
  })

  it(`follows the device's own region format for its language`, async () => {
    const laptop = device(server(), US)
    await open(laptop)

    expect(laptop.state.format.value.date(DAY, `medium`)).toBe(`Oct 29, 2026`)
  })

  it(`writes English as en-GB when the device has no English locale`, async () => {
    const laptop = device(server(), { locale: `ru-RU`, timeZone: `UTC` }, [`ru-RU`])
    await open(laptop)
    await laptop.state.save({ language: `en` })

    expect(laptop.state.format.value.locale).toBe(`en-GB`)
  })
})

describe(`starting a session`, () => {
  it(`tells the server this device's zone and region format`, async () => {
    const backend = server()
    const phone = device(backend, { locale: `th-TH`, timeZone: `Asia/Bangkok` })

    phone.state.start()
    await settle()

    expect(backend.told).toEqual([{ locale: `th-TH`, timeZone: `Asia/Bangkok` }])
  })
})

describe(`signing out`, () => {
  it(`keeps the device's zone choice when returning from a support view`, async () => {
    const laptop = device(server(), { locale: `en-GB`, timeZone: `Asia/Bangkok` })
    await open(laptop)
    await laptop.state.save({ timeZone: `Europe/Berlin` })
    laptop.state.keepZone()
    laptop.state.reset({ keepCache: true })
    laptop.state.reset({ keepCache: true })
    expect(laptop.kept()).toBe(`Asia/Bangkok`)
    await open(laptop)
    expect(laptop.state.otherZone.value).toBeNull()
  })

  it(`forgets the person's preferences and what this device kept`, async () => {
    const backend = server()
    const laptop = device(backend, { locale: `en-GB`, timeZone: `Asia/Bangkok` })
    await open(laptop)
    await laptop.state.save({ timeZone: `Europe/Berlin`, locale: `de-DE` })
    laptop.state.keepZone()

    laptop.state.reset()

    expect(laptop.state.value.value).toEqual(DEFAULT_PREFERENCES)
    expect(laptop.state.loaded.value).toBe(false)
    expect(laptop.kept()).toBeNull()
  })
})

const REGION = { locale: `de-DE`, timeZone: null, hourCycle: null, firstDay: null } as const

describe(`preferences saved close together`, () => {
  it(`keeps a theme change and then a region change, with no notice of a conflict`, async () => {
    const backend = server()
    const laptop = device(backend)
    await open(laptop)

    laptop.theme.set(ThemeValue.DARK)
    const outcome = await laptop.state.saveDraft(laptop.state.version.value, REGION)
    await settle()

    expect(outcome).toEqual({ ok: true })
    expect(laptop.state.conflict.value).toBe(null)
    expect(backend.row?.value).toEqual({ ...DEFAULT_PREFERENCES, theme: `dark`, locale: `de-DE` })
    expect(laptop.state.value.value).toEqual(backend.row?.value)
  })

  it(`keeps a region change and then a theme change, with no notice of a conflict`, async () => {
    const backend = server({ lateHints: true })
    const laptop = device(backend)
    await open(laptop)

    const saving = laptop.state.saveDraft(laptop.state.version.value, REGION)
    laptop.theme.set(ThemeValue.DARK)
    const outcome = await saving
    await settle()
    await settle()

    expect(outcome).toEqual({ ok: true })
    expect(laptop.state.conflict.value).toBe(null)
    expect(laptop.state.announcement.value).toBe(``)
    expect(backend.row?.value).toEqual({ ...DEFAULT_PREFERENCES, theme: `dark`, locale: `de-DE` })
  })

  it(`keeps two theme changes made while a region change is on its way`, async () => {
    const backend = server()
    const laptop = device(backend)
    await open(laptop)

    const saving = laptop.state.saveDraft(laptop.state.version.value, REGION)
    laptop.theme.set(ThemeValue.DARK)
    laptop.theme.set(ThemeValue.LIGHT)
    await saving
    await settle()
    await settle()

    expect(laptop.state.conflict.value).toBe(null)
    expect(backend.row?.value).toEqual({ ...DEFAULT_PREFERENCES, theme: `light`, locale: `de-DE` })
  })

  it(`keeps a region change made on the version a theme change was still making`, async () => {
    const backend = server()
    const laptop = device(backend)
    await open(laptop)

    const base = laptop.state.version.value
    laptop.theme.set(ThemeValue.DARK)
    // The theme's save reaches the line first, so both drafts wait for the version it makes.
    await Promise.resolve()
    await Promise.resolve()
    const first = laptop.state.saveDraft(base, REGION)
    const second = laptop.state.saveDraft(base, { ...REGION, hourCycle: `h12` })

    expect([await first, await second]).toEqual([{ ok: true }, { ok: true }])
    expect(laptop.state.conflict.value).toBe(null)
    expect(backend.row?.value).toEqual({
      ...DEFAULT_PREFERENCES,
      theme: `dark`,
      locale: `de-DE`,
      hourCycle: `h12`,
    })
  })

  it(`still reports a save another device made meanwhile as a conflict`, async () => {
    const backend = server()
    const laptop = device(backend)
    const phone = device(backend)
    await open(laptop)
    await open(phone)

    phone.theme.set(ThemeValue.DARK)
    await settle()
    laptop.theme.set(ThemeValue.LIGHT)
    const outcome = await laptop.state.saveDraft(0, REGION)

    expect(outcome.ok).toBe(false)
    expect(laptop.state.conflict.value).not.toBe(null)
  })

  it(`sends the next save after one that failed`, async () => {
    const backend = server()
    const laptop = device(backend)
    await open(laptop)

    laptop.online.value = false
    laptop.theme.set(ThemeValue.DARK)
    await settle()
    laptop.online.value = true
    const outcome = await laptop.state.saveDraft(laptop.state.version.value, REGION)

    expect(outcome).toEqual({ ok: true })
    expect(backend.row?.value).toEqual({ ...DEFAULT_PREFERENCES, locale: `de-DE` })
  })

  it(`sends nothing for the next person when the person signs out while a theme save waits`, async () => {
    const backend = server()
    const laptop = device(backend)
    await open(laptop)
    const call = backend.call
    const sent: string[] = []
    let release = () => {}
    const gate = new Promise<void>((resolve) => (release = resolve))
    backend.call = async (name, payload) => {
      if (name === `preferences.save`) {
        sent.push(JSON.stringify(payload))
        await gate
      }
      return call(name, payload)
    }

    void laptop.state.saveDraft(laptop.state.version.value, REGION)
    laptop.theme.set(ThemeValue.DARK)
    await settle()
    laptop.state.reset()
    release()
    await settle()
    await settle()

    expect(sent.length).toBe(1)
    expect(backend.row?.value).toEqual({ ...DEFAULT_PREFERENCES, locale: `de-DE` })
  })

  it(`forgets the versions a run of dialog saves made once the last one is answered`, async () => {
    const backend = server()
    const laptop = device(backend)
    await open(laptop)

    await laptop.state.saveDraft(laptop.state.version.value, REGION)
    // A draft made on the version before the first save is no longer mapped forward: it is refused.
    const outcome = await laptop.state.saveDraft(0, { ...REGION, hourCycle: `h12` })

    expect(outcome.ok).toBe(false)
    expect(laptop.state.conflict.value).not.toBe(null)
  })
})
