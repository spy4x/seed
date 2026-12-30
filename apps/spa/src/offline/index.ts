import { computed, type ReadonlySignal, type Signal, signal } from "@preact/signals"
import { queuedWrites } from "./unsent.ts"
import { createDataCache } from "@spy4x/platform/browser/data-cache"
import { requestPersistentStorage } from "@spy4x/platform/browser/persistent-storage"
import type { CallPort } from "@spy4x/realtime/calls"
import { type Collections, createCollections } from "@spy4x/realtime/collections"
import {
  createPromiseLock,
  createWebLock,
  type OutboxChannel,
  type OutboxLock,
  type OutboxStore,
} from "@spy4x/realtime/outbox"
import { createReadCache, type ReadCache } from "@spy4x/realtime/read-cache"
import { createSyncRunner, type SyncRunner } from "@spy4x/realtime/sync-runner"
import type { NoteItem } from "../state/notes.ts"
import type { ChangesCopy } from "@spy4x/realtime/changes"
import { type ChangesRows, type DeviceCopy, deviceCopy, openChangesCopy } from "./device-copy.ts"
import {
  createMemoryNotesCache,
  databasePrefix,
  type NoteEntry,
  type NotePayload,
  type NotesCache,
} from "./notes-cache.ts"
import { type NotesCollection, notesCollection } from "./notes-collection.ts"
import {
  createMemoryTagsCache,
  type TagEntry,
  type TagPayload,
  type TagsCache,
} from "./tags-cache.ts"
import { type TagsCollection, tagsCollection } from "./tags-collection.ts"
import { whileBusy } from "../state/while-busy.ts"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import type { TagItem } from "../state/tags.ts"
import type { Message } from "@ui/shell/message.ts"

/** One notice the offline layer added, with a stable id so dismissing one leaves the others' DOM nodes untouched. */
export interface OfflineNotice {
  id: string
  message: Message
}

/**
 * The local-data module's entry point (ADR 003). Only `apps/spa/src/modules.ts` imports this
 * folder; the rest of the SPA takes the layer from there. `docs/offline.md` lists what to remove to
 * build without it.
 *
 * One signed-in user has these things on the device, each its own IndexedDB database:
 * - the read copies (`reads:<id>`): the last answer of every offline-readable list;
 * - the notes and tags of every group read, with the change sequence each group's copy is complete
 *   through (`offline:user:<id>:changes`), which the changes pull keeps in step (`device-copy.ts`);
 * - the queue of note writes (`offline:user:<id>:outbox`) and of tag writes
 *   (`offline:user:<id>:tags-outbox`).
 *
 * Stopping the layer for a sign-out deletes the read copies and the notes and tags. The sign-out
 * then deletes every database of the app, the queues included (`wipeDevice` in `modules.ts`).
 */

/** How the layer reaches the server: the calls port, and whether it may send now. */
export interface OfflineTransport {
  /** The calls port of the signed-in user (ADR 003); the queue is sent through it. */
  calls: CallPort
  /** Whether the port is reachable as the queue's user. The queue is sent only while it is. */
  canSend(): boolean
}

/** Where the layer keeps its data. The browser's is IndexedDB; a test passes memory. */
export interface OfflineStorage {
  /** The read copies of one user. */
  openReads(userId: number): ReadCache
  /** The device's copy of one user's notes and tags, which the changes pull keeps. */
  openCopy(userId: number): ChangesCopy<ChangesRows>
  /** The tags queue of one user, when it is not the IndexedDB one the collection opens itself. */
  openTagsQueue?(userId: number): OutboxStore<TagPayload, TagItem>
  /** The notes queue of one user, when it is not the IndexedDB one the collection opens itself. */
  openQueue?(userId: number): OutboxStore<NotePayload, NoteItem>
  /**
   * The channel that tells the user's other tabs about every change to one queue (`collection` is
   * `notes` or `tags`), so a conflict settled in one tab leaves the others. Without it, a tab hears
   * only its own writes. The layer closes it when it stops.
   */
  openChannel?(userId: number, collection: string): TabChannel
}

