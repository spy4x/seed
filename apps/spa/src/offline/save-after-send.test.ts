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
    calls,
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

describe("deleting a row while its offline edit is queued", () => {
  it("keeps a refused note visible for resolution without offering Undo", async () => {
    const { dev, store, id } = await editedOffline()
    dev.others()
    dev.net.up = true

    expect(await store.remove({ id, version: store.editing.value!.version })).toBe(false)
    expect(store.listError.value).toBe(NOTE_MESSAGES.deleteConflict)
    expect(store.undo.value).toBeNull()
    expect(store.notes.value.map((n) => n.id)).toEqual([id])
    const { outbox } = dev.layer.notes
    expect(outbox.entries()[0]).toMatchObject({ kind: "delete", status: "conflict" })
    await outbox.useTheirs(outbox.entries()[0])
    await store.refresh()
    expect(store.notes.value.map((n) => n.body)).toEqual(["theirs"])
  })

  it("keeps a refused tag visible for resolution", async () => {
    const { dev, store, id } = await tagEditedOffline()
    dev.others()
    dev.net.up = true

    expect(await store.remove(id)).toBe(false)
    expect(store.listError.value).toBe(TAG_MESSAGES.conflict)
    expect(store.tags.value.map((t) => t.id)).toEqual([id])
    const { outbox } = dev.layer.tags
    expect(outbox.entries()[0]).toMatchObject({ kind: "delete", status: "conflict" })
    await outbox.useTheirs(outbox.entries()[0])
    await store.refresh()
    expect(store.tags.value.map((t) => t.name)).toEqual(["Theirs"])
  })

  it("reports a tag that disappeared while checking a refused delete", async () => {
    const { dev, store, id } = await tagEditedOffline()
    dev.others()
    dev.net.up = true
    dev.calls.query = () => Promise.resolve({})

    expect(await store.remove(id)).toBe(false)
    expect(store.listError.value).toBe(TAG_MESSAGES.gone)
    expect(dev.layer.tags.outbox.entries()[0].conflict?.reason).toBe("gone")
  })

  it("reports a rejected delete without claiming the note changed", async () => {
    const { dev, store, id } = await editedOffline()
    dev.net.up = true
    dev.calls.command = () => Promise.reject(new RealtimeRequestError("forbidden", "Denied"))

    expect(await store.remove({ id, version: store.editing.value!.version })).toBe(false)
    expect(store.listError.value).toBe(NOTE_MESSAGES.delete)
    expect(dev.layer.notes.outbox.entries()[0].conflict?.message).toBe("Denied")
  })
})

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

/**
 * A note's page over the real offline adapter, whose server reads of one note each wait until the
 * test answers them.
 */
async function slowReads(
  listed: NoteItem[] = [note],
  locate?: NotesDependencies["locate"],
) {
  const dev = device({ notes: listed })
  const reads: PromiseWithResolvers<{ note: NoteItem }>[] = []
  const get = () => {
    const read = Promise.withResolvers<{ note: NoteItem }>()
    reads.push(read)
    return read.promise
  }
  const online = { ...dev.onlineNotes, get, locate }
  const page = await notesPage(dev, offlineNotes(online, () => dev.layer))
  return { dev, reads, ...page }
}

/** The page after another person's change refused the save of "mine". */
async function inConflict(locate?: NotesDependencies["locate"]) {
  const page = await slowReads([note], locate)
  await page.store.open(groupId, note.id)
  page.type("mine")
  page.dev.others()
  await page.store.save()
  expect(page.store.editing.value?.conflict).toBe(true)
  return { ...page, latest: { note: page.dev.server.notes[0] } }
}

