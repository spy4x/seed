import { effect } from "@preact/signals"
import type { User } from "@domain/identity"
import { sessionState } from "./session.ts"
import { expect } from "@std/expect"
import { afterEach, beforeEach, describe, it } from "@std/testing/bdd"
import { RealtimeRequestError } from "@spy4x/realtime"
import { ENGLISH } from "@ui/shell/i18n-testing.ts"
import { messageText } from "@ui/shell/message.ts"

const english = (message: Parameters<typeof messageText>[1]) => messageText(ENGLISH, message)
import type { ReadCache } from "@spy4x/realtime/read-cache"
import { type GroupDetails, GroupRole } from "@domain/groups"
import {
  createGroupsStore,
  type DeletedGroupItem,
  EMPTY_GROUP_DRAFT,
  type GroupDraft,
  type GroupItem,
  type GroupPage,
  type GroupsDependencies,
  groupsOnDevice,
  type ReadChannel,
} from "./groups.ts"
import { createMemoryReadCache } from "@spy4x/realtime/testing"
import { memoryReads } from "./memory-reads.ts"
import { createLocalReads, noLocalReads } from "../modules.ts"

function item(id: string, sequence: string, name = id): GroupItem {
  return {
    id,
    name,
    role: GroupRole.OWNER,
    authorizationRevision: "1",
    changeSequence: sequence,
    updatedAt: "2026-01-01T00:00:00.000Z",
  }
}

function deleted(id: string, name = id): DeletedGroupItem {
  return { ...item(id, "9", name), deletedAt: "2026-10-01T00:00:00.000Z" }
}

