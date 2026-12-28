import { expect } from "@std/expect"
import { afterEach, beforeEach, describe, it } from "@std/testing/bdd"
import { installLocalStorage } from "@spy4x/platform/browser/testing"
import { stub } from "@std/testing/mock"
import {
  configureModules,
  currentLayer,
  startModules,
  stopChanges,
  watchUnsentChanges,
} from "../modules.ts"
import { sessionState, type SessionUser } from "../state/session.ts"
import { createDeviceMemory } from "./device-memory.ts"
import { browserStorage, stopOffline } from "./index.ts"
import { createMemoryStorage, type MemoryDevice } from "./memory-storage.ts"
import { deviceWithQueue, pause, visiblePage } from "./modules-queue-fixture.ts"
import { sendQueueOnce } from "./send-once.ts"

describe(`a product queue after discard`, () => {
  let restore = () => {}
  let restoreCollections = () => {}
  let tasks: MemoryDevice[`queue`]
  beforeEach(async () => {
    tasks = (await deviceWithQueue(15)).of(15).queue
    visiblePage()
    restore = installLocalStorage().restore
    const original = browserStorage.writableCollections
    const product = stub(browserStorage, `writableCollections`, (id, stores, copy) => {
      const definitions = original(id, stores, copy)
      return {
        ...definitions,
        tasks: {
          ...definitions.notes,
          name: `tasks`,
          store: tasks,
          database: `offline:user:${id}:tasks-outbox`,
        },
      }
    })
    restoreCollections = () => product.restore()
  })
  afterEach(() => {
    restoreCollections()
    restore()
    delete (globalThis as { document?: unknown }).document
  })

  it(`ignores foreign names and falls back to legacy owners for a malformed marker`, async () => {
    const memory = createDeviceMemory(() => true)
    const storage = await deviceWithQueue(15)
    const foreign = `offline:user:18:unknown-outbox`
    const owned = `offline:user:15:outbox`
    localStorage.setItem(`offline:owed-deletion`, `[15]`)
    localStorage.setItem(`offline:owed-queues`, JSON.stringify([foreign]))
    const deleted: string[] = []
    await memory.retryDeletions(storage, {
      list: () => Promise.resolve([foreign, owned]),
      delete: (db) => {
        deleted.push(db)
        return Promise.resolve()
      },
    })
    expect(deleted).toEqual([owned])
    expect(memory.discarding(15)).toBe(false)
  })

  it(`retries legacy debts unless kept and clears a missing queue only after listing`, async () => {
    const memory = createDeviceMemory(() => true)
    const storage = await deviceWithQueue(15)
    localStorage.setItem(`offline:owed-deletion`, `[15,16]`)
    localStorage.setItem(`offline:kept-queue`, `16`)
    expect(memory.discarding(15)).toBe(true)
    expect(memory.discarding(16)).toBe(false)
    const databases = { ...storage.databases, list: () => Promise.resolve(undefined) }
    await memory.retryDeletions(storage, databases)
    expect(localStorage.getItem(`offline:owed-queues`)).toContain(`offline:user:15:tasks-outbox`)
    await memory.retryDeletions(storage, { ...databases, list: () => Promise.resolve([]) })
    expect(memory.discarding(15)).toBe(false)
  })

  it(`opens no built-in queue when the detached sender finds only product writes`, async () => {
    const unexpected = () => {
      throw new Error(`unexpected queue access`)
    }
    await sendQueueOnce({
      userId: 15,
      transport: { calls: { command: unexpected, query: unexpected }, canSend: () => true },
      storage: { openQueue: unexpected, openTagsQueue: unexpected },
      databases: {
        list: () => Promise.resolve([`offline:user:15:tasks-outbox`]),
        delete: unexpected,
      },
    })
    expect(await tasks.readOutbox()).toHaveLength(1)
  })

  for (const offline of [true, false]) {
    it(`blocks a product write across restart until deletion succeeds (offline=${offline})`, async () => {
      const storage = offline ? createMemoryStorage() : await deviceWithQueue(15)
      const name = `offline:user:15:tasks-outbox`
      const first = createDeviceMemory(() => true)
      const user = { id: 15 } as SessionUser
      first.rememberUser(user)
      const databases = {
        list: () => Promise.resolve([name]),
        delete: () => Promise.reject(new Error(`blocked`)),
      }
      await first.wipeDevice(storage, databases)
      expect(localStorage.getItem(`offline:owed-deletion`)).toBeNull()
      expect(localStorage.getItem(`offline:owed-queues`)).toBe(JSON.stringify([name]))
      const signedOut = sessionState.value
      const realFetch = globalThis.fetch
      const sent: string[] = []
      globalThis.fetch = (url) => {
        sent.push(String(url))
        return Promise.resolve(Response.error())
      }
      try {
        configureModules({ realtime: false, offline })
        sessionState.value = { ...signedOut, user }
        startModules(15, { pull: () => {}, check: () => Promise.resolve() }, {
          storage,
          databases: {
            ...databases,
            // A built-in queue left alongside the discarded one must not start a detached send.
            list: () => Promise.resolve(offline ? [name] : [name, `offline:user:15:outbox`]),
          },
        })
        await pause(0)
        dispatchEvent(new Event(`online`))
        await pause(0)
        expect(sent).toEqual([])
        expect(currentLayer()).toBeNull()
        expect(await watchUnsentChanges()).toBeNull()
      } finally {
        stopChanges()
        await stopOffline()
        configureModules({})
        sessionState.value = signedOut
        globalThis.fetch = realFetch
      }
      const restart = createDeviceMemory(() => offline)
      expect(restart.discarding(15)).toBe(true)
      expect(restart.discarding(16)).toBe(false)
      const deleted: string[] = []
      const retry = () =>
        restart.retryDeletions(storage, {
          list: databases.list,
          async delete(db) {
            deleted.push(db)
            if (db === name) {
              for (const entry of await tasks.readOutbox()) await tasks.removeEntry(entry.seq!)
            }
          },
        })
      await Promise.all([retry(), retry()])
      expect(deleted).toEqual([name])
      expect(await tasks.readOutbox()).toEqual([])
      expect(restart.discarding(15)).toBe(false)
      expect(localStorage.getItem(`offline:owed-queues`)).toBeNull()
    })
  }
})