describe("loading the latest note after a conflict (spy4x/seed#3023)", () => {
  it("keeps the draft when the server cannot be reached, though the device holds a copy", async () => {
    const { store, reads, latest } = await inConflict()

    const failed = store.reloadLatest()
    reads[0].reject(new TypeError("Failed to fetch"))
    await failed
    expect(store.editing.value).toMatchObject({ body: "mine", version: 1, conflict: true })
    expect(store.unsaved.value).toBe(true)
    expect(store.editErrors.value.form).toBe(NOTE_MESSAGES.load)

    const retried = store.reloadLatest()
    reads[1].resolve(latest)
    await retried
    expect(store.editing.value).toMatchObject({ body: "theirs", version: 2, conflict: false })
    expect(store.unsaved.value).toBe(false)
  })

  it("keeps what was typed while the read ran, and replaces it when asked again", async () => {
    const { store, type, reads, latest } = await inConflict()

    const held = store.reloadLatest()
    type("mine, and more")
    reads[0].resolve(latest)
    await held
    expect(store.editing.value).toMatchObject({
      body: "mine, and more",
      version: 1,
      conflict: true,
    })
    expect(store.unsaved.value).toBe(true)
    expect(store.editErrors.value.form).toBe(NOTE_MESSAGES.conflict)

    const again = store.reloadLatest()
    reads[1].resolve(latest)
    await again
    expect(store.editing.value).toMatchObject({ body: "theirs", version: 2, conflict: false })
  })

  for (const outcome of ["answers", "fails"]) {
    it(`leaves the note as opened again when the earlier read ${outcome} late`, async () => {
      const { store, reads, latest } = await inConflict()
      const reload = store.reloadLatest()
      await store.open(groupId, null)
      await store.open(groupId, note.id)

      if (outcome === "answers") reads[0].resolve(latest)
      else reads[0].reject(new TypeError("Failed to fetch"))
      await reload
      expect(store.editing.value?.conflict).toBe(false)
      expect(store.editErrors.value.form).toBeNull()
    })
  }

  for (const second of ["answers", "fails"]) {
    it(`keeps what was typed when a second press ${second} late`, async () => {
      const { store, type, reads, latest } = await inConflict()
      const first = store.reloadLatest()
      const again = store.reloadLatest()
      reads[0].resolve(latest)
      await first
      type("typed")

      if (second === "answers") reads[1].resolve(latest)
      else reads[1].reject(new RealtimeRequestError("internal", "Failed"))
      await again
      expect(store.editing.value?.body).toBe("typed")
      expect(store.editErrors.value.form).toBeNull()
    })
  }

  it("shows the server's text while another edit of the note waits on the device", async () => {
    const { dev, store, reads, latest } = await inConflict()

    const reload = store.reloadLatest()
    dev.net.up = false
    await dev.notesDependencies.update({
      groupId,
      id: note.id,
      title: "Title",
      body: "queued elsewhere",
      tagIds: [],
      version: 1,
    })
    reads[0].resolve(latest)
    await reload
    expect(store.editing.value).toMatchObject({ body: "theirs", version: 2 })
  })

  for (
    const [page, opened] of [
      ["the note opened again", [[groupId, null], [groupId, note.id]]],
      ["the note opened twice", [[groupId, note.id]]],
      ["another group's list", [["g-2", null]]],
    ] as [string, [string, string | null][]][]
  ) {
    it(`keeps ${page} when the search for a missing note ends late`, async () => {
      const located = Promise.withResolvers<{ groupId: string }>()
      const asked = Promise.withResolvers<void>()
      const { store, reads } = await inConflict(() => {
        asked.resolve()
        return located.promise
      })
      const reload = store.reloadLatest()
      reads[0].reject(new RealtimeRequestError("not_found", "Gone", { code: "NOTE_NOT_FOUND" }))
      await asked.promise
      for (const [group, id] of opened) await store.open(group, id)

      located.resolve({ groupId: "g-3" })
      await reload
      expect(store.missing.value).toBe(false)
      expect(store.elsewhere.value).toBeNull()
      expect(store.editing.value?.id ?? null).toBe(opened.at(-1)![1])
    })
  }

  it("keeps what was typed while the server said the note is gone", async () => {
    const { store, type, reads } = await inConflict()

    const reload = store.reloadLatest()
    type("mine, and more")
    reads[0].reject(new RealtimeRequestError("not_found", "Gone", { code: "NOTE_NOT_FOUND" }))
    await reload
    expect(store.editing.value?.body).toBe("mine, and more")
    expect(store.missing.value).toBe(false)
    expect(store.editErrors.value.form).toBe(NOTE_MESSAGES.gone)
  })
})

