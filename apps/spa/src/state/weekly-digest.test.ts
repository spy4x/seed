import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { WeeklyDigestSetting, WeeklyDigestState } from "@domain/notifications"
import { RealtimeRequestError } from "@spy4x/realtime"
import { createWeeklyDigestStore, type WeeklyDigestDependencies } from "./weekly-digest.ts"

const ON: WeeklyDigestState = {
  on: true,
  weekday: 3,
  hour: 7,
  timeZone: "Europe/Berlin",
  nextAt: "2026-12-23T06:00:00.000Z",
}

function dependencies(overrides: Partial<WeeklyDigestDependencies> = {}): WeeklyDigestDependencies {
  return {
    get: () => Promise.resolve({ on: false }),
    save: () => Promise.resolve({ on: false }),
    ...overrides,
  }
}

describe("weekly digest store", () => {
  it("reads the saved setting", async () => {
    const store = createWeeklyDigestStore(dependencies({ get: () => Promise.resolve(ON) }))

    await store.load()

    expect(store.state.value).toEqual(ON)
    expect(store.error.value).toBeNull()
  })

  it("shows no setting and an error when a read fails after a good one", async () => {
    let fail = false
    const store = createWeeklyDigestStore(dependencies({
      get: () => fail ? Promise.reject(new Error("boom")) : Promise.resolve(ON),
    }))
    await store.load()
    fail = true

    await store.load()

    expect(store.state.value).toBeNull()
    expect(store.error.value).toEqual({ key: "ProfileWeeklyDigest.loadFailed" })
  })

  it("sends the weekday, hour and zone to the server and shows the answer", async () => {
    const sent: WeeklyDigestSetting[] = []
    const store = createWeeklyDigestStore(dependencies({
      save: (setting) => {
        sent.push(setting)
        return Promise.resolve(ON)
      },
    }))

    await store.save({ on: true, weekday: 3, hour: 7, timeZone: "Europe/Berlin" })

    expect(sent).toEqual([{ on: true, weekday: 3, hour: 7, timeZone: "Europe/Berlin" }])
    expect(store.state.value).toEqual(ON)
    expect(store.pending.value).toBe(false)
  })

  it("keeps the saved setting and shows the server's words when a save is refused", async () => {
    const store = createWeeklyDigestStore(dependencies({
      get: () => Promise.resolve(ON),
      save: () => Promise.reject(new RealtimeRequestError("bad_request", "Pick a real zone")),
    }))
    await store.load()

    await store.save({ on: false })

    expect(store.state.value).toEqual(ON)
    expect(store.error.value).toEqual({ text: "Pick a real zone" })
    expect(store.pending.value).toBe(false)
  })

  it("says the save failed when the failure carries no words of its own", async () => {
    const store = createWeeklyDigestStore(dependencies({
      save: () => Promise.reject(new Error("boom")),
    }))

    await store.save({ on: false })

    expect(store.error.value).toEqual({ key: "ProfileWeeklyDigest.saveFailed" })
  })

  it("refuses a second save while one is in flight", async () => {
    let release!: (state: WeeklyDigestState) => void
    let calls = 0
    const store = createWeeklyDigestStore(dependencies({
      save: () => {
        calls++
        return new Promise((resolve) => release = resolve)
      },
    }))

    const first = store.save({ on: false })
    await store.save({ on: false })
    release({ on: false })
    await first

    expect(calls).toBe(1)
  })

  it("clears an earlier error when the next save starts", async () => {
    let fail = true
    const store = createWeeklyDigestStore(dependencies({
      save: () => fail ? Promise.reject(new Error("x")) : Promise.resolve({ on: false }),
    }))
    await store.save({ on: false })
    fail = false

    await store.save({ on: false })

    expect(store.error.value).toBeNull()
  })

  it("reads on a hint only while the profile page is open", async () => {
    let reads = 0
    const store = createWeeklyDigestStore(dependencies({
      get: () => {
        reads++
        return Promise.resolve(reads === 1 ? ON : { on: false })
      },
    }))

    await store.hint()
    expect(reads).toBe(0)

    await store.open()
    expect(reads).toBe(1)
    expect(store.state.value).toEqual(ON)

    await store.hint()
    expect(reads).toBe(2)
    expect(store.state.value).toEqual({ on: false })

    store.close()
    await store.hint()
    expect(reads).toBe(2)
  })

  it("drops a stale read that finishes after a newer read or while a save is in flight", async () => {
    const first = Promise.withResolvers<WeeklyDigestState>()
    const second = Promise.withResolvers<WeeklyDigestState>()
    const third = Promise.withResolvers<WeeklyDigestState>()
    const saving = Promise.withResolvers<WeeklyDigestState>()
    let readCount = 0
    const store = createWeeklyDigestStore(dependencies({
      get: () => {
        readCount++
        return readCount === 1 ? first.promise : readCount === 2 ? second.promise : third.promise
      },
      save: () => saving.promise,
    }))

    const r1 = store.load()
    const r2 = store.load()
    second.resolve({ on: false })
    await r2
    first.resolve(ON)
    await r1
    expect(store.state.value).toEqual({ on: false })

    const r3 = store.load()
    const save = store.save({ on: true, weekday: 3, hour: 7, timeZone: "Europe/Berlin" })
    third.resolve({ on: false })
    await r3
    saving.resolve(ON)
    await save
    expect(store.state.value).toEqual(ON)
  })

  it("drops an in-flight read and save when reset runs on session change", async () => {
    const reading = Promise.withResolvers<WeeklyDigestState>()
    const saving = Promise.withResolvers<WeeklyDigestState>()
    const store = createWeeklyDigestStore(dependencies({
      get: () => reading.promise,
      save: () => saving.promise,
    }))

    const openRead = store.open()
    expect(store.state.value).toBeNull()
    const save = store.save({ on: true, weekday: 3, hour: 7, timeZone: "Europe/Berlin" })

    store.reset()
    saving.resolve(ON)
    reading.resolve(ON)
    await Promise.all([openRead, save])

    expect(store.state.value).toBeNull()
    expect(store.error.value).toBeNull()
    expect(store.pending.value).toBe(false)
    await store.hint()
    expect(store.state.value).toBeNull()
  })
})