/** A channel to the other tabs of the browser, as a `BroadcastChannel` is one. */
export interface TabChannel extends OutboxChannel {
  /** Stops it: nothing more reaches this tab, and a post afterwards may throw. */
  close(): void
}

/** The device copy and the queue of one signed-in user. */
export interface OfflineLayer {
  /** The full pull's limit on live notes. Zero keeps every note. */
  window: number
  userId: number
  /** The read copies: what an offline-readable list answers from when the server is unreachable. */
  reads: ReadCache
  /** The device's copy of the notes and tags, and the pull that keeps it in step. */
  copy: DeviceCopy
  /** Drops missing groups under the same lock as pulls, while this list still applies. */
  pruneCopies(listed: ReadonlySet<string>, current: () => boolean): Promise<void>
  /** The device's copy of the notes. */
  cache: NotesCache
  /** The device's copy of the tags. */
  tagsCache: TagsCache
  /** Every offline-writable collection behind one ordered flush: tags first, then notes. */
  collections: Collections
  /** Every registered queue, including writes held by a parent. */
  queued: ReadonlySignal<ReturnType<typeof queuedWrites>>
  /** A failed startup read leaves partial entries until a successful reload. */
  queueRead: ReadonlySignal<boolean>
  /** The notes queue and its overlay. */
  notes: NotesCollection
  /** The tags queue and its overlay. */
  tags: TagsCollection
  /** The queued note writes, for the screen: refreshed after every change to the queue. */
  entries: Signal<readonly NoteEntry[]>
  /** The queued tag writes, for the screen. */
  tagEntries: Signal<readonly TagEntry[]>
  /**
   * What the layer did without asking: a tag that will never exist was taken off queued notes.
   * Each has a stable id and a key of the `app` catalog with its values; the screen shows it in
   * the person's language until they dismiss it.
   */
  notices: Signal<readonly OfflineNotice[]>
  /** Sends the queue on start, reconnect, visibility and focus, retrying with backoff. */
  runner: SyncRunner
  /**
   * Resolves after the initial read attempt. Check `queueRead` before treating it as complete.
   */
  loaded: Promise<void>
  /** The channels to the other tabs the layer opened, one per queue; closed when it stops. */
  channels: readonly TabChannel[]
}

/** The name of a user's read-copy database. */
export function readsDatabase(userId: number): string {
  return `reads:${userId}`
}

/** The read-copy key the groups list is kept under (`apps/spa/src/state/read-keys.ts`). */
const GROUPS_KEY = "groups"

/**
 * Moves the groups an earlier version kept in their own database (`offline:user:<id>:groups`) into
 * the read copies, then deletes that database. It runs once per device: afterwards the database is
 * gone. A copy the read cache already holds is newer and is kept.
 */
async function retireGroupsDatabase(userId: number, reads: ReadCache): Promise<void> {
  const name = `${databasePrefix(userId)}:groups`
  try {
    // Opening a database creates it, so look first where the browser can list them.
    const existing = await indexedDB.databases?.()
    if (existing && !existing.some((database) => database.name === name)) return
    const old = createDataCache<{ id: string }>({ name, getId: (group) => group.id })
    const groups = await old.read("groups")
    if (groups.length > 0 && await reads.get(GROUPS_KEY) === undefined) {
      await reads.set(GROUPS_KEY, groups)
    }
    indexedDB.deleteDatabase(name)
  } catch (_error) {
    // Blocked storage: there is nothing to move, and the next start tries again.
  }
}

/** A read cache whose every step waits for `ready`, so nothing is read before a move finished. */
function after(ready: Promise<void>, cache: ReadCache): ReadCache {
  return {
    get: async (key) => (await ready, await cache.get(key)),
    set: async (key, value) => (await ready, await cache.set(key, value)),
    delete: async (key) => (await ready, await cache.delete(key)),
    clear: async () => (await ready, await cache.clear()),
  }
}

