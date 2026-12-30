import { expect } from "@std/expect"
import { afterEach, beforeEach, describe, it } from "@std/testing/bdd"
import { IDBFactory } from "fake-indexeddb"
import { RealtimeRequestError } from "@spy4x/realtime"
import { createMemoryOutboxStore } from "@spy4x/realtime/outbox"
import { createReadCache } from "@spy4x/realtime/read-cache"
import { createNotesStore, type NoteItem, type NotesDependencies } from "../state/notes.ts"
import { createTagsStore, type TagItem, type TagsDependencies } from "../state/tags.ts"
import { createChangeCheck, createPull } from "../state/pull.ts"
import { localReads, notesOnDeviceVersion, pullCopy } from "../modules.ts"
import { GroupRole } from "@domain/groups"
import {
  createGroupsStore,
  type GroupsDependencies,
  groupsOnDevice,
  onlineGroups,
} from "../state/groups.ts"
import { sessionState, type SessionUser } from "../state/session.ts"
import { signal } from "@preact/signals"
import { deviceCopy, openChangesCopy } from "./device-copy.ts"
import {
  currentLayer,
  type OfflineStorage,
  readsDatabase,
  startOffline,
  stopOffline,
} from "./index.ts"
import type { NotePayload } from "./notes-cache.ts"
import { offlineNotes } from "./notes-collection.ts"
import type { TagPayload } from "./tags-cache.ts"
import { offlineTags } from "./tags-collection.ts"

/**
 * The device's copy of the notes and tags over IndexedDB, the adapter the browser runs
 * (`openChangesCopy`), on the IndexedDB of `fake-indexeddb`. The other unit tests of the layer run
 * on the in-memory copy, which has no sign-out rule of its own.
 */

const groupId = "g-1"
const stamps = {
  version: 1,
  changeSequence: "1",
  createdByUserId: 7,
  updatedByUserId: 7,
  createdAt: "2026-10-02T00:00:00.000Z",
  updatedAt: "2026-10-02T00:00:00.000Z",
}

function note(id: string, group = groupId, more: Partial<NoteItem> = {}): NoteItem {
  return {
    id,
    groupId: group,
    title: `Private note ${id}`,
    body: "",
    tagIds: [],
    ...stamps,
    ...more,
  }
}

function tag(id: string, group = groupId): TagItem {
  return { id, groupId: group, name: `Tag ${id}`, color: "#4b5563", ...stamps }
}

/** The server's answer to `group.changes`: the changes in `(after, through]`, all on one page. */
function changes(
  after: number,
  through: number,
  rows: { notes?: NoteItem[]; tags?: TagItem[]; gone?: { kind: "notes" | "tags"; id: string }[] } =
    {},
) {
  return {
    status: "changes",
    after,
    through,
    current: through,
    more: false,
    upserts: { notes: rows.notes ?? [], tags: rows.tags ?? [] },
    tombstones: rows.gone ?? [],
  }
}

/** One browser: its IndexedDB, and the storage the layer opens on it. The queues are in memory. */
function browser() {
  const indexedDB = new IDBFactory() as unknown as globalThis.IDBFactory
  const storage: OfflineStorage = {
    openReads: (userId) => createReadCache({ name: readsDatabase(userId), indexedDB }),
    openCopy: (userId) => openChangesCopy(userId, indexedDB),
    openQueue: () => createMemoryOutboxStore<NotePayload, NoteItem>(),
    openTagsQueue: () => createMemoryOutboxStore<TagPayload, TagItem>(),
  }
  /** The user's copy with the pull answered by `answers`, one per pull, in order. */
  const copyOf = (userId: number, answers: unknown[] = []) => {
    const asked: number[] = []
    const copy = deviceCopy({
      copy: storage.openCopy(userId),
      fetch: (_group, after) => {
        asked.push(after)
        const next = answers.shift()
        return next ? Promise.resolve(next) : Promise.reject(new TypeError("Failed to fetch"))
      },
    })
    return Object.assign(copy, { asked })
  }
  return {
    storage,
    copyOf,
    /** What the device holds for the user, read by a copy opened just now, as the next start does. */
    notesOf: (userId: number, group = groupId) => copyOf(userId).notes.read(group),
    tagsOf: (userId: number, group = groupId) => copyOf(userId).tags.read(group),
  }
}

