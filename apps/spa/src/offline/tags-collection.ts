import { ConnectionLostError } from "@spy4x/realtime"
import {
  classifyByCode,
  type Collection,
  type CollectionDefinition,
} from "@spy4x/realtime/collections"
import type { OutboxStore } from "@spy4x/realtime/outbox"
import { DEFAULT_TAG_COLOR } from "@domain/tags"
import type { TagItem, TagList, TagsDependencies } from "../state/tags.ts"
import { type TagEntry, type TagPayload, type TagsCache, tagsQueueDatabase } from "./tags-cache.ts"
import { aggregateCollection, aggregateOps } from "./aggregate-collection.ts"
import { type DeviceCopy, keepCopyOnFailure, pullOrKeep } from "./device-copy.ts"
import { whileBusy } from "../state/while-busy.ts"

/**
 * The tags adapter: what is the tags' own about being offline-writable (ADR 003, level 3), as
 * `notes-collection.ts` is for notes. Tags are registered before notes, so a note created offline
 * can name a tag created offline: the library sends the tag first and holds the note back until
 * the tag has left the queue.
 */

/** The name of the collection, which the notes adapter names as its parent. */
export const TAGS_COLLECTION = "tags"

/** The tags as a collection: a tag is the entity and the row, its name and colour the payload. */
export type TagsCollection = Collection<TagPayload, TagItem, TagItem>

/** What {@link tagsCollection} is built from. */
export interface TagsCollectionOptions {
  userId: number
  /** The device's copy of the tags, kept in step with the server's answers. */
  cache: TagsCache
  /** A queue to use instead of IndexedDB: the tests, which have none. */
  store?: OutboxStore<TagPayload, TagItem>
}

/**
 * Reads a failed tag call: unreachable (try later) or the server's refusal and its code. A write
 * answered `unauthorized` stays queued: the library's default.
 */
export const classifyTagError = classifyByCode({
  version: "VERSION_CONFLICT",
  notFound: "TAG_NOT_FOUND",
  alreadyExists: "ID_ALREADY_EXISTS",
})

/** The tags of one user as an offline-writable collection. */
export function tagsCollection(
  { userId, cache, store }: TagsCollectionOptions,
): CollectionDefinition<TagPayload, TagItem, TagItem> {
  return aggregateCollection<TagPayload, TagItem>({
    userId,
    cache,
    store,
    name: TAGS_COLLECTION,
    database: tagsQueueDatabase(userId),
    command: "tag",
    fields: ({ name, color }) => ({ name, color }),
    classify: classifyTagError,
    // Keys of the `app` catalog, kept with the queued write. `OfflineStatus` shows the one a
    // conflict holds through `messageText`, in the person's language at that time; an entry queued
    // before the catalog existed holds English, which it shows as it is. A refusal that carries the
    // server's own words keeps those instead of `rejected`, and they show as they came.
    messages: { version: `TagSync.version`, gone: `TagSync.gone`, rejected: `TagSync.rejected` },
    queuedItem: (entry, base) => ({
      ...base,
      name: entry.payload.name,
      color: entry.payload.color,
    }),
    applyEdit: (tag, entry) => ({ ...tag, name: entry.payload.name, color: entry.payload.color }),
  })
}

/** What the tags dependencies need of the running layer. */
export interface TagsLayer {
  /** The pull that brings a group's copy up to date, the drop for a refusal, and its cursor. */
  copy: Pick<DeviceCopy, "pull" | "drop" | "cursor">
  /** The device's copy of the tags. */
  tagsCache: TagsCache
  /** The queue of tag writes and its overlay. */
  tags: TagsCollection
  /** Above 0, the device keeps only the newest notes, so online reads ask the server for counts. */
  window?: number
}

function byName(a: TagItem, b: TagItem): number {
  return a.name.toLowerCase().localeCompare(b.name.toLowerCase()) || a.id.localeCompare(b.id)
}

/**
 * Puts the device's copy and the queue behind the tags store's dependencies, as `offlineNotes`
 * does for notes: a read pulls the group's changes and answers from the copy with the queued
 * writes applied (from the copy as it is when the server is unreachable or a proxy answers for
 * it), and a group the server refuses loses its copy; a write is queued and sent at once when the
 * server is reachable. Without a running layer every call goes to `online` untouched.
 */
export function offlineTags(
  online: TagsDependencies,
  current: () => TagsLayer | null,
): TagsDependencies {
  const ops = aggregateOps<
    TagsLayer,
    TagPayload,
    TagItem,
    Parameters<TagsDependencies["create"]>[0]
  >({
    parts: (layer) => ({ cache: layer.tagsCache, collection: layer.tags }),
    label: "tag",
    payload: ({ groupId, name, color }) => ({ groupId, name, color }),
    tombstone: (groupId, known) => ({
      groupId,
      name: known?.name ?? "",
      color: known?.color ?? DEFAULT_TAG_COLOR,
    }),
    order: byName,
  })

  async function fetchWindowedList(
    groupId: string,
    allowCached = true,
    refreshId: object = {},
  ): Promise<TagList> {
    const layer = current()
    if (!layer) return { tags: await online.fetchList(groupId) }
    if ((layer.window ?? 0) <= 0) {
      const { lists } = await pullOrKeep(layer, groupId, allowCached, refreshId)
      return { tags: await ops.list(layer, groupId, lists?.tags) }
    }
    const offline = globalThis.navigator?.onLine === false
    if (offline && !allowCached) {
      throw new ConnectionLostError("the browser is offline")
    }
    const { pulled, lists } = offline
      ? { pulled: false, lists: undefined }
      : await pullOrKeep(layer, groupId, allowCached, refreshId)
    if (pulled) {
      let serverTags: TagItem[]
      try {
        serverTags = await whileBusy(() => online.fetchList(groupId))
        if (globalThis.navigator?.onLine === false) {
          throw new ConnectionLostError("the browser is offline")
        }
      } catch (error) {
        await keepCopyOnFailure(layer, groupId, error, allowCached)
        return {
          tags: await ops.list(layer, groupId, lists?.tags),
          windowState: "saved",
        }
      }
      return {
        tags: await ops.list(layer, groupId, serverTags),
        windowState: "online",
      }
    }
    const tags = await ops.list(layer, groupId, lists?.tags)
    const hasCopy = await layer.copy.cursor(groupId) !== undefined
    return { tags, windowState: hasCopy ? "saved" : undefined }
  }

  return {
    ...online,
    fetchWindowedList,
    async fetchList(groupId, allowCached = true, refreshId = {}) {
      return (await fetchWindowedList(groupId, allowCached, refreshId)).tags
    },
    async create(input) {
      const layer = current()
      return layer ? { tag: await ops.create(layer, input) } : await online.create(input)
    },
    async update(input) {
      const layer = current()
      return layer ? { tag: await ops.update(layer, input) } : await online.update(input)
    },
    async delete(input) {
      const layer = current()
      if (!layer) return await online.delete(input)
      await ops.delete(layer, input)
    },
    readLocal: (groupId) => ops.readLocal(current(), groupId),
    readSent: (groupId, id) => ops.readSent(current(), groupId, id),
  }
}

export type { TagEntry }