/**
 * Deletes the notes and tags databases an earlier version kept (`offline:user:<id>:notes`,
 * `offline:user:<id>:tags`): the changes copy replaced them, and its first pull of each group reads
 * it in full. Nothing in them is moved, since they hold no cursor to pull from.
 */
function retireCopyDatabases(userId: number): void {
  try {
    for (const part of ["notes", "tags"]) {
      indexedDB.deleteDatabase(`${databasePrefix(userId)}:${part}`)
    }
  } catch (_error) {
    // Blocked storage holds nothing to delete.
  }
}

/**
 * Opens a `BroadcastChannel` per user and queue, or `undefined` where the browser has none: each
 * tab then hears only its own writes.
 */
export function browserChannels(
  browser: { BroadcastChannel?: typeof BroadcastChannel } = globalThis,
): OfflineStorage[`openChannel`] {
  const Channel = browser.BroadcastChannel
  if (Channel === undefined) return undefined
  return (userId, collection) => new Channel(`offline-outbox:${userId}:${collection}`)
}

/**
 * The channel the outbox posts to, dropping a post that fails only because the layer already
 * closed `channel`: a write still in flight at sign-out posts after `stopOffline`, and a closed
 * `BroadcastChannel` throws `InvalidStateError` there (spy4x/ts-libs#1098).
 */
function closedPostsDropped(channel: OutboxChannel): OutboxChannel {
  return {
    postMessage(message) {
      try {
        channel.postMessage(message)
      } catch (error) {
        if (!(error instanceof DOMException && error.name === `InvalidStateError`)) throw error
      }
    },
    addEventListener: (type, listener) => channel.addEventListener(type, listener),
  }
}

/**
 * Register writable collections here, parents first (ADR 003, section 5). Without a layer the
 * definitions use memory caches, so reading their database names never opens IndexedDB.
 */
function writableCollections(
  userId: number,
  storage: Pick<OfflineStorage, `openQueue` | `openTagsQueue`> = {},
  copy?: Pick<DeviceCopy, `notes` | `tags`>,
) {
  return {
    tags: tagsCollection({
      userId,
      cache: copy?.tags ?? createMemoryTagsCache(),
      store: storage.openTagsQueue?.(userId),
    }),
    notes: notesCollection({
      userId,
      cache: copy?.notes ?? createMemoryNotesCache(),
      store: storage.openQueue?.(userId),
    }),
  }
}

/** The browser's storage: IndexedDB databases named for the user. */
export const browserStorage: OfflineStorage & { writableCollections: typeof writableCollections } =
  {
    writableCollections,
    openReads(userId) {
      const reads = createReadCache({ name: readsDatabase(userId) })
      return after(retireGroupsDatabase(userId, reads), reads)
    },
    openCopy(userId) {
      retireCopyDatabases(userId)
      return openChangesCopy(userId)
    },
    openChannel: browserChannels(),
  }

let layer: OfflineLayer | null = null
const tabLocks = new Map<number, { lock: OutboxLock; pending: number }>()

/** One lock per user across all tabs of the browser; one tab's chain where locks are missing. */
export function withBrowserLock(userId: number): OutboxLock {
  if (typeof navigator !== `undefined` && navigator.locks) {
    return createWebLock(navigator.locks, `offline-outbox:${userId}`)
  }
  // Startup and sign-out can each open a sender. Share the chain until its last step settles.
  return async (work) => {
    const chain = tabLocks.get(userId) ?? { lock: createPromiseLock(), pending: 0 }
    tabLocks.set(userId, chain)
    chain.pending++
    try {
      return await chain.lock(work)
    } finally {
      if (--chain.pending === 0) tabLocks.delete(userId)
    }
  }
}

/**
 * One changes pull at a time per user across all tabs, which share the copy; one tab's chain where
 * locks are missing.
 */
export function changesLock(userId: number): OutboxLock {
  return typeof navigator !== "undefined" && navigator.locks
    ? createWebLock(navigator.locks, `offline-changes:${userId}`)
    : createPromiseLock()
}

