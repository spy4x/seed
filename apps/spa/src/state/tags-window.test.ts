import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { ReadRefused } from "@spy4x/realtime/read-cache"
import { createTagsStore, type TagItem, type TagsDependencies } from "./tags.ts"

const groupId = "g-1"

function item(id: string, name = id, version = 1): TagItem {
  return {
    id,
    groupId,
    name,
    color: "#4b5563",
    version,
    changeSequence: "1",
    createdByUserId: 1,
    updatedByUserId: 1,
    createdAt: "2026-10-02T00:00:00.000Z",
    updatedAt: "2026-10-02T00:00:00.000Z",
  }
}

function harness(overrides: Partial<TagsDependencies> = {}) {
  let nextId = 0
  const store = createTagsStore({
    fetchList: () => Promise.resolve([]),
    create: (input) => Promise.resolve({ tag: item(input.id, input.name) }),
    update: (input) => Promise.resolve({ tag: item(input.id, input.name, input.version + 1) }),
    delete: () => Promise.resolve({}),
    newId: () => `new-${++nextId}`,
    ...overrides,
  })
  return { store }
}

describe("windowed tag counts in the tags store", () => {
  it("tracks windowState from fetchWindowedList and resets it on switchGroup", async () => {
    const { store } = harness({
      fetchWindowedList: (id) =>
        Promise.resolve({
          tags: [{ ...item("a", "Alpha"), groupId: id, noteCount: 5 }],
          windowState: "online",
        }),
    })
    await store.open("g-1")
    expect(store.windowState.value).toBe("online")
    expect(store.tags.value[0].noteCount).toBe(5)

    store.reset()
    expect(store.windowState.value).toBeUndefined()
  })

  it("clears tags and windowState on a server refusal", async () => {
    let fail = false
    const { store } = harness({
      fetchWindowedList: () =>
        fail ? Promise.reject(new ReadRefused("Forbidden", 403, "FORBIDDEN")) : Promise.resolve({
          tags: [{ ...item("a", "Alpha"), noteCount: 5 }],
          windowState: "online",
        }),
    })
    await store.open("g-1")
    fail = true

    await expect(store.refresh()).rejects.toThrow("Forbidden")
    expect(store.windowState.value).toBeUndefined()
    expect(store.tags.value).toEqual([])
  })

  it("switches to local counts and windowState saved on a sync refresh failure while online", async () => {
    let fail = false
    const saved = [{ ...item("a", "Alpha"), noteCount: 3 }]
    const { store } = harness({
      readLocal: () => Promise.resolve(saved),
      fetchWindowedList: () =>
        fail ? Promise.reject(new TypeError("Failed to fetch")) : Promise.resolve({
          tags: [{ ...item("a", "Alpha"), noteCount: 5 }],
          windowState: "online",
        }),
    })
    await store.open("g-1")
    expect(store.windowState.value).toBe("online")
    expect(store.tags.value[0].noteCount).toBe(5)

    fail = true
    await expect(store.refresh()).rejects.toThrow("Failed to fetch")
    expect(store.windowState.value).toBe("saved")
    expect(store.tags.value[0].noteCount).toBe(3)
  })

  it("starts a fresh read immediately when going offline during an in-flight windowed refresh", async () => {
    const connection = Object.getOwnPropertyDescriptor(globalThis, "navigator")
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: { onLine: true } })
    const onlineRead = Promise.withResolvers<{
      tags: TagItem[]
      windowState: "online" | "saved"
    }>()
    let calls = 0
    const { store } = harness({
      fetchWindowedList: () => {
        calls++
        if (calls === 1) {
          return Promise.resolve({
            tags: [{ ...item("a", "Alpha"), noteCount: 5 }],
            windowState: "online",
          })
        }
        if (calls === 2) return onlineRead.promise
        return Promise.resolve({
          tags: [{ ...item("a", "Alpha"), noteCount: 3 }],
          windowState: "saved",
        })
      },
    })
    try {
      await store.open("g-1")
      const slow = store.refresh()
      Object.defineProperty(globalThis, "navigator", {
        configurable: true,
        value: { onLine: false },
      })
      const fast = store.refresh()
      await fast
      expect(store.windowState.value).toBe("saved")
      expect(store.tags.value[0].noteCount).toBe(3)

      onlineRead.resolve({
        tags: [{ ...item("a", "Alpha"), noteCount: 5 }],
        windowState: "online",
      })
      await slow
      expect(store.windowState.value).toBe("saved")
      expect(store.tags.value[0].noteCount).toBe(3)
    } finally {
      if (connection) Object.defineProperty(globalThis, "navigator", connection)
      else Reflect.deleteProperty(globalThis, "navigator")
    }
  })

  it("ignores a late windowed answer from an earlier group after switching groups", async () => {
    const oldRead = Promise.withResolvers<{
      tags: TagItem[]
      windowState: "online" | "saved"
    }>()
    const { store } = harness({
      fetchWindowedList: (id) =>
        id === "g-1" ? oldRead.promise : Promise.resolve({
          tags: [{ ...item("b", "Beta"), groupId: id, noteCount: 2 }],
          windowState: "saved",
        }),
    })
    const openOld = store.open("g-1")
    await store.open("g-2")
    oldRead.resolve({
      tags: [{ ...item("a", "Alpha"), groupId: "g-1", noteCount: 5 }],
      windowState: "online",
    })
    await openOld
    expect(store.groupId.value).toBe("g-2")
    expect(store.windowState.value).toBe("saved")
    expect(store.tags.value.map((row) => row.id)).toEqual(["b"])
  })
})