/** A server whose answer to each read the test gives when it chooses. */
function pendingServer() {
  const answers: ((value: unknown) => void)[] = []
  const pending = <T>() =>
    new Promise<T>((resolve) => answers.push(resolve as (v: unknown) => void))
  const never = () => Promise.reject(new Error("the test does not call this"))
  const notes: NotesDependencies = {
    fetchPage: never,
    get: () => pending<{ note: NoteItem }>(),
    create: never,
    update: never,
    delete: never,
    restore: never,
    move: never,
    newId: () => "id",
  }
  const tags: TagsDependencies = {
    fetchList: never,
    create: never,
    update: never,
    delete: never,
    newId: () => "id",
  }
  return {
    notes,
    tags,
    /** The `group.changes` call of the layer. */
    query: () => pending<unknown>(),
    /** Whether a call is waiting for its answer. */
    asked: () => answers.length > 0,
    answer: (value: unknown) => answers.shift()!(value),
  }
}

/** Lets IndexedDB and the promises behind a call finish. */
function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 20))
}

/**
 * Waits until `done` holds, such as a call reaching the server, however slow the machine is. A fixed
 * wait failed under load in CI. Throws after 5 seconds.
 */
async function until(done: () => boolean): Promise<void> {
  for (const deadline = Date.now() + 5_000; !done(); await settle()) {
    if (Date.now() > deadline) throw new Error(`waited 5 s for ${done}`)
  }
}

/** Starts the layer of user 7 with a server that takes no queued write and answers no read. */
function signIn(
  storage: OfflineStorage,
  command: () => Promise<unknown> = () => settleNever(),
  query: () => Promise<unknown> = () => settleNever(),
) {
  return startOffline(7, { calls: { command, query }, canSend: () => true }, storage)
}

function settleNever(): Promise<never> {
  return Promise.reject(new TypeError("Failed to fetch"))
}

