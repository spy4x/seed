import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import {
  createNotesStore,
  type NoteItem,
  type NotePage,
  type NotesDependencies,
} from "../state/notes.ts"
import type { CallPort } from "@spy4x/realtime/calls"
import { createCollections } from "@spy4x/realtime/collections"
import { RealtimeRequestError } from "@spy4x/realtime"
import { ReadRefused } from "@spy4x/realtime/read-cache"
import { createMemoryOutboxStore } from "@spy4x/realtime/outbox"
import { signal } from "@preact/signals"
import { FakeChannel } from "@spy4x/realtime/testing"
import { createNoteSearch } from "../state/search.ts"
import { deviceCopy } from "./device-copy.ts"
import { currentLayer, notesOnDeviceVersion, startOffline, stopOffline } from "./index.ts"
import { createMemoryStorage } from "./memory-storage.ts"
import {
  type ChangesServer,
  createChangesServer,
  createMemoryChangesCopy,
} from "./memory-changes.ts"
import type { NoteEntry, NotePayload } from "./notes-cache.ts"
import { createMemoryTagsCache } from "./tags-cache.ts"
import { notesCollection, offlineNotes } from "./notes-collection.ts"
import { createMemoryOutboxStore as memoryQueue } from "@spy4x/realtime/outbox"
import { tagsCollection } from "./tags-collection.ts"

const groupId = "g-1"

function note(id: string, version = 1, title = id): NoteItem {
  return {
    id,
    groupId,
    title,
    body: "",
    tagIds: [],
    version,
    changeSequence: "1",
    createdByUserId: 1,
    updatedByUserId: 1,
    createdAt: "2026-10-02T00:00:00.000Z",
    updatedAt: "2026-10-02T00:00:00.000Z",
  }
}

/** What the server holds, and whether a read reaches it. */
interface Network {
  state: { up: boolean; reads: number; error?: Error }
  server: ChangesServer
}

/**
 * The notes of user 1 on a device in memory, with a server that takes every write. Its pull reads
 * `net`; without one, no read reaches the server.
 */
function layerWith(online: { socket: boolean }, net?: Network) {
  const changes = createMemoryChangesCopy()
  const copy = deviceCopy({
    copy: changes,
    fetch(group, after) {
      if (!net) return Promise.reject(new TypeError("Failed to fetch"))
      net.state.reads++
      if (net.state.error) return Promise.reject(net.state.error)
      if (!net.state.up) return Promise.reject(new TypeError("Failed to fetch"))
      return Promise.resolve(net.server.answer(group, after))
    },
  })
  const cache = copy.notes
  const calls: CallPort = {
    command: (_name, payload) =>
      Promise.resolve({ note: note(String((payload as { id: string }).id), 1, "sent") }),
    query: () => Promise.reject(new Error("the test reads no note for a conflict")),
  }
  const definition = notesCollection({
    userId: 1,
    cache,
    store: createMemoryOutboxStore<NotePayload, NoteItem>(),
  })
  const tags = tagsCollection({
    userId: 1,
    cache: createMemoryTagsCache(),
    store: memoryQueue(),
  })
  const collections = createCollections({
    collections: [tags, definition],
    calls,
    canSend: () => online.socket,
    now: () => "2026-10-03T00:00:00.000Z",
  })
  const notes = collections.get(definition)
  const entries = signal<readonly NoteEntry[]>([])
  notes.outbox.subscribe((all) => entries.value = all)
  /** Puts `held` on the device as the copy of `group`, as a pull would have. */
  const seed = (held: NoteItem[], group = groupId, through = 1) =>
    changes.replace(group, { notes: held, tags: [] }, through)
  return { copy, cache, notes, entries, seed, calls }
}

/**
 * Server-side dependencies whose network the test switches off and on. `pages` are the pages of the
 * notes list. The pull can serve a smaller window through `server.notes`.
 */
