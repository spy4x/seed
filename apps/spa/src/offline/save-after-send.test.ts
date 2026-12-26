import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { RealtimeRequestError } from "@spy4x/realtime"
import type { CallPort } from "@spy4x/realtime/calls"
import { createCollections } from "@spy4x/realtime/collections"
import { createMemoryOutboxStore } from "@spy4x/realtime/outbox"
import { createNotesStore, NOTE_MESSAGES, type NoteItem } from "../state/notes.ts"
import type { NotesDependencies } from "../state/notes.ts"
import { createTagsStore, TAG_MESSAGES, type TagItem } from "../state/tags.ts"
import type { TagsDependencies } from "../state/tags.ts"
import { deviceCopy } from "./device-copy.ts"
import { createChangesServer, createMemoryChangesCopy } from "./memory-changes.ts"
import type { NotePayload } from "./notes-cache.ts"
import { notesCollection, offlineNotes } from "./notes-collection.ts"
import type { TagPayload } from "./tags-cache.ts"
import { offlineTags, tagsCollection } from "./tags-collection.ts"

const groupId = "g-1"
const color = "#4b5563"
const stamps = {
  groupId,
  changeSequence: "1",
  createdByUserId: 1,
  updatedByUserId: 1,
  createdAt: "2026-10-02T00:00:00.000Z",
  updatedAt: "2026-10-02T00:00:00.000Z",
}
const note: NoteItem = { ...stamps, id: "n", title: "Title", body: "", tagIds: [], version: 1 }
const tag: TagItem = { ...stamps, id: "t", name: "Name", color, version: 1 }

type Row = NoteItem | TagItem

/**
 * A server that keeps versioned rows and refuses writes as the API does, and one device of user 1
 * over it with the offline layer: `net.up` is whether the server is reachable.
 */
function device(held: { notes?: NoteItem[]; tags?: TagItem[] } = {}) {
  const server = createChangesServer(held)
  const net = { up: true }
  const writes: { name: string; version?: number }[] = []

  function answer(name: string, payload: Record<string, unknown>): unknown {
    const [kind, verb] = name.split(".")
    const table = kind === "note" ? "notes" : "tags"
    const rows: Row[] = server[table]
    const { id, version } = payload as { id: string; version?: number }
    const current = rows.find((row) => row.id === id)
    const keep = (next: Row[]) => server[table] = next as NoteItem[] & TagItem[]
    if (verb === "create") {
      const row = { ...stamps, ...payload, version: 1 } as Row
      keep([...rows, row])
      return { [kind]: row }
    }
    if (verb !== "get" && !(Number(version) >= 1)) {
      throw new RealtimeRequestError("bad_request", "version must be at least 1")
    }
    if (!current) {
      const code = `${kind.toUpperCase()}_NOT_FOUND`
      throw new RealtimeRequestError("not_found", "Not found", { code })
    }
    if (verb === "get") return { [kind]: current }
    if (current.version !== version) {
      throw new RealtimeRequestError("conflict", "Changed", { code: "VERSION_CONFLICT" })
    }
    const row = { ...current, ...payload, version: current.version + 1 } as Row
    keep(rows.flatMap((each) => each.id !== id ? [each] : verb === "delete" ? [] : [row]))
    return { [kind]: row }
  }

  const calls: CallPort = {
    command(name, payload) {
      writes.push({ name, version: (payload as { version?: number }).version })
      return Promise.resolve().then(() => answer(name, payload as Record<string, unknown>))
    },
    query: (name, payload) =>
      Promise.resolve().then(() => answer(name, payload as Record<string, unknown>)),
  }
  const copy = deviceCopy({
    copy: createMemoryChangesCopy(),
    fetch: (group, after) =>
      net.up
        ? Promise.resolve(server.answer(group, after))
        : Promise.reject(new TypeError("Failed to fetch")),
  })
  const noteDefinition = notesCollection({
    userId: 1,
    cache: copy.notes,
    store: createMemoryOutboxStore<NotePayload, NoteItem>(),
  })
  const tagDefinition = tagsCollection({
    userId: 1,
    cache: copy.tags,
    store: createMemoryOutboxStore<TagPayload, TagItem>(),
  })
  const collections = createCollections({
    collections: [tagDefinition, noteDefinition],
    calls,
    canSend: () => net.up,
    now: () => "2026-10-03T00:00:00.000Z",
  })
  const layer = {
    copy,
    cache: copy.notes,
    notes: collections.get(noteDefinition),
    tagsCache: copy.tags,
    tags: collections.get(tagDefinition),
  }

  let ids = 0
  const write = <T>(name: string) => (input: object) =>
    calls.command(name, input as Record<string, unknown>) as Promise<T>
  const onlineNotes: NotesDependencies = {
    fetchPage: () => Promise.resolve({ notes: server.notes, nextCursor: null }),
    get: (group, id) =>
      calls.query("note.get", { groupId: group, id }) as Promise<{ note: NoteItem }>,
    create: write("note.create"),
    update: write("note.update"),
    delete: write("note.delete"),
    restore: () => Promise.reject(new Error("the test restores nothing")),
    move: () => Promise.reject(new Error("the test moves nothing")),
    newId: () => `id-${++ids}`,
  }
  const onlineTags: TagsDependencies = {
    fetchList: () => Promise.resolve(server.tags),
    create: write("tag.create"),
    update: write("tag.update"),
    delete: write("tag.delete"),
    newId: () => `id-${++ids}`,
  }
  return {
    server,
    net,
    writes,
    layer,
    onlineNotes,
    notesDependencies: offlineNotes(onlineNotes, () => layer),
    tagsDependencies: offlineTags(onlineTags, () => layer),
    /** The server is reachable again and the queue has been sent. */
    async reconnect() {
      net.up = true
      await layer.tags.outbox.flush()
      await layer.notes.outbox.flush()
    },
    /** Another person changes every row, which this device has not read. */
    others() {
      server.notes = server.notes.map((n) => ({ ...n, body: "theirs", version: n.version + 1 }))
      server.tags = server.tags.map((t) => ({ ...t, name: "Theirs", version: t.version + 1 }))
    },
  }
}

