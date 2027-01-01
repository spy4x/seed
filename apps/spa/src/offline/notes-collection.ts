import { ConnectionLostError, RealtimeRequestError } from "@spy4x/realtime"
import { readPlanRefusal } from "@domain/billing"
import {
  classifyByCode,
  type Collection,
  type CollectionDefinition,
} from "@spy4x/realtime/collections"
import type { OutboxStore } from "@spy4x/realtime/outbox"
import type { NoteItem, NotePage, NotesDependencies } from "../state/notes.ts"
import { sameContent } from "../state/note-edit.ts"
import { TAGS_COLLECTION } from "./tags-collection.ts"
import { databasePrefix, type NoteEntry, type NotePayload, type NotesCache } from "./notes-cache.ts"
import { aggregateCollection, aggregateOps } from "./aggregate-collection.ts"
import { type DeviceCopy, keepCopyOnFailure, pullOrKeep } from "./device-copy.ts"
import { whileBusy } from "../state/while-busy.ts"

/**
 * The notes adapter: everything that is the notes' own about being offline-writable (ADR 003,
 * level 3). The queue, its order, the conflicts and the overlay are the library's
 * (`@spy4x/realtime/collections`) and the wiring every kind shares is `aggregate-collection.ts`;
 * this file names the commands, the error codes, the wording and the row a queued note shows as,
 * and puts the queue in front of the notes store's dependencies.
 */

/** The notes as a collection: a note is the entity and the row, its text the payload. */
export type NotesCollection = Collection<NotePayload, NoteItem, NoteItem>

/** What {@link notesCollection} is built from. */
export interface NotesCollectionOptions {
  /** The queue's owner: the database is named for them, and a queued note is shown as theirs. */
  userId: number
  /** The device's copy of the notes, kept in step with the server's answers. */
  cache: NotesCache
  /** A queue to use instead of IndexedDB: the tests, which have none. */
  store?: OutboxStore<NotePayload, NoteItem>
}

/**
 * Reads a failed note call: unreachable (try later) or the server's refusal and its code. A write
 * answered `unauthorized` stays queued: the library's default.
 */
export const classifyNoteError = classifyByCode({
  version: "VERSION_CONFLICT",
  notFound: "NOTE_NOT_FOUND",
  alreadyExists: "ID_ALREADY_EXISTS",
})

/**
 * The notes of one user as an offline-writable collection. The queue lives in
 * `offline:user:<id>:outbox`, the database it has always had, in the library's own entry shape, so
 * a write queued by an earlier version of this app is read and sent unchanged.
 */
