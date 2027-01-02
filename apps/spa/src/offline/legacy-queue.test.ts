import { expect } from "@std/expect"
import { afterEach, beforeEach, describe, it } from "@std/testing/bdd"
import { installLocalStorage } from "@spy4x/platform/browser/testing"
import {
  configureModules,
  currentLayer,
  rememberUser,
  startModules,
  stopChanges,
  watchUnsentChanges,
  wipeDevice,
  wipeDeviceKeepingQueue,
} from "../modules.ts"
import { sessionState, type SessionUser } from "../state/session.ts"
import { stopOffline } from "./index.ts"
import { deviceWithQueue, pause, until, visiblePage } from "./modules-queue-fixture.ts"

const signedOut = sessionState.value
const user = (id: number) => ({ id }) as SessionUser
const realFetch = globalThis.fetch
const reads = { pull: () => {}, check: () => Promise.resolve() }
let restore: () => void
let storage: Awaited<ReturnType<typeof deviceWithQueue>>
let sent: number

function start(id: number, offline = false) {
  configureModules({ realtime: false, offline })
  sessionState.value = { ...signedOut, user: user(id) }
  rememberUser(user(id), storage, storage.databases)
  startModules(id, reads, { storage, databases: storage.databases })
}

describe("legacy read cleanup without a queue decision (#2933)", () => {
  beforeEach(async () => {
    restore = installLocalStorage().restore
    visiblePage()
    storage = await deviceWithQueue(7)
    localStorage.setItem("offline:owed-deletion", "[7]")
    sent = 0
    globalThis.fetch = () => {
      sent++
      const note = { id: "n-1", groupId: "g-1", title: "Plan", body: "", tagIds: [], version: 2 }
      return Promise.resolve(Response.json({ result: { note } }))
    }
  })
  afterEach(async () => {
    stopChanges()
    await stopOffline()
    restore()
    configureModules({})
    sessionState.value = signedOut
    globalThis.fetch = realFetch
    delete (globalThis as { document?: unknown }).document
  })

  it("holds the edit through reconnect and restart until its owner chooses Send", async () => {
    start(7)
    await pause(0)
    dispatchEvent(new Event("online"))
    await pause(0)
    expect(sent).toBe(0)
    expect(await storage.of(7).queue.readOutbox()).toHaveLength(1)
    const cancelled = await watchUnsentChanges()
    expect(cancelled?.view.value.unsent).toBe(1)
    cancelled?.dispose()
    stopChanges()
    start(7, true)
    const wait = await watchUnsentChanges()
    try {
      expect(currentLayer()).toBeNull()
      expect(sent).toBe(0)
      wait!.send()
      await until(() => wait!.view.value.unsent === 0)
      expect(sent).toBe(1)
    } finally {
      wait?.dispose()
    }
  })

  it("ignores a stale answer and keeps the edit through expiry and another account's wipe", async () => {
    start(7, true)
    const stale = await watchUnsentChanges()
    try {
      expect(stale?.view.value.unsent).toBe(1)
      sessionState.value = { ...signedOut, user: user(8) }
      expect(await watchUnsentChanges()).toBeNull()
      stale!.send()
      stale!.discard?.()
      stopChanges()
      await wipeDeviceKeepingQueue(storage, storage.databases)
      start(8, true)
      stopChanges()
      await wipeDevice(storage, storage.databases)
      expect(sent).toBe(0)
      expect(await storage.of(7).queue.readOutbox()).toHaveLength(1)
    } finally {
      stale?.dispose()
    }
  })

  for (const switchAccount of [false, true]) {
    const scenario = switchAccount ? "another account wipes the device" : "saving the hold fails"
    it(`holds the edit on signed-out startup when ${scenario}`, async () => {
      configureModules({ realtime: false, offline: true })
      localStorage.setItem(`offline:session`, JSON.stringify(user(7)))
      const setItem = localStorage.setItem.bind(localStorage)
      if (!switchAccount) {
        localStorage.setItem = (key, value) => {
          if (key === `offline:owed-queues`) throw new Error(`blocked`)
          setItem(key, value)
        }
      }
      await wipeDeviceKeepingQueue(storage, storage.databases)
      localStorage.setItem = setItem
      if (switchAccount) {
        start(8, true)
        stopChanges()
        await wipeDevice(storage, storage.databases)
      }
      start(7)
      await pause(0)
      expect(sent).toBe(0)
      expect(await storage.of(7).queue.readOutbox()).toHaveLength(1)
      const wait = await watchUnsentChanges()
      expect(wait?.view.value.unsent).toBe(1)
      wait?.dispose()
    })
  }

  it("records only the owner's discard before a wipe and never replays it", async () => {
    start(7)
    const wait = await watchUnsentChanges()
    expect(wait?.view.value.unsent).toBe(1)
    wait!.discard!()
    expect(localStorage.getItem("offline:owed-queues")).toContain("offline:user:7:outbox")
    wait!.dispose()
    stopChanges()
    await wipeDevice(storage, { ...storage.databases, list: () => Promise.resolve(undefined) })
    start(7)
    expect(await watchUnsentChanges()).toBeNull()
    expect(await storage.of(7).queue.readOutbox()).toHaveLength(0)
    expect(sent).toBe(0)
  })

  it("replays an explicitly read-only debt with local data off", async () => {
    localStorage.setItem("offline:owed-queues", "[]")
    start(7)
    await until(() => sent === 1)
    await pause(0)
    expect(await storage.of(7).queue.readOutbox()).toHaveLength(0)
  })

  it("opens local data after proving a legacy queue empty", async () => {
    localStorage.setItem("offline:owed-deletion", "[7,8]")
    start(8, true)
    await until(() => currentLayer()?.userId === 8)
    expect(await storage.of(7).queue.readOutbox()).toHaveLength(1)
  })
})