describe("opening a note that is not in the list (spy4x/seed#3023)", () => {
  it("shows the device's copy when the server cannot be reached", async () => {
    const { dev, store, reads } = await slowReads([])
    await dev.layer.cache.put(note)

    const opened = store.open(groupId, note.id)
    reads[0].reject(new TypeError("Failed to fetch"))
    await opened
    expect(store.editing.value?.title).toBe(note.title)
  })

  it("shows the note opened again when its earlier read found none", async () => {
    const { store, reads } = await slowReads([])
    const first = store.open(groupId, note.id)
    await store.open(groupId, null)
    const again = store.open(groupId, note.id)
    reads[0].reject(new RealtimeRequestError("not_found", "Gone", { code: "NOTE_NOT_FOUND" }))
    await first
    expect(store.missing.value).toBe(false)

    reads[1].resolve({ note })
    await again
    expect(store.missing.value).toBe(false)
    expect(store.editing.value?.id).toBe(note.id)
  })

  it("shows the note a second read finds after the first found none", async () => {
    const located = Promise.withResolvers<{ groupId: string }>()
    const asked = Promise.withResolvers<void>()
    const { store, reads } = await slowReads([], () => {
      asked.resolve()
      return located.promise
    })
    const first = store.open(groupId, note.id)
    reads[0].reject(new RealtimeRequestError("not_found", "Gone", { code: "NOTE_NOT_FOUND" }))
    await asked.promise
    const again = store.open(groupId, note.id)
    located.resolve({ groupId: "g-2" })
    await first

    reads[1].resolve({ note })
    await again
    expect(store.missing.value).toBe(false)
    expect(store.elsewhere.value).toBeNull()
    expect(store.editing.value?.id).toBe(note.id)
  })

  it("leaves no other note to type into while the read runs", async () => {
    const { store, reads } = await slowReads()
    await store.open(groupId, note.id)

    const opened = store.open(groupId, "late")
    expect(store.editing.value).toBeNull()
    reads[0].resolve({ note: { ...note, id: "late" } })
    await opened
    expect(store.editing.value?.id).toBe("late")
  })
})

describe("a create that finishes after its form was left (spy4x/seed#3023)", () => {
  /** Starts a create, then discards its form as "Leave" does. */
  async function leftBehind() {
    const dev = device({ notes: [note] })
    const created = Promise.withResolvers<{ note: NoteItem }>()
    const page = await notesPage(dev, {
      ...dev.notesDependencies,
      create: () => created.promise,
    })
    page.store.draft.value = { title: "First", body: "", tagIds: [] }
    const creating = page.store.create()
    page.store.discardDraft()
    return { ...page, created, creating }
  }

  it("keeps the edit of another note", async () => {
    const { store, type, created, creating } = await leftBehind()
    await store.open(groupId, note.id)
    type("second")

    created.resolve({ note: { ...note, id: "first", title: "First" } })
    await creating
    expect(store.editing.value).toMatchObject({ id: note.id, body: "second" })
    expect(store.notes.value.map((n) => n.id)).toEqual(["first", note.id])
  })

  for (const outcome of ["made", "refused"]) {
    it(`keeps a second new note when the first is ${outcome}`, async () => {
      const { store, created, creating } = await leftBehind()
      const second = { title: "Second", body: "text", tagIds: [] }
      store.draft.value = second
      const id = store.draftId.value

      if (outcome === "made") created.resolve({ note: { ...note, id: "first" } })
      else created.reject(new RealtimeRequestError("internal", "Failed"))
      await creating
      expect([store.draft.value, store.draftId.value]).toEqual([second, id])
      expect(store.createErrors.value.form).toBeNull()
      expect(store.creating.value).toBe(false)
    })
  }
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