export function notesCollection(
  { userId, cache, store }: NotesCollectionOptions,
): CollectionDefinition<NotePayload, NoteItem, NoteItem> {
  return aggregateCollection<NotePayload, NoteItem>({
    userId,
    cache,
    store,
    name: "notes",
    database: `${databasePrefix(userId)}:outbox`,
    command: "note",
    // A note queued before tags existed has no `tagIds`: a create sends none as empty, an update
    // sends none at all, which leaves the note's tags alone.
    fields: ({ title, body, tagIds }, kind) => ({
      title,
      body,
      ...(kind === "create" ? { tagIds: tagIds ?? [] } : tagIds === undefined ? {} : { tagIds }),
    }),
    matchesUpdate({ groupId, title, body, tagIds }, server) {
      // Legacy updates leave tags unchanged, so they cannot confirm the full server state.
      if (
        groupId !== server.groupId || title !== server.title || body !== server.body ||
        !tagIds || tagIds.length !== server.tagIds.length
      ) return false
      const tags = tagIds.toSorted()
      return server.tagIds.toSorted().every((id, i) => id === tags[i])
    },
    classify(error) {
      const failure = classifyNoteError(error)
      if (failure.kind === `rejected` && error instanceof RealtimeRequestError) {
        const plan = readPlanRefusal(error.details)
        if (plan?.code === `PLAN_LIMIT_REACHED` && plan.entitlement === `maxNotes`) {
          return { kind: `rejected`, message: `NoteSync.limit` }
        }
      }
      return failure
    },
    // Keys of the `app` catalog, kept with the queued write. `OfflineStatus` shows the one a
    // conflict holds through `messageText`, in the person's language at that time; an entry queued
    // before the catalog existed holds English, which it shows as it is.
    messages: { version: `NoteSync.version`, gone: `NoteSync.gone` },
    queuedItem: (entry, base) => ({
      ...base,
      title: entry.payload.title,
      body: entry.payload.body,
      tagIds: entry.payload.tagIds ?? [],
    }),
    applyEdit: (note, entry) => ({
      ...note,
      title: entry.payload.title,
      body: entry.payload.body,
      tagIds: entry.payload.tagIds ?? note.tagIds,
    }),
    // A note names its tags (ADR 003, section 5): it waits for a tag still in the queue, and loses
    // the reference when that tag will never exist. A delete names none.
    dependencies: {
      parents: [TAGS_COLLECTION],
      on: (entry) =>
        entry.kind === "delete" ? [] : (entry.payload.tagIds ?? []).map((entityId) => ({
          collection: TAGS_COLLECTION,
          entityId,
        })),
      without: (payload, parent) =>
        payload.tagIds === undefined
          ? payload
          : { ...payload, tagIds: payload.tagIds.filter((id) => id !== parent.entityId) },
    },
  })
}

/** What the notes dependencies need of the running layer. */
export interface NotesLayer {
  window?: number
  /** The pull that brings a group's copy up to date, and the drop for a group refused. */
  copy: Pick<DeviceCopy, "pull" | "drop" | "cursor">
  /** The device's copy of the notes. */
  cache: NotesCache
  /** The queue of note writes and its overlay. */
  notes: NotesCollection
}

/**
 * Puts the device's copy and the queue behind the notes store's dependencies:
 * - a read pulls what changed in the group since the device's copy (`device-copy.ts`) and answers
 *   from the copy with the queued writes applied; with the server unreachable (no connection, or a
 *   proxy's answer) it answers from the copy as it is, and a group the server refuses loses its
 *   copy;
 * - a write is queued and sent at once when the server is reachable, and stays queued when it is
 *   not.
 *
 * Without a running layer every call goes to `online` untouched.
 */
