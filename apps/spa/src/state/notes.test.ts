import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { RealtimeRequestError } from "@spy4x/realtime"
import {
  createNotesStore,
  NOTE_MESSAGES,
  type NoteItem,
  type NotePage,
  type NotesDependencies,
  restoreWhileReachable,
} from "./notes.ts"
import { languages } from "../i18n.ts"
import { messageText } from "@ui/shell/message.ts"

const groupId = "g-1"

function item(id: string, version = 1, title = id): NoteItem {
  return {
    id,
    groupId,
    title,
    body: "",
    tagIds: [],
    version,
    changeSequence: "1",
    createdByUserId: 1,
    updatedByUserId: 1,
    createdAt: "2026-10-02T00:00:00.000Z",
    updatedAt: "2026-10-02T00:00:00.000Z",
  }
}

function conflict(currentVersion: number) {
  return new RealtimeRequestError("conflict", "The note was changed by someone else", {
    code: "VERSION_CONFLICT",
    currentVersion,
  })
}

function notFound() {
  return new RealtimeRequestError("not_found", "Note not found", { code: "NOTE_NOT_FOUND" })
}

function harness(overrides: {
  pages?: NotePage[]
  update?: () => Promise<{ note: NoteItem }>
  delete?: () => ReturnType<NotesDependencies["delete"]>
  get?: () => Promise<{ note: NoteItem }>
  locate?: (id: string) => Promise<{ groupId: string }>
  create?: () => Promise<{ note: NoteItem }>
  move?: () => Promise<{ notes: NoteItem[] }>
  restore?: () => Promise<{ note: NoteItem }>
  deletedPages?: NotePage[]
} = {}) {
  const pages = [...(overrides.pages ?? [])]
  const deletedPages = [...(overrides.deletedPages ?? [])]
  const reads: { groupId: string; cursor: string | null }[] = []
  const deletedReads: string[] = []
  const calls: { name: string; input: unknown }[] = []
  let ids = 0
  const store = createNotesStore({
    fetchPage(forGroup, cursor, deleted) {
      if (deleted) {
        deletedReads.push(forGroup)
        return Promise.resolve(deletedPages.shift() ?? { notes: [], nextCursor: null })
      }
      reads.push({ groupId: forGroup, cursor })
      return Promise.resolve(pages.shift() ?? { notes: [], nextCursor: null })
    },
    get(forGroup, id) {
      calls.push({ name: "get", input: { groupId: forGroup, id } })
      return overrides.get?.() ?? Promise.resolve({ note: item(id) })
    },
    locate(id) {
      calls.push({ name: "locate", input: { id } })
      return overrides.locate?.(id) ?? Promise.reject(notFound())
    },
    create(input) {
      calls.push({ name: "create", input })
      return overrides.create?.() ??
        Promise.resolve({ note: { ...item(input.id), title: input.title } })
    },
    update(input) {
      calls.push({ name: "update", input })
      return overrides.update?.() ??
        Promise.resolve({ note: { ...item(input.id, input.version + 1), title: input.title } })
    },
    delete(input) {
      calls.push({ name: "delete", input })
      return overrides.delete?.() ?? Promise.resolve({})
    },
    restore(input) {
      calls.push({ name: "restore", input })
      return overrides.restore?.() ?? Promise.resolve({ note: item(input.id, 3) })
    },
    move(input) {
      calls.push({ name: "move", input })
      return overrides.move?.() ?? Promise.resolve({ notes: [] })
    },
    newId: () => `new-${++ids}`,
  })
  return { store, reads, deletedReads, calls }
}