/** The notes page of a device: `type` writes into the open note. */
async function notesPage(dev: ReturnType<typeof device>, dependencies = dev.notesDependencies) {
  const store = createNotesStore(dependencies)
  await store.open(groupId, null)
  const type = (body: string) => store.editing.value = { ...store.editing.value!, body }
  return { store, type }
}

/** A note created offline and opened, as the page goes to it after a create. */
async function createdOffline() {
  const dev = device()
  const page = await notesPage(dev)
  dev.net.up = false
  page.store.draft.value = { title: "Title", body: "", tagIds: [] }
  const created = (await page.store.create())!
  await page.store.open(groupId, created.id)
  return { dev, ...page, id: created.id }
}

/** A saved note edited offline, left and opened again, so the editor holds the queued edit. */
async function editedOffline() {
  const dev = device({ notes: [note] })
  const page = await notesPage(dev)
  await page.store.open(groupId, note.id)
  dev.net.up = false
  page.type("first")
  await page.store.save()
  await page.store.open(groupId, null)
  await page.store.open(groupId, note.id)
  return { dev, ...page, id: note.id }
}

const origins = [["created", createdOffline], ["edited", editedOffline]] as const

describe("saving a note after its offline write was sent", () => {
  for (const [origin, setUp] of origins) {
    it(`saves the text typed into a note ${origin} offline`, async () => {
      const { dev, store, type } = await setUp()
      type("later")
      await dev.reconnect()

      expect(await store.save()).toBe(true)
      expect(dev.server.notes.map((n) => n.body)).toEqual(["later"])
      expect(store.editing.value?.conflict).toBe(false)
    })
  }

  it("deletes the open note after its queued create was sent", async () => {
    const { dev, store, id } = await createdOffline()
    await dev.reconnect()

    expect(await store.remove({ id, version: store.editing.value!.version })).toBe(true)
    expect(dev.server.notes).toEqual([])
  })

  // The created note also reads the other person's row first: a differing row is not adopted.
  for (const [origin, setUp, read] of [[...origins[0], true], [...origins[1], false]] as const) {
    it(`shows the conflict when another person changed a note ${origin} offline`, async () => {
      const { dev, store, type } = await setUp()
      type("mine")
      await dev.reconnect()
      dev.others()
      if (read) await store.refresh()

      expect(await store.save()).toBe(false)
      expect([store.editing.value?.conflict, store.editing.value?.body]).toEqual([true, "mine"])
      expect(dev.server.notes.map((n) => n.body)).toEqual(["theirs"])
    })

    it(`refuses to delete a note ${origin} offline that another person changed`, async () => {
      const { dev, store, id } = await setUp()
      await dev.reconnect()
      dev.others()
      if (read) await store.refresh()

      expect(await store.remove({ id, version: store.editing.value!.version })).toBe(false)
      expect(store.listError.value).toBe(NOTE_MESSAGES.deleteConflict)
      expect(dev.server.notes.map((n) => n.body)).toEqual(["theirs"])
    })
  }

  it("says the note is gone when another person deleted it after its create was sent", async () => {
    const { dev, store, type } = await createdOffline()
    type("mine")
    await dev.reconnect()
    dev.server.notes = []

    expect(await store.save()).toBe(false)
    expect(store.editErrors.value.form).toBe(NOTE_MESSAGES.gone)
  })

  it("merges a second save into the waiting write and sends the last text once", async () => {
    const { dev, store, type } = await editedOffline()
    type("second")
    expect(await store.save()).toBe(true)
    await dev.reconnect()

    expect(dev.writes).toEqual([{ name: "note.update", version: 1 }])
    expect(dev.server.notes.map((n) => n.body)).toEqual(["second"])
  })

  it("does not overwrite the server's text after the person took it in a conflict", async () => {
    const { dev, store } = await editedOffline()
    dev.others()
    await dev.reconnect()
    await dev.layer.notes.outbox.useTheirs(dev.layer.notes.outbox.entries()[0])

    expect(await store.save()).toBe(false)
    expect(store.editing.value?.conflict).toBe(true)
    expect(dev.server.notes.map((n) => n.body)).toEqual(["theirs"])
  })

  it("answers no sent row while a write of it waits in conflict", async () => {
    const { dev } = await editedOffline()
    dev.others()
    await dev.reconnect()

    expect(dev.layer.notes.outbox.entries().map((e) => e.status)).toEqual(["conflict"])
    expect(await dev.notesDependencies.readSent?.(groupId, note.id)).toBeUndefined()
  })

  const unread: [string, (dev: ReturnType<typeof device>) => NotesDependencies][] = [
    ["no offline layer runs", (dev) => offlineNotes(dev.onlineNotes, () => null)],
    ["the device's copy cannot be read", (dev) => ({
      ...dev.onlineNotes,
      readSent: () => Promise.reject(new Error("no storage")),
    })],
  ]
  for (const [when, dependencies] of unread) {
    it(`sends the version the editor holds when ${when}`, async () => {
      const dev = device({ notes: [{ ...note, version: 3 }] })
      const { store, type } = await notesPage(dev, dependencies(dev))
      await store.open(groupId, note.id)
      type("later")

      expect(await store.save()).toBe(true)
      expect(dev.writes).toEqual([{ name: "note.update", version: 3 }])
    })
  }

  it("writes once for a second click while the version is being read", async () => {
    const dev = device({ notes: [note] })
    const { store, type } = await notesPage(dev)
    await store.open(groupId, note.id)
    type("later")

    expect(await Promise.all([store.save(), store.save()])).toEqual([true, false])
    const shown = { id: note.id, version: 2 }
    expect(await Promise.all([store.remove(shown), store.remove(shown)])).toEqual([true, false])
    expect(dev.writes.map((w) => w.name)).toEqual(["note.update", "note.delete"])
  })
})

