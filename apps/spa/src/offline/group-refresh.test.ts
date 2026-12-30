import { expect } from "@std/expect"
import { afterEach, beforeEach, it } from "@std/testing/bdd"
import { channelPair, FakeChannel } from "@spy4x/realtime/testing"
import { signal } from "@preact/signals"
import { createNotesStore, type NotesDependencies } from "../state/notes.ts"
import { createTagsStore, type TagsDependencies } from "../state/tags.ts"
import { createChangeCheck, createPull } from "../state/pull.ts"
import { currentLayer, startOffline, stopOffline } from "./index.ts"
import { createMemoryStorage } from "./memory-storage.ts"
import { offlineNotes } from "./notes-collection.ts"
import { offlineTags } from "./tags-collection.ts"

const globals = globalThis as { document?: unknown }
beforeEach(() => {
  globals.document = {
    visibilityState: "visible",
    addEventListener: () => {},
    removeEventListener: () => {},
  }
})
afterEach(async () => {
  await stopOffline()
  delete globals.document
})

const groupId = "g"
const stamps = {
  groupId,
  version: 1,
  changeSequence: "1",
  createdByUserId: 7,
  updatedByUserId: 7,
  createdAt: "2026-10-02T00:00:00.000Z",
  updatedAt: "2026-10-02T00:00:00.000Z",
}
const note = { ...stamps, id: "a", title: "First", body: "", tagIds: ["t", "gone"] }
const tag = { ...stamps, id: "t", name: "Tag", color: "#4b5563" }

/** Open both lists at sequence 1 and count only the work after opening. */
async function opened(size = 1) {
  const storage = createMemoryStorage()
  const copy = storage.of(7).copy
  await copy.replace(groupId, {
    notes: Array.from({ length: size }, (_, i) => ({ ...note, id: String(i) })),
    tags: [tag, { ...tag, id: "gone" }],
  }, 1)
  const work = { pulls: 0, notes: 0, tags: 0 }
  const read = copy.read
  copy.read = (kind, group) => {
    work[kind]++
    return read(kind, group)
  }
  const server = { sequence: 1, error: false, wait: () => Promise.resolve() }
  const [channel, peer] = channelPair()
  const layer = startOffline(7, {
    canSend: () => false,
    calls: {
      command: () => Promise.reject(new Error("unexpected write")),
      async query(_, input) {
        work.pulls++
        const { after } = input as { after: number }
        const through = server.sequence
        if (server.error) throw new TypeError("Failed to fetch")
        await server.wait()
        const changed = after > 0 && after < through
        return {
          status: "changes",
          after,
          through,
          current: through,
          more: false,
          upserts: {
            notes: changed ? [{ ...note, title: String(through), updatedAt: "2026-11-01" }] : [],
            tags: [],
          },
          tombstones: changed ? [{ kind: "tags", id: "gone" }] : [],
        }
      },
    },
  }, { ...storage, openChannel: (_, name) => name === "notes-copy" ? channel : new FakeChannel() })
  const notes = createNotesStore(
    offlineNotes({ newId: () => "draft" } as NotesDependencies, currentLayer),
  )
  const tags = createTagsStore(
    offlineTags({ newId: () => "draft" } as TagsDependencies, currentLayer),
  )
  await notes.open(groupId, null)
  await tags.open(groupId)
  const refresh = () => Promise.resolve()
  const deps = {
    userId: 7,
    advance: () => {},
    flushOutbox: refresh,
    groups: {
      groups: signal([{ id: groupId, changeSequence: "2" }, { id: "other", changeSequence: "1" }]),
      refresh,
    },
    notes,
    tags,
    selection: { refresh, groupId: signal(null) },
    profile: { refresh },
    notifications: { refresh, check: refresh },
    members: { groupId: signal(null), refresh },
  }
  const pull = createPull(deps)
  work.pulls = work.notes = work.tags = 0
  return {
    channel,
    peer,
    server,
    work,
    notes,
    tags,
    layer,
    copy,
    hint: () => pull({ groupId }),
    check: createChangeCheck(deps),
    pull,
  }
}

it("shares one pull and read on a change and skips both whole reads on a current hint", async () => {
  const { server, work, notes, tags, hint } = await opened(10_000)
  server.sequence = 2
  await hint()
  const changed = { ...work }
  work.pulls = work.notes = work.tags = 0
  await hint()
  expect(notes.notes.value[0]).toMatchObject({ title: "2", tagIds: ["t"] })
  expect(tags.tags.value).toEqual([{ ...tag, noteCount: 10_001 }])
  expect({ changed, current: work }).toEqual({
    changed: { pulls: 1, notes: 1, tags: 1 },
    current: { pulls: 1, notes: 0, tags: 0 },
  })
})

it("the first unchanged hint after opening reuses both lists", async () => {
  const { hint, work } = await opened()
  await hint()
  expect(work).toEqual({ pulls: 1, notes: 0, tags: 0 })
})

it("notifies another tab of a same-cursor tag write", async () => {
  const { channel, layer } = await opened()
  const before = channel.posted
  await layer.tagsCache.put({ ...tag, name: "Changed" })
  expect(channel.posted - before).toBe(1)
})

