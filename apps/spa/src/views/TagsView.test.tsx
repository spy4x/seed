/**
 * The tags page wired to the real stores, in a browser DOM (happy-dom): which state the person sees
 * for each state of the selection, the groups and the tags, and that the page opens the selected
 * group's tags and deletes through the store only for a member who may write. The store's `open`,
 * `refresh` and `remove` are stubbed, so the page never reads the server; `TagsScreen` itself is
 * tested in `libs/ui/notes/tags.test.tsx`.
 */
import "@preact/signals"
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, beforeEach, describe, it } from "@std/testing/bdd"
import { FakeTime } from "@std/testing/time"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { GroupRole } from "@domain/groups"
import { configureModules } from "../modules.ts"
import { groupsStore } from "../state/groups.ts"
import { selectionStore } from "../state/selection.ts"
import { TAG_MESSAGES, type TagItem, tagsStore } from "../state/tags.ts"
import { TagsView } from "./TagsView.tsx"
import { passTime } from "@ui/shell/clock-testing.ts"

const window = new Window({ url: "http://app.localhost/tags" })
const NAMES = ["document", "location", "history", "getComputedStyle"] as const
const own = Object.fromEntries(
  NAMES.map((name) => [name, (globalThis as Record<string, unknown>)[name]]),
)
const realStore = { open: tagsStore.open, refresh: tagsStore.refresh, remove: tagsStore.remove }

/** The ids `tagsStore.open` and `tagsStore.remove` were called with, in order. */
let opened: string[] = []
let removed: string[] = []

beforeAll(() => {
  // Preact draws into `document`, the router reads `location` and `history`, and the delete's
  // confirmation reads the page's style.
  Object.assign(globalThis, {
    document: window.document,
    location: window.location,
    history: window.history,
    getComputedStyle: window.getComputedStyle.bind(window),
  })
  Object.assign(tagsStore, {
    open: (id: string) => {
      opened.push(id)
      return Promise.resolve()
    },
    refresh: () => Promise.resolve(),
    // A refused delete: the page shows no toast, and nothing reaches the server.
    remove: (id: string) => {
      removed.push(id)
      return Promise.resolve(false)
    },
  })
})

afterAll(async () => {
  Object.assign(globalThis, own)
  Object.assign(tagsStore, realStore)
  await window.happyDOM.close()
})

const groupId = "7b6d8d6c-1af5-4f04-8ae4-b1ee5d112001"
const home: TagItem = {
  id: "7b6d8d6c-1af5-4f04-8ae4-b1ee5d112002",
  groupId,
  name: "Home",
  color: "#1d4ed8",
  version: 1,
  changeSequence: "1",
  createdByUserId: 1,
  updatedByUserId: 1,
  createdAt: "2026-10-01T00:00:00.000Z",
  updatedAt: "2026-10-01T00:00:00.000Z",
}

/** Puts the person in the group `groupId` with `role`, the group selected and its tags loaded. */
function member(role: GroupRole): void {
  groupsStore.groups.value = [{
    id: groupId,
    name: "Team",
    role,
    authorizationRevision: "1",
    changeSequence: "1",
    updatedAt: "2026-10-01T00:00:00.000Z",
  }]
  groupsStore.loading.value = false
  selectionStore.groupId.value = groupId
  tagsStore.groupId.value = groupId
  tagsStore.tags.value = [home]
}

let root: HTMLElement | null = null

beforeEach(() => {
  opened = []
  removed = []
  member(GroupRole.OWNER)
})

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  root?.remove()
  root = null
  tagsStore.reset()
  groupsStore.reset()
  selectionStore.groupId.value = null
})

async function mount(): Promise<void> {
  root = window.document.createElement("div") as unknown as HTMLElement
  window.document.body.appendChild(root as never)
  await act(() => render(<TagsView />, root!))
}

/** The page's text, spaces collapsed. */
function text(): string {
  return (root!.textContent ?? "").replace(/\s+/g, " ")
}

/** The button whose accessible name or text is `name` inside `within`, or a failure naming it. */
function button(name: string, within: ParentNode = root!): HTMLElement {
  const found = [...within.querySelectorAll<HTMLElement>("button")].find((candidate) =>
    (candidate.getAttribute("aria-label") ?? candidate.textContent?.trim()) === name
  )
  if (!found) throw new Error(`no button named ${name}`)
  return found
}

/** Whether a button named `name` is on the page. */
function hasButton(name: string): boolean {
  return [...root!.querySelectorAll("button")].some((candidate) =>
    (candidate.getAttribute("aria-label") ?? candidate.textContent?.trim()) === name
  )
}

async function click(element: HTMLElement): Promise<void> {
  await act(() => {
    element.dispatchEvent(
      new window.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }) as never,
    )
  })
}

