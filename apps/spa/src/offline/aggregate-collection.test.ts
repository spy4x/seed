import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { RealtimeRequestError } from "@spy4x/realtime"
import type { CallPort } from "@spy4x/realtime/calls"
import { createCollections } from "@spy4x/realtime/collections"
import { createMemoryOutboxStore } from "@spy4x/realtime/outbox"
import type { TagItem, TagsDependencies } from "../state/tags.ts"
import { type AggregateCache, createMemoryCache } from "./aggregate-cache.ts"
import { createMemoryTagsCache, type TagPayload } from "./tags-cache.ts"
import { aggregateOps } from "./aggregate-collection.ts"
import { offlineTags, tagsCollection } from "./tags-collection.ts"

const groupId = "g-1"

function tag(id: string, version = 1): TagItem {
  return {
    id,
    groupId,
    name: id,
    color: "#4b5563",
    version,
    changeSequence: "1",
    createdByUserId: 2,
    updatedByUserId: 2,
    createdAt: "2026-10-02T00:00:00.000Z",
    updatedAt: "2026-10-02T00:00:00.000Z",
  }
}

/** The tags of user 1 with a socket the test switches off, and a server that answers `server`. */
function layerWith(
  socket: boolean,
  server: () => Promise<unknown>,
  cache = createMemoryTagsCache(),
) {
  const calls: CallPort = {
    command: () => server(),
    query: () => Promise.reject(new Error("the test reads no tag")),
  }
  const definition = tagsCollection({
    userId: 1,
    cache,
    store: createMemoryOutboxStore<TagPayload, TagItem>(),
  })
  const collections = createCollections({
    collections: [definition],
    calls,
    canSend: () => socket,
    now: () => "2026-10-03T00:00:00.000Z",
  })
  const copy = {
    pull: () => Promise.resolve(),
    drop: () => Promise.resolve(),
    cursor: () => Promise.resolve(undefined),
  }
  const layer = { copy, tagsCache: cache, tags: collections.get(definition) }
  const online = {} as TagsDependencies
  return { layer, deps: offlineTags(online, () => layer) }
}

describe("the generic offline aggregate", () => {
  it("shows a write queued offline as a version 0 row of the signed-in user", async () => {
    const { deps } = layerWith(false, () => Promise.reject(new Error("offline")))

    const { tag: created } = await deps.create({ groupId, id: "t", name: "Mine", color: "#b91c1c" })

    expect(created).toMatchObject({
      id: "t",
      groupId,
      name: "Mine",
      version: 0,
      changeSequence: "0",
      createdByUserId: 1,
      updatedByUserId: 1,
      createdAt: "2026-10-03T00:00:00.000Z",
      updatedAt: "2026-10-03T00:00:00.000Z",
    })
  })

  it("throws the server's refusal of a create it sent at once", async () => {
    const { deps } = layerWith(
      true,
      () => Promise.reject(new RealtimeRequestError("bad_request", "Name taken")),
    )

    await expect(deps.create({ groupId, id: "t", name: "Mine", color: "#b91c1c" })).rejects
      .toThrow("Name taken")
  })

  it("throws the server's refusal of a delete it sent at once", async () => {
    const { deps } = layerWith(
      true,
      () => Promise.reject(new RealtimeRequestError("bad_request", "Not allowed")),
    )

    await expect(deps.delete({ groupId, id: "t", version: 1 })).rejects.toThrow("Not allowed")
  })

  it("says the tag is not in the local store when the write leaves no row of its id", async () => {
    const { deps } = layerWith(true, () => Promise.resolve({ tag: tag("other") }))

    await expect(deps.create({ groupId, id: "t", name: "Mine", color: "#b91c1c" })).rejects
      .toThrow("The tag is not in the local store")
  })
})

/**
 * The lookup of one tag over a memory cache holding `held`, with the whole-group reads it made.
 * `indexed` false leaves the cache without `readOne`.
 */
async function lookup(
  { socket = false, indexed = true, held = [tag("a")], server = offline }: {
    socket?: boolean
    indexed?: boolean
    held?: TagItem[]
    server?: () => Promise<unknown>
  } = {},
) {
  const memory = createMemoryTagsCache()
  for (const item of held) await memory.put(item)
  const reads: string[] = []
  const cache: AggregateCache<TagItem> = {
    ...memory,
    read: (group) => (reads.push(group), memory.read(group)),
    readOne: indexed ? memory.readOne : undefined,
  }
  const { layer, deps } = layerWith(socket, server, cache)
  const ops = aggregateOps<typeof layer, TagPayload, TagItem, TagPayload & { id: string }>({
    parts: (l) => ({ cache: l.tagsCache, collection: l.tags }),
    label: "tag",
    payload: (input) => input,
    tombstone: (group) => ({ groupId: group, name: "", color: "#4b5563" }),
  })
  return { deps, reads, find: (id: string, group = groupId) => ops.find(layer, group, id) }
}