function network(pages: NoteItem[][]) {
  const state: Network["state"] = { up: true, reads: 0 }
  const server = createChangesServer({ notes: pages.flat() })
  const online: NotesDependencies = {
    fetchPage(_group, cursor): Promise<NotePage> {
      state.reads++
      if (!state.up) return Promise.reject(new TypeError("Failed to fetch"))
      const index = Number(cursor ?? 0)
      return Promise.resolve({
        notes: pages[index],
        nextCursor: index + 1 < pages.length ? String(index + 1) : null,
      })
    },
    get: (_group, id) => Promise.resolve({ note: note(id) }),
    create: () => Promise.reject(new Error("the store must not call the network to write")),
    update: () => Promise.reject(new Error("the store must not call the network to write")),
    delete: () => Promise.reject(new Error("the store must not call the network to write")),
    restore: () => Promise.reject(new Error("the test restores nothing")),
    move: () => Promise.reject(new Error("the test moves nothing")),
    newId: () => "id",
  }
  return { state, online, server, net: { state, server } }
}

describe("offline notes reads", () => {
  it(`reads five notes online with three saved and keeps only three offline`, async () => {
    const saved = [note("a"), note("b"), note("c")]
    const { online, net, state } = network([[note("d"), ...saved, note("e")]])
    net.server.notes = saved
    const layer = { ...layerWith({ socket: false }, net), window: 3 }
    const store = createNotesStore(offlineNotes(online, () => layer))
    await store.open(groupId, null)
    expect(store.notes.value.map((n) => n.id).sort()).toEqual(["a", "b", "c", "d", "e"])
    expect((await layer.cache.read(groupId)).length).toBe(3)
    state.up = false
    await store.open("other", null)
    await store.open(groupId, null)
    expect(store.notes.value.map((n) => n.id).sort()).toEqual(["a", "b", "c"])
    expect(store.windowState.value).toBe("saved")
    state.up = true
    await store.refresh()
    expect(store.windowState.value).toBe("online")
    expect(store.notes.value.length).toBe(5)
  })

  it(`pages only on demand, preserving queued edits and deletes across overlaps`, async () => {
    const { online, net, state } = network([[note("b"), note("c")], [
      note("c"),
      note("a"),
      note("d"),
    ]])
    net.server.notes = [note("a"), note("b")]
    const layer = { ...layerWith({ socket: false }, net), window: 2 }
    await layer.seed(net.server.notes)
    const deps = offlineNotes(online, () => layer)
    await deps.update({ groupId, id: "b", version: 1, title: "mine", body: "", tagIds: [] })
    await deps.delete({ groupId, id: "a", version: 1 })
    const store = createNotesStore(deps)
    await store.open(groupId, null)
    expect(store.notes.value.map((n) => n.title).sort()).toEqual(["c", "mine"])
    expect(state.reads).toBe(2)
    await Promise.all([store.loadMore(), store.loadMore()])
    expect(store.notes.value.map((n) => n.title).sort()).toEqual(["c", "d", "mine"])
    expect(state.reads).toBe(3)
  })

  it(`uses only saved notes when REST fails, but drops a refused copy`, async () => {
    const { online, net } = network([[note("a")]])
    const layer = { ...layerWith({ socket: false }, net), window: 1 }
    let failure: Error = new TypeError("Failed to fetch")
    online.fetchPage = () => Promise.reject(failure)
    const deps = offlineNotes(online, () => layer)
    const page = await deps.fetchPage(groupId, null)
    expect(page.notes).toEqual([note("a")])
    expect(page.windowState).toBe("saved")
    failure = new ReadRefused("denied", 403, "forbidden")
    await expect(deps.fetchPage(groupId, null)).rejects.toThrow("denied")
    expect(await layer.cache.read(groupId)).toEqual([])
  })

  it(`continues when a queued delete hides the entire first page`, async () => {
    const { online, net } = network([[note("a")], [note("b")]])
    net.server.notes = [note("a")]
    const layer = { ...layerWith({ socket: false }, net), window: 1 }
    await layer.seed(net.server.notes)
    const deps = offlineNotes(online, () => layer)
    await deps.delete({ groupId, id: "a", version: 1 })
    const store = createNotesStore(deps)
    await store.open(groupId, null)
    expect(store.notes.value).toEqual([])
    await store.loadMore()
    expect(store.notes.value).toEqual([note("b")])
  })

  it(`ignores a page that arrives after switching groups`, async () => {
    const { online, net } = network([[note("a")], [note("b")]])
    net.server.notes = [note("a")]
    const layer = { ...layerWith({ socket: false }, net), window: 1 }
    const store = createNotesStore(offlineNotes(online, () => layer))
    await store.open(groupId, null)
    const late = Promise.withResolvers<NotePage>()
    online.fetchPage = (group) =>
      group === groupId ? late.promise : Promise.resolve({ notes: [], nextCursor: null })
    const pending = store.loadMore()
    await store.open("other", null)
    late.resolve({ notes: [note("b")], nextCursor: "more" })
    await pending
    expect(store.notes.value).toEqual([])
    expect(store.nextCursor.value).toBeNull()
    expect(store.windowState.value).toBe("online")
  })

  it(`falls back to the saved copy if the next page cannot be reached`, async () => {
    const { online, net, state } = network([[note("b")], [note("c")]])
    net.server.notes = [note("a")]
    const layer = { ...layerWith({ socket: false }, net), window: 1 }
    const store = createNotesStore(offlineNotes(online, () => layer))
    await store.open(groupId, null)
    expect(store.notes.value.length).toBe(2)
    state.up = false
    await store.loadMore()
    expect(store.notes.value).toEqual([note("a")])
    expect(store.nextCursor.value).toBeNull()
    expect(store.windowState.value).toBe("saved")
  })

  it(`drops a late page and refreshes from the device when the browser goes offline`, async () => {
    const { online, net, state } = network([[note("a"), note("b")], [note("c")]])
    net.server.notes = [note("a")]
    const layer = { ...layerWith({ socket: false }, net), window: 1 }
    const store = createNotesStore(offlineNotes(online, () => layer))
    await store.open(groupId, null)
    const late = Promise.withResolvers<NotePage>()
    const fetchPage = online.fetchPage
    online.fetchPage = () => late.promise
    const pending = store.loadMore()
    const original = Object.getOwnPropertyDescriptor(navigator, "onLine")
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false })
    try {
      late.resolve({ notes: [note("c")], nextCursor: null })
      await pending
      expect(store.notes.value).toEqual([note("a")])
      expect(store.windowState.value).toBe("saved")
      const reads = state.reads
      online.fetchPage = fetchPage
      await expect(store.refresh()).rejects.toThrow()
      expect(state.reads).toBe(reads)
    } finally {
      if (original) Object.defineProperty(navigator, "onLine", original)
      else Reflect.deleteProperty(navigator, "onLine")
    }
    await store.refresh()
    expect(store.windowState.value).toBe("online")
    expect(store.notes.value).toEqual([note("a"), note("b")])
  })

  it(`rejects a failed sync but removes server-only rows and shows the offline limit`, async () => {
    const { online, net, state } = network([[note("a"), note("b")]])
    net.server.notes = [note("a")]
    const layer = { ...layerWith({ socket: false }, net), window: 1 }
    const store = createNotesStore(offlineNotes(online, () => layer))
    await store.open(groupId, null)
    state.up = false
    await expect(store.refresh()).rejects.toThrow("Failed to fetch")
    expect(store.notes.value).toEqual([note("a")])
    expect(store.windowState.value).toBe("saved")
    state.up = true
    await store.refresh()
    expect(store.notes.value.length).toBe(2)
    expect(store.windowState.value).toBe("online")
  })

  it(`reads older notes online after a deletion shrinks the saved window`, async () => {
    const { online, net, state } = network([[note("b"), note("c"), note("d"), note("e")]])
    const layer = { ...layerWith({ socket: false }, net), window: 3 }
    await layer.seed([note("a"), note("b"), note("c")])
    await layer.cache.remove("a", groupId)
    const store = createNotesStore(offlineNotes(online, () => layer))
    await store.open(groupId, null)
    expect(store.notes.value.map((n) => n.id).sort()).toEqual(["b", "c", "d", "e"])
    state.up = false
    await store.open("other", null)
    expect(store.offlineUnavailable.value).toBe(true)
    expect(store.windowState.value).toBeUndefined()
    await store.open(groupId, null)
    expect(store.notes.value.map((n) => n.id).sort()).toEqual(["b", "c"])
    expect(store.windowState.value).toBe("saved")
  })

  it(`shows the offline limit even after the last saved note is deleted`, async () => {
    const layer = { ...layerWith({ socket: false }), window: 1 }
    await layer.seed([note("a")])
    await layer.cache.remove("a", groupId)
    const page = await offlineNotes(network([[]]).online, () => layer).fetchPage(groupId, null)
    expect(page.offlineUnavailable).toBe(false)
    expect(page.windowState).toBe("saved")
  })

  it(`checks the server even for groups smaller than the window`, async () => {
    const { online, net, state } = network([[note("a")]])
    const layer = { ...layerWith({ socket: false }, net), window: 2 }
    const page = await offlineNotes(online, () => layer).fetchPage(groupId, null)
    expect(page.windowState).toBe("online")
    expect(state.reads).toBe(2)
  })

  it(`keeps a new note through two limit refusals and saves it once when a slot opens`, async () => {
    const connection = { socket: false }
    const layer = layerWith(connection)
    const { online } = network([[]])
    online.get = () => Promise.reject(new RealtimeRequestError(`not_found`, `No such note`))
    const deps = offlineNotes(online, () => layer)
    const attempts: unknown[] = []
    const accepted: string[] = []
    let count = 9
    layer.calls.command = (name, payload) => {
      attempts.push({ name, payload })
      const input = payload as NotePayload & { id: string }
      if (count === 10) {
        return Promise.reject(
          new RealtimeRequestError(`forbidden`, `Full`, {
            code: `PLAN_LIMIT_REACHED`,
            entitlement: `maxNotes`,
            limit: 10,
            canUpgrade: false,
          }),
        )
      }
      count++
      accepted.push(`${name}:${input.id}`)
      return Promise.resolve({ note: { ...note(input.id), ...input } })
    }
    const draft = { groupId, id: `second`, title: `Shopping`, body: `Bread`, tagIds: [] }
    await deps.create({ ...draft, id: `first` })
    await deps.create(draft)
    connection.socket = true
    await layer.notes.outbox.flush()
    for (let attempt = 0; attempt < 2; attempt++) {
      const [entry] = layer.entries.value
      expect(entry).toMatchObject({
        kind: `create`,
        entityId: draft.id,
        status: `conflict`,
        conflict: { reason: `rejected`, message: `NoteSync.limit` },
      })
      const { note: saved } = await deps.get(groupId, draft.id)
      expect(saved).toMatchObject(draft)
      if (attempt === 1) count--
      const { id, title, body, tagIds, version } = saved
      await deps.update({ groupId, id, title, body, tagIds, version })
    }
    await layer.notes.outbox.flush()
    expect(accepted).toEqual([`note.create:first`, `note.create:second`])
    expect(layer.entries.value).toEqual([])
    expect(attempts.slice(1)).toEqual(Array(3).fill({ name: `note.create`, payload: draft }))
  })

  it(`distinguishes a missing offline copy from a downloaded empty group`, async () => {
    const { state, online, net } = network([[]])
    const layer = layerWith({ socket: false }, net)
    const store = createNotesStore(offlineNotes(online, () => layer))
    state.up = false
    await store.open(groupId, null)
    expect(store.offlineUnavailable.value).toBe(true)
    expect(store.listError.value).toBeNull()
    await expect(store.refresh()).rejects.toThrow()
    state.up = true
    await store.refresh()
    expect(store.offlineUnavailable.value).toBe(false)
    state.up = false
    await store.open(`other`, null)
    expect(store.offlineUnavailable.value).toBe(true)
    await store.open(groupId, null)
    expect(store.offlineUnavailable.value).toBe(false)
    expect(store.notes.value).toEqual([])
    await layer.seed([], `zero`, 0)
    await store.open(`zero`, null)
    expect(store.offlineUnavailable.value).toBe(false)
  })

  it(`shows a queued note before the first download`, async () => {
    const { online } = network([[]])
    const layer = layerWith({ socket: false })
    const deps = offlineNotes(online, () => layer)
    await deps.create({ groupId, id: `mine`, title: `Offline note`, body: ``, tagIds: [] })
    const store = createNotesStore(deps)
    await store.open(groupId, null)
    expect(store.notes.value.map((n) => n.title)).toEqual([`Offline note`])
    expect(store.offlineUnavailable.value).toBe(false)
  })

  it(`ignores a late missing copy after switching groups`, async () => {
    const { online } = network([[]])
    const pending = Promise.withResolvers<NotePage>()
    const store = createNotesStore({
      ...online,
      fetchPage: (id) => id === groupId ? pending.promise : online.fetchPage(id, null),
    })
    const first = store.open(groupId, null)
    await store.open(`other`, null)
    pending.resolve({ notes: [], nextCursor: null, offlineUnavailable: true })
    await first
    expect(store.offlineUnavailable.value).toBe(false)
  })

  it("answers from the device when the network is down", async () => {
    const { state, online, net } = network([[note("a"), note("b")]])
    const layer = layerWith({ socket: false }, net)
    const deps = offlineNotes(online, () => layer)
    await deps.fetchPage(groupId, null)
    state.up = false
    const page = await deps.fetchPage(groupId, null)
    expect(page.notes.map((n) => n.id)).toEqual(["a", "b"])
  })

  it("keeps every note of a group, however many, for offline reads", async () => {
    const many = Array.from({ length: 2_500 }, (_, i) => note(`n-${String(i).padStart(4, "0")}`))
    const { state, online, net } = network([many])
    const layer = layerWith({ socket: false }, net)
    const deps = offlineNotes(online, () => layer)
    await deps.fetchPage(groupId, null)
    state.up = false
    expect((await deps.fetchPage(groupId, null)).notes.length).toBe(2_500)
  })

  it("lists the device's notes newest change first", async () => {
    const at = (id: string, updatedAt: string) => ({ ...note(id), updatedAt })
    const { online, net } = network([[
      at("old", "2026-10-01T00:00:00.000Z"),
      at("new", "2026-10-03T00:00:00.000Z"),
      at("mid", "2026-10-02T00:00:00.000Z"),
    ]])
    const layer = layerWith({ socket: false }, net)
    const page = await offlineNotes(online, () => layer).fetchPage(groupId, null)
    expect(page.notes.map((n) => n.id)).toEqual(["new", "mid", "old"])
  })

  it("drops a note from the device once the server sends it as gone", async () => {
    const { online, server, net } = network([[note("a"), note("b")]])
    const layer = layerWith({ socket: false }, net)
    const deps = offlineNotes(online, () => layer)
    await deps.fetchPage(groupId, null)
    server.notes = [note("b")]
    expect((await deps.fetchPage(groupId, null)).notes.map((n) => n.id)).toEqual(["b"])
  })

  it("drops a note put before the group's first pull once the server no longer has it", async () => {
    const { net } = network([[]])
    const layer = layerWith({ socket: true }, net)
    // A write's answer, kept while the group has no copy yet (its first pull failed).
    await layer.cache.put(note("x"))
    await layer.copy.pull(groupId)
    expect(await layer.cache.read(groupId)).toEqual([])
  })

  it("shows a note created offline in the list read", async () => {
    const { state, online, net } = network([[note("a")]])
    const layer = layerWith({ socket: false }, net)
    const deps = offlineNotes(online, () => layer)
    await deps.fetchPage(groupId, null)
    state.up = false
    await deps.create({ groupId, id: "mine", title: "Offline note", body: "", tagIds: [] })
    const page = await deps.fetchPage(groupId, null)
    expect(page.notes.map((n) => n.title)).toEqual(["Offline note", "a"])
  })

  it("shows a note created offline in its own group only", async () => {
    const { online, net } = network([[note("a")]])
    const layer = layerWith({ socket: false }, net)
    const deps = offlineNotes(online, () => layer)
    await deps.create({
      groupId: "g-2",
      id: "elsewhere",
      title: "In the other group",
      body: "",
      tagIds: [],
    })
    const page = await deps.fetchPage(groupId, null)
    expect(page.notes.map((n) => n.title)).toEqual(["a"])
  })

  it("opens a note created offline although the server says it does not exist", async () => {
    const layer = layerWith({ socket: false })
    const { online } = network([[]])
    const notFound = new RealtimeRequestError("not_found", "Note not found")
    const deps = offlineNotes({ ...online, get: () => Promise.reject(notFound) }, () => layer)
    await deps.create({ groupId, id: "mine", title: "Offline note", body: "", tagIds: [] })
    expect((await deps.get(groupId, "mine")).note.title).toBe("Offline note")
  })

  it("does not open a saved note the server says is gone", async () => {
    const layer = layerWith({ socket: true })
    const { online } = network([[note("a")]])
    await layer.seed([note("a")])
    const notFound = new RealtimeRequestError("not_found", "Note not found")
    const deps = offlineNotes({ ...online, get: () => Promise.reject(notFound) }, () => layer)

    await expect(deps.get(groupId, "a")).rejects.toThrow("Note not found")
  })

  it("opens a saved note from the device when the server cannot be reached", async () => {
    const layer = layerWith({ socket: false })
    const { online } = network([[note("a")]])
    await layer.seed([note("a", 3, "Saved")])
    const unreachable = new TypeError("Failed to fetch")
    const deps = offlineNotes({ ...online, get: () => Promise.reject(unreachable) }, () => layer)

    expect((await deps.get(groupId, "a")).note.title).toBe("Saved")
  })

  it("does not hide a server error behind the cached list", async () => {
    const { online, state, net } = network([[note("a")]])
    const layer = layerWith({ socket: true }, net)
    state.error = new Error("Request failed")
    await expect(offlineNotes(online, () => layer).fetchPage(groupId, null)).rejects.toThrow(
      "Request failed",
    )
  })

  it("goes straight to the server when no layer is running", async () => {
    const { online } = network([[note("a")]])
    const page = await offlineNotes(online, () => null).fetchPage(groupId, null)
    expect(page.notes.map((n) => n.id)).toEqual(["a"])
  })

  it("lists what the device holds without asking the network", async () => {
    const { state, online, net } = network([[]])
    const layer = layerWith({ socket: false }, net)
    await layer.seed([note("cached")])
    const local = await offlineNotes(online, () => layer).readLocal!(groupId)
    expect(local.map((n) => n.id)).toEqual(["cached"])
    expect(state.reads).toBe(0)
  })
})

