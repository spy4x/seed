import { expect } from "@std/expect"
import { afterEach, beforeEach, describe, it } from "@std/testing/bdd"
import { installLocalStorage } from "@spy4x/platform/browser/testing"
import { stub } from "@std/testing/mock"
import { watchAppSession } from "../app-session.ts"
import {
  checkGuestQueue,
  configureModules,
  currentLayer,
  startModules,
  stopChanges,
  watchUnsentChanges,
} from "../modules.ts"
import { clearSession, sessionState, type SessionUser } from "../state/session.ts"
import { toasts } from "../state/toasts.ts"
import { createSignOutCheck } from "../views/sign-out-check.ts"
import { createDeviceMemory } from "./device-memory.ts"
import { browserStorage, stopOffline } from "./index.ts"
import { createMemoryStorage, type MemoryDevice } from "./memory-storage.ts"
import { deviceWithQueue, pause, until, visiblePage } from "./modules-queue-fixture.ts"
import { sendQueueOnce } from "./send-once.ts"

describe(`a product queue`, () => {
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

  it(`retries recorded discards unless kept and clears a missing queue only after listing`, async () => {
    const memory = createDeviceMemory(() => true)
    const storage = await deviceWithQueue(15)
    localStorage.setItem(`offline:owed-deletion`, `[15,16]`)
    localStorage.setItem(`offline:kept-queue`, `16`)
    localStorage.setItem(`offline:owed-queues`, `[]`)
    expect(memory.discarding(15)).toBe(false)
    localStorage.setItem(`offline:owed-queues`, `{}`)
    expect(memory.discarding(15)).toBe(true)
    expect(memory.discarding(16)).toBe(false)
    localStorage.setItem(`offline:owed-queues`, `["offline:user:15:tasks-outbox"]`)
    expect(memory.discarding(15)).toBe(true)
    expect(memory.discarding(16)).toBe(false)
    const databases = { ...storage.databases, list: () => Promise.resolve(undefined) }
    await memory.retryDeletions(storage, databases)
    expect(localStorage.getItem(`offline:owed-queues`)).toContain(`offline:user:15:tasks-outbox`)
    await memory.retryDeletions(storage, { ...databases, list: () => Promise.resolve([]) })
    expect(memory.discarding(15)).toBe(false)
  })

  const database = `offline:user:15:tasks-outbox`
  it(`holds all legacy product queues through concurrent retries and a blocked listing`, async () => {
    const memory = createDeviceMemory(() => true)
    const storage = createMemoryStorage()
    localStorage.setItem(`offline:owed-deletion`, `[15,16,17]`)
    localStorage.setItem(`offline:kept-queue`, `17`)
    const blocked = { ...storage.databases, list: () => Promise.resolve(undefined) }
    await Promise.all([
      memory.retryDeletions(storage, blocked),
      memory.retryDeletions(storage, blocked),
    ])
    const next = createDeviceMemory(() => false)
    expect(next.holding(15)).toBe(true)
    expect(next.holding(16)).toBe(true)
    expect(next.holding(17)).toBe(false)
    next.resolveQueue(16, `discard`)
    const deleted: string[] = []
    const other = `offline:user:16:tasks-outbox`
    await next.wipeDevice(storage, {
      list: () => Promise.resolve([database, other]),
      delete: (name) => {
        deleted.push(name)
        return Promise.resolve()
      },
    })
    expect(deleted).toEqual([other])
    expect(next.holding(15)).toBe(true)
  })

  it(`retries only recognized discards alongside retired queues after an upgrade`, async () => {
    const memory = createDeviceMemory(() => true)
    const storage = createMemoryStorage()
    const retired = `offline:user:15:retired-outbox`
    const foreign = `offline:user:16:unknown-outbox`
    localStorage.setItem(
      `offline:owed-queues`,
      JSON.stringify([retired, database, foreign, null, database]),
    )
    expect(memory.discarding(15)).toBe(true)
    expect(memory.discarding(16)).toBe(false)
    const deleted: string[] = []
    const databases = {
      list: () => Promise.resolve([retired, database, foreign, `offline:user:15:outbox`]),
      async delete(name: string) {
        deleted.push(name)
        if (deleted.length === 1) throw new Error(`blocked`)
      },
    }
    await memory.retryDeletions(storage, databases)
    expect(deleted).toEqual([database])
    expect(memory.discarding(15)).toBe(true)
    await memory.retryDeletions(storage, databases)
    expect(deleted).toEqual([database, database])
    expect(memory.discarding(15)).toBe(false)
  })

  it(`keeps the owner's product queue when the server ends the session`, async () => {
    const memory = createDeviceMemory(() => true)
    memory.rememberUser({ id: 15 } as SessionUser)
    const other = `offline:user:16:tasks-outbox`
    const deleted: string[] = []
    await memory.wipeDeviceKeepingQueue(createMemoryStorage(), {
      list: () => Promise.resolve([database, other]),
      delete: (name) => Promise.resolve(void deleted.push(name)),
    })
    expect(deleted).toEqual([other])
    expect(memory.discarding(15)).toBe(false)
  })

  it(`keeps a failed product send and retries without opening or deleting absent queues`, async () => {
    const unexpected = () => {
      throw new Error(`unexpected queue access`)
    }
    const deleted: string[] = []
    const options = {
      userId: 15,
      transport: {
        calls: { command: () => Promise.reject(new TypeError(`offline`)), query: unexpected },
        canSend: () => true,
      },
      storage: { openQueue: unexpected, openTagsQueue: unexpected },
      databases: {
        list: () => Promise.resolve([database]),
        delete: (name: string) => Promise.resolve(void deleted.push(name)),
      },
    }
    expect(await sendQueueOnce(options)).toEqual({ done: false, refused: [] })
    expect(deleted).toEqual([])
    expect(await tasks.readOutbox()).toHaveLength(1)
    const [entry] = await tasks.readOutbox()
    await tasks.putEntry({ ...entry, status: `conflict` })
    expect(await sendQueueOnce(options)).toEqual({ done: true, refused: [`Plan`] })
    expect(deleted).toEqual([database])
  })

  describe(`before sign-out`, () => {
    const signedOut = sessionState.value
    const fetch = globalThis.fetch
    let sent: string[]
    beforeEach(() => {
      sent = []
      globalThis.fetch = (url) => {
        sent.push(String(url))
        const note = { id: `n-1`, groupId: `g-1`, title: `Plan`, body: ``, tagIds: [], version: 2 }
        return Promise.resolve(Response.json({ result: { note } }))
      }
    })
    afterEach(async () => {
      toasts.clear()
      stopChanges()
      await stopOffline()
      configureModules({})
      sessionState.value = signedOut
      globalThis.fetch = fetch
    })

    // Unless already signed in, leave the edit for the sign-out check.
    async function start(offline: boolean, storage = createMemoryStorage(), onDelete?: () => void) {
      configureModules({ realtime: false, offline })
      const names = new Set([database])
      startModules(15, { pull: () => {}, check: () => Promise.resolve() }, {
        storage,
        queueReadDeadlineMs: 50,
        databases: {
          list: () => Promise.resolve([...names]),
          async delete(name) {
            names.delete(name)
            onDelete?.()
          },
        },
      })
      await currentLayer()?.loaded
      await pause(0)
      sessionState.value = {
        ...signedOut,
        user: { id: 15, guestSince: new Date(0) } as SessionUser,
      }
    }

    it(`sends a pending product write on ordinary signed-in startup`, async () => {
      sessionState.value = { ...signedOut, user: { id: 15 } as SessionUser }
      await start(true)
      expect(sent).toEqual([`/api/call/note.update`])
      expect(await tasks.readOutbox()).toEqual([])
    })

    for (const offline of [true, false]) {
      it(`skips the prompt for a readable empty product queue (offline=${offline})`, async () => {
        const [entry] = await tasks.readOutbox()
        await tasks.removeEntry(entry.seq!)
        await start(offline)
        expect(await watchUnsentChanges()).toBeNull()
        expect(await checkGuestQueue(15, `inspect`)).toBe(`empty`)
      })

      it(`asks, keeps a cancelled edit and sends once on reconnect (offline=${offline})`, async () => {
        await start(offline)
        const before = await tasks.readOutbox()
        let asked = 0
        let left = false
        await createSignOutCheck({
          watch: watchUnsentChanges,
          mounted: () => true,
          signOutNow: () => left = true,
          ask(wait) {
            asked = wait.view.value.unsent
            wait.dispose()
          },
        })()
        expect({ asked, left }).toEqual({ asked: 1, left: false })
        await pause(0)
        expect(await tasks.readOutbox()).toEqual(before)
        expect(sent).toEqual([])
        const wait = (await watchUnsentChanges())!
        try {
          wait.send()
          dispatchEvent(new Event(`online`))
          await until(() => wait.view.value.unsent === 0)
          await pause(0)
          expect(sent).toEqual([`/api/call/note.update`])
          expect(await tasks.readOutbox()).toEqual([])
          expect(await watchUnsentChanges()).toBeNull()
        } finally {
          wait.dispose()
        }
        stopChanges()
        expect(toasts.list.value).toEqual([])
      })

      it(`finds a guest's edit without sending it (offline=${offline})`, async () => {
        await start(offline)
        expect(await checkGuestQueue(15, `inspect`)).toBe(`pending`)
        if (!offline) expect(await checkGuestQueue(15, `send`)).toBe(`blocked`)
        expect(await tasks.readOutbox()).toHaveLength(1)
      })

      it(`keeps an unreadable product queue and blocks a guest move (offline=${offline})`, async () => {
        const read = tasks.readOutbox
        tasks.readOutbox = () => Promise.reject(new Error(`blocked`))
        await start(offline)
        const wait = await watchUnsentChanges()
        try {
          expect(wait?.view.value.unsent).toBeGreaterThan(0)
          expect(await checkGuestQueue(15, `inspect`)).toBe(`blocked`)
          expect(await checkGuestQueue(15, `send`)).toBe(`blocked`)
          wait!.send()
          await pause(0)
          expect(wait!.view.value.unsent).toBeGreaterThan(0)
          expect(sent).toEqual([])
          tasks.readOutbox = read
          expect(await read()).toHaveLength(1)
          dispatchEvent(new Event(`online`))
          await until(() => wait!.view.value.unsent === 0)
          expect(sent).toEqual([`/api/call/note.update`])
          expect(await read()).toEqual([])
        } finally {
          wait?.dispose()
        }
      })
    }

    it(`sends once when reconnect races Send in a tab without Web Locks`, async () => {
      const locks = Object.getOwnPropertyDescriptor(navigator, `locks`)
      Object.defineProperty(navigator, `locks`, { configurable: true, value: undefined })
      try {
        await start(false)
        const wait = (await watchUnsentChanges())!
        try {
          wait.send()
          dispatchEvent(new Event(`online`))
          await until(() => wait.view.value.unsent === 0)
          expect(sent).toEqual([`/api/call/note.update`])
        } finally {
          wait.dispose()
        }
      } finally {
        if (locks) Object.defineProperty(navigator, `locks`, locks)
        else Reflect.deleteProperty(navigator, `locks`)
      }
    })

    it(`asks when a listed product queue stalls past the read deadline`, async () => {
      await start(false)
      const read = tasks.readOutbox
      tasks.readOutbox = () => new Promise(() => {})
      const wait = await watchUnsentChanges()
      expect(wait?.view.value.unsent).toBe(1)
      wait?.dispose()
      expect(await checkGuestQueue(15, `inspect`)).toBe(`blocked`)
      expect(await read()).toHaveLength(1)
    })

    it(`warns after a detached refusal without exposing the title after sign-out`, async () => {
      const [entry] = await tasks.readOutbox()
      await tasks.putEntry({ ...entry, status: `conflict` })
      await start(false)
      const wait = (await watchUnsentChanges())!
      try {
        wait.send()
        await until(() => wait.view.value.unsent === 0)
      } finally {
        wait.dispose()
      }
      stopChanges()
      sessionState.value = signedOut
      expect(toasts.list.value.map(({ type, body, duration }) => [type, body, duration])).toEqual([
        [`warning`, `1 change you made offline couldn't be saved.`, 0],
      ])
    })

    for (const dismissed of [false, true]) {
      it(`hides reconnect refusal titles on sign-out (dismissed=${dismissed})`, async () => {
        const [entry] = await tasks.readOutbox()
        await tasks.putEntry({ ...entry, status: `conflict` })
        await start(false)
        const wait = (await watchUnsentChanges())!
        try {
          dispatchEvent(new Event(`online`))
          wait.send()
          await until(() => wait.view.value.unsent === 0)
        } finally {
          wait.dispose()
        }
        const [warning] = toasts.list.value
        expect(warning.body).toContain(`"Plan"`)
        if (dismissed) toasts.remove(warning.id)
        stopChanges()
        sessionState.value = signedOut
        expect(toasts.list.value).toEqual(
          dismissed ? [] : [
            { ...warning, body: `1 change you made offline couldn't be saved.` },
          ],
        )
      })
    }

    it(`keeps only the lost-edits warning, without its title, when the session ends`, async () => {
      const [entry] = await tasks.readOutbox()
      await tasks.putEntry({ ...entry, status: `conflict` })
      await start(false)
      sessionState.value = { ...sessionState.value, isReady: true }
      const app = watchAppSession()
      try {
        dispatchEvent(new Event(`online`))
        await until(() => toasts.list.value.length > 0)
        const [warning] = toasts.list.value
        expect(warning.body).toContain(`"Plan"`)
        toasts.error({ body: `Could not revoke “Gemini”. Not now.`, duration: 0 })
        clearSession()
        expect(toasts.list.value).toEqual([
          { ...warning, body: `1 change you made offline couldn't be saved.` },
        ])
      } finally {
        app.stop()
        await app.cleanup
      }
    })

    it(`shows only the count when a reconnect refusal arrives after sign-out`, async () => {
      const [entry] = await tasks.readOutbox()
      await tasks.putEntry({ ...entry, status: `conflict` })
      await start(false, undefined, () => {
        stopChanges()
        sessionState.value = signedOut
      })
      dispatchEvent(new Event(`online`))
      await until(() => toasts.list.value.length > 0)
      expect(toasts.list.value.map(({ body }) => body)).toEqual([
        `1 change you made offline couldn't be saved.`,
      ])
    })

    it(`shows a refused product edit with its group and blocks the guest move`, async () => {
      const [entry] = await tasks.readOutbox()
      await tasks.putEntry({ ...entry, status: `conflict` })
      await start(true)
      const wait = await watchUnsentChanges()
      expect(wait?.view.value).toMatchObject({ unsent: 1, conflicts: 1, reviewGroupId: `g-1` })
      wait?.dispose()
      expect(await checkGuestQueue(15, `inspect`)).toBe(`conflict`)
    })

    it(`counts a product edit held by a refused tag`, async () => {
      const storage = createMemoryStorage()
      const [entry] = await tasks.readOutbox()
      await tasks.putEntry({ ...entry, payload: { ...entry.payload, tagIds: [`t-1`] } })
      await storage.of(15).tagsQueue.putEntry({
        key: `key-t-1`,
        queuedAt: entry.queuedAt,
        baseVersion: 0,
        attempted: false,
        entityId: `t-1`,
        kind: `create`,
        payload: { groupId: `g-1`, name: `Urgent`, color: `#b91c1c` },
        status: `conflict`,
      })
      await start(true, storage)
      const wait = await watchUnsentChanges()
      expect(wait?.view.value).toMatchObject({ unsent: 2, conflicts: 2, reviewGroupId: `g-1` })
      wait?.dispose()
    })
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