let deviceVersion = 0

/**
 * A number that changes whenever the notes on this device, or the notes queue, may have changed: a
 * write to the copy that has settled (done or failed), another tab's such write, a queue change
 * (also another tab's), and a layer starting or stopping. The palette's device search keeps its
 * index while it stays the same.
 */
export function notesOnDeviceVersion(): number {
  return deviceVersion
}

/** `write` that runs `settled` when it settles, so a later read sees it. */
function bumping<A extends unknown[], T>(write: (...args: A) => Promise<T>, settled: () => void) {
  return async (...args: A): Promise<T> => {
    try {
      return await write(...args)
    } finally {
      settled()
    }
  }
}

/** The running layer as a signal, so a screen that shows the queue redraws when it starts. */
export const activeLayer = signal<OfflineLayer | null>(null)

/** The running layer, or `null` before sign-in: the stores then talk to the server alone. */
export function currentLayer(): OfflineLayer | null {
  return layer
}

/**
 * Opens the user's device copy and queue. Calling it again for the same user does nothing. Called
 * for another user while one runs, it stops that layer and deletes its copies, as signing out does:
 * the device must not keep one person's data for the next. The queue is deleted with every other
 * database by `wipeDevice` in `modules.ts`, which a change of user runs. A device that refuses the
 * deletion is left to the debt `modules.ts` keeps for the person it remembered.
 *
 * `window` above 0 keeps the newest `window` notes of a group instead of all of them: a full read
 * asks for it (`readGroupChanges`), a pull after the cursor never does.
 */
export function startOffline(
  userId: number,
  transport: OfflineTransport,
  storage: OfflineStorage = browserStorage,
  window = 0,
): OfflineLayer {
  if (layer?.userId === userId) return layer
  if (layer) void stopOffline({ forget: true }).catch(() => {})
  const lock = changesLock(userId)
  const device = deviceCopy({
    copy: storage.openCopy(userId),
    fetch: (groupId, after, { full, ...continuation }) =>
      whileBusy(() =>
        transport.calls.query(
          "group.changes",
          { groupId, after, ...continuation, ...(full && window > 0 ? { window } : {}) },
        )
      ),
    lock,
  })
  deviceVersion++
  const channels: TabChannel[] = []
  // The other tabs share this copy but not the counter, so a settled write tells them.
  const copyChannel = storage.openChannel?.(userId, `notes-copy`)
  if (copyChannel) channels.push(copyChannel)
  const tabs = copyChannel && closedPostsDropped(copyChannel)
  tabs?.addEventListener(`message`, () => {
    device.invalidate()
    deviceVersion++
  })
  const settled = () => {
    deviceVersion++
    tabs?.postMessage(`changed`)
  }
  // Every write bumps the version once it settles, so a search that reads after it sees the write.
  const copy: DeviceCopy = {
    ...device,
    pull: bumping(device.pull, settled),
    drop: bumping(device.drop, settled),
    clear: bumping(device.clear, settled),
    notes: {
      ...device.notes,
      put: bumping(device.notes.put, settled),
      remove: bumping(device.notes.remove, settled),
      clear: bumping(device.notes.clear, settled),
    },
    tags: {
      ...device.tags,
      put: bumping(device.tags.put, settled),
      remove: bumping(device.tags.remove, settled),
      clear: bumping(device.tags.clear, settled),
    },
  }
  const cache = copy.notes
  const tagsCache = copy.tags
  const notices = signal<readonly OfflineNotice[]>([])
  const definitions = browserStorage.writableCollections(userId, storage, copy)
  const openChannel = storage.openChannel
  const collections = createCollections({
    collections: Object.values(definitions),
    calls: transport.calls,
    canSend: () => transport.canSend(),
    lock: withBrowserLock(userId),
    ...(openChannel && {
      channel(collection: string) {
        const opened = openChannel(userId, collection)
        channels.push(opened)
        return closedPostsDropped(opened)
      },
    }),
    onReferenceRemoved({ children }) {
      const count = children.length
      notices.value = [
        ...notices.value,
        { id: uuidV7(), message: { key: `OfflineStatus.tagTakenOff`, values: { count } } },
      ]
    },
  })
  const tags = collections.get(definitions.tags)
  const notes = collections.get(definitions.notes)
  const entries = signal<readonly NoteEntry[]>([])
  const tagEntries = signal<readonly TagEntry[]>([])
  notes.outbox.subscribe((all) => {
    deviceVersion++
    entries.value = all
  })
  tags.outbox.subscribe((all) => tagEntries.value = all)
  const revision = signal(0)
  collections.subscribe(() => revision.value = revision.peek() + 1)
  const queued = computed(() => {
    revision.value
    return queuedWrites(collections, Object.values(definitions))
  })
  const queueRead = signal(false)
  const runner = createSyncRunner({
    async flush() {
      if (!queueRead.value) {
        await collections.reload()
        queueRead.value = true
      }
      return await collections.syncFlush()
    },
  })
  // Read first so the runner sends what an earlier visit left. It retries a failed read. A
  // layer that was stopped meanwhile (the person signed out) does not start its runner: nothing
  // would stop it again.
  const loaded = collections.reload().then(() => {
    queueRead.value = true
  }, () => {}).then(() => {
    if (layer === started) runner.start()
  })
  const started: OfflineLayer = {
    window,
    userId,
    reads: storage.openReads(userId),
    copy,
    pruneCopies: (listed, current) =>
      lock(async () => {
        for (const id of await copy.groupIds()) {
          if (layer !== started || !current()) return
          if (!listed.has(id)) await copy.drop(id)
        }
      }),
    cache,
    tagsCache,
    collections,
    queued,
    queueRead,
    tags,
    notes,
    entries,
    tagEntries,
    notices,
    runner,
    loaded,
    channels,
  }
  layer = started
  activeLayer.value = started
  // Ask the browser not to evict the device copy and the queue; Safari clears idle sites.
  void requestPersistentStorage().catch(() => {})
  return started
}

