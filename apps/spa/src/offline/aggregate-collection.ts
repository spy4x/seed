import { RealtimeRequestError } from "@spy4x/realtime"
import {
  type Collection,
  type CollectionDefinition,
  defineCollection,
} from "@spy4x/realtime/collections"
import type { OutboxEntry, OutboxStore, SendFailure } from "@spy4x/realtime/outbox"
import type { AggregateCache } from "./aggregate-cache.ts"

/**
 * What every offline-writable kind shares (ADR 003, level 3): the definition the library builds
 * its queue from, and the parts of the store wrapper that submit a write and read the overlay. A
 * kind (`notes-collection.ts`, `tags-collection.ts`) passes only its own commands, error codes,
 * fields and row.
 */

/** What a row queued here has in common in every kind: the server has not seen it, so version 0. */
export interface QueuedBase {
  id: string
  groupId: string
  version: number
  changeSequence: string
  createdByUserId: number | null
  updatedByUserId: number | null
  createdAt: string
  updatedAt: string
}

/** The parts of a kind that {@link aggregateCollection} cannot know. */
export interface AggregateCollectionOptions<P extends { groupId: string }, S extends QueuedBase> {
  /** The queue's owner: a queued row is shown as theirs. */
  userId: number
  /** The device's copy of the rows, kept in step with the server's answers. */
  cache: AggregateCache<S>
  /** A queue to use instead of IndexedDB: the tests, which have none. */
  store?: OutboxStore<P, S>
  /** The name of the collection, which a kind with a parent names in its `dependencies`. */
  name: string
  /** The queue's database, which keeps the name it has always had. */
  database: string
  /** The prefix of the kind's calls and the key of its row in an answer: `note` for `note.get`. */
  command: string
  /**
   * What a create or an update sends besides the group, the id and the version. A legacy rule that
   * differs between the two reads `kind`.
   */
  fields(payload: P, kind: "create" | "update"): Record<string, unknown>
  matchesUpdate?: CollectionDefinition<P, S, S>["matchesUpdate"]
  /** Reads a failed call: `classifyByCode` of the kind's error codes, or its own function. */
  classify(error: unknown): SendFailure
  /** Keys of the `app` catalog kept with the queued write. */
  messages: { version?: string; gone?: string; rejected?: string }
  /** The row a queued create shows as: `base` holds the fields every kind has. */
  queuedItem(entry: OutboxEntry<P, S>, base: QueuedBase): S
  /** The row with a queued update applied. */
  applyEdit(item: S, entry: OutboxEntry<P, S>): S
  dependencies?: CollectionDefinition<P, S, S>["dependencies"]
}

/** One kind's `defineCollection` definition, with the wiring every kind repeats filled in. */
export function aggregateCollection<P extends { groupId: string }, S extends QueuedBase>(
  o: AggregateCollectionOptions<P, S>,
): CollectionDefinition<P, S, S> {
  return defineCollection<P, S, S>({
    name: o.name,
    database: o.database,
    store: o.store,
    matchesUpdate: o.matchesUpdate,
    toCall({ kind, entityId, payload, baseVersion }) {
      const base = { groupId: payload.groupId, id: entityId }
      if (kind === "delete") {
        return { name: `${o.command}.delete`, payload: { ...base, version: baseVersion } }
      }
      return kind === "create"
        ? { name: `${o.command}.create`, payload: { ...base, ...o.fields(payload, kind) } }
        : {
          name: `${o.command}.update`,
          payload: { ...base, ...o.fields(payload, kind), version: baseVersion },
        }
    },
    // The queued entry knows the row's group, which the read needs.
    toQuery: (id, payload) => ({
      name: `${o.command}.get`,
      payload: { groupId: payload.groupId, id },
    }),
    entityFrom: (answer) => (answer as Record<string, S | undefined> | undefined)?.[o.command],
    classify: o.classify,
    messages: o.messages,
    cache: {
      put: (item) => o.cache.put(item),
      remove: (id, payload) => o.cache.remove(id, payload.groupId),
    },
    itemId: (item) => item.id,
    queuedItem: (entry) =>
      o.queuedItem(entry, {
        id: entry.entityId,
        groupId: entry.payload.groupId,
        version: 0,
        changeSequence: `0`,
        createdByUserId: o.userId,
        updatedByUserId: o.userId,
        createdAt: entry.queuedAt,
        updatedAt: entry.queuedAt,
      }),
    applyEdit: o.applyEdit,
    dependencies: o.dependencies,
    // A refused delete stays in the queue for resolution, but must no longer hide the row.
    inScope: (entry, groupId) =>
      entry.payload.groupId === groupId &&
      !(entry.kind === "delete" && entry.status === "conflict"),
  })
}

/** The part of a kind's layer the writes and the overlay need. */
export interface AggregateParts<P, S extends { id: string; groupId: string; version: number }> {
  cache: AggregateCache<S>
  collection: Collection<P, S, S>
}

/** The parts of a kind's store wrapper that are the same for every kind. */
export interface AggregateOpsOptions<
  L,
  P extends { groupId: string },
  S extends { id: string; groupId: string; version: number },
  I extends { groupId: string; id: string },
