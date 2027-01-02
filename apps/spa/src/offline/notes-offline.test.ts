import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { createNotesStore, type NotePage } from "../state/notes.ts"
import { RealtimeRequestError } from "@spy4x/realtime"
import { FakeChannel } from "@spy4x/realtime/testing"
import { createNoteSearch } from "../state/search.ts"
import { currentLayer, notesOnDeviceVersion, startOffline, stopOffline } from "./index.ts"
import { createMemoryStorage } from "./memory-storage.ts"
import type { NotePayload } from "./notes-cache.ts"
import { offlineNotes } from "./notes-collection.ts"
import { groupId, layerWith, network, note } from "./offline-notes-fixture.ts"

describe("offline notes reads", () => {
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
      await deps.update({ groupId, id, title, body, tagIds, version }, saved)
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

  it(`shows the missing copy after deleting the only queued note until Undo`, async () => {
    const { online } = network([[]])
    const layer = layerWith({ socket: false })
    const deps = offlineNotes(online, () => layer)
    await deps.create({ groupId, id: `mine`, title: `Offline note`, body: ``, tagIds: [] })
    const store = createNotesStore(deps)
    await store.open(groupId, null)
    expect(store.notes.value.map((n) => n.title)).toEqual([`Offline note`])
    expect(store.offlineUnavailable.value).toBe(false)
    expect(await store.remove(store.notes.value[0])).toBe(true)
    expect(store.notes.value).toEqual([])
    expect(store.offlineUnavailable.value).toBe(true)
    expect(await store.undoDelete()).toBe(true)
    expect(store.notes.value.map((n) => n.id)).toEqual([`mine`])
    expect(store.offlineUnavailable.value).toBe(false)
  })

  it(`keeps a downloaded group available after deleting its last note at cursor zero`, async () => {
    const layer = layerWith({ socket: false })
    await layer.seed([], groupId, 0)
    const deps = offlineNotes(network([[]]).online, () => layer)
    await deps.create({ groupId, id: `mine`, title: `Offline note`, body: ``, tagIds: [] })
    const store = createNotesStore(deps)
    await store.open(groupId, null)
    expect(await store.remove(store.notes.value[0])).toBe(true)
    expect(store.notes.value).toEqual([])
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
    await deps.update({ id, version: note.version, ...payload }, note)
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
    }, note("edit", 1, "Oldtitle"))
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