it("a poll retries both lists after a failed shared pull", async () => {
  const { server, work, check, notes } = await opened()
  server.error = true
  await expect(check(false)).rejects.toThrow("Failed to fetch")
  expect(notes.notes.value[0].title).toBe("First")
  server.error = false
  server.sequence = 2
  await check(false)
  expect(notes.notes.value[0].title).toBe("2")
  expect(work.pulls).toBe(2)
})

it("rereads after a local write, a cursor advanced elsewhere and an empty full read", async () => {
  const { server, work, notes, tags, hint, layer, copy } = await opened()
  await layer.cache.put(note)
  await hint()
  expect(notes.notes.value).toHaveLength(2)
  await copy.replace(groupId, { notes: [{ ...note, title: "Other tab" }], tags: [tag] }, 2)
  server.sequence = 2
  await hint()
  expect(notes.notes.value[0].title).toBe("Other tab")
  await copy.drop(groupId)
  await hint()
  expect(notes.notes.value).toEqual([])
  expect(tags.tags.value).toEqual([])
  expect(work.notes).toBe(3)
})

it("a second hint during the first pull reads a later change", async () => {
  const { server, work, notes, tags, hint } = await opened()
  const started = Promise.withResolvers<void>()
  const release = Promise.withResolvers<void>()
  server.wait = () => {
    started.resolve()
    return release.promise
  }
  server.sequence = 2
  const first = hint()
  await started.promise
  server.sequence = 3
  const next = hint()
  release.resolve()
  await Promise.all([first, next])
  expect(notes.notes.value[0].title).toBe("3")
  expect(tags.tags.value[0].noteCount).toBe(2)
  expect(work.pulls).toBe(2)
})

it("rereads a write from another tab even when its cursor did not move", async () => {
  const { copy, channel, peer, hint, notes, work } = await opened()
  await copy.replace(groupId, { notes: [{ ...note, title: "Other tab" }], tags: [tag] }, 1)
  const delivered = Promise.withResolvers<void>()
  channel.addEventListener("message", () => delivered.resolve())
  peer.postMessage("changed")
  await delivered.promise
  await hint()
  expect(notes.notes.value[0].title).toBe("Other tab")
  expect(work.notes).toBe(1)
})

/** Hold a notes refresh so a hint reaches tags before notes. */
async function delayedNotes() {
  const views = await opened()
  const { layer, notes } = views
  const started = Promise.withResolvers<void>()
  const release = Promise.withResolvers<void>()
  const overlay = layer.notes.overlay
  layer.notes.overlay = async (...args) => {
    started.resolve()
    await release.promise
    return await overlay(...args)
  }
  const first = notes.refresh()
  await started.promise
  return { ...views, first, release }
}

it("a delayed list sees a write after its sibling read the hint", async () => {
  const { layer, hint, notes, first, release } = await delayedNotes()
  const read = Promise.withResolvers<void>()
  const overlay = layer.tags.overlay
  layer.tags.overlay = (...args) => {
    read.resolve()
    return overlay(...args)
  }
  const second = hint()
  await read.promise
  await layer.cache.put({ ...note, id: "0", version: 2, title: "Updated" })
  release.resolve()
  await Promise.all([first, second])
  expect(notes.notes.value[0].title).toBe("Updated")
})

it("a delayed list joins the latest hint when its sibling already pulled the earlier one", async () => {
  const { hint, server, notes, work, first, release } = await delayedNotes()
  const secondRead = Promise.withResolvers<void>()
  const thirdRead = Promise.withResolvers<void>()
  server.wait = () => {
    if (work.pulls === 2) secondRead.resolve()
    else thirdRead.resolve()
    return Promise.resolve()
  }
  server.sequence = 2
  const second = hint()
  await secondRead.promise
  server.sequence = 3
  const third = hint()
  await thirdRead.promise
  release.resolve()
  await Promise.all([first, second, third])
  expect(notes.notes.value[0].title).toBe("3")
  expect(work.pulls).toBe(3)
})

it("a list switched during a shared pull ignores the old group", async () => {
  const { tags, notes, hint, server, work } = await opened()
  const started = Promise.withResolvers<void>()
  const release = Promise.withResolvers<void>()
  server.sequence = 2
  server.wait = () => {
    started.resolve()
    return release.promise
  }
  const reading = hint()
  await started.promise
  const switched = Promise.withResolvers<void>()
  server.wait = () => switched.promise
  const switching = tags.open("other")
  release.resolve()
  await reading
  const whileOpening = tags.tags.value
  switched.resolve()
  await switching
  expect(whileOpening).toEqual([])
  expect(tags.tags.value).toEqual([])
  expect(notes.notes.value[0].title).toBe("2")
  expect(work.pulls).toBe(2)
})

it("keeps lists in different groups separate during recovery", async () => {
  const { tags, notes, pull, server, work } = await opened()
  server.sequence = 0
  await tags.open("other")
  server.sequence = 2
  await pull()
  expect(tags.tags.value).toEqual([])
  expect(notes.notes.value[0].title).toBe("2")
  expect(work.pulls).toBe(3)
})
