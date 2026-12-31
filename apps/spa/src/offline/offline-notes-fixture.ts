import { createCollections } from "@spy4x/realtime/collections"
import type { CallPort } from "@spy4x/realtime/calls"
import { createMemoryOutboxStore } from "@spy4x/realtime/outbox"
import { signal } from "@preact/signals"
import type { NoteItem, NotePage, NotesDependencies } from "../state/notes.ts"
import { deviceCopy } from "./device-copy.ts"
import {
  type ChangesServer,
  createChangesServer,
  createMemoryChangesCopy,
} from "./memory-changes.ts"
import type { NoteEntry, NotePayload } from "./notes-cache.ts"
import { notesCollection } from "./notes-collection.ts"
import { createMemoryTagsCache } from "./tags-cache.ts"
import { tagsCollection } from "./tags-collection.ts"

export const groupId = "g-1"

export function note(id: string, version = 1, title = id): NoteItem {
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
export interface Network {
  state: { up: boolean; reads: number; error?: Error }
  server: ChangesServer
}

/**
 * The notes of user 1 on a device in memory, with a server that takes every write. Its pull reads
 * `net`; without one, no read reaches the server.
 */
export function layerWith(online: { socket: boolean }, net?: Network) {
  const changes = createMemoryChangesCopy()
  const copy = deviceCopy({
    copy: changes,
    fetch: (group, after) => {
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
    store: createMemoryOutboxStore(),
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
export function network(pages: NoteItem[][]) {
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
