import { expect } from "@std/expect"
import { afterEach, beforeEach, it } from "@std/testing/bdd"
import { installLocalStorage } from "@spy4x/platform/browser/testing"
import {
  checkGuestQueue,
  configureModules,
  currentLayer,
  flushOutbox,
  offlineTransportFor,
  recallUser,
  rememberUser,
  startModules,
  stopChanges,
  watchUnsentChanges,
} from "../modules.ts"
import { sessionState, type SessionUser } from "../state/session.ts"
import { stopOffline } from "./index.ts"
import { createMemoryStorage } from "./memory-storage.ts"
import { deviceWithQueue, pause, until, visiblePage } from "./modules-queue-fixture.ts"

const signedOut = sessionState.value
const realFetch = globalThis.fetch
const guest = (id: number) => ({ id, guestSince: new Date(0) }) as SessionUser
const view = (id: number, operatorId = 1) => ({
  ...signedOut,
  user: guest(id),
  viewAs: { operatorId, operatorName: null },
})
const pulls: boolean[] = []
const reads = { pull: () => {}, check: (full: boolean) => Promise.resolve(void pulls.push(full)) }
let restore = () => {}
let sends = 0

beforeEach(() => {
  restore = installLocalStorage().restore
  visiblePage()
  configureModules({ offline: true, realtime: false })
  pulls.length = 0
  sends = 0
  globalThis.fetch = () => {
    sends++
    return Promise.resolve(Response.json({ result: {} }))
  }
})

afterEach(async () => {
  stopChanges()
  await stopOffline()
  sessionState.value = signedOut
  configureModules({})
  restore()
  globalThis.fetch = realFetch
  delete (globalThis as { document?: unknown }).document
})

for (const offline of [true, false]) {
  it(`#3104 support pulls without touching either account's device data with offline ${offline}`, async () => {
    const storage = await deviceWithQueue(7)
    const operator = guest(1)
    rememberUser(operator)
    const hint = localStorage.getItem("offline:session")
    localStorage.setItem("offline:signed-out", "true")
    configureModules({ offline, realtime: false })
    const state = view(7)
    sessionState.value = state
    let opened = 0
    let listed = 0
    const databases = {
      ...storage.databases,
      list: () => (listed++, storage.databases.list()),
    }
    rememberUser(state.user, storage, databases)
    startModules(7, reads, {
      storage: { ...storage, openQueue: (id) => (opened++, storage.openQueue!(id)) },
      databases,
    })
    await until(() => pulls.length > 0)
    dispatchEvent(new Event("online"))
    await flushOutbox()
    const wait = await watchUnsentChanges()
    wait?.dispose()
    const inspect = await checkGuestQueue(7, "inspect")
    const send = await checkGuestQueue(7, "send")
    await pause(0)
    expect(pulls[0]).toBe(true)
    expect({ opened, listed, sends }).toEqual({ opened: 0, listed: 0, sends: 0 })
    expect({ inspect, send }).toEqual({ inspect: "blocked", send: "blocked" })
    expect(wait).toBeNull()
    expect(currentLayer()).toBeNull()
    expect(localStorage.getItem("offline:session")).toBe(hint)
    expect(localStorage.getItem("offline:signed-out")).toBe("true")
    expect(await storage.of(7).queue.readOutbox()).toHaveLength(1)
  })
}

for (const target of [7, 8]) {
  it(`viewing user ${target} detaches user 7's layer and keeps the unsent edit`, async () => {
    const storage = await deviceWithQueue(7)
    const options = { storage, databases: storage.databases }
    rememberUser(guest(7))
    startModules(7, reads, options)
    await currentLayer()!.loaded
    expect(recallUser()?.id).toBe(7)
    await until(() => pulls.length === 1)
    sessionState.value = view(target)
    startModules(target, reads, options)
    await pause(0)
    expect(currentLayer() === null).toBe(true)
    expect(pulls).toEqual([true, true])
    expect(await storage.of(7).queue.readOutbox()).toHaveLength(1)
    expect(sends).toBe(0)
  })
}

it("a transport cannot send when support starts for the same user", () => {
  const storage = createMemoryStorage()
  sessionState.value = { ...signedOut, user: guest(7) }
  startModules(7, reads, { storage })
  const transport = offlineTransportFor(7, {
    command: () => Promise.resolve(),
    query: () => Promise.resolve(),
  })
  expect(transport.canSend()).toBe(true)
  sessionState.value = view(7)
  expect(transport.canSend()).toBe(false)
  startModules(7, reads, { storage })
  sessionState.value = { ...signedOut, user: guest(7) }
  expect(transport.canSend()).toBe(false)
})

it("support restarts only when the operator changes for the same user", async () => {
  const storage = createMemoryStorage()
  sessionState.value = view(7)
  startModules(7, reads, { storage })
  await until(() => pulls.length === 1)
  sessionState.value = view(7)
  startModules(7, reads, { storage })
  await pause(0)
  expect(pulls).toEqual([true])
  sessionState.value = view(7, 2)
  startModules(7, reads, { storage })
  await pause(0)
  expect(pulls).toEqual([true, true])
})

it("ordinary sign-in after support for the same user opens the layer and remembers them", async () => {
  const storage = createMemoryStorage()
  sessionState.value = view(7)
  startModules(7, reads, { storage })
  await until(() => pulls.length === 1)
  const user = guest(7)
  sessionState.value = { ...signedOut, user }
  rememberUser(user)
  startModules(7, reads, { storage })
  await pause(0)
  expect(pulls).toEqual([true, true])
  expect(currentLayer()?.userId).toBe(7)
  expect(recallUser()?.id).toBe(7)
})

it("late deletion from ordinary startup cannot open a layer in support", async () => {
  const storage = createMemoryStorage()
  const gate = Promise.withResolvers<void>()
  localStorage.setItem("offline:owed-deletion", "[7]")
  const databases = {
    ...storage.databases,
    delete: (name: string) => gate.promise.then(() => storage.databases.delete(name)),
  }
  startModules(7, reads, { storage, databases })
  expect(currentLayer()).toBeNull()
  sessionState.value = view(7)
  startModules(7, reads, { storage, databases })
  gate.resolve()
  await until(() => !localStorage.getItem("offline:owed-deletion"))
  await pause(0)
  expect(currentLayer() === null).toBe(true)
})
