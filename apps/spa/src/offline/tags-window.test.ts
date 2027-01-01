import { expect } from "@std/expect"
import { afterEach, describe, it } from "@std/testing/bdd"
import type { CallPort } from "@spy4x/realtime/calls"
import { createCollections } from "@spy4x/realtime/collections"
import { createMemoryOutboxStore } from "@spy4x/realtime/outbox"
import { ReadRefused } from "@spy4x/realtime/read-cache"
import type { NoteItem } from "../state/notes.ts"
import type { TagItem, TagsDependencies } from "../state/tags.ts"
import { deviceCopy } from "./device-copy.ts"
import { createChangesServer, createMemoryChangesCopy } from "./memory-changes.ts"
import type { TagPayload } from "./tags-cache.ts"
import { offlineTags, tagsCollection } from "./tags-collection.ts"

const groupId = "g-1"
const savedConnection = Object.getOwnPropertyDescriptor(globalThis, "navigator")

function setOnline(online: boolean): void {
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { onLine: online },
  })
}

afterEach(() => {
  if (savedConnection) Object.defineProperty(globalThis, "navigator", savedConnection)
  else Reflect.deleteProperty(globalThis, "navigator")
})

function tag(id: string, name = id, noteCount?: number, version = 1): TagItem {
  return {
    id,
    groupId,
    name,
    color: "#4b5563",
    version,
    changeSequence: "1",
    createdByUserId: 1,
    updatedByUserId: 1,
    createdAt: "2026-10-02T00:00:00.000Z",
    updatedAt: "2026-10-02T00:00:00.000Z",
    ...(noteCount === undefined ? {} : { noteCount }),
  }
}

function note(id: string, tagIds: string[], sequence: string): NoteItem {
  return {
    id,
    groupId,
    title: id,
    body: "",
    tagIds,
    version: 1,
    changeSequence: sequence,
    createdByUserId: 1,
    updatedByUserId: 1,
    createdAt: "2026-10-02T00:00:00.000Z",
    updatedAt: "2026-10-02T00:00:00.000Z",
  }
}

function setup(
  options: { window?: number; savedNotes?: NoteItem[]; tags?: TagItem[]; socket?: boolean } = {},
) {
  const tags = options.tags ?? [tag("t-1", "Field")]
  const savedNotes = options.savedNotes ?? [
    note("n-3", ["t-1"], "3"),
    note("n-4", ["t-1"], "4"),
    note("n-5", ["t-1"], "5"),
  ]
  const state = {
    pullUp: true,
    listUp: true,
    listCalls: 0,
    listError: undefined as unknown,
    serverTags: tags.map((row) => ({ ...row, noteCount: row.noteCount ?? 5 })) as TagItem[],
    dropped: [] as string[],
    beforeList: undefined as (() => void) | undefined,
  }
  const server = createChangesServer({ notes: savedNotes, tags })
  const copy = deviceCopy({
    copy: createMemoryChangesCopy(),
    fetch: (group, after) =>
      state.pullUp
        ? Promise.resolve(server.answer(group, after))
        : Promise.reject(new TypeError("Failed to fetch")),
  })
  const realDrop = copy.drop
  copy.drop = async (group) => {
    state.dropped.push(group)
    await realDrop(group)
  }
  const tagsCache = copy.tags
  const calls: CallPort = {
    command: (_name, payload) =>
      Promise.resolve({ tag: tag(String((payload as { id: string }).id), "sent") }),
    query: () => Promise.reject(new Error("the test reads no query")),
  }
  const definition = tagsCollection({
    userId: 1,
    cache: tagsCache,
    store: createMemoryOutboxStore<TagPayload, TagItem>(),
  })
  const collections = createCollections({
    collections: [definition],
    calls,
    canSend: () => options.socket ?? false,
    now: () => "2026-10-03T00:00:00.000Z",
  })
  const layer = {
    copy,
    tagsCache,
    tags: collections.get(definition),
    window: options.window,
  }
  const online: TagsDependencies = {
    fetchList() {
      state.listCalls++
      state.beforeList?.()
      if (state.listError !== undefined) return Promise.reject(state.listError)
      if (!state.listUp) return Promise.reject(new TypeError("Failed to fetch"))
      return Promise.resolve(state.serverTags)
    },
    create: () => Promise.reject(new Error("must not call online.create")),
    update: () => Promise.reject(new Error("must not call online.update")),
    delete: () => Promise.reject(new Error("must not call online.delete")),
    newId: () => "new-id",
  }
  const deps = offlineTags(online, () => layer)
  return { state, server, layer, deps, online }
}