describe("offline notes writes", () => {
  it("returns the server's note when the socket is open", async () => {
    const layer = layerWith({ socket: true })
    const { online } = network([[]])
    const { note: created } = await offlineNotes(online, () => layer).create({
      groupId,
      id: "n",
      title: "T",
      body: "",
      tagIds: [],
    })
    expect(created.title).toBe("sent")
  })

  it("returns the local note and queues the write when the socket is closed", async () => {
    const layer = layerWith({ socket: false })
    const { online } = network([[]])
    const { note: created } = await offlineNotes(online, () => layer).create({
      groupId,
      id: "n",
      title: "T",
      body: "",
      tagIds: [],
    })
    expect(created.title).toBe("T")
    expect(layer.entries.value.length).toBe(1)
  })
})

describe("offline notes moves", () => {
  it("files the moved notes under their new group on the device", async () => {
    const layer = layerWith({ socket: true })
    await layer.seed([], "g-2")
    await layer.seed([])
    const { online } = network([[note("a")]])
    online.move = (input) =>
      Promise.resolve({
        notes: input.noteIds.map((id) => ({ ...note(id, 2), groupId: input.toGroupId })),
      })
    const deps = offlineNotes(online, () => layer)
    await layer.cache.put(note("a"))
    expect((await layer.cache.read(groupId)).map((n) => n.id)).toEqual(["a"])

    await deps.move({ groupId, toGroupId: "g-2", noteIds: ["a"] })

    expect((await layer.cache.read(groupId)).map((n) => n.id)).toEqual([])
    expect((await layer.cache.read("g-2")).map((n) => n.id)).toEqual(["a"])
  })

  it("leaves the device alone when the server refuses the move", async () => {
    const layer = layerWith({ socket: true })
    const { online } = network([[note("a")]])
    online.move = () => Promise.reject(new Error("refused"))
    await layer.seed([note("a")])

    await offlineNotes(online, () => layer).move({ groupId, toGroupId: "g-2", noteIds: ["a"] })
      .catch(() => {})

    expect((await layer.cache.read(groupId)).map((n) => n.id)).toEqual(["a"])
  })

  it("restores a note on the server, keeps it on the device and queues nothing", async () => {
    const layer = layerWith({ socket: true })
    const { online } = network([[]])
    online.restore = (input) => Promise.resolve({ note: note(input.id, 3) })
    const deps = offlineNotes(online, () => layer)
    await layer.seed([])

    const { note: restored } = await deps.restore({ groupId, id: "a" })

    expect(restored.version).toBe(3)
    expect((await layer.cache.read(groupId)).map((n) => n.id)).toEqual(["a"])
    expect(await layer.notes.store.readOutbox()).toEqual([])
  })

  it("Undo queues the latest text and tags of a note deleted before its first send", async () => {
    const { online, net, state } = network([[]])
    const layer = layerWith({ socket: false }, net)
    const deps = offlineNotes(online, () => layer)
    const store = createNotesStore(deps)
    const id = "mine"
    const payload = { groupId, title: "Latest", body: "Only copy", tagIds: ["a", "b"] }
    const { note } = await deps.create({ groupId, id, title: "First", body: "", tagIds: [] })
    await store.open(groupId, null)
    state.up = false
    await deps.update({ id, version: note.version, ...payload })
    expect(await store.remove(note)).toBe(true)
    expect(layer.entries.value).toEqual([])
    expect(store.notes.value).toEqual([])

    expect(await store.restore(id)).toBe(false)
    expect(layer.entries.value).toEqual([])
    expect(await store.undoDelete()).toBe(true)
    expect(await store.undoDelete()).toBe(false)
    expect(store.notes.value).toEqual([expect.objectContaining({ id, ...payload })])
    expect(layer.entries.value).toEqual([
      expect.objectContaining({ kind: "create", entityId: id, payload }),
    ])
  })

  it("undoes a delete that is still waiting on the device without asking the server", async () => {
    const { online, net } = network([[note("a")]])
    const layer = layerWith({ socket: false }, net)
    online.restore = () => Promise.reject(new Error("the server must not be asked"))
    const deps = offlineNotes(online, () => layer)
    await deps.fetchPage(groupId, null)
    await deps.delete({ groupId, id: "a", version: 1 })
    expect((await deps.fetchPage(groupId, null)).notes).toEqual([])

    const { note: restored } = await deps.restore({ groupId, id: "a" })

    expect(restored.id).toBe("a")
    expect((await deps.fetchPage(groupId, null)).notes.map((n) => n.id)).toEqual(["a"])
    expect(await layer.notes.store.readOutbox()).toEqual([])
  })

  it("refuses to restore with the network down instead of queueing the restore", async () => {
    const layer = layerWith({ socket: false })
    const { online } = network([[]])
    online.restore = () => Promise.reject(new TypeError("Failed to fetch"))

    await expect(offlineNotes(online, () => layer).restore({ groupId, id: "a" })).rejects
      .toThrow(TypeError)

    expect(await layer.notes.store.readOutbox()).toEqual([])
    expect(await layer.cache.read(groupId)).toEqual([])
  })

  it("reads the deleted notes from the server only, and never stores them as live notes", async () => {
    const layer = layerWith({ socket: true })
    const { online } = network([[note("live")]])
    const deps = offlineNotes(online, () => layer)

    const page = await deps.fetchPage(groupId, null, true)

    expect(page.notes.map((n) => n.id)).toEqual(["live"])
    expect(await layer.cache.read(groupId)).toEqual([])
  })
})

