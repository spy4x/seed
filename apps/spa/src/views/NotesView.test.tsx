/**
 * The notes list wired to the app's stores, in a browser DOM (happy-dom): a new account lands here
 * after sign-in, so the first-steps card sits at the top of the page, above the list's header. The
 * onboarding store's answer is put in place of the server's, and every other read the page starts
 * gets a refusal, so the page never reaches a server.
 */
import "@preact/signals"
import { signal } from "@preact/signals"
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import { act } from "preact/test-utils"
import { type OnboardingStatus, UserMFAStatus, UserRole } from "@domain/identity"
import { GroupRole } from "@domain/groups"
import { LIST_GLOBALS } from "@ui/shell/list-testing.ts"
import { groupsStore } from "../state/groups.ts"
import { membersStore } from "../state/members.ts"
import { createNotesStore, notesStore, onlineNotes } from "../state/notes.ts"
import { onboardingStore } from "../state/onboarding.ts"
import { selectionStore } from "../state/selection.ts"
import { sessionState } from "../state/session.ts"
import { tagsStore } from "../state/tags.ts"
import { NotesView } from "./NotesView.tsx"

const window = new Window({ url: "http://app.localhost/" })
const NAMES = [
  "document",
  "location",
  "history",
  "getComputedStyle",
  "requestAnimationFrame",
  "cancelAnimationFrame",
  "HTMLElement",
  "Element",
  "HTMLInputElement",
  "HTMLTextAreaElement",
  "fetch",
  "CSS",
  "matchMedia",
] as const
const own = Object.fromEntries(
  NAMES.map((name) => [name, (globalThis as Record<string, unknown>)[name]]),
)
const signedOut = sessionState.value
const realStore = { ...onboardingStore }

const fresh: OnboardingStatus = {
  steps: {
    emailVerified: false,
    noteCreated: false,
    memberInvited: false,
    notificationsOn: false,
    twoFactorOn: false,
  },
  dismissed: false,
  tourSeen: false,
}

beforeAll(() => {
  // Preact draws into `document`, the router reads `location` and `history`, the library's tour
  // needs the rest (see `libs/ui/overview/onboarding.test.tsx`), the address filters ask whether a text
  // field has focus (the two field classes), and every read the page starts is refused.
  const refuse = () =>
    Promise.resolve(Response.json({ error: { code: "NO", message: "No" } }, { status: 503 }))
  Object.assign(
    globalThis,
    LIST_GLOBALS,
    Object.fromEntries(NAMES.map((name) => {
      if (name === "fetch") return [name, refuse]
      // Deno has no media queries: each test that needs a wide screen sets its own answer.
      if (name === "matchMedia") return [name, undefined]
      const value = (window as unknown as Record<string, unknown>)[name]
      return [
        name,
        typeof value === "function" && !/^[A-Z]/.test(name) ? value.bind(window) : value,
      ]
    })),
  )
  // The card reads the server through the socket; here it gets the answer of a new account.
  Object.assign(onboardingStore, {
    status: signal(fresh),
    visible: signal(true),
    open: () => Promise.resolve(),
    close: () => {},
  })
  sessionState.value = {
    ...signedOut,
    isReady: true,
    user: {
      id: 1,
      firstName: "Ada",
      lastName: "Lovelace",
      mfa: UserMFAStatus.NOT_CONFIGURED,
      role: UserRole.VIEWER,
      createdAt: new Date("2026-10-01T00:00:00Z"),
      updatedAt: new Date("2026-10-01T00:00:00Z"),
      deletedAt: null,
      lastLoginAt: new Date("2026-10-01T00:00:00Z"),
    },
  }
})

afterAll(async () => {
  Object.assign(globalThis, own)
  Object.assign(onboardingStore, realStore)
  sessionState.value = signedOut
  await window.happyDOM.close()
})

let root: HTMLElement | null = null

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  root?.remove()
  root = null
})