describe("windowed offline tag counts", () => {
  it("calls online.fetchList with no windowState when no layer runs", async () => {
    const { online } = setup({ tags: [tag("t-1", "Field", 5)] })
    const deps = offlineTags(online, () => null)

    const result = await deps.fetchWindowedList!(groupId)

    expect(result.windowState).toBeUndefined()
    expect(result.tags.map((row) => [row.id, row.noteCount])).toEqual([["t-1", 5]])
  })

  it("keeps local counts and never calls online.fetchList when window is 0 or unset", async () => {
    for (const window of [0, undefined]) {
      const { state, deps } = setup({ window })
      const result = await deps.fetchWindowedList!(groupId)
      expect(result.windowState).toBeUndefined()
      expect(result.tags.map((row) => row.noteCount)).toEqual([3])
      expect(state.listCalls).toBe(0)
    }
  })

  it("returns whole-group counts online and preserves queued creates, edits, deletes and sort", async () => {
    setOnline(true)
    const { state, deps } = setup({
      window: 3,
      tags: [tag("t-a", "Alpha"), tag("t-b", "Beta"), tag("t-c", "Gamma")],
      savedNotes: [
        note("n-3", ["t-a", "t-b"], "3"),
        note("n-4", ["t-a", "t-b"], "4"),
        note("n-5", ["t-a", "t-b"], "5"),
      ],
    })
    state.serverTags = [
      tag("t-a", "Alpha", 5),
      tag("t-b", "Beta", 4),
      tag("t-c", "Gamma", 2),
    ]
    await deps.update({ groupId, id: "t-b", name: "Renamed", color: "#1d4ed8", version: 1 })
    await deps.delete({ groupId, id: "t-c", version: 1 })
    await deps.create({ groupId, id: "t-d", name: "Delta", color: "#b91c1c" })

    const result = await deps.fetchWindowedList!(groupId)

    expect(result.windowState).toBe("online")
    expect(state.listCalls).toBe(1)
    expect(result.tags.map((row) => [row.name, row.noteCount])).toEqual([
      ["Alpha", 5],
      ["Delta", undefined],
      ["Renamed", 4],
    ])
  })

  it("returns local counts and windowState saved when navigator.onLine is false", async () => {
    setOnline(true)
    const { state, deps } = setup({ window: 3 })
    await deps.fetchWindowedList!(groupId)
    state.listCalls = 0
    setOnline(false)

    const result = await deps.fetchWindowedList!(groupId, true)

    expect(result.windowState).toBe("saved")
    expect(result.tags.map((row) => row.noteCount)).toEqual([3])
    expect(state.listCalls).toBe(0)
    await expect(deps.fetchWindowedList!(groupId, false)).rejects.toThrow("offline")
  })

  it("falls back to saved counts on network failure when allowCached is true and rejects when false", async () => {
    setOnline(true)
    const { state, deps } = setup({ window: 3 })
    state.listUp = false

    const cached = await deps.fetchWindowedList!(groupId, true)
    expect(cached.windowState).toBe("saved")
    expect(cached.tags.map((row) => row.noteCount)).toEqual([3])

    await expect(deps.fetchWindowedList!(groupId, false)).rejects.toThrow("Failed to fetch")
  })

  it("drops the copy and rejects on a server refusal from online.fetchList", async () => {
    setOnline(true)
    const { state, deps } = setup({ window: 3 })
    await deps.fetchWindowedList!(groupId)
    state.listError = new ReadRefused("Forbidden", 403, "FORBIDDEN")

    await expect(deps.fetchWindowedList!(groupId, true)).rejects.toThrow("Forbidden")
    expect(state.dropped).toEqual([groupId])
  })

  it("leaves windowState undefined for an unsaved group offline even with a queued tag", async () => {
    setOnline(false)
    const { deps } = setup({ window: 3 })
    await deps.create({ groupId: "g-unsaved", id: "t-q", name: "Queued", color: "#1d4ed8" })

    const result = await deps.fetchWindowedList!("g-unsaved", true)

    expect(result.windowState).toBeUndefined()
    expect(result.tags.map((row) => row.name)).toEqual(["Queued"])
  })

  it("keeps windowState saved when a saved group has all notes deleted", async () => {
    setOnline(true)
    const { server, deps } = setup({
      window: 3,
      savedNotes: [note("n-1", ["t-1"], "1")],
      tags: [tag("t-1", "Field")],
    })
    await deps.fetchWindowedList!(groupId)
    server.notes = []
    await deps.fetchWindowedList!(groupId)
    setOnline(false)

    const result = await deps.fetchWindowedList!(groupId, true)

    expect(result.windowState).toBe("saved")
    expect(result.tags.map((row) => row.noteCount)).toEqual([0])
  })

  it("throws ConnectionLostError when navigator goes offline during online.fetchList", async () => {
    setOnline(true)
    const { state, deps } = setup({ window: 3 })
    state.beforeList = () => setOnline(false)

    const result = await deps.fetchWindowedList!(groupId, true)

    expect(result.windowState).toBe("saved")
    expect(result.tags.map((row) => row.noteCount)).toEqual([3])
  })
})