describe("the palette's search with writes still queued", () => {
  /** The palette's offline search over the notes store's device read, after three queued writes. */
  async function paletteAfterQueuedWrites() {
    const layer = layerWith({ socket: false })
    await layer.seed([
      note("keep", 1, "Keepsake"),
      note("gone", 1, "Doomed"),
      note("edit", 1, "Oldtitle"),
    ])
    const deps = offlineNotes(network([[]]).online, () => layer)
    await deps.create({ groupId, id: "fresh", title: "Brandnew", body: "", tagIds: [] })
    await deps.delete({ groupId, id: "gone", version: 1 })
    await deps.update({
      groupId,
      id: "edit",
      title: "Newtitle",
      body: "",
      tagIds: [],
      version: 1,
    })
    return createNoteSearch({
      canCall: () => false,
      server: () => Promise.reject(new Error("offline")),
      groupIds: () => [groupId],
      selectedGroupId: () => groupId,
      loadedNotes: () => null,
      deviceNotes: (group) => deps.readLocal!(group),
      deviceVersion: () => 0,
    })
  }
  const titles = async (
    search: Awaited<ReturnType<typeof paletteAfterQueuedWrites>>,
    query: string,
  ) => (await search(query, new AbortController().signal)).notes.map((n) => n.title)

  it("finds a note created offline by a word of its title", async () => {
    const search = await paletteAfterQueuedWrites()
    expect(await titles(search, "Brandnew")).toEqual(["Brandnew"])
  })

  it("does not list a note deleted offline, by search or in the recent list", async () => {
    const search = await paletteAfterQueuedWrites()
    expect(await titles(search, "Doomed")).toEqual([])
    expect(await titles(search, "")).not.toContain("Doomed")
  })

  it("finds a note edited offline by its new title and not by its old one", async () => {
    const search = await paletteAfterQueuedWrites()
    expect(await titles(search, "Newtitle")).toEqual(["Newtitle"])
    expect(await titles(search, "Oldtitle")).toEqual([])
  })
})

