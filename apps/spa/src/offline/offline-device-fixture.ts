import { RealtimeRequestError } from "@spy4x/realtime"
import type { CallPort } from "@spy4x/realtime/calls"
import { createCollections } from "@spy4x/realtime/collections"
import { createMemoryOutboxStore } from "@spy4x/realtime/outbox"
import { createNotesStore, type NoteItem } from "../state/notes.ts"
import type { NotesDependencies } from "../state/notes.ts"
import { createTagsStore, type TagItem } from "../state/tags.ts"
import type { TagsDependencies } from "../state/tags.ts"
import { deviceCopy } from "./device-copy.ts"
import { createChangesServer, createMemoryChangesCopy } from "./memory-changes.ts"
import type { NotePayload } from "./notes-cache.ts"
import { notesCollection, offlineNotes } from "./notes-collection.ts"
import type { TagPayload } from "./tags-cache.ts"
import { offlineTags, tagsCollection } from "./tags-collection.ts"

/** One device over a server in memory, and its note and tag pages, for the offline tests. */

export const groupId = "g-1"
export const color = "#4b5563"
export const stamps = {
  groupId,
  changeSequence: "1",
  createdByUserId: 1,
  updatedByUserId: 1,
  createdAt: "2026-10-02T00:00:00.000Z",
  updatedAt: "2026-10-02T00:00:00.000Z",
}
export const note: NoteItem = {
  ...stamps,
  id: "n",
  title: "Title",
  body: "",
  tagIds: [],
  version: 1,
}
export const tag: TagItem = { ...stamps, id: "t", name: "Name", color, version: 1 }

type Row = NoteItem | TagItem

/**
 * A server that keeps versioned rows and refuses writes as the API does, and one device of user 1
 * over it with the offline layer: `net.up` is whether the server is reachable.
 */
export function device(held: { notes?: NoteItem[]; tags?: TagItem[] } = {}) {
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
  function tab() {
    const collections = createCollections({
      collections: [tagDefinition, noteDefinition],
      calls,
      canSend: () => net.up,
      now: () => "2026-10-03T00:00:00.000Z",
    })
    return {
      copy,
      cache: copy.notes,
      notes: collections.get(noteDefinition),
      tagsCache: copy.tags,
      tags: collections.get(tagDefinition),
    }
  }
  const layer = tab()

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
    tab,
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
export async function notesPage(
  dev: ReturnType<typeof device>,
  dependencies = dev.notesDependencies,
) {
  const store = createNotesStore(dependencies)
  await store.open(groupId, null)
  const type = (body: string) => store.editing.value = { ...store.editing.value!, body }
  return { store, type }
}

/** A saved note edited offline, left and opened again, so the editor holds the queued edit. */
export async function editedOffline() {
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

/** The tag pages of a device: `type` writes a name into the open form. */
export async function tagsPage(dev: ReturnType<typeof device>) {
  const store = createTagsStore(dev.tagsDependencies)
  await store.open(groupId)
  const type = (name: string) => store.change({ ...store.form.value!, name })
  return { store, type }
}

/** A saved tag renamed offline, its form still open on it. */
export async function tagEditedOffline() {
  const dev = device({ tags: [tag] })
  const page = await tagsPage(dev)
  dev.net.up = false
  page.store.startEdit(tag.id)
  page.type("First")
  await page.store.save()
  return { dev, ...page, id: tag.id }
}
