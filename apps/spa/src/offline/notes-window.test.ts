import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { ReadRefused } from "@spy4x/realtime/read-cache"
import { createNotesStore, type NotePage } from "../state/notes.ts"
import { offlineNotes } from "./notes-collection.ts"
import { groupId, layerWith, network, note } from "./offline-notes-fixture.ts"

describe("notes past a windowed device copy", () => {
  for (const retry of [false, true]) {
    it(`keeps a deletion made during a pending ${retry ? "retry" : "page"}`, async () => {
      const { online, net, state } = network([[note("a")], [note("b")]])
      net.server.notes = [note("a")]
      const layer = { ...layerWith({ socket: false }, net), window: 1 }
      const store = createNotesStore(offlineNotes(online, () => layer))
      await store.open(groupId, null)
      if (retry) {
        state.up = false
        await store.loadMore()
        state.up = true
      }
      const requested = Promise.withResolvers<void>()
      const late = Promise.withResolvers<NotePage>()
      const fetch = online.fetchPage
      online.fetchPage = (id, cursor) => {
        if (!cursor) return fetch(id, cursor)
        requested.resolve()
        return late.promise
      }
      const pending = store.loadMore()
      await requested.promise
      expect(await store.remove(store.notes.value[0])).toBe(true)
      late.resolve({ notes: [note("b")], nextCursor: null })
      await pending
      expect(store.notes.value.some((n) => n.id === "a")).toBe(false)
      if (retry) await store.loadMore()
      expect(store.notes.value.map((n) => n.id)).toEqual(["b"])
    })
  }

  it("retries a failed page once per click and restores every intervening page", async () => {
    const { online, net, state } = network([[note("b")], [note("c")], [note("d")], [note("e")]])
    net.server.notes = [note("a")]
    const layer = { ...layerWith({ socket: false }, net), window: 1 }
    const deps = offlineNotes(online, () => layer)
    const store = createNotesStore(deps)
    await store.open(groupId, null)
    await store.loadMore()
    await deps.update(
      { groupId, id: "a", version: 1, title: "mine", body: "", tagIds: [] },
      note("a"),
    )
    state.up = false
    await store.loadMore()
    expect(store.notes.value.map((n) => n.title)).toEqual(["mine"])
    const reads = state.reads
    await Promise.all([store.loadMore(), store.loadMore()])
    expect(state.reads).toBe(reads + 1)
    state.up = true
    await store.loadMore()
    expect(store.notes.value.map((n) => n.id)).toEqual(["a", "b", "c", "d"])
    expect(store.notes.value[0].title).toBe("mine")
    expect(store.nextCursor.value).toBe("3")
    state.up = false
    await store.loadMore()
    state.error = new ReadRefused("denied", 403, "forbidden")
    await store.loadMore()
    expect(store.notes.value).toEqual([])
    expect(store.windowState.value).toBeUndefined()
    expect(await layer.cache.read(groupId)).toEqual([])
  })

  it("switches offline without a pull and distinguishes empty from missing copies", async () => {
    const { online, net, state } = network([[note("a")]])
    const layer = { ...layerWith({ socket: false }, net), window: 1 }
    await layer.seed([], "empty")
    const other = { ...note("x"), groupId: "other" }
    await layer.seed([other], "other")
    const store = createNotesStore(offlineNotes(online, () => layer))
    await store.open(groupId, null)
    const reads = state.reads
    const original = Object.getOwnPropertyDescriptor(navigator, "onLine")
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false })
    try {
      await store.open("other", null)
      expect(state.reads).toBe(reads)
      expect(store.notes.value).toEqual([other])
      expect(store.windowState.value).toBe("saved")
      await store.open("empty", null)
      expect(store.windowState.value).toBe("saved")
      expect(store.offlineUnavailable.value).toBe(false)
      await store.open("missing", null)
      expect(store.windowState.value).toBeUndefined()
      expect(store.offlineUnavailable.value).toBe(true)
      expect(state.reads).toBe(reads)
    } finally {
      if (original) Object.defineProperty(navigator, "onLine", original)
      else Reflect.deleteProperty(navigator, "onLine")
    }
  })

  it("shows saved rows offline before a pending refresh answers", async () => {
    const { online, net } = network([[note("b")]])
    net.server.notes = [note("a")]
    const layer = { ...layerWith({ socket: false }, net), window: 1 }
    const deps = offlineNotes(online, () => layer)
    const fetchPage = deps.fetchPage
    let reads = 0
    deps.fetchPage = (...args) => {
      reads++
      return fetchPage(...args)
    }
    const store = createNotesStore(deps)
    await store.open(groupId, null)
    const late = Promise.withResolvers<void>()
    const pull = layer.copy.pull
    layer.copy.pull = () => late.promise
    const pending = store.refresh()
    const original = Object.getOwnPropertyDescriptor(navigator, "onLine")
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false })
    try {
      const offline = store.refresh()
      expect(reads).toBe(3)
      await expect(offline).rejects.toThrow()
      expect(store.notes.value).toEqual([note("a")])
      expect(store.windowState.value).toBe("saved")
    } finally {
      if (original) Object.defineProperty(navigator, "onLine", original)
      else Reflect.deleteProperty(navigator, "onLine")
      layer.copy.pull = pull
      late.resolve()
      await pending
    }
    expect(store.notes.value).toEqual([note("a")])
    expect(store.windowState.value).toBe("saved")
  })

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
    await deps.update(
      { groupId, id: "b", version: 1, title: "mine", body: "", tagIds: [] },
      note("b"),
    )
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

  it(`does not mistake a queued note for a saved window`, async () => {
    const layer = { ...layerWith({ socket: false }), window: 1 }
    const deps = offlineNotes(network([[]]).online, () => layer)
    await deps.create({ groupId, id: `mine`, title: `Offline note`, body: ``, tagIds: [] })
    const store = createNotesStore(deps)
    await store.open(groupId, null)
    expect(store.notes.value.map((n) => n.id)).toEqual([`mine`])
    expect(store.windowState.value).toBeUndefined()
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
})