describe("TagsView", () => {
  it("shows the group loading and opens no tags while no group is selected", async () => {
    selectionStore.groupId.value = null
    using time = new FakeTime()
    await mount()
    await act(() => passTime(time, 350))

    expect(text()).toContain("Loading the group…")
    expect(text()).not.toContain("This group does not exist.")
    expect(opened).toEqual([])
  })

  it("opens the selected group's tags once", async () => {
    await mount()
    // A later render of the same group opens nothing again.
    await act(() => {
      tagsStore.tags.value = []
    })

    expect(text()).toContain("No tags yet")
    expect(opened).toEqual([groupId])
  })

  it("shows the tags loading while the tags are read", async () => {
    tagsStore.loading.value = true
    tagsStore.tags.value = []
    using time = new FakeTime()
    await mount()
    await act(() => passTime(time, 350))

    expect(text()).toContain("Loading tags…")
    expect(text()).not.toContain("No tags yet")
  })

  it("shows the tags loading while the groups are read", async () => {
    groupsStore.loading.value = true
    tagsStore.tags.value = []
    using time = new FakeTime()
    await mount()
    await act(() => passTime(time, 350))

    expect(text()).toContain("Loading tags…")
    expect(text()).not.toContain("No tags yet")
  })

  it("shows the names of the group's tags under the group's name", async () => {
    await mount()

    expect(text()).toContain("Team")
    expect(text()).toContain("Home")
  })

  it("shows the empty state when the group has no tags", async () => {
    tagsStore.tags.value = []
    await mount()

    expect(text()).toContain("No tags yet")
  })

  it("shows the list's error", async () => {
    tagsStore.listError.value = TAG_MESSAGES.load
    await mount()

    expect(text()).toContain("Could not load the tags")
  })

  it("lets an editor delete a tag through the store, after the confirmation", async () => {
    member(GroupRole.EDITOR)
    await mount()

    await click(button("Actions for Home"))
    await click(button("Delete tag"))
    const dialog = root!.querySelector<HTMLElement>("dialog")
    if (!dialog) throw new Error("the delete asks for no confirmation")
    expect(removed).toEqual([])
    await click(button("Delete tag", dialog))

    expect(removed).toEqual([home.id])
  })

  it("offers a viewer no delete", async () => {
    member(GroupRole.VIEWER)
    await mount()

    expect(text()).toContain("Home")
    expect(hasButton("Actions for Home")).toBe(false)
    expect(hasButton("Delete tag")).toBe(false)
  })

  it("says the group does not exist when the person is not in the selected group", async () => {
    groupsStore.groups.value = []
    await mount()

    expect(text()).toContain("This group does not exist.")
    expect(text()).not.toContain("Home")
  })

  describe("offline tag counts hint", () => {
    const HINT = "Counts include only notes saved on this device."
    const connection = Object.getOwnPropertyDescriptor(globalThis, "navigator")
    function setOnline(online: boolean): void {
      Object.defineProperty(globalThis, "navigator", {
        configurable: true,
        value: { onLine: online },
      })
      dispatchEvent(new Event(online ? "online" : "offline"))
    }

    afterEach(() => {
      configureModules({})
      if (connection) Object.defineProperty(globalThis, "navigator", connection)
      else Reflect.deleteProperty(globalThis, "navigator")
    })

    it("shows the hint offline for a saved window with note counts, including 0, viewers and listError", async () => {
      setOnline(false)
      tagsStore.windowState.value = "saved"
      tagsStore.tags.value = [{ ...home, noteCount: 0 }]
      member(GroupRole.VIEWER)
      tagsStore.tags.value = [{ ...home, noteCount: 0 }]
      tagsStore.listError.value = TAG_MESSAGES.load
      await mount()

      expect(text()).toContain(HINT)
    })

    it("hides the hint when online, full copy, notes off, empty tags, or no noteCount", async () => {
      // Online
      setOnline(true)
      tagsStore.windowState.value = "saved"
      tagsStore.tags.value = [{ ...home, noteCount: 3 }]
      await mount()
      expect(text()).not.toContain(HINT)

      // Full copy (windowState undefined) offline
      await act(() => setOnline(false))
      await act(() => {
        tagsStore.windowState.value = undefined
      })
      expect(text()).not.toContain(HINT)

      // Empty tags
      await act(() => {
        tagsStore.windowState.value = "saved"
        tagsStore.tags.value = []
      })
      expect(text()).not.toContain(HINT)

      // No noteCount on any tag
      await act(() => {
        tagsStore.tags.value = [{ ...home, noteCount: undefined }]
      })
      expect(text()).not.toContain(HINT)

      // Notes off
      await act(() => {
        configureModules({ notes: false })
        tagsStore.tags.value = [{ ...home, noteCount: 3 }]
      })
      expect(text()).not.toContain(HINT)
    })
  })
})