describe("the palette's search over the running layer", () => {
  /** A search that has already built its index over an empty device, with the real counter. */
  async function searchOverRunningLayer(storage = createMemoryStorage()) {
    const { online, server } = network([[]])
    const transport = {
      calls: {
        command: () => Promise.reject(new Error("offline")),
        query: (_name: string, payload: { groupId: string; after: number }) =>
          Promise.resolve(server.answer(payload.groupId, payload.after)),
      },
      canSend: () => false,
    }
    const page = globalThis as { document?: unknown }
    page.document = {
      visibilityState: "visible",
      addEventListener: () => {},
      removeEventListener: () => {},
    }
    const layer = startOffline(1, transport as never, storage)
    const deps = offlineNotes(online, currentLayer)
    const search = createNoteSearch({
      canCall: () => false,
      server: () => Promise.reject(new Error("offline")),
      groupIds: () => [groupId],
      selectedGroupId: () => groupId,
      loadedNotes: () => null,
      deviceNotes: (group) => deps.readLocal!(group),
      deviceVersion: notesOnDeviceVersion,
    })
    const titles = async (query: string) =>
      (await search(query, new AbortController().signal)).notes.map((n) => n.title)
    expect(await titles("Brandnew")).toEqual([])
    const stop = async () => {
      await stopOffline()
      delete page.document
    }
    return { layer, deps, server, titles, stop }
  }

  it("finds a note created on the device by the next search, not the cached index", async () => {
    const { deps, titles, stop } = await searchOverRunningLayer()
    try {
      await deps.create({ groupId, id: "fresh", title: "Brandnew", body: "", tagIds: [] })
      expect(await titles("Brandnew")).toEqual(["Brandnew"])
    } finally {
      await stop()
    }
  })

  it("finds a note another tab saved on the device, once that tab says so", async () => {
    // The other tab's end of every channel this tab opens.
    const otherTab = new Map<string, FakeChannel>()
    const memory = createMemoryStorage()
    const storage = {
      ...memory,
      openChannel(_userId: number, name: string) {
        const here = new FakeChannel()
        const there = new FakeChannel()
        here.peer = there
        there.peer = here
        otherTab.set(name, there)
        return here
      },
    }
    const { layer, titles, stop } = await searchOverRunningLayer(storage)
    try {
      // Loading the queue bumps the version once; after it the version stays and the index is kept.
      await layer.loaded
      expect(await titles("Othertab")).toEqual([])
      expect(await titles("Othertab")).toEqual([])
      // Simulates tab B: its settled write to the shared copy (an unwrapped view of the same
      // copy), then the message its layer posts on the copy channel.
      await memory.of(1).notes.put(note("other", 1, "Othertab"))
      otherTab.get("notes-copy")!.postMessage("changed")
      await new Promise((done) => setTimeout(done, 0))
      expect(await titles("Othertab")).toEqual(["Othertab"])
    } finally {
      await stop()
    }
  })

  it("finds a note a pull brings in by the next search", async () => {
    const { layer, server, titles, stop } = await searchOverRunningLayer()
    try {
      server.notes = [note("pulled", 1, "Brandnew")]
      await layer.copy.pull(groupId)
      expect(await titles("Brandnew")).toEqual(["Brandnew"])
    } finally {
      await stop()
    }
  })
})
