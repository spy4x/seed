/**
 * The inbox wired to the real notifications store, in a browser DOM (happy-dom): the page opens the
 * store on mount and closes it on unmount, shows each state the store holds, and sends the person's
 * reads to the store. The store's `open`, `close`, `loadMore`, `markRead` and `markAllRead` are
 * stubbed, so the page never reads the server; `NotificationsScreen` itself is tested in
 * `libs/ui/shell/notifications.test.tsx`.
 */
import "@preact/signals"
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, beforeEach, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { NOTIFICATION_MESSAGES, type NotificationRow } from "@ui/shell/notifications-screen.tsx"
import { notificationsStore } from "../state/notifications.ts"
import { NotificationsView } from "./NotificationsView.tsx"

const window = new Window({ url: "http://app.localhost/notifications" })
const NAMES = ["document", "location", "history"] as const
const own = Object.fromEntries(
  NAMES.map((name) => [name, (globalThis as Record<string, unknown>)[name]]),
)
const METHODS = ["open", "close", "loadMore", "markRead", "markAllRead"] as const
const realStore = Object.fromEntries(METHODS.map((name) => [name, notificationsStore[name]]))

/** Each stubbed store call, as its name and its argument when it has one. */
let calls: string[] = []

beforeAll(() => {
  // Preact draws into `document`; the router reads `location` and `history`.
  Object.assign(globalThis, {
    document: window.document,
    location: window.location,
    history: window.history,
  })
  Object.assign(
    notificationsStore,
    Object.fromEntries(METHODS.map((name) => [name, (id?: string) => {
      calls.push(id === undefined ? name : `${name} ${id}`)
      return name === "close" ? undefined : Promise.resolve()
    }])),
  )
})

afterAll(async () => {
  Object.assign(globalThis, own)
  Object.assign(notificationsStore, realStore)
  await window.happyDOM.close()
})

function row(id: string, parts: Partial<NotificationRow> = {}): NotificationRow {
  return {
    id,
    kind: "group.removed",
    payload: { groupName: "Family" },
    link: "/groups",
    readAt: null,
    createdAt: "2026-10-01T00:00:00.000Z",
    ...parts,
  }
}

let root: HTMLElement | null = null

beforeEach(() => {
  calls = []
})

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  root?.remove()
  root = null
  notificationsStore.reset()
})

async function mount(): Promise<void> {
  root = window.document.createElement("div") as unknown as HTMLElement
  window.document.body.appendChild(root as never)
  await act(() => render(<NotificationsView />, root!))
}

/** The page's text, spaces collapsed. */
function text(): string {
  return (root!.textContent ?? "").replace(/\s+/g, " ")
}

/** The button whose text is `name`, or `null`. */
function button(name: string): HTMLElement | null {
  return [...root!.querySelectorAll<HTMLElement>("button")]
    .find((candidate) => candidate.textContent?.trim() === name) ?? null
}

async function click(element: Element): Promise<void> {
  await act(() => {
    element.dispatchEvent(
      new window.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }) as never,
    )
  })
}

describe("NotificationsView", () => {
  it("opens the store on mount and closes it on unmount", async () => {
    await mount()
    expect(calls).toEqual([`open`])
    // A later render keeps the store open: it neither closes nor opens it again.
    await act(() => {
      notificationsStore.unreadCount.value = 3
    })
    expect(calls).toEqual([`open`])

    await act(() => render(null, root!))
    expect(calls).toEqual([`open`, `close`])
  })

  it("shows the loading state while the first page is read", async () => {
    notificationsStore.loading.value = true
    await mount()

    expect(text()).toContain("Loading…")
    expect(text()).not.toContain("You're all caught up.")
  })

  it("shows the empty state when there is no notification", async () => {
    await mount()

    expect(text()).toContain("You're all caught up.")
  })

  it("shows each notification and the unread count", async () => {
    notificationsStore.notifications.value = [
      row("2", { payload: { groupName: "Trip" } }),
      row("1", { readAt: "2026-10-02T00:00:00.000Z" }),
    ]
    notificationsStore.unreadCount.value = 3
    await mount()

    expect(text()).toContain("Trip")
    expect(text()).toContain("Family")
    expect(text()).toContain("3 unread")
  })

  it("offers to load more while there is a next page, and loads it through the store", async () => {
    notificationsStore.notifications.value = [row("1")]
    notificationsStore.nextCursor.value = "cursor-2"
    await mount()

    const more = button("Load more")
    if (!more) throw new Error("the page offers no Load more")
    await click(more)
    expect(calls).toEqual([`open`, `loadMore`])
  })

  it("offers no load more on the last page", async () => {
    notificationsStore.notifications.value = [row("1")]
    await mount()

    // A boolean, not the element: printing a happy-dom element in a failure overflows the stack.
    expect(button("Load more") !== null).toBe(false)
  })

  it("marks one notification read when its link is followed, and all of them from the header", async () => {
    notificationsStore.notifications.value = [row("1")]
    notificationsStore.unreadCount.value = 1
    await mount()

    const link = root!.querySelector(`a[href="/groups"]`)
    if (!link) throw new Error("the notification has no link")
    await click(link)
    const all = button("Mark all as read")
    if (!all) throw new Error("the page offers no Mark all as read")
    await click(all)

    expect(calls).toEqual([`open`, `markRead 1`, `markAllRead`])
  })

  it("shows the store's error", async () => {
    notificationsStore.error.value = NOTIFICATION_MESSAGES.load
    await mount()

    expect(text()).toContain("Could not load the notifications")
  })
})