export function offlineNotes(
  online: NotesDependencies,
  current: () => NotesLayer | null,
): NotesDependencies {
  const ops = aggregateOps<
    NotesLayer,
    NotePayload,
    NoteItem,
    Parameters<NotesDependencies["create"]>[0]
  >({
    parts: (layer) => ({ cache: layer.cache, collection: layer.notes }),
    label: "note",
    payload: ({ groupId, title, body, tagIds }) => ({ groupId, title, body, tagIds }),
    tombstone: (groupId, known) => ({
      groupId,
      title: known?.title ?? "",
      body: known?.body ?? "",
    }),
  })

  return {
    ...online,
    async fetchPage(
      groupId,
      cursor,
      deleted,
      allowCached = true,
      refreshId = {},
    ): Promise<NotePage> {
      const layer = current()
      // The deleted notes are read from the server only: the device keeps no copy of them.
      if (!layer || deleted) {
        return await whileBusy(() => online.fetchPage(groupId, cursor, deleted))
      }
      const windowed = cursor !== null || (layer.window ?? 0) > 0
      // The socket may outlive the browser's offline event. Don't wait for it to fail.
      const offline = windowed && globalThis.navigator?.onLine === false
      if (offline && !allowCached) {
        throw new ConnectionLostError("the browser is offline")
      }
      const { pulled, lists } = offline
        ? { pulled: false, lists: undefined }
        : cursor === null
        ? await pullOrKeep(layer, groupId, allowCached, refreshId)
        : { pulled: true, lists: undefined }
      // An incremental deletion can shrink the window without bringing in older notes.
      const saved = lists?.notes ??
        (cursor === null || offline ? await layer.cache.read(groupId) : [])
      if (windowed && pulled) {
        let page: NotePage
        try {
          page = await whileBusy(() => online.fetchPage(groupId, cursor))
          if (globalThis.navigator?.onLine === false) {
            throw new ConnectionLostError("the browser is offline")
          }
        } catch (error) {
          await keepCopyOnFailure(layer, groupId, error, allowCached)
          return {
            notes: await ops.list(layer, groupId, lists?.notes),
            nextCursor: null,
            windowState: "saved",
          }
        }
        const rows = new Map(saved.map((note) => [note.id, note]))
        for (const note of page.notes) rows.set(note.id, note)
        const notes = await layer.notes.overlay([...rows.values()], groupId)
        return { notes, nextCursor: page.nextCursor, windowState: "online" }
      }
      const notes = await layer.notes.overlay(saved, groupId)
      const offlineUnavailable = !pulled && saved.length === 0 &&
        await layer.copy.cursor(groupId) === undefined
      return {
        notes,
        nextCursor: null,
        offlineUnavailable,
        windowState: windowed && !offlineUnavailable ? "saved" : undefined,
      }
    },
    async get(groupId, id, allowCached = true) {
      const layer = current()
      if (!layer) return await online.get(groupId, id)
      try {
        const { note } = await online.get(groupId, id)
        await layer.cache.put(note)
        if (!allowCached) return { note }
        const [mine] = (await layer.notes.overlay([note], groupId)).filter((n) => n.id === id)
        return { note: mine ?? note }
      } catch (error) {
        // The server's "not found" is final, except for a note created here and not yet sent.
        const local = await ops.find(layer, groupId, id)
        const answered = error instanceof RealtimeRequestError
        if (local && (answered ? local.version === 0 : allowCached)) {
          return { note: local }
        }
        throw error
      }
    },
    async create(input) {
      const layer = current()
      return layer ? { note: await ops.create(layer, input) } : await online.create(input)
    },
    async update(input, base) {
      const layer = current()
      if (!layer) return await online.update(input, base)
      // Compare under the queue lock. A replacement can keep the previous write's key.
      const note = await ops.update(layer, input, (entry) => {
        if (!entry || entry.kind === "delete") return true
        const { payload } = entry
        const tagIds = payload.tagIds ?? (entry.kind === "create" ? [] : base.tagIds)
        if (payload.groupId === input.groupId && sameContent({ ...payload, tagIds }, base)) {
          return true
        }
        throw new RealtimeRequestError("conflict", "Changed", { code: "QUEUED_NOTE_CONFLICT" })
      })
      return { note }
    },
    async delete(input) {
      const layer = current()
      if (!layer) return await online.delete(input)
      const dropped = await ops.delete(layer, input)
      if (!dropped || dropped.groupId !== input.groupId) return {}
      const { title, body, tagIds = [] } = dropped
      return { unsent: { title, body, tagIds } }
    },
    async restore(input) {
      const layer = current()
      // An Undo of a delete that has not left the device takes the queued delete back: no
      // network is needed, and nothing reaches the server.
      if (layer && await layer.notes.outbox.withdraw(input.id)) {
        const note = await ops.find(layer, input.groupId, input.id)
        if (note) return { note }
      }
      // Otherwise it needs the server, like a move: it is never queued, so a person offline is
      // told so.
      const result = await online.restore(input)
      if (layer) await layer.cache.put(result.note)
      return result
    },
    async move(input) {
      const result = await online.move(input)
      // The moved notes now belong to the other group on this device too. Writes still queued for
      // them were made in the old group, and the server refuses those as a conflict.
      const layer = current()
      if (layer) { for (const note of result.notes) await layer.cache.put(note) }
      return result
    },
    readLocal: (groupId) => ops.readLocal(current(), groupId),
    readSent: (groupId, id) => ops.readSent(current(), groupId, id),
  }
}

export type { NoteEntry }