describe("NotesView", () => {
  it("shows the first-steps card under the notes heading, which starts the page", async () => {
    const { hook } = memoryLocation({ path: "/notes" })
    root = window.document.createElement("div") as unknown as HTMLElement
    window.document.body.appendChild(root as never)
    await act(() =>
      render(
        <Router hook={hook}>
          <NotesView />
        </Router>,
        root!,
      )
    )

    const card = root.querySelector("[data-e2e=onboarding]")
    const heading = root.querySelector("h1")
    expect(card).not.toBe(null)
    expect(heading).not.toBe(null)
    // The page header comes first (AGENTS.md, "One page header"); the card follows it.
    expect(heading!.compareDocumentPosition(card!) & 4).toBe(4)
  })

  describe("with a note you wrote", () => {
    // The sort menu shows only over a group's list with notes, so the stores hold a selected group
    // with one note. The notes store already has that group open, so the page reads nothing more.
    const groupId = "0193a5c0-0000-7000-8000-000000000002"
    const real = {
      notes: notesStore.notes.value,
      notesGroup: notesStore.groupId.value,
      selected: selectionStore.groupId.value,
      groups: groupsStore.groups.value,
    }
    beforeAll(() => {
      selectionStore.groupId.value = groupId
      groupsStore.groups.value = [{
        id: groupId,
        name: "Home",
        role: GroupRole.VIEWER,
        authorizationRevision: "1",
        changeSequence: "1",
        updatedAt: "2026-10-01T00:00:00Z",
      }]
      notesStore.groupId.value = groupId
      notesStore.notes.value = [{
        id: "0193a5c0-0000-7000-8000-000000000001",
        groupId,
        title: "Plan",
        body: "",
        tagIds: [],
        version: 1,
        changeSequence: "1",
        createdByUserId: 1,
        updatedByUserId: 1,
        createdAt: "2026-10-01T00:00:00Z",
        updatedAt: "2026-10-01T00:00:00Z",
      }]
    })
    afterAll(() => {
      notesStore.notes.value = real.notes
      notesStore.groupId.value = real.notesGroup
      selectionStore.groupId.value = real.selected
      groupsStore.groups.value = real.groups
    })

    /** Mounts the page at `path` and returns every address it has been at, the last one current. */
    async function mountAt(path: string): Promise<string[]> {
      // The router reads the search from this hook too: it carries `searchHook` (wouter 3.9).
      const { hook, history } = memoryLocation({ path, record: true })
      root = window.document.createElement("div") as unknown as HTMLElement
      window.document.body.appendChild(root as never)
      await act(() =>
        render(
          <Router hook={hook}>
            <NotesView />
          </Router>,
          root!,
        )
      )
      return history!
    }

    for (
      const [source, name, initials] of [
        ["name", "Maya Chen", "MC"],
        ["email when your name is empty", "", "R"],
      ]
    ) {
      it(`shows initials from your ${source} beside You`, async () => {
        const original = { ...membersStore }
        try {
          Object.assign(membersStore, {
            open: () => Promise.resolve(),
            groupId: signal(groupId),
            members: signal([{
              userId: 1,
              name,
              email: "river@example.com",
              role: GroupRole.VIEWER,
              joinedAt: "2026-10-01T00:00:00Z",
              isYou: true,
            }]),
          })
          await mountAt("/notes")
          const author = root!.querySelector("[data-e2e=note-author]")
          expect(author?.textContent).toBe("You")
          expect(author?.previousElementSibling?.textContent).toBe(initials)
        } finally {
          Object.assign(membersStore, original)
        }
      })
    }

    it("lets you load each page without scrolling when no notes match", async () => {
      const original = { loadMore: notesStore.loadMore, cursor: notesStore.nextCursor.value }
      const more = () => root!.querySelector<HTMLButtonElement>("[data-e2e=notes-more]")
      let reads = 0
      try {
        notesStore.nextCursor.value = "page-two"
        notesStore.loadMore = () => {
          reads++
          notesStore.nextCursor.value = reads === 1 ? "page-three" : null
          return Promise.resolve()
        }
        await mountAt("/notes?q=missing")
        expect(more()?.textContent).toBe("Load more")
        expect(reads).toBe(0)
        more()!.focus()
        await act(() => more()!.click())
        expect(reads).toBe(1)
        expect(document.activeElement).toBe(more())
        await act(() => more()!.click())
        expect(reads).toBe(2)
        expect(more()).toBeNull()
        expect(document.activeElement?.getAttribute("data-e2e")).toBe("filter-search")
      } finally {
        notesStore.loadMore = original.loadMore
        notesStore.nextCursor.value = original.cursor
      }
    })

    it("focuses the first new match in display order, even on the last page", async () => {
      const original = notesStore.notes.value
      const cursor = notesStore.nextCursor.value
      const load = notesStore.loadMore
      const more = () => root!.querySelector<HTMLButtonElement>("[data-e2e=notes-more]")!
      const alpha = { ...original[0], id: "0193a5c0-0000-7000-8000-000000000003", title: "Trip A" }
      const beta = { ...alpha, id: "0193a5c0-0000-7000-8000-000000000004", title: "Trip B" }
      const gamma = { ...alpha, id: "0193a5c0-0000-7000-8000-000000000005", title: "Trip C" }
      try {
        notesStore.nextCursor.value = "two"
        notesStore.loadMore = () => {
          const second = notesStore.nextCursor.value === "two"
          const page = second ? [gamma, alpha] : [beta]
          notesStore.notes.value = [...notesStore.notes.value, ...page]
          notesStore.nextCursor.value = second ? "three" : null
          return Promise.resolve()
        }
        await mountAt("/notes?q=trip&sort=title&dir=asc")
        for (const note of [alpha, beta]) {
          more().focus()
          await act(() => more().click())
          expect(document.activeElement?.closest("[role=listitem]")?.getAttribute("data-e2e"))
            .toBe(`note-${note.id}`)
        }
      } finally {
        notesStore.notes.value = original
        notesStore.nextCursor.value = cursor
        notesStore.loadMore = load
      }
    })

    it("leaves focus where you moved it while loading and on later updates", async () => {
      const original = notesStore.notes.value
      const cursor = notesStore.nextCursor.value
      const load = notesStore.loadMore
      try {
        notesStore.nextCursor.value = "two"
        notesStore.loadMore = () => Promise.resolve()
        await mountAt("/notes?q=trip")
        const more = root!.querySelector<HTMLButtonElement>("[data-e2e=notes-more]")!
        more.focus()
        await act(() => more.click())
        root!.querySelector<HTMLInputElement>("[data-e2e=filter-search]")!.focus()
        await act(() => {
          notesStore.notes.value = [{ ...original[0], title: "Trip" }]
          notesStore.nextCursor.value = "three"
        })
        expect(document.activeElement?.getAttribute("data-e2e")).toBe("filter-search")
        more.focus()
        await act(() => {
          notesStore.nextCursor.value = "four"
        })
        expect(document.activeElement === more).toBe(true)
      } finally {
        notesStore.notes.value = original
        notesStore.nextCursor.value = cursor
        notesStore.loadMore = load
      }
    })

    it("requests another page at the end of the unfiltered list", async () => {
      const original = { loadMore: notesStore.loadMore, cursor: notesStore.nextCursor.value }
      const Observer = globalThis.IntersectionObserver
      let reachEnd: (() => void) | undefined
      let reads = 0
      try {
        Object.assign(globalThis, {
          IntersectionObserver: class {
            constructor(private receive: (entries: { isIntersecting: boolean }[]) => void) {}
            observe(element: Element) {
              if (element.getAttribute("aria-hidden") === "true") {
                reachEnd = () => this.receive([{ isIntersecting: true }])
              }
            }
            disconnect() {}
          },
        })
        notesStore.nextCursor.value = "page-two"
        notesStore.loadMore = () => {
          reads++
          return Promise.resolve()
        }
        await mountAt("/notes")
        expect(root!.querySelector("[data-e2e=notes-more]")).toBeNull()
        expect(reads).toBe(0)
        expect(reachEnd).toBeDefined()
        reachEnd!()
        expect(reads).toBe(1)
        const first = reachEnd
        await act(() => {
          notesStore.nextCursor.value = "page-three"
        })
        expect(reachEnd).not.toBe(first)
      } finally {
        globalThis.IntersectionObserver = Observer
        notesStore.loadMore = original.loadMore
        notesStore.nextCursor.value = original.cursor
      }
    })

    it("responds to offline and online events only while the list is mounted", async () => {
      const original = { ...notesStore }
      const connection = Object.getOwnPropertyDescriptor(navigator, "onLine")
      const change = (online: boolean) => {
        Object.defineProperty(navigator, "onLine", { configurable: true, value: online })
        dispatchEvent(new Event(online ? "online" : "offline"))
      }
      let reads = 0
      try {
        notesStore.windowState = signal<"saved" | "online" | undefined>("online")
        notesStore.refresh = () => {
          reads++
          notesStore.windowState.value = navigator.onLine ? "online" : "saved"
          return Promise.resolve()
        }
        await mountAt("/notes")
        await act(() => change(false))
        expect(reads).toBe(1)
        expect(root!.textContent).toContain("Connect to see older notes.")
        await act(() => change(true))
        expect(reads).toBe(2)
        expect(root!.textContent).not.toContain("Connect to see older notes.")
        await act(() => render(null, root!))
        change(false)
        change(true)
        expect(reads).toBe(2)
      } finally {
        if (connection) Object.defineProperty(navigator, "onLine", connection)
        else Reflect.deleteProperty(navigator, "onLine")
        Object.assign(notesStore, original)
      }
    })

    it("refreshes windowed tagsStore on offline and online events", async () => {
      const original = { ...notesStore }
      const originalTags = { ...tagsStore }
      const connection = Object.getOwnPropertyDescriptor(navigator, "onLine")
      const change = (online: boolean) => {
        Object.defineProperty(navigator, "onLine", { configurable: true, value: online })
        dispatchEvent(new Event(online ? "online" : "offline"))
      }
      let tagReads = 0
      try {
        notesStore.windowState = signal<"saved" | "online" | undefined>("online")
        notesStore.refresh = () => Promise.resolve()
        tagsStore.windowState = signal<"saved" | "online" | undefined>("online")
        tagsStore.refresh = () => {
          tagReads++
          return Promise.resolve()
        }
        await mountAt("/notes")
        await act(() => change(false))
        expect(tagReads).toBe(1)
        await act(() => change(true))
        expect(tagReads).toBe(2)
      } finally {
        if (connection) Object.defineProperty(navigator, "onLine", connection)
        else Reflect.deleteProperty(navigator, "onLine")
        Object.assign(notesStore, original)
        Object.assign(tagsStore, originalTags)
      }
    })

    /** A list with one row on the device and a second available on reconnect. */
    function windowedList() {
      const saved = { ...notesStore.notes.value[0], id: "a" }
      const state = { up: true, reads: 0 }
      const store = createNotesStore({
        ...onlineNotes,
        readLocal: () => Promise.resolve([saved]),
        fetchPage(_group, _cursor, _deleted, allowCached = true) {
          state.reads++
          if (!state.up && !allowCached) return Promise.reject(new TypeError("Failed to fetch"))
          return Promise.resolve({
            notes: state.up ? [saved, { ...saved, id: "b" }] : [saved],
            windowState: state.up ? "online" : "saved",
            nextCursor: null,
          })
        },
      })
      return { store, state, saved }
    }

    it("refreshes saved rows when returning from a note after reconnecting", async () => {
      const original = { ...notesStore }
      const { store, state, saved } = windowedList()
      await store.open(groupId, null)
      state.up = false
      await expect(store.refresh()).rejects.toThrow()
      await store.open(groupId, saved.id)
      state.up = true
      let request: Promise<void> | undefined
      Object.assign(notesStore, store, { refresh: () => request = store.refresh() })
      try {
        await mountAt("/notes")
        await act(async () => await request)
        expect(store.notes.value.map((n) => n.id)).toEqual(["a", "b"])
        expect(root!.textContent).not.toContain("Connect to see older notes.")
      } finally {
        Object.assign(notesStore, original)
      }
    })

    for (const path of ["/notes", "/notes?q=absent"]) {
      it(`offers manual retry after remounting a saved list online at ${path}`, async () => {
        const original = { ...notesStore }
        const { store, state, saved } = windowedList()
        state.up = false
        await store.open(groupId, null)
        await store.open(groupId, saved.id)
        let request: Promise<void> | undefined
        Object.assign(notesStore, store, {
          refresh: () => request = store.refresh(),
          loadMore: () => request = store.loadMore(),
        })
        try {
          await mountAt(path)
          await act(async () => {
            await expect(request).rejects.toThrow("Failed to fetch")
          })
          expect(state.reads).toBe(2)
          expect(root!.textContent).not.toContain("Connect to see older notes.")
          const more = () => root!.querySelector<HTMLButtonElement>("[data-e2e=notes-more]")
          expect(more()).not.toBeNull()
          await act(async () => {
            more()!.click()
            await request
          })
          expect(state.reads).toBe(3)
          state.up = true
          await act(async () => {
            more()!.click()
            await request
          })
          expect(store.notes.value.map((n) => n.id)).toEqual(["a", "b"])
          expect(more()).toBeNull()
        } finally {
          Object.assign(notesStore, original)
        }
      })
    }

    it("reuses the notes while typing and searches changed notes immediately", async () => {
      const saved = notesStore.notes.value
      let reads = 0
      try {
        notesStore.notes.value = [{
          ...saved[0],
          get body() {
            reads++
            return "Milk"
          },
        }]
        await mountAt("/notes?q=zebra")
        const title = () => root!.querySelector("[data-e2e=note-item-title]")?.textContent
        expect(title()).toBeUndefined()
        const before = reads
        const input = root!.querySelector<HTMLInputElement>("[data-e2e=notes-filter-bar] input")!
        await act(() => {
          input.value = "milk"
          input.dispatchEvent(new window.Event("input", { bubbles: true }) as never)
        })
        expect(title()).toBe("Plan")
        expect(reads).toBe(before)
        await act(() => {
          notesStore.notes.value = saved
        })
        expect(title()).toBeUndefined()
      } finally {
        notesStore.notes.value = saved
      }
    })

    /** The sort menu's button, found by the order it names. */
    function sortButton(label: string): HTMLButtonElement {
      const button = [...root!.querySelectorAll("[data-e2e=notes-filter-bar] button")]
        .find((button) => button.textContent?.includes(label))
      if (!button) throw new Error(`no sort button reads ${label}`)
      return button as HTMLButtonElement
    }

    async function clickOn(element: Element) {
      await act(() => {
        element.dispatchEvent(
          new window.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }) as never,
        )
      })
    }

    /** Opens the sort menu that names `label` and picks the item that reads `item`. */
    async function pick(label: string, item: string) {
      const button = sortButton(label)
      await clickOn(button)
      const found = [...button.parentElement!.querySelectorAll("[role=menuitemradio]")]
        .find((entry) => entry.textContent === item)
      if (!found) throw new Error(`the sort menu has no ${item}`)
      await clickOn(found)
    }

    const dirOf = (address: string) => new URL(address, "http://app.localhost").searchParams

    it("writes dir=asc for Oldest first, and drops it when Title starts in its own direction", async () => {
      const history = await mountAt("/notes")
      await pick("Last updated", "Oldest first")
      expect(dirOf(history.at(-1)!).get("dir")).toBe("asc")

      await pick("Last updated", "Title")
      expect(dirOf(history.at(-1)!).get("sort")).toBe("title")
      expect(dirOf(history.at(-1)!).has("dir")).toBe(false)
    })

    it("reads dir=desc from the address, so Title shows Z–A after a reload", async () => {
      await mountAt("/notes?sort=title&dir=desc")
      const button = sortButton("Title")
      expect(button.textContent).toContain("Z–A")
      expect(button.textContent).not.toContain("A–Z")
    })
  })
})