> {
  /** What the kind's layer holds: its cache and its collection. */
  parts(layer: L): AggregateParts<P, S>
  /** The kind's name in `The <label> is not in the local store`. */
  label: string
  /** What a create or an update of this input queues. */
  payload(input: I): P
  /** What a delete queues: the row it deletes as the person sees it, or nothing for an unknown. */
  tombstone(groupId: string, known: S | undefined): P
  /** The order the person sees the rows in, when the cache's own is not it. */
  order?(a: S, b: S): number
}

/** What {@link aggregateOps} gives a kind's store wrapper, each taking the running layer. */
export function aggregateOps<
  L,
  P extends { groupId: string },
  S extends { id: string; groupId: string; version: number },
  I extends { groupId: string; id: string },
>(o: AggregateOpsOptions<L, P, S, I>) {
  /** The group's rows as this person sees them, with the queued writes applied. */
  async function list(layer: L, groupId: string, rows?: S[]): Promise<S[]> {
    const { cache, collection } = o.parts(layer)
    const shown = await collection.overlay(rows ?? await cache.read(groupId), groupId)
    return o.order ? shown.sort(o.order) : shown
  }

  async function find(layer: L, groupId: string, id: string): Promise<S | undefined> {
    const { cache, collection } = o.parts(layer)
    let shown: S[]
    if (cache.readOne) {
      const row = await cache.readOne(groupId, id)
      shown = await collection.overlay(row ? [row] : [], groupId)
    } else shown = await list(layer, groupId)
    return shown.find((item) => item.id === id)
  }

  async function answer(
    outcome: Awaited<ReturnType<Collection<P, S, S>["outbox"]["submit"]>>,
    layer: L,
    groupId: string,
    id: string,
  ): Promise<S> {
    if (outcome.kind === "failed") throw outcome.error
    const collection = o.parts(layer).collection
    const entry = collection.outbox.entries().find((e) => e.entityId === id)
    // A delete discovered during submit absorbs the edit. Leave the text in the editor.
    if (entry?.kind === "delete") throw new Error(`The delete blocked the ${o.label} save`)
    const item = await find(layer, groupId, id)
    // A gone conflict removed the cached row. Render the queued edit without changing its kind
    // in storage or losing the version it was based on.
    if (!item && outcome.kind === "queued" && entry?.kind === "update") {
      const [queued] = collection.applyQueued([], [{ ...entry, kind: "create" }], groupId)
      if (queued) return { ...queued, version: entry.baseVersion }
    }
    if (!item) throw new Error(`The ${o.label} is not in the local store`)
    return item
  }

  /**
   * A new write of a row whose delete was refused answers that conflict: drop the refused delete
   * first, or the queue ignores the write.
   */
  async function dropRefusedDelete(layer: L, id: string): Promise<void> {
    const { outbox } = o.parts(layer).collection
    const refused = outbox.entries().find((e) =>
      e.entityId === id && e.kind === "delete" && e.status === "conflict"
    )
    if (refused) await outbox.useTheirs(refused)
  }

  return {
    list,
    find,
    /** What the device already holds of a group: nothing without a running layer. */
    readLocal: async (layer: L | null, groupId: string): Promise<S[]> =>
      layer ? await list(layer, groupId) : [],
    /**
     * The row as the server last answered it: undefined without a running layer, and while a write
     * of it waits on this device.
     */
    async readSent(layer: L | null, groupId: string, id: string): Promise<S | undefined> {
      if (!layer) return undefined
      // Asked before the read: the queue stores the server's row before it drops the entry.
      const waiting = o.parts(layer).collection.outbox.entries().some((e) => e.entityId === id)
      return waiting ? undefined : await find(layer, groupId, id)
    },
    async create(layer: L, input: I): Promise<S> {
      const outcome = await o.parts(layer).collection.outbox.submit({
        kind: "create",
        entityId: input.id,
        payload: o.payload(input),
      })
      return await answer(outcome, layer, input.groupId, input.id)
    },
    async update(
      layer: L,
      input: I & { version: number },
      guard?: (current: Readonly<OutboxEntry<P, S>> | undefined) => boolean,
    ): Promise<S> {
      await dropRefusedDelete(layer, input.id)
      const outcome = await o.parts(layer).collection.outbox.submit({
        kind: "update",
        entityId: input.id,
        payload: o.payload(input),
        version: input.version,
      }, guard)
      return await answer(outcome, layer, input.groupId, input.id)
    },
    async delete(layer: L, input: { groupId: string; id: string; version: number }) {
      const known = await find(layer, input.groupId, input.id)
      await dropRefusedDelete(layer, input.id)
      const { outbox } = o.parts(layer).collection
      const entry = outbox.entries().find((e) => e.entityId === input.id)
      const outcome = await outbox.submit({
        kind: "delete",
        entityId: input.id,
        payload: o.tombstone(input.groupId, known),
        version: input.version,
      })
      if (outcome.kind === "failed") throw outcome.error
      if (outcome.kind === "conflict") {
        if (outcome.reason === "version") {
          throw new RealtimeRequestError("conflict", "Changed", { code: "VERSION_CONFLICT" })
        }
        if (outcome.reason === "gone") {
          const code = `${o.label.toUpperCase()}_NOT_FOUND`
          throw new RealtimeRequestError("not_found", "Not found", { code }, { reason: code })
        }
        throw new Error(`The server refused to delete the ${o.label}`)
      }
      // A refused create can also be dropped. Only a pending create belongs in Undo.
      if (outcome.kind === "dropped" && entry?.kind === "create" && entry.status === "pending") {
        return entry.payload
      }
    },
  }
}
