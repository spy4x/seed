import { type CollectionsOptions, createCollections } from "@spy4x/realtime/collections"
import { createMemoryOutboxStore } from "@spy4x/realtime/outbox"
import { createIndexedDbOutboxStore } from "@spy4x/realtime/outbox-indexeddb"
import { LOST_EDITS_TOAST, toasts } from "../state/toasts.ts"
import {
  browserStorage,
  type OfflineStorage,
  type OfflineTransport,
  withBrowserLock,
} from "./index.ts"
import { queuedWrites } from "./unsent.ts"

/** The IndexedDB databases a device holds, by name, as far as the queue needs them. */
export interface QueueDatabases {
  /** The names of the databases on the device; `undefined` where the browser cannot list them. */
  list(): Promise<readonly string[] | undefined>
  /** Deletes one database. */
  delete(name: string): Promise<void>
}

/** The browser's IndexedDB, listed without opening anything: opening a database creates it. */
export const browserDatabases: QueueDatabases = {
  async list() {
    if (typeof indexedDB === "undefined") return undefined
    const all = await indexedDB.databases?.()
    return all?.map((database) => database.name ?? "")
  },
  delete(name) {
    return new Promise((resolve, reject) => {
      const deleting = indexedDB.deleteDatabase(name)
      deleting.onsuccess = () => resolve()
      deleting.onerror = () => reject(deleting.error)
    })
  },
}

/** What {@link sendQueueOnce} did. */
export interface SendOnceResult {
  /**
   * `true` once the device holds no queue for the user: there was none, or every write was sent or
   * dropped and the databases were deleted. `false` while a write could not reach the server; the
   * queue is kept for the next try.
   */
  done: boolean
  /** What each write the server refused was about, in queue order; they were dropped. */
  refused: string[]
}

/** Options of {@link sendQueueOnce}. */
export interface SendOnceOptions {
  userId: number
  transport: OfflineTransport
  /** Tests pass their queues here; the browser's are the IndexedDB ones. */
  storage?: Pick<OfflineStorage, "openQueue" | "openTagsQueue">
  databases?: QueueDatabases
}

/** Keep missing parents in memory for dependency resolution without creating databases. */
function findQueue(
  userId: number,
  storage: SendOnceOptions[`storage`],
  names: readonly string[],
) {
  const existing = new Set(names)
  const registered = browserStorage.writableCollections(userId)
  const definitions: CollectionsOptions[`collections`] = Object.values(registered)
  const found = definitions.filter(({ database }) => existing.has(database))
  if (found.includes(registered.notes) && storage?.openQueue) {
    registered.notes.store = storage.openQueue(userId)
  }
  if (found.includes(registered.tags) && storage?.openTagsQueue) {
    registered.tags.store = storage.openTagsQueue(userId)
  }
  return {
    found,
    definitions: definitions.map((definition) =>
      existing.has(definition.database)
        ? definition
        : { ...definition, store: createMemoryOutboxStore() }
    ),
  }
}

/** Read only existing queues, without the lock a stalled layer may still hold. */
export async function countQueueOnce(
  { userId, storage }: Pick<SendOnceOptions, `userId` | `storage`>,
  names: readonly string[],
): Promise<number> {
  const { found } = findQueue(userId, storage, names)
  const counts = await Promise.all(found.map(async ({ store, database }) => {
    const queue = store ?? createIndexedDbOutboxStore({ name: database })
    return (await queue.readOutbox()).length
  }))
  return counts.reduce((sum, count) => sum + count, 0)
}

/**
 * With the local-data module switched off (`SPA_OFFLINE=false`), sends the queue an earlier visit
 * left on the device, once, then deletes it: nothing is kept on a device the module is off for.
 *
 * Nothing is opened on a device without a queue. A write that cannot reach the server keeps the
 * whole queue for the next try (the next start, or the browser coming back online). A write the
 * server refuses cannot be resolved without the conflict screen, which is off with the module, so
 * it is dropped and named in the result for the app to say so.
 */
export async function sendQueueOnce(
  { userId, transport, storage = {}, databases = browserDatabases }: SendOnceOptions,
): Promise<SendOnceResult> {
  // Serialize discovery through deletion with startup and other tabs. The collections use their
  // own in-memory lock inside this one, so they never re-enter the browser lock.
  return await withBrowserLock(userId)(async () => {
    const names = await databases.list()
    if (!names) return { done: false, refused: [] }
    const canSend = transport.canSend()
    const { found, definitions } = findQueue(userId, canSend ? storage : undefined, names)
    if (!found.length) return { done: true, refused: [] }
    if (!canSend) return { done: false, refused: [] }

    const collections = createCollections({
      collections: definitions,
      calls: transport.calls,
      canSend: () => transport.canSend(),
    })
    await collections.reload()
    try {
      await collections.flush()
    } catch {
      return { done: false, refused: [] }
    }

    const left = queuedWrites(collections, found)
    if (left.some((write) => !write.conflict)) return { done: false, refused: [] }
    const refused = left.map(({ collection, payload }) => {
      const label = payload.name || payload.title
      if (label) return label
      if (collection === `tags`) return `Untitled tag`
      return collection === `notes` ? `Untitled note` : collection
    })
    for (const { database } of found) await databases.delete(database)
    return { done: true, refused }
  })
}

/**
 * The warning for writes {@link sendQueueOnce} dropped: how many, and the first three by name.
 * `""` when there were none.
 */
export function refusedMessage(refused: readonly string[] | number): string {
  const count = typeof refused === `number` ? refused : refused.length
  if (!count) return ""
  const changes = count === 1 ? "1 change" : `${count} changes`
  const warning = `${changes} you made offline couldn't be saved`
  if (typeof refused === `number`) return `${warning}.`
  const shown = refused.slice(0, 3).map((label) => `"${label}"`).join(", ")
  const more = count > 3 ? ` and ${count - 3} more` : ""
  return `${warning}: ${shown}${more}.`
}

/** Return a way to hide titles when the session ends, unless the warning was dismissed. */
export function warnRefused(refused: readonly string[] | number): (() => void) | undefined {
  const body = refusedMessage(refused)
  if (!body) return
  const options = { duration: 0, dataE2E: LOST_EDITS_TOAST }
  const id = toasts.warning({ ...options, body })
  if (typeof refused === `number`) return
  const count = refused.length
  return () => {
    if (toasts.list.peek().some((toast) => toast.id === id)) {
      toasts.warning({ ...options, id, body: refusedMessage(count) })
    }
  }
}