/**
 * Stops the layer. `forget` also deletes the read copies and the notes, as signing out must. The
 * queue stays here: a start with the module off still sends it once, and a sign-out deletes it with
 * every other database (`wipeDevice` in `modules.ts`). It rejects when the device could not delete
 * the copies: the caller keeps the deletion owed (`modules.ts`).
 */
export async function stopOffline({ forget = false } = {}): Promise<void> {
  const closing = layer
  layer = null
  activeLayer.value = null
  deviceVersion++
  if (!closing) return
  closing.runner.stop()
  // A stopped layer must not reload its queue on another tab's message.
  for (const channel of closing.channels) channel.close()
  closing.entries.value = []
  closing.tagEntries.value = []
  closing.notices.value = []
  if (forget) await forgetCopies(closing.reads, closing.copy)
}

/** Deletes every copy. Each is tried even when another fails; the first failure rejects. */
async function forgetCopies(
  reads: ReadCache,
  copy: { clear(): Promise<void> },
): Promise<void> {
  const results = await Promise.allSettled([reads.clear(), copy.clear()])
  for (const result of results) if (result.status === "rejected") throw result.reason
}

/**
 * Deletes what the device kept of the server's answers for `userId`, stopping their layer first
 * when it runs. The queue stays; a sign-out deletes it (`wipeDevice` in `modules.ts`). It rejects
 * when the device could not delete.
 */
export async function forgetDeviceCopy(
  userId: number,
  storage: OfflineStorage = browserStorage,
): Promise<void> {
  if (layer?.userId === userId) return await stopOffline({ forget: true })
  await forgetCopies(storage.openReads(userId), storage.openCopy(userId))
}

/** Sends the queued writes. Never rejects: what could not be sent stays queued. */
export async function flushOutbox(): Promise<void> {
  try {
    await layer?.collections.flush()
  } catch (_error) {
    // The queue keeps the writes; the next reconnect or push tries again.
  }
}