describe("notes store", () => {
  it("shows the notes the device holds while the read is still running", async () => {
    let answer: (page: NotePage) => void = () => {}
    const store = createNotesStore({
      fetchPage: () => new Promise<NotePage>((resolve) => (answer = resolve)),
      get: () => Promise.reject(new Error("unused")),
      create: () => Promise.reject(new Error("unused")),
      update: () => Promise.reject(new Error("unused")),
      delete: () => Promise.reject(new Error("unused")),
      restore: () => Promise.reject(new Error("unused")),
      move: () => Promise.reject(new Error("unused")),
      newId: () => "id",
      readLocal: () => Promise.resolve([item("cached")]),
    })

    const opening = store.open(groupId, null)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(store.notes.value.map((note) => note.id)).toEqual(["cached"])
    expect(store.loading.value).toBe(true)

    answer({ notes: [item("fresh")], nextCursor: null })
    await opening
    expect(store.notes.value.map((note) => note.id)).toEqual(["fresh"])
  })

  describe("when another group opens while the previous group's read still runs", () => {
    /** A store whose reads and device copies answer only when the test says so. */
    function switching() {
      const reads = new Map<string, PromiseWithResolvers<NotePage>>()
      const copies = new Map<string, PromiseWithResolvers<NoteItem[]>>()
      const store = createNotesStore({
        fetchPage: (forGroup) =>
          reads.set(forGroup, Promise.withResolvers()).get(forGroup)!.promise,
        get: () => Promise.reject(new Error("unused")),
        create: () => Promise.reject(new Error("unused")),
        update: () => Promise.reject(new Error("unused")),
        delete: () => Promise.reject(new Error("unused")),
        restore: () => Promise.reject(new Error("unused")),
        move: () => Promise.reject(new Error("unused")),
        newId: () => "id",
        readLocal: (forGroup) =>
          copies.set(forGroup, Promise.withResolvers()).get(forGroup)!.promise,
      })
      const turn = () => new Promise((resolve) => setTimeout(resolve, 0))
      return { store, reads, copies, turn }
    }

    it("keeps the new group loading and shows its saved copy when the old read answers late", async () => {
      const { store, reads, copies, turn } = switching()
      void store.open("g-1", null)
      const opening = store.open("g-2", null)

      reads.get("g-1")!.resolve({ notes: [item("old")], nextCursor: null })
      await turn()
      copies.get("g-2")!.resolve([item("saved")])
      await turn()
      expect(store.loading.value).toBe(true)
      expect(store.notes.value.map((note) => note.id)).toEqual(["saved"])

      reads.get("g-2")!.resolve({ notes: [item("fresh")], nextCursor: null })
      await opening
      expect(store.loading.value).toBe(false)
      expect(store.notes.value.map((note) => note.id)).toEqual(["fresh"])
    })

    it("shows no error on the new group when the old read fails late", async () => {
      const { store, reads, copies, turn } = switching()
      const leaving = store.open("g-1", null)
      void store.open("g-2", null)

      reads.get("g-1")!.reject(new Error("network"))
      await leaving
      copies.get("g-2")!.resolve([item("saved")])
      await turn()

      expect(store.listError.value).toBeNull()
      expect(store.loading.value).toBe(true)
      expect(store.notes.value.map((note) => note.id)).toEqual(["saved"])
    })
  })

  describe("when a read is asked for while another still runs", () => {
    /** A store whose every read, counted per group, answers only when the test says so. */
    function controlled() {
      const reads: { groupId: string; deleted: boolean; answer: PromiseWithResolvers<NotePage> }[] =
        []
      const store = createNotesStore({
        fetchPage(forGroup, _cursor, deleted = false) {
          const answer = Promise.withResolvers<NotePage>()
          reads.push({ groupId: forGroup, deleted, answer })
          return answer.promise
        },
        get: () => Promise.reject(new Error("unused")),
        create: () => Promise.reject(new Error("unused")),
        update: () => Promise.reject(new Error("unused")),
        delete: () => Promise.reject(new Error("unused")),
        restore: () => Promise.reject(new Error("unused")),
        move: () => Promise.reject(new Error("unused")),
        newId: () => "id",
      })
      const readsOf = (forGroup: string, deleted = false) =>
        reads.filter((read) => read.groupId === forGroup && read.deleted === deleted)
      const turn = () => new Promise((resolve) => setTimeout(resolve, 0))
      const empty: NotePage = { notes: [], nextCursor: null }
      return { store, readsOf, turn, empty }
    }

    it("runs exactly one more read after it, shared by every refresh asked for meanwhile", async () => {
      const { store, readsOf, turn, empty } = controlled()
      const opening = store.open("g-1", null)
      const first = store.refresh()
      expect(store.refresh()).toBe(first)

      readsOf("g-1")[0].answer.resolve(empty)
      await turn()
      expect(readsOf("g-1")).toHaveLength(2)
      readsOf("g-1")[1].answer.resolve(empty)
      await Promise.all([opening, first])
      expect(readsOf("g-1")).toHaveLength(2)
    })

    it("reads the new group only once when a refresh was queued in the old group before a switch", async () => {
      const { store, readsOf, turn, empty } = controlled()
      void store.open("g-1", null)
      void store.refresh()
      const opening = store.open("g-2", null)

      readsOf("g-1")[0].answer.resolve(empty)
      await turn()
      readsOf("g-2")[0].answer.resolve(empty)
      await opening
      await turn()
      expect(readsOf("g-1")).toHaveLength(1)
      expect(readsOf("g-2")).toHaveLength(1)
    })

    it("keeps the new group's queued refresh when the old group's queued one settles", async () => {
      const { store, readsOf, turn, empty } = controlled()
      void store.open("g-1", null)
      void store.refresh()
      const opening = store.open("g-2", null)
      const queued = store.refresh()

      readsOf("g-1")[0].answer.resolve(empty)
      await turn()
      expect(store.refresh()).toBe(queued)
      readsOf("g-2")[0].answer.resolve(empty)
      await turn()
      expect(readsOf("g-2")).toHaveLength(2)
      readsOf("g-2")[1].answer.resolve(empty)
      await Promise.all([opening, queued])
      expect(readsOf("g-2")).toHaveLength(2)
    })

    it("shows no error on the new group when the old group's deleted notes fail to load late", async () => {
      const { store, readsOf, empty } = controlled()
      const opening = store.open("g-1", null)
      readsOf("g-1")[0].answer.resolve(empty)
      await opening
      const showing = store.setShowDeleted(true)
      void store.open("g-2", null)

      readsOf("g-1", true)[0].answer.reject(new Error("network"))
      await showing

      expect(store.listError.value).toBeNull()
    })

    it("shows an error when the deleted notes fail to load in the group still open", async () => {
      const { store, readsOf, empty } = controlled()
      const opening = store.open("g-1", null)
      readsOf("g-1")[0].answer.resolve(empty)
      await opening
      const showing = store.setShowDeleted(true)

      readsOf("g-1", true)[0].answer.reject(new Error("network"))
      await showing

      expect(store.listError.value).toBe(NOTE_MESSAGES.load)
      expect(store.showDeleted.value).toBe(true)
    })
  })

  // Picking a note of another group in the search selects that group, so the notes list opens it
  // before the note's page does; the list's read can answer after the note's.
  it("keeps a note opened while the group's list was still being read", async () => {
    let answer: (page: NotePage) => void = () => {}
    const store = createNotesStore({
      fetchPage: () => new Promise<NotePage>((resolve) => (answer = resolve)),
      get: (_group, id) => Promise.resolve({ note: item(id, 1, `Garden notes`) }),
      create: () => Promise.reject(new Error("unused")),
      update: () => Promise.reject(new Error("unused")),
      delete: () => Promise.reject(new Error("unused")),
      restore: () => Promise.reject(new Error("unused")),
      move: () => Promise.reject(new Error("unused")),
      newId: () => "id",
    })

    const list = store.open(groupId, null)
    await store.open(groupId, "garden")
    expect(store.editing.value?.title).toBe(`Garden notes`)

    answer({ notes: [item("garden", 1, `Garden notes`)], nextCursor: null })
    await list
    expect(store.editing.value?.title).toBe(`Garden notes`)
  })

  it("drops a late read of a note the person has left for another", async () => {
    let answerX: (value: { note: NoteItem }) => void = () => {}
    const store = createNotesStore({
      fetchPage: () => Promise.resolve({ notes: [item("a", 1, `A`)], nextCursor: null }),
      get: () => new Promise((resolve) => (answerX = resolve)),
      create: () => Promise.reject(new Error("unused")),
      update: () => Promise.reject(new Error("unused")),
      delete: () => Promise.reject(new Error("unused")),
      restore: () => Promise.reject(new Error("unused")),
      move: () => Promise.reject(new Error("unused")),
      newId: () => "id",
    })

    await store.open(groupId, null)
    const leaving = store.open(groupId, "x")
    await store.open(groupId, "a")
    expect(store.editing.value?.title).toBe(`A`)

    answerX({ note: item("x", 1, `X`) })
    await leaving
    expect(store.editing.value?.title).toBe(`A`)
  })

  it("reads every page of the group it opens", async () => {
    const { store, reads } = harness({
      pages: [
        { notes: [item("a")], nextCursor: "c1" },
        { notes: [item("b")], nextCursor: null },
      ],
    })

    await store.open(groupId, null)

    expect(store.notes.value.map((note) => note.id)).toEqual(["a", "b"])
    expect(reads).toEqual([{ groupId, cursor: null }, { groupId, cursor: "c1" }])
  })

  it("reads a group of more than 2,000 notes to its last page", async () => {
    const pages = Array.from({ length: 25 }, (_, page) => ({
      notes: Array.from({ length: 100 }, (_, i) => item(`n-${page}-${i}`)),
      nextCursor: page < 24 ? `c${page + 1}` : null,
    }))
    const { store } = harness({ pages })

    await store.open(groupId, null)

    expect(store.notes.value.length).toBe(2_500)
  })

  it("creates with the form's id and trimmed title, then starts a new draft with a new id", async () => {
    const { store, calls } = harness()
    await store.open(groupId, null)
    const firstId = store.draftId.value
    store.draft.value = { title: "  Plan  ", body: "b", tagIds: [] }

    await store.create()

    expect(calls).toEqual([
      { name: "create", input: { groupId, id: firstId, title: "Plan", body: "b", tagIds: [] } },
    ])
    expect(store.notes.value.map((note) => note.title)).toEqual(["Plan"])
    expect(store.draft.value).toEqual({ title: "", body: "", tagIds: [] })
    expect(store.draftId.value).not.toBe(firstId)
  })

  it("gives back the note it created, and nothing when the title is missing", async () => {
    const { store } = harness()
    await store.open(groupId, null)
    store.draft.value = { title: "Plan", body: "", tagIds: [] }
    const id = store.draftId.value

    expect((await store.create())?.id).toBe(id)

    store.draft.value = { title: " ", body: "", tagIds: [] }
    expect(await store.create()).toBe(null)
  })

  it("puts a missing title error on the title and sends nothing", async () => {
    const { store, calls } = harness()
    await store.open(groupId, null)
    store.draft.value = { title: "   ", body: "b", tagIds: [] }

    await store.create()

    expect(store.createErrors.value).toEqual({ title: NOTE_MESSAGES.titleRequired, form: null })
    expect(calls).toEqual([])
  })

  it("hands the screen the plan's refusal when the group is at its note cap", async () => {
    const refusal = {
      code: "PLAN_LIMIT_REACHED",
      entitlement: "maxNotes",
      limit: 10,
      canUpgrade: false,
    }
    const { store } = harness({
      create: () =>
        Promise.reject(new RealtimeRequestError("forbidden", "The note limit is reached", refusal)),
    })
    await store.open(groupId, null)
    store.draft.value = { title: "Eleventh", body: "", tagIds: [] }

    expect(await store.create()).toBe(null)

    expect(store.createErrors.value).toEqual({
      title: null,
      form: { text: "The note limit is reached" },
      plan: refusal,
    })
    expect(store.draft.value.title).toBe("Eleventh")
  })

  it("shows a title the server refused under the title, in the page's language", async () => {
    const refused = new RealtimeRequestError("bad_request", "Note title is too long", {
      code: "INVALID_REQUEST",
    }, {
      reason: "INVALID_REQUEST",
      fields: { title: { code: "maxLength", values: { rule: 200 } } },
    })
    const { store } = harness({ create: () => Promise.reject(refused) })
    await store.open(groupId, null)
    store.draft.value = { title: "Long", body: "", tagIds: [] }
    expect(await languages.use("ru")).toBe(true)
    try {
      expect(await store.create()).toBe(null)
      expect(messageText(languages.translator.value, store.createErrors.value.title)).toBe(
        "Не больше 200 символов.",
      )
    } finally {
      await languages.use("en")
    }

    expect(messageText(languages.translator.value, store.createErrors.value.title)).toBe(
      "Use at most 200 characters.",
    )
    expect(store.createErrors.value.form).toBeNull()
    expect(store.createErrors.value.plan).toBeNull()
  })

  it("saves the edit with the version it started from", async () => {
    const { store, calls } = harness({ pages: [{ notes: [item("a", 4)], nextCursor: null }] })
    await store.open(groupId, "a")
    store.editing.value = { ...store.editing.value!, title: "New title" }

    expect(await store.save()).toBe(true)

    expect(calls).toEqual([
      {
        name: "update",
        input: { groupId, id: "a", title: "New title", body: "", tagIds: [], version: 4 },
      },
    ])
    expect(store.notes.value[0].version).toBe(5)
  })

  it("keeps the saved note open, with nothing unsaved, so a second save sends the new version", async () => {
    const { store, calls } = harness({ pages: [{ notes: [item("a", 4)], nextCursor: null }] })
    await store.open(groupId, "a")
    store.editing.value = { ...store.editing.value!, title: "New title" }

    expect(await store.save()).toBe(true)

    expect(store.editing.value?.id).toBe("a")
    expect(store.editing.value?.version).toBe(5)
    expect(store.editing.value?.base.title).toBe("New title")
    expect(store.unsaved.value).toBe(false)

    store.editing.value = { ...store.editing.value!, title: "Newer title" }
    expect(await store.save()).toBe(true)
    expect(calls[1]).toEqual({
      name: "update",
      input: { groupId, id: "a", title: "Newer title", body: "", tagIds: [], version: 5 },
    })
  })

  it("keeps the typed text and flags a conflict when the note moved on", async () => {
    const { store } = harness({
      pages: [{ notes: [item("a", 1)], nextCursor: null }],
      update: () => Promise.reject(conflict(2)),
    })
    await store.open(groupId, "a")
    store.editing.value = { ...store.editing.value!, title: "Mine" }

    expect(await store.save()).toBe(false)

    expect(store.editing.value).toMatchObject({ title: "Mine", version: 1, conflict: true })
    expect(store.editErrors.value.form).toBe(NOTE_MESSAGES.conflict)
  })

  it("keeps edits made during a failed conflict reload and clears the error on retry", async () => {
    const read = Promise.withResolvers<{ note: NoteItem }>()
    const reads = [read.promise]
    const { store } = harness({
      pages: [{ notes: [item("a")], nextCursor: null }],
      update: () => Promise.reject(conflict(2)),
      get: () => reads.shift() ?? Promise.resolve({ note: item("a", 2, "Theirs") }),
    })
    await store.open(groupId, "a")
    store.editing.value = { ...store.editing.value!, title: "Mine" }
    await store.save()

    const reload = store.reloadLatest()
    store.editing.value = { ...store.editing.value!, body: "Still typing" }
    read.reject(new Error("offline"))
    await reload

    expect(store.editing.value).toMatchObject({
      id: "a",
      title: "Mine",
      body: "Still typing",
      version: 1,
      conflict: true,
    })
    expect(store.unsaved.value).toBe(true)
    expect(store.editErrors.value.form).toBe(NOTE_MESSAGES.load)
    expect(store.listError.value).toBeNull()

    await store.reloadLatest()
    expect(store.editing.value?.title).toBe("Theirs")
    expect(store.unsaved.value).toBe(false)
    expect(store.editErrors.value.form).toBeNull()
  })

  it("clears the previous edit when opening another note fails", async () => {
    const { store } = harness({
      pages: [{ notes: [item("a")], nextCursor: null }],
      get: () => Promise.reject(new Error("offline")),
    })
    await store.open(groupId, "a")
    await store.open(groupId, "b")

    expect(store.editing.value).toBeNull()
    expect(store.listError.value).toBe(NOTE_MESSAGES.load)
  })

  it("starts the edit again from the latest version when asked", async () => {
    const { store } = harness({
      pages: [{ notes: [item("a", 1)], nextCursor: null }],
      update: () => Promise.reject(conflict(2)),
      get: () => Promise.resolve({ note: item("a", 2, "Theirs") }),
    })
    await store.open(groupId, "a")
    await store.save()

    await store.reloadLatest()

    expect(store.editing.value).toEqual({
      id: "a",
      title: "Theirs",
      body: "",
      tagIds: [],
      version: 2,
      conflict: false,
      base: { title: "Theirs", body: "", tagIds: [] },
    })
    expect(store.editErrors.value).toEqual({ title: null, form: null })
  })

  it("rereads the list when a delete was refused for a stale version", async () => {
    const { store, reads } = harness({
      pages: [
        { notes: [item("a", 1)], nextCursor: null },
        { notes: [item("a", 2, "Changed")], nextCursor: null },
      ],
      delete: () => Promise.reject(conflict(2)),
    })
    await store.open(groupId, null)

    await store.remove(store.notes.value[0])

    expect(store.listError.value).toBe(NOTE_MESSAGES.deleteConflict)
    expect(reads.length).toBe(2)
    expect(store.notes.value.map((note) => note.title)).toEqual(["Changed"])
  })

  it("deletes the open note and says so, so the page can leave it", async () => {
    const { store, calls } = harness({ pages: [{ notes: [item("a", 3)], nextCursor: null }] })
    await store.open(groupId, "a")

    expect(await store.remove(store.notes.value[0])).toBe(true)

    expect(calls).toEqual([{ name: "delete", input: { groupId, id: "a", version: 3 } }])
    expect(store.editing.value).toBe(null)
    expect(store.notes.value).toEqual([])
  })

  it("flags a conflict on the open note when its delete was refused for a stale version", async () => {
    const { store } = harness({
      pages: [{ notes: [item("a", 1)], nextCursor: null }, {
        notes: [item("a", 2)],
        nextCursor: null,
      }],
      delete: () => Promise.reject(conflict(2)),
    })
    await store.open(groupId, "a")

    expect(await store.remove(store.notes.value[0])).toBe(false)

    expect(store.editing.value).toMatchObject({ id: "a", conflict: true })
  })

  it("marks a note that is not in the open group as missing, with no list error", async () => {
    const { store } = harness({
      pages: [{ notes: [item("a")], nextCursor: null }],
      get: () =>
        Promise.reject(
          new RealtimeRequestError("not_found", "Note not found", { code: "NOTE_NOT_FOUND" }),
        ),
    })

    await store.open(groupId, "elsewhere")

    expect(store.missing.value).toBe(true)
    expect(store.editing.value).toBe(null)
    expect(store.listError.value).toBe(null)

    await store.open(groupId, "a")
    expect(store.missing.value).toBe(false)
  })

  it("names the other group of a note that is in one of the person's groups, and stays missing", async () => {
    const { store, calls } = harness({
      pages: [{ notes: [item("a")], nextCursor: null }],
      get: () => Promise.reject(notFound()),
      locate: () => Promise.resolve({ groupId: "g-2" }),
    })

    await store.open(groupId, "elsewhere")

    expect(calls.filter((call) => call.name === "locate")).toEqual([
      { name: "locate", input: { id: "elsewhere" } },
    ])
    expect(store.elsewhere.value).toBe("g-2")
    expect(store.missing.value).toBe(true)
    expect(store.editing.value).toBe(null)
  })

  it("names no group when the lookup finds none, or cannot be asked", async () => {
    const lookups = [
      () => Promise.reject(notFound()),
      () => Promise.reject(new TypeError("offline")),
      () => Promise.resolve({ groupId }),
    ]
    for (const locate of lookups) {
      const { store } = harness({
        pages: [{ notes: [], nextCursor: null }],
        get: () => Promise.reject(notFound()),
        locate,
      })

      await store.open(groupId, "elsewhere")

      expect(store.elsewhere.value).toBe(null)
      expect(store.missing.value).toBe(true)
    }
  })

  it("ignores a late lookup for a note that is no longer the one being opened", async () => {
    let answer!: (found: { groupId: string }) => void
    const late = new Promise<{ groupId: string }>((resolve) => answer = resolve)
    const { store } = harness({
      pages: [{ notes: [item("a")], nextCursor: null }],
      get: () => Promise.reject(notFound()),
      locate: () => late,
    })
    await store.open(groupId, null)
    const gone = store.open(groupId, "gone")
    await new Promise((resolve) => setTimeout(resolve, 0)) // the lookup is now on its way
    await store.open(groupId, "a")

    answer({ groupId: "g-2" })
    await gone

    expect(store.editing.value?.id).toBe("a")
    expect(store.missing.value).toBe(false)
    expect(store.elsewhere.value).toBe(null)
  })

  it("keeps the open note when a read of an earlier note fails late", async () => {
    let fail!: (cause: unknown) => void
    const reads = [new Promise<{ note: NoteItem }>((_, reject) => fail = reject)]
    const { store, calls } = harness({
      pages: [{ notes: [item("a")], nextCursor: null }],
      get: () => reads.shift() ?? Promise.resolve({ note: item("a") }),
    })
    await store.open(groupId, null)
    const gone = store.open(groupId, "gone")
    await store.open(groupId, "a")

    fail(notFound())
    await gone

    expect(store.editing.value?.id).toBe("a")
    expect(store.missing.value).toBe(false)
    expect(calls.some((call) => call.name === "locate")).toBe(false)
  })

  it("drops the other group when another note opens", async () => {
    const { store } = harness({
      pages: [{ notes: [item("a")], nextCursor: null }],
      get: () => Promise.reject(notFound()),
      locate: () => Promise.resolve({ groupId: "g-2" }),
    })
    await store.open(groupId, "elsewhere")

    await store.open(groupId, "a")

    expect(store.elsewhere.value).toBe(null)
    expect(store.missing.value).toBe(false)
  })

  it("counts typed text as unsaved until it is saved, created or discarded", async () => {
    const { store } = harness({ pages: [{ notes: [item("a", 4)], nextCursor: null }] })
    await store.open(groupId, null)
    expect(store.unsaved.value).toBe(false)
    store.draft.value = { title: "Half", body: "", tagIds: [] }
    expect(store.unsaved.value).toBe(true)
    store.discardDraft()
    expect(store.unsaved.value).toBe(false)

    await store.open(groupId, "a")
    expect(store.unsaved.value).toBe(false)
    store.editing.value = { ...store.editing.value!, title: "Changed" }
    expect(store.unsaved.value).toBe(true)
    store.editing.value = { ...store.editing.value!, title: "a" }
    expect(store.unsaved.value).toBe(false)
    store.editing.value = { ...store.editing.value!, body: "Typed text" }
    expect(store.unsaved.value).toBe(true)
    store.editing.value = { ...store.editing.value!, body: "" }
    store.editing.value = { ...store.editing.value!, title: "Changed" }
    await store.save()
    expect(store.unsaved.value).toBe(false)
  })

  it("counts a changed tag choice as unsaved, on a new note and on an open one", async () => {
    const { store } = harness({ pages: [{ notes: [item("a", 4)], nextCursor: null }] })
    await store.open(groupId, null)
    store.draft.value = { title: "", body: "", tagIds: ["t-1"] }
    expect(store.unsaved.value).toBe(true)
    store.discardDraft()

    await store.open(groupId, "a")
    expect(store.unsaved.value).toBe(false)
    store.editing.value = { ...store.editing.value!, tagIds: ["t-1"] }
    expect(store.unsaved.value).toBe(true)
    store.editing.value = { ...store.editing.value!, tagIds: [] }
    expect(store.unsaved.value).toBe(false)
  })

  it("keeps the typed text unsaved while the note is flagged as changed by someone else", async () => {
    const { store } = harness({ pages: [{ notes: [item("a", 1)], nextCursor: null }] })
    await store.open(groupId, "a")
    expect(store.unsaved.value).toBe(false)

    store.editing.value = { ...store.editing.value!, conflict: true }

    expect(store.unsaved.value).toBe(true)
  })

  it("does not count another member's change to the open note as the person's own edit", async () => {
    const { store } = harness({
      pages: [{ notes: [item("a", 1)], nextCursor: null }, {
        notes: [item("a", 2, "Theirs")],
        nextCursor: null,
      }],
    })
    await store.open(groupId, "a")

    await store.refresh()

    expect(store.unsaved.value).toBe(false)
  })

  it("forgets the previous group's notes and draft when another group opens", async () => {
    const { store, reads } = harness({ pages: [{ notes: [item("a")], nextCursor: null }] })
    await store.open(groupId, null)
    store.draft.value = { title: "Half typed", body: "", tagIds: [] }

    await store.open("g-2", null)

    expect(store.notes.value).toEqual([])
    expect(store.draft.value).toEqual({ title: "", body: "", tagIds: [] })
    expect(reads.map((read) => read.groupId)).toEqual([groupId, "g-2"])
  })

  describe("moving notes", () => {
    const pages = [{ notes: [item("a"), item("b"), item("c")], nextCursor: null }]

    it("moves the ticked notes, takes them off the list and closes the open one", async () => {
      const { store, calls } = harness({ pages })
      await store.open(groupId, "a")

      expect(await store.move("g-2", ["a", "b"])).toBe(true)

      expect(calls.at(-1)).toEqual({
        name: "move",
        input: { groupId, toGroupId: "g-2", noteIds: ["a", "b"] },
      })
      expect(store.notes.value.map((note) => note.id)).toEqual(["c"])
      expect(store.editing.value).toBe(null)
      expect(store.moveError.value).toBe(null)
    })

    it("asks for a tick and sends nothing when no note is selected", async () => {
      const { store, calls } = harness({ pages })
      await store.open(groupId, null)

      expect(await store.move("g-2", [])).toBe(false)

      expect(store.moveError.value).toBe(NOTE_MESSAGES.moveNone)
      expect(calls).toEqual([])
      expect(store.notes.value).toHaveLength(3)
    })

    it("refuses to move a note with unsaved changes, keeping the typed text", async () => {
      const { store, calls } = harness({ pages })
      await store.open(groupId, "a")
      store.editing.value = { ...store.editing.value!, title: "Typed but not saved" }

      expect(await store.move("g-2", ["a"])).toBe(false)

      expect(store.moveError.value).toBe(NOTE_MESSAGES.moveUnsaved)
      expect(calls.filter((call) => call.name === "move")).toEqual([])
      expect(store.editing.value?.title).toBe("Typed but not saved")
      expect(store.notes.value).toHaveLength(3)
    })

    it("keeps the list and shows the server's refusal when the move is refused", async () => {
      const { store } = harness({
        pages,
        move: () => Promise.reject(new RealtimeRequestError("forbidden", "Not an editor there")),
      })
      await store.open(groupId, null)

      expect(await store.move("g-2", ["a"])).toBe(false)

      expect(store.moveError.value).toEqual({ text: "Not an editor there" })
      expect(store.notes.value).toHaveLength(3)
    })

    it("says moving needs a connection when the socket is down, and keeps the list", async () => {
      const { store } = harness({
        pages,
        move: () => Promise.reject(new TypeError("Failed to fetch")),
      })
      await store.open(groupId, null)

      expect(await store.move("g-2", ["a"])).toBe(false)

      expect(store.moveError.value).toBe(NOTE_MESSAGES.moveOffline)
      expect(store.notes.value).toHaveLength(3)
    })

    it("refuses a second move while the first is still on its way", async () => {
      let settle: () => void = () => {}
      const { store, calls } = harness({
        pages,
        move: () => new Promise((resolve) => (settle = () => resolve({ notes: [] }))),
      })
      await store.open(groupId, null)

      const first = store.move("g-2", ["a"])
      expect(store.moving.value).toBe(true)
      expect(await store.move("g-2", ["b"])).toBe(false)
      settle()
      expect(await first).toBe(true)

      expect(calls.filter((call) => call.name === "move")).toHaveLength(1)
      expect(store.moving.value).toBe(false)
    })

    it("rereads the list when a ticked note is no longer there", async () => {
      const { store, reads } = harness({
        pages: [...pages, { notes: [item("c")], nextCursor: null }],
        move: () =>
          Promise.reject(
            new RealtimeRequestError("not_found", "gone", { code: "NOTE_NOT_FOUND" }),
          ),
      })
      await store.open(groupId, null)

      expect(await store.move("g-2", ["a"])).toBe(false)

      expect(store.moveError.value).toBe(NOTE_MESSAGES.moveGone)
      expect(reads).toHaveLength(2)
      expect(store.notes.value.map((note) => note.id)).toEqual(["c"])
    })
  })
  describe("restoring deleted notes", () => {
    const planRefused = () =>
      new RealtimeRequestError("forbidden", "This group's plan holds 10 notes", {
        code: "PLAN_LIMIT_REACHED",
        entitlement: "maxNotes",
        limit: 10,
        canUpgrade: true,
      })

    it("offers Undo for eight seconds after a delete, for the note that was deleted", async () => {
      const { store } = harness({ pages: [{ notes: [item("a", 2, "Plan")], nextCursor: null }] })
      await store.open(groupId, null)
      const before = Date.now()

      await store.remove({ id: "a", version: 2 })

      expect(store.undo.value?.id).toBe("a")
      expect(store.undo.value?.title).toBe("Plan")
      expect(store.undo.value!.until - before).toBeGreaterThanOrEqual(8_000)
      expect(store.undo.value!.until - Date.now()).toBeLessThanOrEqual(8_000)
    })

    it("offers no Undo for a delete that was refused", async () => {
      const { store } = harness({
        pages: [{ notes: [item("a")], nextCursor: null }],
        delete: () => Promise.reject(conflict(2)),
      })
      await store.open(groupId, null)

      await store.remove({ id: "a", version: 1 })

      expect(store.undo.value).toBe(null)
    })

    it("undoes a delete: restores the note, puts it back in the list and ends the offer", async () => {
      const { store, calls } = harness({
        pages: [{ notes: [item("a", 2, "Plan")], nextCursor: null }],
      })
      await store.open(groupId, null)
      await store.remove({ id: "a", version: 2 })
      expect(store.notes.value).toEqual([])

      expect(await store.undoDelete()).toBe(true)

      expect(calls.filter((call) => call.name === "restore")).toEqual([
        { name: "restore", input: { groupId, id: "a" } },
      ])
      expect(store.notes.value.map((note) => note.id)).toEqual(["a"])
      expect(store.undo.value).toBe(null)
    })

    it("reports how Undo ended, for focus: the restored note, or a failure", async () => {
      let fail = false
      let restoring = "a"
      const { store } = harness({
        pages: [{ notes: [item("a", 2, "Plan"), item("b", 2, "Trip")], nextCursor: null }],
        restore: () =>
          fail
            ? Promise.reject(new TypeError("Failed to fetch"))
            : Promise.resolve({ note: item(restoring) }),
      })
      store.listShown.value = true
      await store.open(groupId, null)
      await store.remove({ id: "a", version: 2 })
      await store.undoDelete()
      expect(store.undoOutcome.value).toEqual({ id: "a", restored: true })
      store.clearUndoOutcome()
      expect(store.undoOutcome.value).toBe(null)

      fail = true
      restoring = "b"
      await store.remove({ id: "b", version: 2 })
      await store.undoDelete()
      expect(store.undoOutcome.value).toEqual({ id: "b", restored: false })
    })

    it("reports no Undo outcome when the group changed or the list left while it was pending", async () => {
      let finish = () => {}
      const { store } = harness({
        pages: [{ notes: [item("a", 2, "Plan")], nextCursor: null }],
        restore: () =>
          new Promise((resolve) => {
            finish = () => resolve({ note: item("a") })
          }),
      })
      store.listShown.value = true
      await store.open(groupId, null)
      await store.remove({ id: "a", version: 2 })
      const pending = store.undoDelete()
      await store.open("g-2", null)
      finish()
      await pending
      expect(store.undoOutcome.value).toBe(null)

      store.listShown.value = true
      await store.open(groupId, null)
      await store.remove({ id: "a", version: 2 })
      const again = store.undoDelete()
      store.listShown.value = false
      finish()
      await again
      expect(store.undoOutcome.value).toBe(null)
    })

    it("keeps the reason a failed Undo gave until the next delete, and shows no Undo for it", async () => {
      const { store } = harness({
        pages: [{ notes: [item("a", 2, "Plan"), item("b", 2, "Trip")], nextCursor: null }],
        restore: () => Promise.reject(new TypeError("Failed to fetch")),
      })
      await store.open(groupId, null)
      await store.remove({ id: "a", version: 2 })

      expect(await store.undoDelete()).toBe(false)
      expect(store.restoreError.value.form).toBe(NOTE_MESSAGES.restoreOffline)
      expect(store.undo.value).toBe(null)

      await store.remove({ id: "b", version: 2 })
      expect(store.restoreError.value.form).toBe(null)
    })

    it("does not read the deleted notes until the filter is turned on, then reads them all", async () => {
      const { store, deletedReads } = harness({
        deletedPages: [
          { notes: [item("x")], nextCursor: "c1" },
          { notes: [item("y")], nextCursor: null },
        ],
      })
      await store.open(groupId, null)
      expect(deletedReads).toEqual([])

      await store.setShowDeleted(true)

      expect(store.deletedNotes.value.map((note) => note.id)).toEqual(["x", "y"])
      await store.setShowDeleted(false)
      expect(store.showDeleted.value).toBe(false)
    })

    it("rereads the deleted notes together with the list while the filter is on", async () => {
      const { store, deletedReads } = harness()
      await store.open(groupId, null)
      await store.setShowDeleted(true)

      await store.refresh()

      expect(deletedReads).toEqual([groupId, groupId])
    })

    it("restores a deleted note from the deleted list into the live list", async () => {
      const { store } = harness({
        deletedPages: [{ notes: [item("x", 3, "Old"), item("y")], nextCursor: null }],
      })
      await store.open(groupId, null)
      await store.setShowDeleted(true)

      expect(await store.restore("x")).toBe(true)

      expect(store.deletedNotes.value.map((note) => note.id)).toEqual(["y"])
      expect(store.notes.value.map((note) => note.id)).toEqual(["x"])
      expect(store.restoreError.value.form).toBe(null)
    })

    it("keeps the note deleted and carries the plan's refusal when the group is full", async () => {
      const { store } = harness({
        deletedPages: [{ notes: [item("x")], nextCursor: null }],
        restore: () => Promise.reject(planRefused()),
      })
      await store.open(groupId, null)
      await store.setShowDeleted(true)

      expect(await store.restore("x")).toBe(false)

      expect(store.deletedNotes.value.map((note) => note.id)).toEqual(["x"])
      expect(store.notes.value).toEqual([])
      expect(store.restoreError.value.plan?.entitlement).toBe("maxNotes")
    })

    it("says so when a note is no longer deleted, and rereads the deleted list", async () => {
      const { store, deletedReads } = harness({
        deletedPages: [{ notes: [item("x")], nextCursor: null }],
        restore: () => Promise.reject(notFound()),
      })
      await store.open(groupId, null)
      await store.setShowDeleted(true)

      expect(await store.restore("x")).toBe(false)

      expect(store.restoreError.value.form).toBe(NOTE_MESSAGES.restoreGone)
      expect(deletedReads).toHaveLength(2)
    })

    it("tells a person offline that restoring needs a connection", async () => {
      const { store } = harness({
        restore: () => Promise.reject(new TypeError("Failed to fetch")),
      })
      await store.open(groupId, null)

      expect(await store.restore("x")).toBe(false)

      expect(store.restoreError.value.form).toBe(NOTE_MESSAGES.restoreOffline)
    })

    it("forgets the filter, the deleted notes and the offer when another group opens", async () => {
      const { store } = harness({
        pages: [{ notes: [item("a")], nextCursor: null }],
        deletedPages: [{ notes: [item("x")], nextCursor: null }],
      })
      await store.open(groupId, null)
      await store.remove({ id: "a", version: 1 })
      await store.setShowDeleted(true)

      await store.open("g-2", null)

      expect(store.showDeleted.value).toBe(false)
      expect(store.deletedNotes.value).toEqual([])
      expect(store.undo.value).toBe(null)
    })
  })

  describe("answers that arrive after the person left the group", () => {
    function deferred<T>() {
      let resolve: (value: T) => void = () => {}
      let reject: (cause: unknown) => void = () => {}
      const promise = new Promise<T>((res, rej) => {
        resolve = res
        reject = rej
      })
      return { promise, resolve, reject }
    }
    const empty = { notes: [], nextCursor: null }

    it("drops a create answered after another group opened, and keeps that group's draft", async () => {
      const answer = deferred<{ note: NoteItem }>()
      const { store } = harness({
        pages: [empty, { notes: [item("b")], nextCursor: null }],
        create: () => answer.promise,
      })
      await store.open(groupId, null)
      store.draft.value = { title: "From A", body: "", tagIds: [] }
      const created = store.create()
      await store.open("g-2", null)
      store.draft.value = { title: "Typing in B", body: "", tagIds: [] }

      answer.resolve({ note: item("from-a") })

      expect(await created).toBe(null)
      expect(store.notes.value.map((note) => note.id)).toEqual(["b"])
      expect(store.draft.value.title).toBe("Typing in B")
    })

    it("drops a create answered after leaving the group and coming back", async () => {
      const answer = deferred<{ note: NoteItem }>()
      const { store } = harness({
        pages: [empty, empty, empty],
        create: () => answer.promise,
      })
      await store.open(groupId, null)
      store.draft.value = { title: "From A", body: "", tagIds: [] }
      const created = store.create()
      await store.open("g-2", null)
      await store.open(groupId, null)

      answer.resolve({ note: item("from-a") })

      expect(await created).toBe(null)
      expect(store.notes.value).toEqual([])
    })

    it("shows no error for a create that failed after another group opened", async () => {
      const answer = deferred<{ note: NoteItem }>()
      const { store } = harness({ pages: [empty, empty], create: () => answer.promise })
      await store.open(groupId, null)
      store.draft.value = { title: "From A", body: "", tagIds: [] }
      const created = store.create()
      await store.open("g-2", null)

      answer.reject(new Error("offline"))

      expect(await created).toBe(null)
      expect(store.createErrors.value.form).toBe(null)
    })

    it("lets a create in the new group run, and keeps its flag when the old create ends", async () => {
      const old = deferred<{ note: NoteItem }>()
      const fresh = deferred<{ note: NoteItem }>()
      const answers = [old, fresh]
      const { store } = harness({ pages: [empty, empty], create: () => answers.shift()!.promise })
      await store.open(groupId, null)
      store.draft.value = { title: "From A", body: "", tagIds: [] }
      const created = store.create()
      await store.open("g-2", null)
      expect(store.creating.value).toBe(false)
      store.draft.value = { title: "From B", body: "", tagIds: [] }
      const createdInB = store.create()

      old.resolve({ note: item("from-a") })
      await created

      expect(store.creating.value).toBe(true)
      fresh.resolve({ note: item("from-b") })
      expect((await createdInB)?.id).toBe("from-b")
      expect(store.creating.value).toBe(false)
    })

    it("drops a save answered after another group opened", async () => {
      const answer = deferred<{ note: NoteItem }>()
      const { store } = harness({
        pages: [{ notes: [item("a")], nextCursor: null }, { notes: [item("b")], nextCursor: null }],
        update: () => answer.promise,
      })
      await store.open(groupId, "a")
      const saved = store.save()
      await store.open("g-2", "b")

      answer.resolve({ note: item("a", 2, "Saved in A") })

      expect(await saved).toBe(false)
      expect(store.notes.value.map((note) => note.id)).toEqual(["b"])
      expect(store.editing.value?.id).toBe("b")
    })

    it("shows no conflict or error for a save refused after another group opened", async () => {
      const answer = deferred<{ note: NoteItem }>()
      const { store } = harness({
        pages: [{ notes: [item("a")], nextCursor: null }, { notes: [item("a")], nextCursor: null }],
        update: () => answer.promise,
      })
      await store.open(groupId, "a")
      const saved = store.save()
      await store.open("g-2", "a")

      answer.reject(conflict(2))

      expect(await saved).toBe(false)
      expect(store.editing.value?.conflict).toBeFalsy()
      expect(store.editErrors.value.form).toBe(null)
    })

    it("updates the list but keeps another note's editor when a save ends in the same group", async () => {
      const answer = deferred<{ note: NoteItem }>()
      const { store } = harness({
        pages: [{ notes: [item("a"), item("b")], nextCursor: null }],
        update: () => answer.promise,
      })
      await store.open(groupId, "a")
      const saved = store.save()
      store.editing.value = { ...store.editing.value!, id: "b", title: "b" }

      answer.resolve({ note: item("a", 2, "Saved") })

      expect(await saved).toBe(true)
      expect(store.notes.value[0].title).toBe("Saved")
      expect(store.editing.value?.id).toBe("b")
    })

    it("keeps another note's editor when a save is refused in the same group", async () => {
      const answer = deferred<{ note: NoteItem }>()
      const { store } = harness({
        pages: [{ notes: [item("a"), item("b")], nextCursor: null }],
        update: () => answer.promise,
      })
      await store.open(groupId, "a")
      const saved = store.save()
      store.editing.value = { ...store.editing.value!, id: "b", title: "b" }

      answer.reject(conflict(2))

      expect(await saved).toBe(false)
      expect(store.editing.value).toMatchObject({ id: "b" })
      expect(store.editing.value?.conflict).toBeFalsy()
      expect(store.editErrors.value.form).toBe(null)
    })

    it("drops a delete answered after another group opened, and offers no undo", async () => {
      const answer = deferred<Awaited<ReturnType<NotesDependencies["delete"]>>>()
      const { store } = harness({
        pages: [{ notes: [item("a")], nextCursor: null }, { notes: [item("a")], nextCursor: null }],
        delete: () => answer.promise,
      })
      await store.open(groupId, null)
      const removed = store.remove({ id: "a", version: 1 })
      await store.open("g-2", "a")

      answer.resolve({})

      expect(await removed).toBe(false)
      expect(store.notes.value.map((note) => note.id)).toEqual(["a"])
      expect(store.editing.value?.id).toBe("a")
      expect(store.undo.value).toBe(null)
    })

    it("neither shows an error nor rereads for a delete refused after another group opened", async () => {
      const answer = deferred<Awaited<ReturnType<NotesDependencies["delete"]>>>()
      const { store, reads } = harness({
        pages: [{ notes: [item("a")], nextCursor: null }, empty],
        delete: () => answer.promise,
      })
      await store.open(groupId, null)
      const removed = store.remove({ id: "a", version: 1 })
      await store.open("g-2", null)

      answer.reject(conflict(2))

      expect(await removed).toBe(false)
      expect(store.listError.value).toBe(null)
      expect(reads.map((read) => read.groupId)).toEqual([groupId, "g-2"])
    })

    it("keeps another note's editor open when a delete ends in the same group", async () => {
      const { store } = harness({
        pages: [{ notes: [item("a"), item("b")], nextCursor: null }],
      })
      await store.open(groupId, "b")

      expect(await store.remove({ id: "a", version: 1 })).toBe(true)

      expect(store.editing.value?.id).toBe("b")
      expect(store.notes.value.map((note) => note.id)).toEqual(["b"])
    })
  })
})

describe("restoreWhileReachable", () => {
  it("refuses at once, without sending, when the server cannot be reached", async () => {
    let sent = 0
    const send = () => {
      sent++
      return Promise.resolve({ note: item("a") })
    }
    await expect(restoreWhileReachable({ groupId, id: "a" }, () => false, send)).rejects.toThrow(
      "the server cannot be reached",
    )
    expect(sent).toBe(0)
  })

  it("sends the restore when the server can be reached", async () => {
    const result = await restoreWhileReachable(
      { groupId, id: "a" },
      () => true,
      () => Promise.resolve({ note: item("a") }),
    )
    expect(result.note.id).toBe("a")
  })
})

describe("reading the open notes again", () => {
  it("rejects when the read fails", async () => {
    let fail = false
    const unused = () => Promise.reject(new Error("unused"))
    const store = createNotesStore({
      fetchPage: () =>
        fail ? Promise.reject(new Error("down")) : Promise.resolve({ notes: [], nextCursor: null }),
      get: unused,
      create: unused,
      update: unused,
      delete: unused,
      restore: unused,
      move: unused,
      newId: () => "id",
    })
    await store.open(groupId, null)
    fail = true

    await expect(store.refresh()).rejects.toThrow("down")
  })
})