describe("the notes and tags a device keeps in IndexedDB", () => {
  it("holds a group's notes and tags for the next start", async () => {
    const { copyOf, notesOf, tagsOf } = browser()
    await copyOf(7, [changes(0, 3, { notes: [note("a"), note("b")], tags: [tag("t")] })])
      .pull(groupId)

    expect((await notesOf(7)).map((n) => n.id)).toEqual(["a", "b"])
    expect((await tagsOf(7)).map((t) => t.id)).toEqual(["t"])
    expect(await notesOf(8)).toEqual([])
  })

  it("asks only for the changes after its cursor, and drops the notes the server sends as gone", async () => {
    const { copyOf, notesOf } = browser()
    const edited = note("a", groupId, { title: "Edited", version: 2 })
    const copy = copyOf(7, [
      changes(0, 3, { notes: [note("a"), note("b"), note("c")] }),
      changes(3, 5, { notes: [edited], gone: [{ kind: "notes", id: "b" }] }),
    ])

    await copy.pull(groupId)
    await copy.pull(groupId)

    expect(copy.asked).toEqual([0, 3])
    expect((await notesOf(7)).map((n) => [n.id, n.title])).toEqual([
      ["a", "Edited"],
      ["c", "Private note c"],
    ])
  })

  it("files a moved note under its new group only", async () => {
    const { copyOf, notesOf } = browser()
    const copy = copyOf(7, [changes(0, 1, { notes: [note("a"), note("b")] }), changes(0, 1)])
    await copy.pull(groupId)
    await copy.pull("g-2")

    await copy.notes.put(note("a", "g-2"))

    expect((await notesOf(7)).map((n) => n.id)).toEqual(["b"])
    expect((await notesOf(7, "g-2")).map((n) => n.id)).toEqual(["a"])
  })

  it("keeps the newer note when a slow answer brings an older version of it", async () => {
    const { copyOf, notesOf } = browser()
    const copy = copyOf(7, [changes(0, 2, { notes: [note("a", groupId, { version: 2 })] })])
    await copy.pull(groupId)

    await copy.notes.put(note("a", groupId, { version: 1, title: "Stale" }))

    expect((await notesOf(7)).map((n) => n.version)).toEqual([2])
  })

  it("removes only the named note and tag in their group, even on retry", async () => {
    const { copyOf, notesOf, tagsOf } = browser()
    const copy = copyOf(7, [
      changes(0, 1, {
        notes: [note("a", "g-2"), note("b", "g-2")],
        tags: [tag("t", "g-2"), tag("u", "g-2")],
      }),
    ])
    await copy.pull("g-2")

    for (const group of ["g-2", "g-2", "absent"]) {
      await copy.notes.remove("a", group)
      await copy.tags.remove("t", group)
    }
    expect(await copy.cursor("absent")).toBeUndefined()

    expect((await notesOf(7, "g-2")).map((n) => n.id)).toEqual(["b"])
    expect((await tagsOf(7, "g-2")).map((t) => t.id)).toEqual(["u"])
  })

  it("drops a deleted tag from the notes that named it, and counts each tag's notes", async () => {
    const { copyOf, notesOf, tagsOf } = browser()
    const copy = copyOf(7, [
      changes(0, 2, {
        notes: [note("a", groupId, { tagIds: ["t", "u"] }), note("b", groupId, { tagIds: ["t"] })],
        tags: [tag("t"), tag("u")],
      }),
      changes(2, 3, { gone: [{ kind: "tags", id: "u" }] }),
    ])
    await copy.pull(groupId)
    await copy.pull(groupId)

    expect((await notesOf(7)).map((n) => [n.id, n.tagIds])).toEqual([["a", ["t"]], ["b", ["t"]]])
    expect((await tagsOf(7)).map((t) => [t.id, t.noteCount])).toEqual([["t", 2]])
  })
})

describe("opening a note with the server unreachable", () => {
  const globals = globalThis as { document?: unknown }
  // The page as the layer's sync runner reads it: a visible tab.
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

  it("reads that note from the device, not the group", async () => {
    const { storage, copyOf } = browser()
    await copyOf(7, [changes(0, 3, { notes: [note("a"), note("b")] })]).pull(groupId)
    const reads: string[] = []
    await signIn({
      ...storage,
      openCopy: (userId) => {
        const copy = storage.openCopy(userId)
        return { ...copy, read: (kind, group) => (reads.push(kind), copy.read(kind, group)) }
      },
    })
    const unreachable = { ...pendingServer().notes, get: () => settleNever() }
    const notes = offlineNotes(unreachable, () => currentLayer())
    reads.length = 0

    expect((await notes.get(groupId, "a")).note).toEqual(note("a"))
    expect(reads).toEqual(["tags"])
  })
})