/** The tag pages of a device: `type` writes a name into the open form. */
async function tagsPage(dev: ReturnType<typeof device>) {
  const store = createTagsStore(dev.tagsDependencies)
  await store.open(groupId)
  const type = (name: string) => store.change({ ...store.form.value!, name })
  return { store, type }
}

/** A tag created offline, its form still open on it. */
async function tagCreatedOffline() {
  const dev = device()
  const page = await tagsPage(dev)
  dev.net.up = false
  page.store.startCreate("First")
  const { id } = (await page.store.save())!
  return { dev, ...page, id }
}

/** A saved tag renamed offline, its form still open on it. */
async function tagEditedOffline() {
  const dev = device({ tags: [tag] })
  const page = await tagsPage(dev)
  dev.net.up = false
  page.store.startEdit(tag.id)
  page.type("First")
  await page.store.save()
  return { dev, ...page, id: tag.id }
}

describe("saving a tag after its offline write was sent", () => {
  for (const [origin, setUp] of [["created", tagCreatedOffline], ["edited", tagEditedOffline]]) {
    const prepare = setUp as typeof tagCreatedOffline

    it(`saves the name typed into a tag ${origin} offline`, async () => {
      const { dev, store, type, id } = await prepare()
      type("Later")
      await dev.reconnect()
      store.startEdit(id)

      expect((await store.save())?.name).toBe("Later")
      expect(dev.server.tags.map((t) => t.name)).toEqual(["Later"])
    })

    it(`shows the conflict when another person changed a tag ${origin} offline`, async () => {
      const { dev, store, type } = await prepare()
      type("Mine")
      await dev.reconnect()
      dev.others()

      expect(await store.save()).toBeNull()
      expect(store.formErrors.value.form).toBe(TAG_MESSAGES.conflict)
      expect(dev.server.tags.map((t) => t.name)).toEqual(["Theirs"])
    })
  }

  it("deletes a tag after its queued create was sent", async () => {
    const { dev, store, id } = await tagCreatedOffline()
    await dev.reconnect()

    expect(await store.remove(id)).toBe(true)
    expect(dev.server.tags).toEqual([])
  })
})
