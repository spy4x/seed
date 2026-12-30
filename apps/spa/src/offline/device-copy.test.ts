import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { NoteItem } from "../state/notes.ts"
import type { TagItem } from "../state/tags.ts"
import { deviceCopy } from "./device-copy.ts"
import { createMemoryChangesCopy } from "./memory-changes.ts"

const stamps = {
  changeSequence: "1",
  createdByUserId: 1,
  updatedByUserId: 1,
  createdAt: "2026-10-02T00:00:00.000Z",
  updatedAt: "2026-10-02T00:00:00.000Z",
}

function note(id: string, version: number, groupId = "g-1"): NoteItem {
  return { id, groupId, title: `v${version}`, body: "", tagIds: [], version, ...stamps }
}

function tag(id: string, version: number, groupId = "g-1"): TagItem {
  return { id, groupId, name: `v${version}`, color: "#4b5563", version, ...stamps }
}

/** A device copy over a memory copy that holds `notes` and `tags` and counts whole-kind reads. */
async function held(notes: NoteItem[], tags: TagItem[] = []) {
  const memory = createMemoryChangesCopy()
  for (const group of new Set([...notes, ...tags].map((row) => row.groupId))) {
    await memory.replace(
      group,
      {
        notes: notes.filter((row) => row.groupId === group),
        tags: tags.filter((row) => row.groupId === group),
      },
      1,
    )
  }
  const reads: string[] = []
  const copy = deviceCopy({
    copy: { ...memory, read: (kind, group) => (reads.push(kind), memory.read(kind, group)) },
    fetch: () => Promise.reject(new TypeError("Failed to fetch")),
  })
  const titles = async (group = "g-1") =>
    (await memory.read("notes", group)).map((row) => row.title).sort()
  return { copy, reads, titles }
}

it("reports a failed removal even before the group has been read", async () => {
  const memory = createMemoryChangesCopy()
  await memory.replace("g-1", { notes: [note("a", 1)], tags: [] }, 1)
  const copy = deviceCopy({
    copy: { ...memory, apply: () => Promise.reject(new Error("write failed")) },
    fetch: () => Promise.reject(new Error("unexpected fetch")),
  })
  await expect(copy.notes.remove("a", "g-1")).rejects.toThrow("write failed")
})

describe("reading one note from the device copy", () => {
  it("reads no whole notes kind, and drops a tag the copy no longer holds", async () => {
    const { copy, reads } = await held(
      [{ ...note("a", 1), tagIds: ["t", "deleted"] }, note("b", 1)],
      [tag("t", 1)],
    )

    expect(await copy.notes.readOne?.("g-1", "a")).toEqual({ ...note("a", 1), tagIds: ["t"] })
    expect(reads).toEqual(["tags"])
  })

  it("misses a note held in another group, without reading any whole kind", async () => {
    const { copy, reads } = await held([note("a", 1, "g-2")], [tag("t", 1)])

    expect(await copy.notes.readOne?.("g-1", "a")).toBeUndefined()
    expect(reads).toEqual([])
  })

  it("reads no single tag, whose count of notes needs every note", async () => {
    const { copy } = await held([], [tag("t", 1)])

    expect(copy.tags.readOne).toBeUndefined()
  })
})

describe("putting a row in the device copy", () => {
  it("stores a row the copy does not hold", async () => {
    const { copy, titles } = await held([])

    await copy.notes.put(note("a", 1))

    expect(await titles()).toEqual(["v1"])
  })

  it("keeps the newer row when the copy holds a newer version", async () => {
    const { copy, titles } = await held([note("a", 2)])

    await copy.notes.put(note("a", 1))

    expect(await titles()).toEqual(["v2"])
  })

  it("stores a row newer than the version the copy holds, or equal to it", async () => {
    const { copy, titles } = await held([note("a", 1)])

    await copy.notes.put(note("a", 2))
    expect(await titles()).toEqual(["v2"])

    await copy.notes.put({ ...note("a", 2), title: "v2 edited" })
    expect(await titles()).toEqual(["v2 edited"])
  })

  it("does not count the same id held in another kind as held", async () => {
    const { copy, titles } = await held([], [tag("a", 5)])

    await copy.notes.put(note("a", 1))

    expect(await titles()).toEqual(["v1"])
  })

  it("does not count the same id held in another group as held", async () => {
    const { copy, titles } = await held([note("a", 5, "g-2")])

    await copy.notes.put(note("a", 1))

    expect(await titles()).toEqual(["v1"])
    expect(await titles("g-2")).toEqual(["v5"])
  })

  it("reads no whole kind to compare the version", async () => {
    const { copy, reads } = await held([note("a", 1), note("b", 1)], [tag("t", 1)])

    await copy.notes.put(note("a", 2))
    await copy.tags.put(tag("t", 2))

    expect(reads).toEqual([])
  })
})