describe("device reads across sync and sign-out", () => {
  const globals = globalThis as { document?: unknown }
  // The page as the layer's sync runner reads it: a visible tab.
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

  it("keeps a moved note and tag after discarding old edits and pulling no changes", async () => {
    const moved = "g-2"
    const answers = [
      changes(0, 1, { notes: [note("a")], tags: [tag("t")] }),
      changes(0, 2, { notes: [note("a", moved)], tags: [tag("t", moved)] }),
      changes(2, 2),
    ]
    let online = false
    const refuse = (name: string) => {
      const code = name.startsWith("note.") ? "NOTE_NOT_FOUND" : "TAG_NOT_FOUND"
      return Promise.reject(new RealtimeRequestError("conflict", "refused", { code }))
    }
    const { copy, notes, tags, collections } = startOffline(7, {
      calls: {
        command: refuse,
        query: (name) => name === "group.changes" ? Promise.resolve(answers.shift()) : refuse(name),
      },
      canSend: () => online,
    }, browser().storage)
    await copy.pull(groupId)
    await notes.outbox.submit({
      kind: "update",
      entityId: "a",
      version: 1,
      payload: { groupId, title: "Mine", body: "" },
    })
    await tags.outbox.submit({
      kind: "update",
      entityId: "t",
      version: 1,
      payload: { groupId, name: "Mine", color: "#4b5563" },
    })
    await copy.pull(moved)
    online = true
    await collections.flush()
    const [edit] = notes.outbox.entries()
    const [rename] = tags.outbox.entries()
    expect(edit.conflict?.reason).toBe("gone")
    expect(rename.conflict?.reason).toBe("gone")
    await notes.outbox.useTheirs(edit)
    await tags.outbox.useTheirs(rename)

    expect(await copy.cursor(groupId)).toBe(1)
    expect(await copy.cursor(moved)).toBe(2)
    expect(await copy.notes.read(groupId)).toEqual([])
    expect(await copy.tags.read(groupId)).toEqual([])
    expect(await copy.notes.read(moved)).toEqual([note("a", moved)])
    expect(await copy.tags.read(moved)).toEqual([{ ...tag("t", moved), noteCount: 0 }])
    await copy.pull(moved)
    expect(await copy.notes.read(groupId)).toEqual([])
    expect(await copy.tags.read(groupId)).toEqual([])
    expect(await copy.notes.read(moved)).toEqual([note("a", moved)])
    expect(await copy.tags.read(moved)).toEqual([{ ...tag("t", moved), noteCount: 0 }])
  })

  describe("pruning after a groups read", () => {
    const signedOut = sessionState.value
    const empty = { groups: [], nextCursor: null }
    const listed = {
      id: "kept",
      name: "Team",
      role: GroupRole.OWNER,
      authorizationRevision: "1",
      ...stamps,
    }
    let device: ReturnType<typeof browser>
    beforeEach(async () => {
      sessionState.value = { ...signedOut, user: { id: 7 } as SessionUser }
      device = browser()
      for (const id of [groupId, listed.id]) {
        await device.copyOf(7, [changes(0, 1, { notes: [note(id, id)], tags: [tag(id, id)] })])
          .pull(id)
      }
      signIn(device.storage)
    })
    afterEach(() => {
      sessionState.value = signedOut
    })

    function store(fetchPage: GroupsDependencies["fetchPage"]) {
      return createGroupsStore(groupsOnDevice({
        ...onlineGroups,
        fetchPage,
        fetchDeleted: () => Promise.resolve(empty),
        advance: () => {},
      }, localReads))
    }

    for (const via of ["rest", "socket"] as const) {
      it(`drops only lost copies after the last ${via} page, including on reopen`, async () => {
        const version = notesOnDeviceVersion()
        await store((cursor) =>
          Promise.resolve(
            cursor
              ? { groups: [listed, listed], nextCursor: null }
              : { groups: [], nextCursor: "next" },
          )
        ).refresh(via)
        expect(await device.notesOf(7)).toEqual([])
        expect(await device.tagsOf(7)).toEqual([])
        expect(await device.storage.openCopy(7).cursor(groupId)).toBeUndefined()
        expect(await device.notesOf(7, listed.id)).toHaveLength(1)
        expect(await device.tagsOf(7, listed.id)).toHaveLength(1)
        expect(notesOnDeviceVersion()).toBeGreaterThan(version)
      })

      it(`keeps copies at the ${via} page cap with a cursor`, async () => {
        await store(() => Promise.resolve({ groups: [], nextCursor: "next" })).refresh(via)
        expect(await device.notesOf(7)).toHaveLength(1)
      })
    }

    it("drops every copy on an empty answer and keeps both queues", async () => {
      const layer = currentLayer()!
      await layer.loaded
      await layer.tags.outbox.submit({
        kind: "create",
        entityId: "tag",
        payload: { groupId, name: "New", color: "#4b5563" },
      })
      await layer.notes.outbox.submit({
        kind: "create",
        entityId: "note",
        payload: { groupId, title: "New", body: "", tagIds: [] },
      })
      await store(() => Promise.resolve(empty)).refresh()
      expect(await device.storage.openCopy(7).groupIds!()).toEqual([])
      expect(layer.entries.value.map((e) => e.entityId)).toEqual(["note"])
      expect(layer.tagEntries.value.map((e) => e.entityId)).toEqual(["tag"])
    })

    it("keeps copies for the early local list and cached fallback", async () => {
      await localReads.through("groups", () => Promise.resolve([listed]))
      const pending = Promise.withResolvers<never>()
      const groups = store(() => pending.promise)
      const reading = groups.refresh()
      await until(() => groups.groups.value.length > 0)
      expect(await device.notesOf(7)).toHaveLength(1)
      pending.reject(new TypeError("Failed to fetch"))
      await reading
      expect(await device.notesOf(7)).toHaveLength(1)
    })

    for (const page of [1, 2]) {
      it(`keeps copies when page ${page} fails`, async () => {
        const groups = store((cursor) =>
          !cursor && page === 2
            ? Promise.resolve({ groups: [], nextCursor: "next" })
            : settleNever()
        )
        await expect(groups.refresh()).rejects.toThrow("Failed to fetch")
        expect(await device.notesOf(7)).toHaveLength(1)
      })
    }

    for (const change of ["session", "layer", "disabled", "different user"]) {
      it(`keeps copies after a change of context (${change})`, async () => {
        if (change === "disabled") await stopOffline()
        if (change === "different user") {
          sessionState.value = { ...signedOut, user: { id: 8 } as SessionUser }
        }
        await store(async () => {
          if (change === "session") sessionState.value = signedOut
          if (change === "layer") {
            await stopOffline()
            signIn(device.storage)
          }
          return empty
        }).refresh()
        expect(await device.notesOf(7)).toHaveLength(1)
      })
    }

    it("drops rows written by an earlier pull that is still running", async () => {
      await stopOffline()
      const server = pendingServer()
      const layer = signIn(device.storage, undefined, server.query)
      const pulling = layer.copy.pull("late")
      await until(server.asked)
      const groups = store(() => Promise.resolve({ groups: [listed], nextCursor: null }))
      const prune = layer.pruneCopies
      let requested = false
      layer.pruneCopies = (...args) => {
        requested = true
        return prune(...args)
      }
      const reading = groups.refresh()
      await until(() => requested || !groups.loading.value)
      server.answer(changes(0, 1, { notes: [note("late", "late")] }))
      await Promise.all([pulling, reading])
      expect(await device.notesOf(7, "late")).toEqual([])
    })

    it("keeps a successful answer when cleanup fails", async () => {
      await stopOffline()
      const copy = device.storage.openCopy(7)
      let attempts = 0
      copy.drop = () => {
        attempts++
        return Promise.reject(new Error("blocked"))
      }
      signIn({ ...device.storage, openCopy: () => copy })
      const groups = store(() => Promise.resolve({ groups: [listed], nextCursor: null }))
      await groups.refresh()
      expect(attempts).toBe(1)
      expect(groups.groups.value).toEqual([listed])
    })
  })

  it("rejects a background pull that kept an old copy", async () => {
    signIn(browser().storage)
    await expect(pullCopy(groupId)).rejects.toThrow("Failed to fetch")
  })

  for (const view of ["notes", "tags"]) {
    it(`keeps cached ${view} visible and retries a failed sync at the same sequence`, async () => {
      const { storage, copyOf } = browser()
      await copyOf(7, [changes(0, 1, { notes: [note("old")], tags: [tag("old")] })]).pull(groupId)
      let online = false
      let reads = 0
      signIn(storage, undefined, () => {
        reads++
        return online
          ? Promise.resolve(changes(1, 7, { notes: [note("new")], tags: [tag("new")] }))
          : settleNever()
      })
      const server = pendingServer()
      const notes = createNotesStore(offlineNotes(server.notes, currentLayer))
      const tags = createTagsStore(offlineTags(server.tags, currentLayer))
      if (view === "notes") await notes.open(groupId, null)
      else await tags.open(groupId)
      const rows = view === "notes" ? notes.notes : tags.tags
      const advanced: number[] = []
      const refresh = () => Promise.resolve()
      const deps = {
        userId: 7,
        advance: (_id: string, sequence: number) => advanced.push(sequence),
        flushOutbox: refresh,
        groups: { groups: signal([{ id: groupId, changeSequence: "7" }]), refresh },
        notes,
        tags,
        selection: { refresh, groupId: signal<string | null>(null) },
        profile: { refresh },
        notifications: { refresh, check: refresh },
        members: { groupId: signal(null), refresh },
      }
      const pull = createPull(deps)
      const check = createChangeCheck(deps)
      await expect(pull({ groupId })).rejects.toThrow("Failed to fetch")
      expect(advanced).toEqual([])
      await expect(check(false)).rejects.toThrow("Failed to fetch")
      expect(rows.value.map((row) => row.id)).toEqual(["old"])
      online = true
      await check(false)
      expect(rows.value.some((row) => row.id === "new")).toBe(true)
      const count = reads
      await check(false)
      expect(reads).toBe(count)
    })
  }

  it("does not put the notes list back on the device", async () => {
    const { storage, copyOf, notesOf } = browser()
    const server = pendingServer()
    await copyOf(7, [changes(0, 1, { notes: [note("old")] })]).pull(groupId)
    signIn(storage, undefined, server.query)
    const reading = offlineNotes(server.notes, currentLayer).fetchPage(groupId, null)
    await until(server.asked)

    await stopOffline({ forget: true })
    expect(await notesOf(7)).toEqual([])
    server.answer(changes(0, 2, { notes: [note("late")] }))
    await reading.catch(() => {})
    await settle()

    expect(await notesOf(7)).toEqual([])
  })

  it("does not put the tags list back on the device", async () => {
    const { storage, copyOf, tagsOf } = browser()
    const server = pendingServer()
    await copyOf(7, [changes(0, 1, { tags: [tag("old")] })]).pull(groupId)
    signIn(storage, undefined, server.query)
    const reading = offlineTags(server.tags, currentLayer).fetchList(groupId)
    await until(server.asked)

    await stopOffline({ forget: true })
    expect(await tagsOf(7)).toEqual([])
    server.answer(changes(0, 2, { tags: [tag("late")] }))
    await reading.catch(() => {})
    await settle()

    expect(await tagsOf(7)).toEqual([])
  })

  it("does not put a note that was being opened back on the device", async () => {
    const { storage, notesOf } = browser()
    const server = pendingServer()
    signIn(storage)
    const opening = offlineNotes(server.notes, currentLayer).get(groupId, "late")
    await until(server.asked)

    await stopOffline({ forget: true })
    server.answer({ note: note("late") })
    await opening
    await settle()

    expect(await notesOf(7)).toEqual([])
  })

  it("does not save the server's note or tag for a write that was being sent", async () => {
    const { storage, notesOf, tagsOf } = browser()
    const sends: { name: string; answer: (value: unknown) => void }[] = []
    const layer = signIn(
      storage,
      () => new Promise((resolve) => sends.push({ name: "", answer: resolve })),
    )
    await settle()
    const creatingTag = layer.tags.outbox.submit({
      kind: "create",
      entityId: "late-tag",
      payload: { groupId, name: "Late", color: "#4b5563" },
    })
    await until(() => sends.length === 1)

    await stopOffline({ forget: true })
    sends[0].answer({ tag: tag("late-tag") })
    await creatingTag
    await settle()
    // The tag has left the queue, so the note that waited behind it is sent now, if at all.
    const creatingNote = layer.notes.outbox.submit({
      kind: "create",
      entityId: "late-note",
      payload: { groupId, title: "Late", body: "", tagIds: [] },
    })
    await settle()
    sends[1]?.answer({ note: note("late-note") })
    await creatingNote
    await settle()

    expect(await tagsOf(7)).toEqual([])
    expect(await notesOf(7)).toEqual([])
  })

  it("does not keep a note whose saving had started when the copy was cleared", async () => {
    const { copyOf, notesOf } = browser()
    const copy = copyOf(7, [changes(0, 1, { notes: [note("old")] })])
    await copy.pull(groupId)
    const cache = copy.notes

    const saving = cache.put(note("late"))
    await cache.clear()
    await saving
    await settle()

    expect(await notesOf(7)).toEqual([])
  })

  it("does not keep a tag whose saving had started when the copy was cleared", async () => {
    const { copyOf, tagsOf } = browser()
    const copy = copyOf(7, [changes(0, 1, { tags: [tag("old")] })])
    await copy.pull(groupId)
    const cache = copy.tags

    const saving = cache.put(tag("late"))
    await cache.clear()
    await saving
    await settle()

    expect(await tagsOf(7)).toEqual([])
  })

  it("saves the answer for the same person after they sign in again", async () => {
    const { storage, notesOf } = browser()
    const server = pendingServer()
    signIn(storage)
    await stopOffline({ forget: true })

    signIn(storage, undefined, server.query)
    const reading = offlineNotes(server.notes, currentLayer).fetchPage(groupId, null)
    await until(server.asked)
    server.answer(changes(0, 1, { notes: [note("fresh")] }))
    await reading

    expect((await notesOf(7)).map((n) => n.id)).toEqual(["fresh"])
  })
})

