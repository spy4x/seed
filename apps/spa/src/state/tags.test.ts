import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { RealtimeRequestError } from "@spy4x/realtime"
import { TAG_NAME_MAX_LENGTH } from "@domain/tags"
import { createTagsStore, TAG_MESSAGES, type TagItem, type TagsDependencies } from "./tags.ts"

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

function refused(code: string) {
  return new RealtimeRequestError("conflict", "Refused", { code })
}

function harness(overrides: Partial<TagsDependencies> = {}) {
  let nextId = 0
  const calls: { name: string; input: unknown }[] = []
  const store = createTagsStore({
    fetchList: () => Promise.resolve([item("b", "Beta"), item("a", "alpha")]),
    create(input) {
      calls.push({ name: "create", input })
      return Promise.resolve({ tag: item(input.id, input.name) })
    },
    update(input) {
      calls.push({ name: "update", input })
      return Promise.resolve({ tag: item(input.id, input.name, input.version + 1) })
    },
    delete(input) {
      calls.push({ name: "delete", input })
      return Promise.resolve({})
    },
    newId: () => `new-${++nextId}`,
    ...overrides,
  })
  return { store, calls }
}

describe("tags store", () => {
  it("lists the group's tags once it is opened", async () => {
    const { store } = harness()
    await store.open(groupId)
    expect(store.tags.value.map((tag) => tag.id)).toEqual(["b", "a"])
    expect(store.loading.value).toBe(false)
  })

  it("shows the device's copy while the read is still running", async () => {
    let answer: (all: TagItem[]) => void = () => {}
    const { store } = harness({
      fetchList: () => new Promise((resolve) => answer = resolve),
      readLocal: () => Promise.resolve([item("local")]),
    })
    const opened = store.open(groupId)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(store.tags.value.map((tag) => tag.id)).toEqual(["local"])
    answer([item("server")])
    await opened
    expect(store.tags.value.map((tag) => tag.id)).toEqual(["server"])
  })

  describe("when another group opens while the previous group's read still runs", () => {
    /** A store whose reads and device copies answer only when the test says so. */
    function switching() {
      const reads = new Map<string, PromiseWithResolvers<TagItem[]>>()
      const copies = new Map<string, PromiseWithResolvers<TagItem[]>>()
      const { store } = harness({
        fetchList: (forGroup) =>
          reads.set(forGroup, Promise.withResolvers()).get(forGroup)!.promise,
        readLocal: (forGroup) =>
          copies.set(forGroup, Promise.withResolvers()).get(forGroup)!.promise,
      })
      const turn = () => new Promise((resolve) => setTimeout(resolve, 0))
      return { store, reads, copies, turn }
    }

    it("keeps the new group loading and shows its saved copy when the old read answers late", async () => {
      const { store, reads, copies, turn } = switching()
      void store.open("g-1")
      const opening = store.open("g-2")

      reads.get("g-1")!.resolve([item("old")])
      await turn()
      copies.get("g-2")!.resolve([item("saved")])
      await turn()
      expect(store.loading.value).toBe(true)
      expect(store.tags.value.map((tag) => tag.id)).toEqual(["saved"])

      reads.get("g-2")!.resolve([item("fresh")])
      await opening
      expect(store.loading.value).toBe(false)
      expect(store.tags.value.map((tag) => tag.id)).toEqual(["fresh"])
    })

    it("shows no error on the new group when the old read fails late", async () => {
      const { store, reads, copies, turn } = switching()
      const leaving = store.open("g-1")
      void store.open("g-2")

      reads.get("g-1")!.reject(new Error("network"))
      await leaving
      copies.get("g-2")!.resolve([item("saved")])
      await turn()

      expect(store.listError.value).toBeNull()
      expect(store.loading.value).toBe(true)
      expect(store.tags.value.map((tag) => tag.id)).toEqual(["saved"])
    })
  })

  describe("when a read is asked for while another still runs", () => {
    /** A store whose every read, counted per group, answers only when the test says so. */
    function controlled() {
      const reads: { groupId: string; answer: PromiseWithResolvers<TagItem[]> }[] = []
      const { store } = harness({
        fetchList(forGroup) {
          const answer = Promise.withResolvers<TagItem[]>()
          reads.push({ groupId: forGroup, answer })
          return answer.promise
        },
      })
      const readsOf = (forGroup: string) => reads.filter((read) => read.groupId === forGroup)
      const turn = () => new Promise((resolve) => setTimeout(resolve, 0))
      return { store, readsOf, turn }
    }

    it("runs exactly one more read after it, shared by every refresh asked for meanwhile", async () => {
      const { store, readsOf, turn } = controlled()
      const opening = store.open("g-1")
      const first = store.refresh()
      expect(store.refresh()).toBe(first)

      readsOf("g-1")[0].answer.resolve([])
      await turn()
      expect(readsOf("g-1")).toHaveLength(2)
      readsOf("g-1")[1].answer.resolve([])
      await Promise.all([opening, first])
      expect(readsOf("g-1")).toHaveLength(2)
    })

    it("reads the new group only once when a refresh was queued in the old group before a switch", async () => {
      const { store, readsOf, turn } = controlled()
      void store.open("g-1")
      void store.refresh()
      const opening = store.open("g-2")

      readsOf("g-1")[0].answer.resolve([])
      await turn()
      readsOf("g-2")[0].answer.resolve([])
      await opening
      await turn()
      expect(readsOf("g-1")).toHaveLength(1)
      expect(readsOf("g-2")).toHaveLength(1)
    })

    it("keeps the new group's queued refresh when the old group's queued one settles", async () => {
      const { store, readsOf, turn } = controlled()
      void store.open("g-1")
      void store.refresh()
      const opening = store.open("g-2")
      const queued = store.refresh()

      readsOf("g-1")[0].answer.resolve([])
      await turn()
      expect(store.refresh()).toBe(queued)
      readsOf("g-2")[0].answer.resolve([])
      await turn()
      expect(readsOf("g-2")).toHaveLength(2)
      readsOf("g-2")[1].answer.resolve([])
      await Promise.all([opening, queued])
      expect(readsOf("g-2")).toHaveLength(2)
    })
  })

  it("creates a tag with a new id, keeps the list sorted by name and goes on editing the new tag", async () => {
    const { store, calls } = harness()
    await store.open(groupId)
    store.startCreate()
    store.change({ ...store.form.value!, name: "  Cherry  " })
    expect(store.unsaved.value).toBe(true)
    expect((await store.save())?.id).toBe("new-1")
    expect(calls).toEqual([{
      name: "create",
      input: { groupId, id: "new-1", name: "Cherry", color: "#4b5563" },
    }])
    expect(store.tags.value.map((tag) => tag.name)).toEqual(["alpha", "Beta", "Cherry"])
    expect(store.form.value?.id).toBe("new-1")
    expect(store.unsaved.value).toBe(false)
  })

  describe("tag create retries", () => {
    function lostReply() {
      const attempts: Parameters<TagsDependencies["create"]>[0][] = []
      const { store } = harness({
        create(input) {
          attempts.push(input)
          if (attempts.length === 1) return Promise.reject(new Error("Lost reply"))
          return Promise.resolve({ tag: { ...item(input.id), ...input } })
        },
      })
      return { store, attempts }
    }

    it("reuses the id after a lost reply for the same trimmed and capped name", async () => {
      const { store, attempts } = lostReply()
      await store.open(groupId)
      const name = "x".repeat(TAG_NAME_MAX_LENGTH)
      store.startCreate("  " + name + "y")
      const saving = store.save()
      expect(await store.save()).toBeNull()
      expect(await saving).toBeNull()
      store.startCreate(name)
      expect((await store.save())?.id).toBe("new-1")
      const input = { groupId, id: "new-1", name, color: "#4b5563" }
      expect(attempts).toEqual([input, input])
      store.startCreate(name)
      expect((await store.save())?.id).toBe("new-2")
    })

    for (const action of ["rename", "recolour", "close", "revert", "edit another tag"]) {
      it(`uses a fresh id after ${action}`, async () => {
        const { store } = lostReply()
        await store.open(groupId)
        store.startCreate("Work")
        expect(await store.save()).toBeNull()
        if (action === "close") store.closeForm()
        if (action === "revert") store.revert()
        if (action === "edit another tag") store.startEdit("a")
        store.startCreate(action === "rename" ? "Home" : "Work")
        if (action === "recolour") store.change({ ...store.form.value!, color: "#15803d" })
        expect((await store.save())?.id).toBe("new-2")
      })
    }

    it("carries only the typed fields to a different group", async () => {
      const { store, attempts } = lostReply()
      await store.open(groupId)
      store.startCreate("Work")
      store.change({ ...store.form.value!, color: "#15803d" })
      expect(await store.save()).toBeNull()
      await store.open("g-2")
      expect(store.formErrors.value.form).toBeNull()
      await store.save()
      expect(attempts[1]).toEqual({ groupId: "g-2", id: "new-2", name: "Work", color: "#15803d" })
    })

    it("forgets the draft and its id on reset even if the old save answers late", async () => {
      const answer = Promise.withResolvers<{ tag: TagItem }>()
      const { store } = harness({
        create: (input) =>
          input.id === "new-1" ? answer.promise : Promise.resolve({ tag: item(input.id) }),
      })
      await store.open(groupId)
      store.startCreate("Work")
      const saving = store.save()
      store.reset()
      await store.open(groupId)
      answer.resolve({ tag: item("new-1") })
      expect(await saving).toBeNull()
      expect(store.form.value).toBeNull()
      store.startCreate("Work")
      expect((await store.save())?.id).toBe("new-2")
    })
  })

  it("keeps a tag's note count through a save, which does not send it, and counts a new tag at 0", async () => {
    const { store } = harness({
      fetchList: () => Promise.resolve([{ ...item("a", "alpha"), noteCount: 4 }]),
    })
    await store.open(groupId)
    store.startEdit("a")
    store.change({ ...store.form.value!, name: "Alpha" })
    expect((await store.save())?.noteCount).toBe(4)
    expect(store.tags.value.find((tag) => tag.id === "a")?.noteCount).toBe(4)

    store.startCreate()
    store.change({ ...store.form.value!, name: "Cherry" })
    await store.save()
    expect(store.tags.value.find((tag) => tag.id === "new-1")?.noteCount).toBe(0)
  })

  it("keeps what was typed into the create form when the create page opens again", async () => {
    const { store } = harness()
    await store.open(groupId)
    store.startCreate()
    store.change({ ...store.form.value!, name: "Draft" })
    store.startCreate()
    expect(store.form.value?.name).toBe("Draft")
  })

  it("puts a given name in the create form, keeping its colour and dropping the earlier refusal", async () => {
    const { store } = harness({ create: () => Promise.reject(refused("TAG_NAME_TAKEN")) })
    await store.open(groupId)
    store.startCreate("alpha")
    store.change({ ...store.form.value!, color: "#15803d" })
    await store.save()
    expect(store.formErrors.value.name).toBe(TAG_MESSAGES.nameTaken)

    store.startCreate("groceries")

    expect(store.form.value).toMatchObject({ id: null, name: "groceries", color: "#15803d" })
    expect(store.formErrors.value.name).toBeNull()
    expect(store.unsaved.value).toBe(true)
  })

  it("keeps a refused create's name and why when the create page opens after it", async () => {
    const { store } = harness({ create: () => Promise.reject(refused("TAG_NAME_TAKEN")) })
    await store.open(groupId)
    store.startCreate("alpha")
    await store.save()

    store.startCreate()

    expect(store.form.value?.name).toBe("alpha")
    expect(store.formErrors.value.name).toBe(TAG_MESSAGES.nameTaken)
  })

  it("keeps the create form when the group changes, and creates the tag in the new group", async () => {
    const { store, calls } = harness()
    await store.open(groupId)
    store.startCreate()
    store.change({ ...store.form.value!, name: "Errands" })
    await store.open("g-2")
    expect(store.form.value).toMatchObject({ id: null, name: "Errands" })
    store.change({ ...store.form.value!, color: "#15803d" })
    expect((await store.save())?.name).toBe("Errands")
    expect(calls).toEqual([{
      name: "create",
      input: { groupId: "g-2", id: "new-1", name: "Errands", color: "#15803d" },
    }])
  })

  it("drops an edited tag's form when the group changes, since the tag is in the old group", async () => {
    const { store } = harness()
    await store.open(groupId)
    store.startEdit("b")
    await store.open("g-2")
    expect(store.form.value).toBeNull()
  })

  it("counts a changed name or colour as unsaved, and puts the saved values back on revert", async () => {
    const { store } = harness()
    await store.open(groupId)
    store.startEdit("b")
    expect(store.unsaved.value).toBe(false)
    store.change({ ...store.form.value!, color: "#b91c1c" })
    expect(store.unsaved.value).toBe(true)
    store.revert()
    expect(store.form.value).toMatchObject({ id: "b", name: "Beta", color: "#4b5563" })
    expect(store.unsaved.value).toBe(false)
  })

  it("keeps unsaved changes when the tag is opened again, and follows the tag when nothing changed", async () => {
    const { store } = harness()
    await store.open(groupId)
    store.startEdit("b")
    store.change({ ...store.form.value!, name: "Typed" })
    store.startEdit("b")
    expect(store.form.value?.name).toBe("Typed")

    store.revert()
    store.tags.value = [item("b", "Renamed elsewhere", 2), item("a", "alpha")]
    store.startEdit("b")
    expect(store.form.value).toMatchObject({ name: "Renamed elsewhere", version: 2 })
  })

  it("refuses an empty name without calling the server", async () => {
    const { store, calls } = harness()
    await store.open(groupId)
    store.startCreate()
    expect(await store.save()).toBeNull()
    expect(store.formErrors.value.name).toBe(TAG_MESSAGES.nameRequired)
    expect(calls).toEqual([])
  })

  it("renames a tag at the version the person opened", async () => {
    const { store, calls } = harness()
    await store.open(groupId)
    store.startEdit("b")
    store.change({ ...store.form.value!, name: "Gamma" })
    await store.save()
    expect(calls[0]).toEqual({
      name: "update",
      input: { groupId, id: "b", name: "Gamma", color: "#4b5563", version: 1 },
    })
  })

  it("puts a taken name on the name field and keeps the form open", async () => {
    const { store } = harness({ create: () => Promise.reject(refused("TAG_NAME_TAKEN")) })
    await store.open(groupId)
    store.startCreate()
    store.change({ ...store.form.value!, name: "alpha" })
    expect(await store.save()).toBeNull()
    expect(store.formErrors.value.name).toBe(TAG_MESSAGES.nameTaken)
    expect(store.form.value).not.toBeNull()
  })

  it("reads again when the tag moved on, and shows it as it is now with a message", async () => {
    let reads = 0
    const { store } = harness({
      fetchList: () => (reads++, Promise.resolve([item("a", reads > 1 ? "Alpha 2" : "alpha", 5)])),
      update: () => Promise.reject(refused("VERSION_CONFLICT")),
    })
    await store.open(groupId)
    store.startEdit("a")
    store.change({ ...store.form.value!, name: "Mine" })
    expect(await store.save()).toBeNull()
    expect(store.formErrors.value.form).toBe(TAG_MESSAGES.conflict)
    expect(store.form.value).toMatchObject({ id: "a", name: "Alpha 2", version: 5 })
    expect(store.unsaved.value).toBe(false)
    expect(reads).toBe(2)
  })

  it("closes the editor and says the tag was deleted when a rename finds it gone", async () => {
    let reads = 0
    const { store } = harness({
      fetchList: () => Promise.resolve(reads++ ? [item("b", "Beta")] : [item("a"), item("b")]),
      update: () => Promise.reject(refused("TAG_NOT_FOUND")),
    })
    await store.open(groupId)
    store.startEdit("a")
    expect(await store.save()).toBeNull()
    expect(store.formErrors.value.form).toBe(TAG_MESSAGES.gone)
    expect(store.form.value).toBeNull()
    expect(store.tags.value.map((tag) => tag.id)).toEqual(["b"])
  })

  it("deletes a tag at its version, drops it from the list and closes its editor", async () => {
    const { store, calls } = harness()
    await store.open(groupId)
    store.startEdit("a")
    expect(await store.remove("a")).toBe(true)
    expect(store.form.value).toBeNull()
    expect(calls).toEqual([{ name: "delete", input: { groupId, id: "a", version: 1 } }])
    expect(store.tags.value.map((tag) => tag.id)).toEqual(["b"])
  })

  it("says the tag is gone when a delete finds it deleted", async () => {
    const { store } = harness({ delete: () => Promise.reject(refused("TAG_NOT_FOUND")) })
    await store.open(groupId)
    expect(await store.remove("a")).toBe(false)
    expect(store.listError.value).toBe(TAG_MESSAGES.gone)
  })

  it("clears the list's message once a later rename goes through", async () => {
    const { store } = harness({ delete: () => Promise.reject(refused("TAG_NOT_FOUND")) })
    await store.open(groupId)
    await store.remove("a")
    store.startEdit("b")
    store.change({ ...store.form.value!, name: "Bravo" })
    expect(await store.save()).not.toBeNull()
    expect(store.listError.value).toBeNull()
  })

  it("clears the list's message once a later create goes through", async () => {
    const { store } = harness({ delete: () => Promise.reject(refused("TAG_NOT_FOUND")) })
    await store.open(groupId)
    await store.remove("a")
    store.startCreate("Cherry")
    expect(await store.save()).not.toBeNull()
    expect(store.listError.value).toBeNull()
  })

  it("keeps the list's message when a later save fails", async () => {
    const { store } = harness({
      delete: () => Promise.reject(refused("TAG_NOT_FOUND")),
      update: () => Promise.reject(refused("TAG_NAME_TAKEN")),
    })
    await store.open(groupId)
    await store.remove("a")
    store.startEdit("b")
    store.change({ ...store.form.value!, name: "Bravo" })
    expect(await store.save()).toBeNull()
    expect(store.listError.value).toBe(TAG_MESSAGES.gone)
  })

  describe("answers that arrive after the person left the group", () => {
    const other = (id: string) => ({ ...item(id), groupId: "g-2" })

    it("drops a save answered after another group opened", async () => {
      const answer = Promise.withResolvers<{ tag: TagItem }>()
      const { store } = harness({
        update: () => answer.promise,
        fetchList: (forGroup) => Promise.resolve(forGroup === groupId ? [item("a")] : [other("z")]),
      })
      await store.open(groupId)
      store.startEdit("a")
      store.change({ ...store.form.value!, name: "Renamed" })
      const saved = store.save()
      await store.open("g-2")

      answer.resolve({ tag: item("a", "Renamed", 2) })

      expect(await saved).toBeNull()
      expect(store.tags.value.map((tag) => tag.id)).toEqual(["z"])
      expect(store.form.value).toBeNull()
    })

    it("shows no error and rereads nothing for a save refused after another group opened", async () => {
      const answer = Promise.withResolvers<{ tag: TagItem }>()
      let reads = 0
      const { store } = harness({
        update: () => answer.promise,
        fetchList: () => {
          reads++
          return Promise.resolve([item("a")])
        },
      })
      await store.open(groupId)
      store.startEdit("a")
      const saved = store.save()
      await store.open("g-2")
      const readsBefore = reads

      answer.reject(refused("VERSION_CONFLICT"))

      expect(await saved).toBeNull()
      expect(store.formErrors.value).toEqual({ name: null, form: null })
      expect(reads).toBe(readsBefore)
    })

    it("lets a save in the new group run, and keeps its flag when the old save ends", async () => {
      const old = Promise.withResolvers<{ tag: TagItem }>()
      const fresh = Promise.withResolvers<{ tag: TagItem }>()
      const { store } = harness({
        update: () => old.promise,
        create: () => fresh.promise,
      })
      await store.open(groupId)
      store.startEdit("a")
      const saved = store.save()
      await store.open("g-2")
      expect(store.saving.value).toBe(false)
      store.startCreate("Fresh")
      const savedInNew = store.save()

      old.resolve({ tag: item("a") })
      await saved

      expect(store.saving.value).toBe(true)
      fresh.resolve({ tag: item("x") })
      expect((await savedInNew)?.id).toBe("x")
      expect(store.saving.value).toBe(false)
    })

    it("drops a delete answered after another group opened", async () => {
      const answer = Promise.withResolvers<unknown>()
      const { store } = harness({
        delete: () => answer.promise,
        fetchList: () => Promise.resolve([item("a")]),
      })
      await store.open(groupId)
      const removed = store.remove("a")
      await store.open("g-2")

      answer.resolve({})

      expect(await removed).toBe(false)
      expect(store.tags.value.map((tag) => tag.id)).toEqual(["a"])
    })

    it("shows no error and rereads nothing for a delete refused after another group opened", async () => {
      const answer = Promise.withResolvers<unknown>()
      let reads = 0
      const { store } = harness({
        delete: () => answer.promise,
        fetchList: () => {
          reads++
          return Promise.resolve([item("a")])
        },
      })
      await store.open(groupId)
      const removed = store.remove("a")
      await store.open("g-2")
      const readsBefore = reads

      answer.reject(refused("TAG_NOT_FOUND"))

      expect(await removed).toBe(false)
      expect(store.listError.value).toBeNull()
      expect(reads).toBe(readsBefore)
    })

    it("keeps another tag's form when a save ends in the same group", async () => {
      const answer = Promise.withResolvers<{ tag: TagItem }>()
      const { store } = harness({
        update: () => answer.promise,
        fetchList: () => Promise.resolve([item("a"), item("b")]),
      })
      await store.open(groupId)
      store.startEdit("a")
      const saved = store.save()
      store.startEdit("b")

      answer.resolve({ tag: item("a", "Saved", 2) })

      expect((await saved)?.name).toBe("Saved")
      expect(store.tags.value.find((tag) => tag.id === "a")?.name).toBe("Saved")
      expect(store.form.value?.id).toBe("b")
    })

    it("keeps another tag's form when a save is refused in the same group", async () => {
      const answer = Promise.withResolvers<{ tag: TagItem }>()
      const { store } = harness({
        update: () => answer.promise,
        fetchList: () => Promise.resolve([item("a"), item("b")]),
      })
      await store.open(groupId)
      store.startEdit("a")
      const saved = store.save()
      store.startEdit("b")

      answer.reject(refused("TAG_NAME_TAKEN"))

      expect(await saved).toBeNull()
      expect(store.form.value?.id).toBe("b")
      expect(store.formErrors.value).toEqual({ name: null, form: null })
    })
  })

  describe("refresh after a failed read", () => {
    it("clears listError when refresh succeeds after open failed", async () => {
      let fail = true
      const { store } = harness({
        fetchList: () =>
          fail ? Promise.reject(new Error("network")) : Promise.resolve([item("a", "Alpha")]),
      })
      await store.open("g-1")
      expect(store.listError.value).not.toBeNull()

      fail = false
      await store.refresh()

      expect(store.listError.value).toBeNull()
      expect(store.tags.value.map((tag) => tag.id)).toEqual(["a"])
    })

    it("leaves group B's listError and tags alone when group A's refresh succeeds late", async () => {
      const reads = new Map<string, PromiseWithResolvers<TagItem[]>>()
      const { store } = harness({
        fetchList: (forGroup) => {
          const d = Promise.withResolvers<TagItem[]>()
          reads.set(forGroup, d)
          return d.promise
        },
      })
      const openingA = store.open("g-1")
      const refreshA = store.refresh()
      await new Promise((resolve) => setTimeout(resolve, 0))
      reads.get("g-1")!.resolve([item("a")])
      await openingA

      const openingB = store.open("g-2")
      reads.get("g-2")!.reject(new Error("b failed"))
      await openingB
      const errorB = store.listError.value
      expect(errorB).not.toBeNull()

      reads.get("g-1")!.resolve([item("a-late")])
      await refreshA

      expect(store.listError.value).toEqual(errorB)
      expect(store.tags.value).toEqual([])
    })
  })
})

describe("reading the open tags again", () => {
  it("rejects when the read fails", async () => {
    let fail = false
    const { store } = harness({
      fetchList: () => fail ? Promise.reject(new Error("down")) : Promise.resolve([]),
    })
    await store.open(groupId)
    fail = true

    await expect(store.refresh()).rejects.toThrow("down")
  })
})
