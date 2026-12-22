import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { NoteItem } from "../state/notes.ts"
import { createMemoryChangesCopy } from "./memory-changes.ts"

const held: NoteItem = {
  id: "a",
  groupId: "g-1",
  title: "Held",
  body: "",
  tagIds: [],
  version: 1,
  changeSequence: "1",
  createdByUserId: 1,
  updatedByUserId: 1,
  createdAt: "2026-10-02T00:00:00.000Z",
  updatedAt: "2026-10-02T00:00:00.000Z",
}

describe("the memory changes copy's get", () => {
  it("answers the row of that kind, group and id", async () => {
    const copy = createMemoryChangesCopy()
    await copy.replace("g-1", { notes: [held], tags: [] }, 1)

    expect(await copy.get!("notes", "g-1", "a")).toEqual(held)
  })

  it("answers undefined for a missing id, a missing group and another kind", async () => {
    const copy = createMemoryChangesCopy()
    await copy.replace("g-1", { notes: [held], tags: [] }, 1)

    expect(await copy.get!("notes", "g-1", "b")).toBeUndefined()
    expect(await copy.get!("notes", "g-2", "a")).toBeUndefined()
    expect(await copy.get!("tags", "g-1", "a")).toBeUndefined()
  })

  it("answers a clone, so changing it leaves the copy as it was", async () => {
    const copy = createMemoryChangesCopy()
    await copy.replace("g-1", { notes: [held], tags: [] }, 1)

    const row = await copy.get!("notes", "g-1", "a")
    row!.title = "Changed"

    expect((await copy.get!("notes", "g-1", "a"))?.title).toBe("Held")
  })
})