/** What a test of one change does not exercise: no deleted groups, and no other change. */
const UNUSED = {
  fetchDeleted: () => Promise.resolve({ groups: [] }),
  rename: () => Promise.reject(new Error("unused")),
  updateDetails: () => Promise.reject(new Error("unused")),
  remove: () => Promise.reject(new Error("unused")),
  restore: () => Promise.reject(new Error("unused")),
  moveAll: () => Promise.reject(new Error("unused")),
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function harness(
  overrides: {
    pages?: GroupPage[]
    create?: (input: { id: string; name: string }) => Promise<{ group: GroupItem }>
    read?: () => Promise<GroupPage>
    readLocal?: GroupsDependencies["readLocal"]
    fetchDeleted?: () => Promise<{ groups: DeletedGroupItem[] }>
    rename?: (input: { groupId: string; name: string }) => Promise<{ group: GroupItem }>
    updateDetails?: GroupsDependencies["updateDetails"]
    remove?: (input: { groupId: string }) => Promise<{ group: DeletedGroupItem }>
    restore?: (input: { groupId: string }) => Promise<{ group: GroupItem }>
    moveAll?: (
      input: { groupId: string; toGroupId: string },
    ) => Promise<{ moved: number; counts: Record<string, number> }>
    viewerTimeZone?: () => string
  },
) {
  const pages = [...(overrides.pages ?? [{ groups: [], nextCursor: null }])]
  const reads: { cursor: string | null; via: ReadChannel }[] = []
  const advanced: [string, number][] = []
  const created: ({ id: string; name: string } & GroupDetails)[] = []
  let ids = 0
  const store = createGroupsStore({
    ...UNUSED,
    readLocal: overrides.readLocal,
    ...(overrides.fetchDeleted && { fetchDeleted: overrides.fetchDeleted }),
    ...(overrides.rename && { rename: overrides.rename }),
    ...(overrides.updateDetails && { updateDetails: overrides.updateDetails }),
    ...(overrides.remove && { remove: overrides.remove }),
    ...(overrides.restore && { restore: overrides.restore }),
    ...(overrides.moveAll && { moveAll: overrides.moveAll }),
    fetchPage(cursor, via) {
      reads.push({ cursor, via })
      if (overrides.read) return overrides.read()
      return Promise.resolve(pages.shift() ?? { groups: [], nextCursor: null })
    },
    create(input) {
      created.push(input)
      return overrides.create?.(input) ??
        Promise.resolve({ group: item(input.id, "1", input.name) })
    },
    advance: (groupId, sequence) => advanced.push([groupId, sequence]),
    newId: () => ++ids === 1 ? "new-id" : `new-id-${ids}`,
    ...(overrides.viewerTimeZone && { viewerTimeZone: overrides.viewerTimeZone }),
  })
  return { store, reads, advanced, created }
}

describe("groups store", () => {
  it("keeps the reason a read failed until a read succeeds, apart from the create form's error", async () => {
    let fail = true
    const { store } = harness({
      read: () =>
        fail
          ? Promise.reject(new RealtimeRequestError("timeout", "network down"))
          : Promise.resolve({ groups: [item("a", "1")], nextCursor: null }),
    })

    await store.refresh().catch(() => {})
    expect(english(store.loadError.value)).toBe("network down")
    expect(store.error.value).toBeNull()

    fail = false
    await store.refresh()
    expect(store.loadError.value).toBeNull()
  })

  it("reads every page without claiming to have read the groups' contents", async () => {
    const { store, reads, advanced } = harness({
      pages: [
        { groups: [item("a", "3")], nextCursor: "c1" },
        { groups: [item("b", "7")], nextCursor: null },
      ],
    })

    await store.refresh()

    expect(store.groups.value.map((group) => group.id)).toEqual(["a", "b"])
    expect(reads).toEqual([{ cursor: null, via: "rest" }, { cursor: "c1", via: "rest" }])
    expect(advanced).toEqual([["a", 0], ["b", 0]])
  })

  it("registers a group joined from an invitation for reconnect without consuming its hint", async () => {
    const { store, advanced } = harness({ pages: [{ groups: [item("b", "7")], nextCursor: null }] })
    await store.refreshFromUser()
    expect(advanced).toEqual([["b", 0]])
  })

  describe("switching accounts during a read", () => {
    let before: typeof sessionState.value
    function signIn(id: number) {
      sessionState.value = { ...before, user: { id } as User }
    }
    beforeEach(() => {
      before = sessionState.value
      signIn(7)
    })
    afterEach(() => {
      sessionState.value = before
    })

    it("does not register the previous account's groups on a new socket", async () => {
      const page = deferred<GroupPage>()
      const { store, advanced } = harness({ read: () => page.promise })
      const pending = store.refresh()
      signIn(8)
      page.resolve({ groups: [item("b", "7")], nextCursor: null })
      await pending
      expect(advanced).toEqual([])
    })

    it("ignores deleted groups from the previous account", async () => {
      const started = deferred<void>()
      const restore = deferred<{ groups: DeletedGroupItem[] }>()
      const { store } = harness({
        fetchDeleted() {
          started.resolve()
          return restore.promise
        },
      })
      const pending = store.refresh()
      await started.promise
      signIn(8)
      restore.resolve({ groups: [deleted("private7")] })
      await pending
      expect(store.deleted.value).toEqual([])
    })

    it("ignores local groups from the previous account while the page is pending", async () => {
      const page = deferred<GroupPage>()
      const local = deferred<GroupItem[]>()
      const { store } = harness({ read: () => page.promise, readLocal: () => local.promise })
      const pending = store.refresh()
      signIn(8)
      local.resolve([item("local7", "1")])
      await new Promise((resolve) => setTimeout(resolve, 0))
      const shown = store.groups.value
      page.resolve({ groups: [], nextCursor: null })
      await pending
      expect(shown).toEqual([])
    })

    it("ignores the previous account's failure and runs the queued refresh", async () => {
      const page = Promise.withResolvers<GroupPage>()
      const fresh = { groups: [item("new8", "1")], nextCursor: null }
      const pages = [page.promise, Promise.resolve(fresh)]
      const { store } = harness({ read: () => pages.shift()! })
      const pending = store.refreshFromUser()
      signIn(8)
      const next = store.refresh()
      page.reject(new Error("private7"))
      await pending
      expect(store.loadError.value).toBeNull()
      expect(store.error.value).toBeNull()
      await next
      expect(store.groups.value).toEqual(fresh.groups)
      expect(store.loading.value).toBe(false)
    })
  })

  it("ignores a list that arrives after sign-out", async () => {
    const page = deferred<GroupPage>()
    const { store, advanced } = harness({ read: () => page.promise })
    const pending = store.refresh()
    store.reset()
    page.resolve({ groups: [item("b", "7")], nextCursor: null })
    await pending
    expect(store.groups.value).toEqual([])
    expect(advanced).toEqual([])
  })

  it("reads once more after a running read, and lets calls made meanwhile share that read", async () => {
    const { store, reads } = harness({})

    await Promise.all([store.refresh(), store.refresh(), store.refresh()])

    expect(reads).toHaveLength(2)
  })

  it("shows a group added while a read was running", async () => {
    const stale = deferred<GroupPage>()
    const served = [
      stale.promise,
      Promise.resolve({ groups: [item("a", "1"), item("new", "1")], nextCursor: null }),
    ]
    const store = createGroupsStore({
      ...UNUSED,
      fetchPage: () => served.shift() ?? Promise.resolve({ groups: [], nextCursor: null }),
      create: () => Promise.reject(new Error("unused")),
      advance: () => {},
      newId: () => "x",
    })

    const first = store.refresh()
    // The change lands after the first read started; its hint asks for another read.
    const hinted = store.refresh()
    stale.resolve({ groups: [item("a", "1")], nextCursor: null })
    await Promise.all([first, hinted])

    expect(store.groups.value.map((group) => group.id)).toEqual(["a", "new"])
  })

  it("replaces the list with the server's answer, dropping a group it no longer lists", async () => {
    const { store } = harness({
      pages: [{ groups: [item("a", "1"), item("b", "1")], nextCursor: null }, {
        groups: [item("a", "2")],
        nextCursor: null,
      }],
    })

    await store.refresh()
    await store.refresh()

    expect(store.groups.value.map((group) => group.id)).toEqual(["a"])
  })

  it("reads over the socket for the refresh button and shows a failure under the form", async () => {
    const { store, reads } = harness({})
    await store.refreshFromUser()
    expect(reads).toEqual([{ cursor: null, via: "socket" }])

    const failing = createGroupsStore({
      ...UNUSED,
      fetchPage: () => Promise.reject(new RealtimeRequestError("unauthorized", "Session ended")),
      create: () => Promise.reject(new Error("unused")),
      advance: () => {},
      newId: () => "x",
    })
    await failing.refreshFromUser()
    expect(english(failing.error.value)).toBe("Session ended")
    expect(failing.loading.value).toBe(false)
  })

  it("creates a group with every field of the form in one request, puts it first and empties the form", async () => {
    const { store, created, advanced } = harness({
      pages: [{ groups: [item("a", "1")], nextCursor: null }],
    })
    await store.refresh()
    store.edit(null, {
      name: "  Trip  ",
      description: " Hikes ",
      color: "#15803d",
      emoji: "🏕️",
      timeZone: "UTC",
    })

    const group = await store.create()

    expect(created).toEqual([
      {
        id: "new-id",
        name: "Trip",
        description: "Hikes",
        color: "#15803d",
        emoji: "🏕️",
        timeZone: "UTC",
      },
    ])
    expect(group?.id).toBe("new-id")
    expect(store.groups.value.map((group) => group.id)).toEqual(["new-id", "a"])
    expect(advanced.at(-1)).toEqual(["new-id", 1])
    expect(store.draft(null)).toEqual(EMPTY_GROUP_DRAFT)
    expect(store.unsaved(null)).toBe(false)
    expect(store.creating.value).toBe(false)
  })

  it("keeps the form and shows the server's message under it when a create is refused", async () => {
    const { store } = harness({
      create: () => Promise.reject(new RealtimeRequestError("forbidden", "Group id is in use")),
    })
    store.edit(null, { ...EMPTY_GROUP_DRAFT, name: "Trip" })

    expect(await store.create()).toBeNull()

    expect(store.editorErrors.value).toEqual({ form: { text: "Group id is in use" } })
    expect(store.draft(null).name).toBe("Trip")
    expect(store.groups.value).toEqual([])
  })

  it("puts a given name in the new group's form, keeping the rest and dropping the earlier refusal", async () => {
    const { store } = harness({
      create: () => Promise.reject(new RealtimeRequestError("forbidden", "Group id is in use")),
    })
    store.edit(null, { ...EMPTY_GROUP_DRAFT, name: "Trip", emoji: "🏕️" })
    await store.create()

    store.startCreate("groceries")

    expect(store.draft(null)).toMatchObject({ name: "groceries", emoji: "🏕️" })
    expect(store.unsaved(null)).toBe(true)
    expect(store.editorErrors.value).toEqual({})
  })

  it("keeps a refused create's text and why when the new group's editor opens after it", async () => {
    const { store } = harness({
      create: () => Promise.reject(new RealtimeRequestError("forbidden", "Group id is in use")),
    })
    store.startCreate("groceries")
    await store.create()

    store.openEditor(null)

    expect(store.draft(null).name).toBe("groceries")
    expect(store.editorErrors.value).toEqual({ form: { text: "Group id is in use" } })
  })

  it("says a create needs a connection when the server was not reached", async () => {
    const { store } = harness({ create: () => Promise.reject(new TypeError("fetch failed")) })
    store.edit(null, { ...EMPTY_GROUP_DRAFT, name: "Trip" })

    await store.create()

    expect(english(store.editorErrors.value.form)).toBe(
      "You need a connection to create a group. Try again when you're back online.",
    )
  })

  it("tells each wrong field before sending, and sends nothing", async () => {
    const { store, created } = harness({})
    store.edit(null, {
      name: "  ",
      description: "x".repeat(501),
      color: null,
      emoji: "ab",
      timeZone: "UTC",
    })

    expect(await store.create()).toBeNull()

    expect(created).toEqual([])
    expect({
      name: english(store.editorErrors.value.name),
      description: english(store.editorErrors.value.description),
      emoji: english(store.editorErrors.value.emoji),
      timeZone: store.editorErrors.value.timeZone,
    }).toEqual({
      name: "Enter a name.",
      description: "Use at most 500 characters.",
      emoji: "Use a single emoji, such as 🏕️, or leave it empty.",
      timeZone: null,
    })
  })

  it("ignores a create while one is already running", async () => {
    const { store, created } = harness({})
    store.edit(null, { ...EMPTY_GROUP_DRAFT, name: "Trip" })
    const first = store.create()
    await store.create()
    await first

    expect(created).toHaveLength(1)
  })

  describe("group create retries", () => {
    type Store = ReturnType<typeof createGroupsStore>

    const typed: GroupDraft = {
      name: "Trip",
      description: "Hikes",
      color: "#15803d",
      emoji: "🏕️",
      timeZone: "UTC",
    }

    function retype(store: Store, changes: Partial<GroupDraft> = {}): void {
      store.edit(null, { ...typed, ...changes })
    }

    /** A store whose first create of `typed` failed, by default because the reply was lost. */
    async function failedOnce(failure: Error = new TypeError("fetch failed")) {
      let attempts = 0
      const built = harness({
        pages: [{ groups: [item("a", "1")], nextCursor: null }],
        create: (input) =>
          ++attempts === 1
            ? Promise.reject(failure)
            : Promise.resolve({ group: item(input.id, "1", input.name) }),
      })
      await built.store.refresh()
      retype(built.store)
      expect(await built.store.create()).toBeNull()
      return built
    }

    const unchanged: [string, (store: Store) => void][] = [
      [
        "only surrounding spaces change",
        (store) => retype(store, { name: "  Trip ", description: " Hikes  ", emoji: " 🏕️ " }),
      ],
      ["the palette names it again", (store) => store.startCreate(typed.name)],
      ["the new group's page opens again", (store) => store.openEditor(null)],
    ]
    for (const [when, act] of unchanged) {
      it(`retries a lost create with the same request when ${when}`, async () => {
        const { store, created } = await failedOnce()
        act(store)
        expect((await store.create())?.id).toBe("new-id")
        expect(created[1]).toEqual(created[0])
      })
    }

    it("retries an unchanged create the server refused with the same id", async () => {
      const { store, created } = await failedOnce(new RealtimeRequestError("forbidden", "No"))
      await store.create()
      expect(created.map((input) => input.id)).toEqual(["new-id", "new-id"])
    })

    const different: [string, (store: Store) => void][] = [
      ["the name changes", (store) => retype(store, { name: "Walk" })],
      ["the description changes", (store) => retype(store, { description: "Lakes" })],
      ["the colour changes", (store) => retype(store, { color: "#b91c1c" })],
      ["the emoji changes", (store) => retype(store, { emoji: "🏠" })],
      ["the time zone changes", (store) => retype(store, { timeZone: "Europe/Berlin" })],
      ["the form is discarded and typed again", (store) => {
        store.discard()
        retype(store)
      }],
      ["the store is reset and the form typed again", (store) => {
        store.reset()
        retype(store)
      }],
      ["another group's editor opened in between", (store) => {
        store.openEditor("a")
        store.openEditor(null)
        retype(store)
      }],
    ]
    for (const [when, act] of different) {
      it(`creates with a fresh id after a lost reply when ${when}`, async () => {
        const { store, created } = await failedOnce()
        act(store)
        await store.create()
        expect(created.map((input) => input.id)).toEqual(["new-id", "new-id-2"])
      })
    }

    it("gives a separate create with the same text a fresh id once a retry succeeds", async () => {
      const { store, created } = await failedOnce()
      await store.create()
      retype(store)
      await store.create()
      expect(created.map((input) => input.id)).toEqual(["new-id", "new-id", "new-id-2"])
    })

    it("uses no id for a form that is not sent", async () => {
      const { store, created } = harness({})
      retype(store, { name: " " })
      await store.create()
      retype(store)
      await store.create()
      expect(created.map((input) => input.id)).toEqual(["new-id"])
    })

    it("keeps a newer create's id when the reply from before a reset arrives late", async () => {
      const late = deferred<{ group: GroupItem }>()
      let attempts = 0
      const { store, created } = harness({
        create: () =>
          ++attempts === 1 ? late.promise : Promise.reject(new TypeError("fetch failed")),
      })
      retype(store)
      const first = store.create()
      store.reset()
      retype(store)
      await store.create()
      late.resolve({ group: item("new-id", "1") })
      await first
      retype(store)
      await store.create()
      expect(created.map((input) => input.id)).toEqual(["new-id", "new-id-2", "new-id-2"])
    })
  })

  it("ignores a late group create reply after reset, keeping the new session's list, form and creating state", async () => {
    const firstReply = deferred<{ group: GroupItem }>()
    const secondReply = deferred<{ group: GroupItem }>()
    let attempts = 0
    const { store, advanced } = harness({
      create: () => (++attempts === 1 ? firstReply.promise : secondReply.promise),
    })
    store.edit(null, { ...EMPTY_GROUP_DRAFT, name: "Old session" })
    const first = store.create()
    expect(store.creating.value).toBe(true)

    store.reset()
    expect(store.groups.value).toEqual([])
    expect(store.creating.value).toBe(false)

    store.edit(null, { ...EMPTY_GROUP_DRAFT, name: "New session" })
    const second = store.create()
    expect(store.creating.value).toBe(true)

    firstReply.resolve({ group: item("old-id", "1", "Old session") })
    expect(await first).toBeNull()
    expect(store.groups.value).toEqual([])
    expect(advanced).toEqual([])
    expect(store.draft(null).name).toBe("New session")
    expect(store.creating.value).toBe(true)

    secondReply.resolve({ group: item("new-session-id", "2", "New session") })
    expect((await second)?.id).toBe("new-session-id")
    expect(store.groups.value.map((group) => group.id)).toEqual(["new-session-id"])
    expect(advanced).toEqual([["new-session-id", 2]])
    expect(store.creating.value).toBe(false)
  })

  it("ignores a late group create error after reset", async () => {
    const firstReply = deferred<{ group: GroupItem }>()
    const secondReply = deferred<{ group: GroupItem }>()
    let attempts = 0
    const { store } = harness({
      create: () => (++attempts === 1 ? firstReply.promise : secondReply.promise),
    })
    store.edit(null, { ...EMPTY_GROUP_DRAFT, name: "Old session" })
    const first = store.create()

    store.reset()
    store.edit(null, { ...EMPTY_GROUP_DRAFT, name: "New session" })
    const second = store.create()

    firstReply.reject(new RealtimeRequestError("forbidden", "Old refusal"))
    expect(await first).toBeNull()
    expect(store.editorErrors.value).toEqual({})
    expect(store.draft(null).name).toBe("New session")
    expect(store.creating.value).toBe(true)

    secondReply.resolve({ group: item("new-session-id", "2", "New session") })
    await second
  })

  it("keeps a newly typed group name when a discarded create resolves late", async () => {
    const late = deferred<{ group: GroupItem }>()
    const { store, advanced } = harness({ create: () => late.promise })
    store.edit(null, { ...EMPTY_GROUP_DRAFT, name: "First" })
    const first = store.create()

    store.discard()
    store.edit(null, { ...EMPTY_GROUP_DRAFT, name: "Second" })

    late.resolve({ group: item("new-id", "3", "First") })
    expect((await first)?.id).toBe("new-id")
    expect(store.groups.value.map((group) => group.id)).toEqual(["new-id"])
    expect(advanced).toEqual([["new-id", 3]])
    expect(store.draft(null).name).toBe("Second")
    expect(store.creating.value).toBe(false)
  })

  it("keeps a newly typed group name and no error when a discarded create rejects late", async () => {
    const late = deferred<{ group: GroupItem }>()
    const { store } = harness({ create: () => late.promise })
    store.edit(null, { ...EMPTY_GROUP_DRAFT, name: "First" })
    const first = store.create()

    store.discard()
    store.edit(null, { ...EMPTY_GROUP_DRAFT, name: "Second" })

    late.reject(new RealtimeRequestError("forbidden", "Discarded refusal"))
    expect(await first).toBeNull()
    expect(store.editorErrors.value).toEqual({})
    expect(store.draft(null).name).toBe("Second")
    expect(store.creating.value).toBe(false)
  })

  it("shows a group as saved until something is typed, and counts only real changes as unsaved", async () => {
    const saved = { ...item("a", "1", "Home"), description: "Flat", color: "#1d4ed8" as const }
    const { store } = harness({ pages: [{ groups: [saved], nextCursor: null }] })
    await store.refresh()

    expect(store.draft("a")).toEqual({
      name: "Home",
      description: "Flat",
      color: "#1d4ed8",
      emoji: "",
      timeZone: "UTC",
    })
    store.edit("a", { ...store.draft("a"), name: "Home  ", emoji: " " })
    expect(store.unsaved("a")).toBe(false)
    store.edit("a", { ...store.draft("a"), color: "#b91c1c" })
    expect(store.unsaved("a")).toBe(true)
    expect(store.unsaved(null)).toBe(false)

    store.discard()

    expect(store.draft("a").color).toBe("#1d4ed8")
    expect(store.unsaved("a")).toBe(false)
  })

  it("drops what was typed for another group when an editor opens", async () => {
    const { store } = harness({
      pages: [{ groups: [item("a", "1"), item("b", "1")], nextCursor: null }],
    })
    await store.refresh()
    store.edit("a", { ...store.draft("a"), name: "Typed" })

    store.openEditor("a")
    expect(store.draft("a").name).toBe("Typed")
    store.openEditor("b")
    expect(store.draft("a").name).toBe("a")
  })

  it("drops a refusal when an editor opens with nothing typed for it", async () => {
    const { store } = harness({})
    await store.create()
    expect(english(store.editorErrors.value.name)).toBe("Enter a name.")

    store.openEditor(null)

    expect(store.editorErrors.value).toEqual({})
  })

  it("saves only the name when only the name changed, and keeps the row's members", async () => {
    const renamed: unknown[] = []
    const listed = { ...item("a", "1", "Old"), memberCount: 3, members: [{ name: "Ann" }] }
    const { store } = harness({
      pages: [{ groups: [listed, item("b", "1")], nextCursor: null }],
      rename: (input) => {
        renamed.push(input)
        return Promise.resolve({ group: item(input.groupId, "2", input.name) })
      },
    })
    await store.refresh()
    store.edit("a", { ...store.draft("a"), name: "  New  " })

    expect(await store.save("a")).toBe(true)

    expect(renamed).toEqual([{ groupId: "a", name: "New" }])
    expect(store.groups.value[0]).toMatchObject({
      name: "New",
      changeSequence: "2",
      memberCount: 3,
    })
    expect(store.unsaved("a")).toBe(false)
    expect(store.working.value).toBeNull()
  })

  it("saves only the details when only they changed, with an empty emoji as none", async () => {
    const sent: unknown[] = []
    const { store } = harness({
      pages: [{ groups: [{ ...item("a", "1"), emoji: "🏠" }], nextCursor: null }],
      updateDetails: (input) => {
        sent.push(input)
        return Promise.resolve({
          group: { ...item("a", "2"), description: "Flat", color: "#15803d" },
        })
      },
    })
    await store.refresh()
    store.edit("a", {
      name: "a",
      description: "Flat",
      color: "#15803d",
      emoji: "",
      timeZone: "UTC",
    })

    expect(await store.save("a")).toBe(true)

    expect(sent).toEqual([{ groupId: "a", description: "Flat", color: "#15803d", emoji: null }])
    expect(store.groups.value[0]).toMatchObject({ description: "Flat", color: "#15803d" })
  })

  it("starts a new group in the person's own zone and creates it there", async () => {
    const { store, created } = harness({ viewerTimeZone: () => "Europe/Berlin" })

    expect(store.draft(null).timeZone).toBe("Europe/Berlin")
    store.edit(null, { ...store.draft(null), name: "Trip" })
    expect(await store.create()).not.toBeNull()

    expect(created[0]?.timeZone).toBe("Europe/Berlin")
  })

  // https://github.com/spy4x/seed/issues/2649
  const initial = {
    ...item("a", "1", "Home"),
    description: "Flat",
    color: "#15803d",
    emoji: "🏠",
    timeZone: "Europe/Berlin",
  } as const
  for (
    const [field, local, remote] of [
      ["name", "Work", "Trip"],
      ["description", "House", "Office"],
      ["color", "#1d4ed8", "#b91c1c"],
      ["emoji", "🌱", "🍎"],
      ["timeZone", "Asia/Tokyo", "Asia/Bangkok"],
    ] as const
  ) {
    it(`follows a refreshed ${field} across further edits and saves only the other field`, async () => {
      const other = field === "description" ? "name" : "description"
      const sent: unknown[] = []
      const latest = { ...initial, [field]: local, changeSequence: "3" }
      const write = (input: unknown) => {
        sent.push(input)
        return Promise.resolve({ group: { ...latest, [other]: "Typed" } })
      }
      const { store } = harness({
        pages: [initial, { ...initial, [field]: remote, changeSequence: "2" }, latest]
          .map((group) => ({ groups: [group], nextCursor: null })),
        rename: write,
        updateDetails: write,
      })
      await store.refresh()
      store.edit("a", { ...store.draft("a"), [other]: "Typing" })
      await store.refresh()
      expect(store.draft("a")[field]).toBe(remote)
      store.edit("a", { ...store.draft("a"), [other]: "Typed" })
      await store.refresh()
      expect(store.draft("a")[field]).toBe(local)
      expect(await store.save("a")).toBe(true)
      expect(sent).toEqual([{ groupId: "a", [other]: "Typed" }])
    })

    it(`keeps a local ${field} until reverted to the latest saved value`, async () => {
      const { store } = harness({
        pages: [initial[field], remote, initial[field]].map((value, index) => ({
          groups: [{ ...initial, [field]: value, changeSequence: String(index + 1) }],
          nextCursor: null,
        })),
      })
      await store.refresh()
      store.edit("a", { ...store.draft("a"), [field]: local })
      await store.refresh()
      expect(store.draft("a")[field]).toBe(local)
      expect(store.unsaved("a")).toBe(true)
      store.edit("a", { ...store.draft("a"), [field]: remote })
      expect(store.unsaved("a")).toBe(false)
      await store.refresh()
      expect(store.draft("a")[field]).toBe(initial[field])
      expect(store.zoneChangedElsewhere("a")).toBeNull()
      expect(await store.save("a")).toBe(true)
    })

    it(`saves only ${field} from a stale page and preserves the other page's change`, async () => {
      let group: GroupItem = initial
      const sent: unknown[] = []
      const write = ({ groupId, ...changes }: { groupId: string } & Partial<GroupItem>) => {
        sent.push({ groupId, ...changes })
        group = { ...group, ...changes }
        return Promise.resolve({ group })
      }
      const page = () =>
        harness({
          pages: [{ groups: [group], nextCursor: null }],
          rename: write,
          updateDetails: write,
        }).store
      const first = page()
      const second = page()
      await first.refresh()
      await second.refresh()
      const other = field === "description" ? "color" : "description"
      const change = { [other]: other === "color" ? "#1d4ed8" : "Edited" }
      first.edit("a", { ...first.draft("a"), ...change })
      second.edit("a", { ...second.draft("a"), [field]: local })
      expect(await first.save("a")).toBe(true)
      expect(await second.save("a")).toBe(true)
      expect(group).toEqual({ ...initial, ...change, [field]: local })
      expect(sent).toEqual([{ groupId: "a", ...change }, { groupId: "a", [field]: local }])
      expect(second.draft("a")[field]).toBe(local)
    })
  }

  it("follows a rename after a whitespace-only edit but allows typing the original name", async () => {
    const { store } = harness({
      pages: [initial, { ...initial, name: "Trip", changeSequence: "2" }]
        .map((group) => ({ groups: [group], nextCursor: null })),
    })
    await store.refresh()
    store.edit("a", { ...store.draft("a"), name: "Home ", description: "Typed" })
    expect(store.draft("a").name).toBe("Home ")
    await store.refresh()
    expect(store.draft("a").name).toBe("Trip")
    store.edit("a", { ...store.draft("a"), name: "Home" })
    expect(store.draft("a").name).toBe("Home")
  })

  it("lets an untouched zone follow someone else's change, and keeps a picked one with a note", async () => {
    const at = (zone: string, sequence: string) => ({
      groups: [{ ...item("a", sequence), timeZone: zone }],
      nextCursor: null,
    })
    const { store } = harness({
      pages: [
        at("Europe/Berlin", "1"),
        at("Asia/Bangkok", "2"),
        at("Asia/Tokyo", "3"),
      ],
    })
    await store.refresh()
    store.edit("a", { ...store.draft("a"), name: "Typed" })

    await store.refresh()
    expect(store.draft("a")).toMatchObject({ name: "Typed", timeZone: "Asia/Bangkok" })
    expect(store.zoneChangedElsewhere("a")).toBeNull()

    store.edit("a", { ...store.draft("a"), timeZone: "Europe/Lisbon" })
    await store.refresh()
    expect(store.draft("a").timeZone).toBe("Europe/Lisbon")
    expect(store.zoneChangedElsewhere("a")).toBe("Asia/Tokyo")
  })

  it("sends explicit clears and retries only the refused details after a rename", async () => {
    const sent: unknown[] = []
    const { store } = harness({
      pages: [{ groups: [initial], nextCursor: null }],
      rename(input) {
        sent.push(input)
        return Promise.resolve({ group: { ...initial, name: input.name } })
      },
      updateDetails(input) {
        sent.push(input)
        if (sent.length === 2) return Promise.reject(new TypeError("offline"))
        return Promise.resolve({ group: { ...initial, ...input, name: "New" } })
      },
    })
    await store.refresh()
    store.edit("a", { ...store.draft("a"), name: "New", description: "", color: null, emoji: "" })
    expect(await store.save("a")).toBe(false)
    expect(await store.save("a")).toBe(true)
    const clear = { groupId: "a", description: "", color: null, emoji: null }
    expect(sent).toEqual([{ groupId: "a", name: "New" }, clear, clear])
  })

  it("keeps a zone that differs from the saved one when someone else changes it", async () => {
    const at = (zone: string, sequence: string) => ({
      groups: [{ ...item("a", sequence), timeZone: zone }],
      nextCursor: null,
    })
    const { store } = harness({ pages: [at("Europe/Berlin", "1"), at("Asia/Tokyo", "2")] })
    await store.refresh()
    store.edit("a", { ...store.draft("a"), timeZone: "Europe/Lisbon" })
    store.edit("a", { ...store.draft("a"), name: "Typed" })

    await store.refresh()

    expect(store.draft("a").timeZone).toBe("Europe/Lisbon")
    expect(store.zoneChangedElsewhere("a")).toBe("Asia/Tokyo")
  })

  it("refuses an unknown zone before sending, under the zone field", async () => {
    const { store, created } = harness({})
    store.edit(null, { ...EMPTY_GROUP_DRAFT, name: "Trip", timeZone: "Mars/Olympus" })

    expect(await store.create()).toBeNull()

    expect(created).toEqual([])
    expect(english(store.editorErrors.value.timeZone)).toBe(
      "We don't know this time zone. Pick another from the list.",
    )
  })

  it("shows the server's refusal of the zone under the zone field, not under the form", async () => {
    const refusal = new RealtimeRequestError(
      "bad_request",
      "Group time zone must be an IANA name",
      {
        code: "INVALID_REQUEST",
      },
      { reason: "INVALID_REQUEST", fields: { timeZone: { code: "timeZone" } } },
    )
    const { store } = harness({
      pages: [{ groups: [item("a", "1")], nextCursor: null }],
      updateDetails: () => Promise.reject(refusal),
    })
    await store.refresh()
    store.edit("a", { ...store.draft("a"), timeZone: "Asia/Tokyo" })

    expect(await store.save("a")).toBe(false)

    expect(Object.keys(store.editorErrors.value)).toEqual(["timeZone"])
    expect(english(store.editorErrors.value.timeZone)).toBe(
      "We don't know this time zone. Pick another from the list.",
    )
    expect(store.draft("a").timeZone).toBe("Asia/Tokyo")
  })

  it("keeps what was typed and shows the server's reason under the form when a save is refused", async () => {
    const { store } = harness({
      pages: [{ groups: [item("a", "1", "Old")], nextCursor: null }],
      rename: () => Promise.reject(new RealtimeRequestError("forbidden", "Only an admin can")),
    })
    await store.refresh()
    store.edit("a", { ...store.draft("a"), name: "New" })

    expect(await store.save("a")).toBe(false)

    expect(store.editorErrors.value).toEqual({ form: { text: "Only an admin can" } })
    expect(store.draft("a").name).toBe("New")
    expect(store.unsaved("a")).toBe(true)
  })

  it("keeps what was typed for a group but drops why its save was refused when its editor opens again", async () => {
    const { store } = harness({
      pages: [{ groups: [item("a", "1", "Old")], nextCursor: null }],
      rename: () => Promise.reject(new TypeError("fetch failed")),
    })
    await store.refresh()
    store.edit("a", { ...store.draft("a"), name: "New" })
    await store.save("a")
    expect(store.editorErrors.value.form).toBeDefined()

    store.openEditor("a")

    expect(store.draft("a").name).toBe("New")
    expect(store.editorErrors.value).toEqual({})
  })

  it("does not send a save with a wrong field, or for a group the person does not have", async () => {
    let sent = 0
    const { store } = harness({
      pages: [{ groups: [item("a", "1")], nextCursor: null }],
      rename: () => {
        sent++
        return Promise.reject(new Error("unused"))
      },
    })
    await store.refresh()
    store.edit("a", { ...store.draft("a"), name: "   " })

    expect(await store.save("a")).toBe(false)
    expect(english(store.editorErrors.value.name)).toBe("Enter a name.")
    store.edit("other", { ...store.draft("a"), name: "Other" })
    expect(await store.save("other")).toBe(false)

    expect(sent).toBe(0)
  })

  it("moves a deleted group from the list to the deleted groups", async () => {
    const { store } = harness({
      pages: [{ groups: [item("a", "1"), item("b", "1")], nextCursor: null }],
      remove: ({ groupId }) => Promise.resolve({ group: deleted(groupId) }),
    })
    await store.refresh()

    const done = await store.remove("b")

    expect(done).toBe(true)
    expect(store.groups.value.map((group) => group.id)).toEqual(["a"])
    expect(store.deleted.value.map((group) => group.id)).toEqual(["b"])
  })

  it("keeps the group listed and shows the reason when its delete is refused", async () => {
    const { store } = harness({
      pages: [{ groups: [item("a", "1")], nextCursor: null }],
      remove: () =>
        Promise.reject(
          new RealtimeRequestError("forbidden", "A person must keep at least one group"),
        ),
    })
    await store.refresh()

    const done = await store.remove("a")

    expect(done).toBe(false)
    expect(store.groups.value.map((group) => group.id)).toEqual(["a"])
    expect(store.deleted.value).toEqual([])
    expect(english(store.actionError.value?.message)).toBe("A person must keep at least one group")
  })

  it("moves all of a group's data and remembers how many notes and tags went", async () => {
    const sent: { groupId: string; toGroupId: string }[] = []
    const { store } = harness({
      moveAll: (input) => {
        sent.push(input)
        return Promise.resolve({ moved: 9, counts: { tags: 2, notes: 7 } })
      },
    })

    const worked = await store.moveAll("a", "b")

    expect(worked).toBe(true)
    expect(sent).toEqual([{ groupId: "a", toGroupId: "b" }])
    expect(store.moved.value).toEqual({ groupId: "a", toGroupId: "b", count: 7, tags: 2 })
    expect(store.working.value).toBeNull()
    store.forgetMoveAll()
    expect(store.moved.value).toBeNull()
  })

  it("shows why a move of all the data was refused, and forgets it when the dialog closes", async () => {
    const { store } = harness({
      moveAll: () =>
        Promise.reject(new RealtimeRequestError("forbidden", "This group has nothing to move.")),
    })

    const worked = await store.moveAll("a", "b")

    expect(worked).toBe(false)
    expect(store.moved.value).toBeNull()
    expect(store.actionError.value).toEqual({
      groupId: "a",
      action: "moveAll",
      message: { text: "This group has nothing to move." },
    })
    store.forgetMoveAll()
    expect(store.actionError.value).toBeNull()
  })

  it("keeps the plan refusal of a move, so the dialog can show the upgrade notice", async () => {
    const refusal = {
      code: "PLAN_LIMIT_REACHED",
      entitlement: "maxNotes",
      limit: 10,
      canUpgrade: true,
    }
    const { store } = harness({
      moveAll: () =>
        Promise.reject(
          new RealtimeRequestError("forbidden", "Free groups hold 10 notes.", refusal),
        ),
    })

    await store.moveAll("a", "b")

    expect(store.actionError.value).toEqual({
      groupId: "a",
      action: "moveAll",
      message: { text: "Free groups hold 10 notes." },
      plan: refusal,
    })
  })

  it("moves a restored group from the deleted groups back to the list", async () => {
    const { store } = harness({
      pages: [{ groups: [item("a", "1")], nextCursor: null }],
      fetchDeleted: () => Promise.resolve({ groups: [deleted("b")] }),
      restore: ({ groupId }) => Promise.resolve({ group: item(groupId, "10") }),
    })
    await store.refresh()
    expect(store.deleted.value.map((group) => group.id)).toEqual(["b"])

    await store.restore("b")

    expect(store.deleted.value).toEqual([])
    expect(store.groups.value.map((group) => group.id)).toEqual(["b", "a"])
  })

  describe("a list read that started before a change", () => {
    const page = (...ids: string[]): GroupPage => ({
      groups: ids.map((id) => item(id, "1")),
      nextCursor: null,
    })
    const noneDeleted = { groups: [] }

    /** Counts the updates in which a group is in neither list: its row, and its focus, are gone. */
    function countLost(store: ReturnType<typeof harness>["store"], id: string) {
      let lost = 0
      const stop = effect(() => {
        const rows = [...store.groups.value, ...store.deleted.value]
        if (!rows.some((group) => group.id === id)) lost++
      })
      return () => {
        stop()
        return lost
      }
    }

    it("does not take a restored group out of the list when it answers after the restore", async () => {
      const before = deferred<GroupPage>()
      const pages = [Promise.resolve(page("a")), before.promise, Promise.resolve(page("b", "a"))]
      let restored = false
      const { store, reads } = harness({
        read: () => pages.shift()!,
        fetchDeleted: () => Promise.resolve(restored ? noneDeleted : { groups: [deleted("b")] }),
        restore: ({ groupId }) => {
          restored = true
          return Promise.resolve({ group: item(groupId, "10") })
        },
      })
      await store.refresh()
      const lost = countLost(store, "b")
      const reading = store.refresh()
      await store.restore("b")
      before.resolve(page("a"))
      await reading

      expect(lost()).toBe(0)
      expect(store.groups.value.map((group) => group.id)).toEqual(["b", "a"])
      expect(reads).toHaveLength(3)
    })

    it("leaves both lists alone until the restore that is running ends", async () => {
      const answer = deferred<{ group: GroupItem }>()
      const pages = [page("a"), page("a"), page("b", "a")]
      let restored = false
      const { store } = harness({
        read: () => Promise.resolve(pages.shift()!),
        fetchDeleted: () => Promise.resolve(restored ? noneDeleted : { groups: [deleted("b")] }),
        restore: () => answer.promise,
      })
      await store.refresh()
      const lost = countLost(store, "b")
      const restoring = store.restore("b")
      // The server has restored the group, and the app has not heard of it yet.
      restored = true
      const reading = store.refresh()
      await new Promise((resolve) => setTimeout(resolve, 0))
      answer.resolve({ group: item("b", "10") })
      await Promise.all([restoring, reading])

      expect(lost()).toBe(0)
      expect(store.groups.value.map((group) => group.id)).toEqual(["b", "a"])
      expect(store.deleted.value).toEqual([])
    })

    it("does not drop a group created meanwhile", async () => {
      const before = deferred<GroupPage>()
      const pages = [before.promise, Promise.resolve(page("new-id"))]
      const { store } = harness({ read: () => pages.shift()! })
      const reading = store.refresh()
      store.edit(null, { ...EMPTY_GROUP_DRAFT, name: "Trip" })
      expect(await store.create()).not.toBeNull()
      const lost = countLost(store, "new-id")
      before.resolve(page())
      await reading

      expect(lost()).toBe(0)
      expect(store.groups.value.map((group) => group.id)).toEqual(["new-id"])
    })

    it("does not bring back a group deleted meanwhile", async () => {
      const before = deferred<GroupPage>()
      const pages = [Promise.resolve(page("a", "b")), before.promise, Promise.resolve(page("a"))]
      const { store } = harness({
        read: () => pages.shift()!,
        fetchDeleted: () => Promise.resolve({ groups: [deleted("b")] }),
        remove: ({ groupId }) => Promise.resolve({ group: deleted(groupId) }),
      })
      await store.refresh()
      const reading = store.refresh()
      await store.remove("b")
      const shown: string[] = []
      const stop = effect(() => {
        shown.push(store.groups.value.map((group) => group.id).join())
      })
      before.resolve(page("a", "b"))
      await reading
      stop()

      expect(shown).not.toContain("a,b")
      expect(store.groups.value.map((group) => group.id)).toEqual(["a"])
    })
  })

  it("ends the restore in the same update that takes its row out, so focus can reach the next row", async () => {
    const { store } = harness({
      fetchDeleted: () => Promise.resolve({ groups: [deleted("b"), deleted("c")] }),
      restore: ({ groupId }) => Promise.resolve({ group: item(groupId, "10") }),
    })
    await store.refresh()
    // What a render sees when the deleted list changes: the other rows' Restore buttons are
    // disabled while a restore still runs, and the focus hook could not move to them.
    const seen: string[] = []
    const stop = effect(() => {
      const ids = store.deleted.value.map((group) => group.id).join()
      seen.push(`${ids}:${store.working.peek()?.groupId ?? `none`}`)
    })
    await store.restore("b")
    stop()

    expect(seen).toEqual([`b,c:none`, `c:none`])
  })

  it("reads the deleted groups with every list read, and keeps them when that read fails", async () => {
    let fail = false
    const { store } = harness({
      fetchDeleted: () =>
        fail
          ? Promise.reject(new TypeError("offline"))
          : Promise.resolve({ groups: [deleted("b")] }),
    })

    await store.refresh()
    fail = true
    await store.refresh()

    expect(store.deleted.value.map((group) => group.id)).toEqual(["b"])
    expect(store.loadError.value).toBeNull()
  })

  it("runs one change at a time", async () => {
    const gate = deferred<{ group: DeletedGroupItem }>()
    let sent = 0
    const { store } = harness({
      remove: () => {
        sent++
        return sent === 1 ? gate.promise : Promise.resolve({ group: deleted("a") })
      },
    })

    const first = store.remove("a")
    const second = await store.remove("a")
    gate.resolve({ group: deleted("a") })
    await first

    expect(second).toBe(false)
    expect(sent).toBe(1)
  })

  it("is loading from the start until the first read answers", async () => {
    const answer = deferred<GroupPage>()
    const { store } = harness({ read: () => answer.promise })
    expect(store.loading.value).toBe(true)

    const read = store.refresh()
    expect(store.loading.value).toBe(true)

    answer.resolve({ groups: [item("a", "1")], nextCursor: null })
    await read
    expect(store.loading.value).toBe(false)
  })

  it("is loading again after a reset, for the next person's first read", async () => {
    const { store } = harness({ pages: [{ groups: [item("a", "1")], nextCursor: null }] })
    await store.refresh()
    expect(store.loading.value).toBe(false)

    store.reset()

    expect(store.loading.value).toBe(true)
  })

  it("forgets everything on reset", async () => {
    const { store } = harness({ pages: [{ groups: [item("a", "1")], nextCursor: null }] })
    await store.refresh()
    store.edit(null, { ...EMPTY_GROUP_DRAFT, name: "x" })

    store.reset()

    expect(store.groups.value).toEqual([])
    expect(store.draft(null)).toEqual(EMPTY_GROUP_DRAFT)
  })
})

describe("the groups list on the device", () => {
  /** A server with one page of groups that a test makes unreachable or refusing. */
  function server(groups: GroupItem[]) {
    const state = { failure: null as Error | null, reads: [] as ReadChannel[] }
    const online: GroupsDependencies = {
      ...UNUSED,
      fetchPage(_cursor, via) {
        state.reads.push(via)
        return state.failure
          ? Promise.reject(state.failure)
          : Promise.resolve({ groups, nextCursor: null })
      },
      create: () => Promise.reject(new Error("unused")),
      advance: () => {},
      newId: () => "id",
    }
    return { state, online }
  }

  it("answers the groups list from the device when the server is unreachable", async () => {
    const { state, online } = server([item("g-1", "1", "Team")])
    const deps = groupsOnDevice(online, memoryReads())
    await deps.fetchPage(null, "rest")
    state.failure = new TypeError("Failed to fetch")

    expect((await deps.fetchPage(null, "rest")).groups.map((g) => g.name)).toEqual(["Team"])
  })

  it("replaces the device's groups with every answer of the server", async () => {
    const groups = [item("g-1", "1", "Team")]
    const { state, online } = server(groups)
    const deps = groupsOnDevice(online, memoryReads())
    await deps.fetchPage(null, "rest")
    groups.splice(0, 1, item("g-2", "1", "Family"))
    await deps.fetchPage(null, "rest")
    state.failure = new TypeError("Failed to fetch")

    expect((await deps.fetchPage(null, "rest")).groups.map((g) => g.name)).toEqual(["Family"])
  })

  it("does not answer from the device when the server refuses the read", async () => {
    const { state, online } = server([item("g-1", "1")])
    const deps = groupsOnDevice(online, memoryReads())
    await deps.fetchPage(null, "rest")
    state.failure = new Error("Forbidden")

    await expect(deps.fetchPage(null, "rest")).rejects.toThrow("Forbidden")
  })

  it("does not paint a copy the device hands over only after the server refused the read", async () => {
    let release!: () => void
    const held = new Promise<void>((resolve) => release = resolve)
    const cache = createMemoryReadCache()
    await cache.set("members:g-1", ["Ann"])
    const slow: ReadCache = { ...cache, get: async (key) => (await held, await cache.get(key)) }
    const painted: unknown[] = []

    await createLocalReads(() => slow).through(
      "members:g-1",
      () => Promise.reject(new Error("forbidden")),
      (copy) => void painted.push(copy?.value),
    ).catch(() => {})
    release()
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(painted).toStrictEqual([])
  })

  it("shows the device's groups before the server has answered", async () => {
    const { online } = server([item("g-1", "1", "Team")])
    const reads = memoryReads()
    await groupsOnDevice(online, reads).fetchPage(null, "rest")
    const slow = deferred<GroupPage>()
    const store = createGroupsStore(
      groupsOnDevice({ ...online, fetchPage: () => slow.promise }, reads),
    )

    const reading = store.refresh()
    await new Promise((resolve) => setTimeout(resolve, 0))
    // The whole saved row, not only its name: a paint that keeps the name but not the rest is wrong.
    expect(store.groups.value).toStrictEqual([item("g-1", "1", "Team")])

    slow.resolve({ groups: [item("g-1", "2", "Renamed")], nextCursor: null })
    await reading
    expect(store.groups.value).toStrictEqual([item("g-1", "2", "Renamed")])
  })

  it("keeps nothing on a device whose local-data module is off", async () => {
    const { state, online } = server([item("g-1", "1")])
    const deps = groupsOnDevice(online, noLocalReads)
    await deps.fetchPage(null, "rest")
    state.failure = new TypeError("Failed to fetch")

    await expect(deps.fetchPage(null, "rest")).rejects.toThrow("Failed to fetch")
    expect(await deps.readLocal?.()).toEqual([])
  })
})