const offline = () => Promise.reject(new Error("offline"))

describe("finding one row on a cache that reads one", () => {
  it("answers a stored row without reading the group", async () => {
    const { find, reads } = await lookup()

    expect(await find("a")).toEqual(tag("a"))
    expect(reads).toEqual([])
  })

  it("answers a miss without reading the group", async () => {
    const { find, reads } = await lookup()

    expect(await find("b")).toBeUndefined()
    expect(reads).toEqual([])
  })

  it("answers a queued create that has no stored row", async () => {
    const { deps, find, reads } = await lookup({ held: [] })

    await deps.create({ groupId, id: "t", name: "Mine", color: "#b91c1c" })

    expect(await find("t")).toMatchObject({ name: "Mine", version: 0 })
    expect(reads).toEqual([])
  })

  it("answers a stored row with its queued edit", async () => {
    const { deps, find, reads } = await lookup()

    await deps.update({ groupId, id: "a", name: "Edited", color: "#b91c1c", version: 1 })

    expect(await find("a")).toMatchObject({ name: "Edited", color: "#b91c1c", version: 1 })
    expect(reads).toEqual([])
  })

  it("hides a row whose delete is queued", async () => {
    const { deps, find, reads } = await lookup()

    await deps.delete({ groupId, id: "a", version: 1 })

    expect(await find("a")).toBeUndefined()
    expect(reads).toEqual([])
  })

  it("answers a row whose delete the server refused", async () => {
    const { deps, find, reads } = await lookup({
      socket: true,
      server: () =>
        Promise.reject(
          new RealtimeRequestError("conflict", "Changed", { code: "VERSION_CONFLICT" }),
        ),
    })

    await expect(deps.delete({ groupId, id: "a", version: 1 })).rejects.toThrow("Changed")

    expect(await find("a")).toEqual(tag("a"))
    expect(reads).toEqual([])
  })

  it("does not find the same id held or queued in another group", async () => {
    const { deps, find, reads } = await lookup({ held: [{ ...tag("a"), groupId: "g-2" }] })
    await deps.create({ groupId: "g-2", id: "t", name: "Mine", color: "#b91c1c" })

    expect(await find("a")).toBeUndefined()
    expect(await find("t")).toBeUndefined()
    expect(reads).toEqual([])
  })
})

describe("finding one row on a cache that reads only a group", () => {
  it("finds it in the group's list", async () => {
    const { find, reads } = await lookup({ indexed: false })

    expect(await find("a")).toEqual(tag("a"))
    expect(reads).toEqual([groupId])
  })
})

describe("the generic memory cache", () => {
  it("reads one row of a group through the normaliser, apart from the row it keeps", async () => {
    const cache = createMemoryCache<TagItem>((item) => ({ ...item, name: item.name.toUpperCase() }))
    await cache.put(tag("a"))

    const read = await cache.readOne?.(groupId, "a")
    expect(read?.name).toBe("A")
    read!.version = 9

    expect((await cache.readOne?.(groupId, "a"))?.version).toBe(1)
    expect(await cache.readOne?.("g-2", "a")).toBeUndefined()
    expect(await cache.readOne?.(groupId, "b")).toBeUndefined()
  })

  it("reads a group's rows through the normaliser, apart from the rows it keeps", async () => {
    const cache = createMemoryCache<TagItem>((item) => ({ ...item, name: item.name.toUpperCase() }))
    await cache.put(tag("a"))
    await cache.put({ ...tag("b"), groupId: "g-2" })

    const [read] = await cache.read(groupId)
    read.version = 9

    expect((await cache.read(groupId)).map((t) => [t.name, t.version])).toEqual([["A", 1]])
  })

  it("keeps a put row once, newest first, until it is removed or cleared", async () => {
    const cache = createMemoryCache<TagItem>()
    await cache.put(tag("a"))
    await cache.put(tag("b"))
    await cache.put({ ...tag("a"), version: 2 })

    expect((await cache.read(groupId)).map((t) => [t.id, t.version])).toEqual([["b", 1], ["a", 2]])
    await cache.remove("b", "g-2")
    expect((await cache.read(groupId)).map((t) => t.id)).toEqual(["b", "a"])
    await cache.remove("b", groupId)
    expect((await cache.read(groupId)).map((t) => t.id)).toEqual(["a"])
    await cache.clear()
    expect(await cache.read(groupId)).toEqual([])
  })
})