describe("the window of notes a device keeps", () => {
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

  /** Starts the layer with a window, answers each `group.changes` call in turn, records its payload. */
  function windowed(window: number | undefined, answers: unknown[]) {
    const payloads: unknown[] = []
    const query = (_name: string, payload: unknown) => {
      payloads.push(payload)
      return Promise.resolve(answers.shift())
    }
    const layer = startOffline(
      7,
      { calls: { command: () => settleNever(), query }, canSend: () => true },
      browser().storage,
      window,
    )
    return { layer, payloads }
  }

  it("keeps page one's current until a full read restarts, with or without a window", async () => {
    for (const window of [undefined, 500]) {
      const { layer, payloads } = windowed(window, [
        { ...changes(0, 1), current: 4, more: true },
        { ...changes(1, 2), current: 5, more: true },
        { status: "too-old", current: 6 },
        { ...changes(0, 3), current: 6, more: true },
        changes(3, 6),
        changes(6, 7),
      ])
      await layer.copy.pull(groupId)
      await layer.copy.pull(groupId)

      const full = window ? { groupId, window } : { groupId }
      expect(payloads).toStrictEqual([
        { ...full, after: 0 },
        { ...full, after: 1, fullReadSince: 4 },
        { ...full, after: 2, fullReadSince: 4 },
        { ...full, after: 0 },
        { ...full, after: 3, fullReadSince: 6 },
        { groupId, after: 6 },
      ])
      await stopOffline()
    }
  })

  it("sends the window on a full read only, and the plain request on a later pull", async () => {
    const { layer, payloads } = windowed(500, [changes(0, 3), changes(3, 4)])

    await layer.copy.pull(groupId)
    await layer.copy.pull(groupId)

    expect(payloads).toEqual([{ groupId, after: 0, window: 500 }, { groupId, after: 3 }])
  })

  it("sends exactly the group and cursor when no window is set, or it is 0", async () => {
    for (const window of [undefined, 0]) {
      const { layer, payloads } = windowed(window, [changes(0, 3)])

      await layer.copy.pull(groupId)
      await stopOffline({ forget: true })

      expect(payloads).toEqual([{ groupId, after: 0 }])
    }
  })
})
