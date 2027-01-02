/**
 * An open overview in a browser DOM (happy-dom): when the selected group changes under it, with the
 * notes off, because `/overview/:groupId` is then where every visit lands; and its Undo message. A
 * fake `fetch` refuses every read, so the page never reaches a server.
 */
import { signal } from "@preact/signals"
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, beforeEach, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { Route, Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import { RealtimeRequestError } from "@spy4x/realtime"
import { GroupRole } from "@domain/groups"
import type { Preferences } from "@domain/identity"
import { configureModules } from "../modules.ts"
import { groupsStore } from "../state/groups.ts"
import { preferencesState } from "../state/preferences.ts"
import { toasts } from "../state/toasts.ts"
import { selectionStore } from "../state/selection.ts"
import { overviewPageActions, OverviewRedirect, OverviewView } from "./OverviewView.tsx"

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
  "fetch",
] as const
const own = Object.fromEntries(
  NAMES.map((name) => [name, (globalThis as Record<string, unknown>)[name]]),
)

const PERSONAL = "0190a000-0000-7000-8000-0000000000a1"
const SAMPLE = "0190a000-0000-7000-8000-0000000000a2"
const OTHER = "0190a000-0000-7000-8000-0000000000a3"

let root: HTMLElement | null = null

beforeAll(() => {
  Object.assign(
    globalThis,
    Object.fromEntries(NAMES.map((name) => {
      if (name === "fetch") {
        return [name, () => Promise.resolve(Response.json({}, { status: 503 }))]
      }
      const value = (window as unknown as Record<string, unknown>)[name]
      return [
        name,
        typeof value === "function" && !/^[A-Z]/.test(name) ? value.bind(window) : value,
      ]
    })),
  )
})

beforeEach(() => {
  configureModules({ notes: false })
  groupsStore.groups.value = [[PERSONAL, "Personal"], [SAMPLE, "Sample"], [OTHER, "Other"]].map((
    [id, name],
  ) => ({ id, name, role: GroupRole.OWNER, changeSequence: "1" } as (
    typeof groupsStore.groups.value[0]
  )))
  groupsStore.loading.value = false
})

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  root?.remove()
  root = null
  configureModules({})
  groupsStore.discard()
  groupsStore.groups.value = []
  groupsStore.loading.value = true
  selectionStore.reset()
})

afterAll(async () => {
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

/** Opens `path` with `selected` as the selected group; the addresses visited since. */
async function open(path: string, selected: string): Promise<string[]> {
  selectionStore.groupId.value = selected
  const { hook, history } = memoryLocation({ path, record: true })
  root = window.document.createElement("div") as unknown as HTMLElement
  window.document.body.appendChild(root as never)
  await act(() =>
    render(
      <Router hook={hook}>
        <Route path="/overview/:groupId">
          {(params) => <OverviewView key={params.groupId} groupId={params.groupId} />}
        </Route>
      </Router>,
      root!,
    )
  )
  return history
}

const select = (groupId: string | null) => act(() => void (selectionStore.groupId.value = groupId))

describe("overview page commands", () => {
  it("offers no range or customisation commands without widgets", async () => {
    await open(`/overview/${PERSONAL}`, PERSONAL)
    expect(overviewPageActions.value).toBeNull()
  })

  it("offers both commands while the overview with widgets is open", async () => {
    configureModules({})
    await open(`/overview/${PERSONAL}`, PERSONAL)
    expect(overviewPageActions.value?.openRange).toBeInstanceOf(Function)
    expect(overviewPageActions.value?.openCustomise).toBeInstanceOf(Function)
    await act(() => render(null, root!))
    expect(overviewPageActions.value).toBeNull()
  })
})

describe("an open overview when the selected group changes", () => {
  it("moves on to the newly selected group each time, keeping the range", async () => {
    const history = await open(`/overview/${PERSONAL}?preset=last-7-days`, PERSONAL)
    await select(SAMPLE)
    expect(history).toEqual([`/overview/${SAMPLE}?preset=last-7-days`])
    await select(OTHER)
    expect(history).toEqual([`/overview/${OTHER}?preset=last-7-days`])
  })

  it("stays on a group that was opened by its address and is not the selected one", async () => {
    const history = await open(`/overview/${OTHER}`, PERSONAL)
    await select(SAMPLE)
    expect(history).toEqual([`/overview/${OTHER}`])
  })

  it("moves on from a group that was selected only after its page was opened", async () => {
    const history = await open(`/overview/${OTHER}`, PERSONAL)
    await select(OTHER)
    await select(SAMPLE)
    expect(history).toEqual([`/overview/${SAMPLE}`])
  })

  it("waits for the list of groups to name a group it has not read yet", async () => {
    const groups = groupsStore.groups.value
    groupsStore.groups.value = groups.filter(({ id }) => id !== SAMPLE)
    const history = await open(`/overview/${PERSONAL}`, PERSONAL)
    await select(SAMPLE)
    expect(history).toEqual([`/overview/${PERSONAL}`])
    await act(() => void (groupsStore.groups.value = groups))
    expect(history).toEqual([`/overview/${SAMPLE}`])
  })

  it("stays when the selection is forgotten, as on sign-out", async () => {
    const history = await open(`/overview/${PERSONAL}`, PERSONAL)
    await select(null)
    expect(history).toEqual([`/overview/${PERSONAL}`])
  })
})

describe("/overview before and after the selection is known", () => {
  /** Opens `/overview` with the selection and both loads as given; the addresses visited since. */
  async function openRoot(
    { selected = null, known, loading }: {
      selected?: string | null
      known: boolean
      loading: boolean
    },
  ): Promise<string[]> {
    selectionStore.groupId.value = selected
    selectionStore.known.value = known
    groupsStore.loading.value = loading
    const { hook, history } = memoryLocation({ path: "/overview", record: true })
    root = window.document.createElement("div") as unknown as HTMLElement
    window.document.body.appendChild(root as never)
    await act(() =>
      render(
        <Router hook={hook}>
          <OverviewRedirect />
        </Router>,
        root!,
      )
    )
    return history
  }

  it("goes nowhere while the groups load", async () => {
    expect(await openRoot({ known: true, loading: true })).toEqual(["/overview"])
  })

  it("goes nowhere while the selection is not known, then to the group once selected", async () => {
    const history = await openRoot({ known: false, loading: false })
    expect(history).toEqual(["/overview"])
    await select(SAMPLE)
    expect(history).toEqual([`/overview/${SAMPLE}`])
  })

  it("goes to the groups page once it is known that no group is selected", async () => {
    const history = await openRoot({ known: false, loading: false })
    await act(() => void (selectionStore.known.value = true))
    expect(history).toEqual(["/groups"])
  })

  it("goes to a selected group even while the groups still load", async () => {
    expect(await openRoot({ selected: SAMPLE, known: true, loading: true }))
      .toEqual([`/overview/${SAMPLE}`])
  })
})

describe("the Undo message of an overview", () => {
  const { save, value } = preferencesState
  /** What the next saves answer: `true` until a test says otherwise. */
  let saves = true
  const pending: Promise<void>[] = []

  function delaySave() {
    const { promise, resolve } = Promise.withResolvers<void>()
    pending.push(promise)
    return () =>
      act(async () => {
        resolve()
        await promise
      })
  }

  beforeEach(() => {
    configureModules({})
    saves = true
    const record = signal(value.peek())
    // The real store needs a signed-in session; this one keeps what it is given, or refuses it.
    Object.assign(preferencesState, {
      value: record,
      save: (patch: Partial<Preferences>) => {
        if (saves) record.value = { ...record.value, ...patch }
        return pending.shift()?.then(() => ({ ok: saves })) ?? Promise.resolve({ ok: saves })
      },
    })
  })

  afterEach(() => {
    pending.length = 0
    Object.assign(preferencesState, { save, value })
    toasts.clear()
  })

  const cards = () =>
    ["total", "added", "over-time"].filter((name) =>
      root!.querySelector(`[data-e2e="overview-widget-notes.${name}"]`)
    )
  const bodies = () => toasts.list.value.map((toast) => toast.body)
  const undo = () => act(async () => void await toasts.list.value.at(-1)!.action!.onAction())

  const click = (element: unknown) =>
    act(async () => {
      if (!element) throw new Error("nothing to click")
      ;(element as HTMLElement).dispatchEvent(
        new window.MouseEvent("click", { bubbles: true, cancelable: true }) as unknown as Event,
      )
      await Promise.resolve()
    })

  async function press(label: string, within: string): Promise<void> {
    const button = [...window.document.querySelectorAll(
      `${within} button, ${within} [role=menuitem]`,
    )]
      .find((candidate) =>
        candidate.textContent?.trim() === label || candidate.getAttribute("aria-label") === label
      )
    if (!button) throw new Error(`nothing reads ${label} in ${within}`)
    await click(button)
  }

  async function hide(name: string, title: string): Promise<void> {
    const card = `[data-e2e="overview-widget-notes.${name}"]`
    await press(`Actions for ${title}`, card)
    await press("Hide widget", card)
  }

  async function menu(action: "reset" | "customise"): Promise<void> {
    await click(root!.querySelector('[data-e2e="overview-menu"]'))
    await click(root!.querySelector(`[data-e2e="overview-${action}"]`))
  }

  it("shows a failed menu reset in a toast and a failed dialog reset inline", async () => {
    await open(`/overview/${PERSONAL}`, PERSONAL)
    await hide("added", "Notes added")
    saves = false
    await menu("reset")
    const message = "We could not save your layout. Check your connection and try again."
    expect(bodies()).toEqual([message])
    expect(cards()).toEqual(["total", "over-time"])

    toasts.clear()
    await menu("customise")
    await press("Reset to default", "dialog")
    expect(window.document.querySelector("dialog")!.textContent).toContain(message)
    expect(bodies()).toEqual([])
  })

  it("cancels reset Undo only when Customise changes the layout", async () => {
    await open(`/overview/${PERSONAL}`, PERSONAL)
    await menu("reset")
    await menu("customise")
    expect(bodies()).toEqual(["Default layout restored."])
    await click(window.document.querySelector('[aria-label="Show Notes added"]'))
    await press("Done", "dialog")
    expect(cards()).toEqual(["total", "over-time"])
    expect(bodies()).toEqual([])
  })

  it("keeps a late reset from offering Undo after a Customise edit", async () => {
    await open(`/overview/${PERSONAL}`, PERSONAL)
    const reset = delaySave()
    await menu("reset")
    await menu("customise")
    await press("Move Notes", "dialog")
    await press("Move down", "dialog")
    await reset()
    expect(bodies()).toEqual([])
  })

  it("focuses the only card restored by Undo after the last hide", async () => {
    await open(`/overview/${PERSONAL}`, PERSONAL)
    await hide("added", "Notes added")
    await hide("total", "Notes")
    await hide("over-time", "Notes over time")
    expect(document.activeElement?.getAttribute("data-e2e")).toBe("overview-all-hidden-customise")
    await undo()
    expect(document.activeElement?.getAttribute("data-e2e")).toBe("overview-widget-notes.over-time")
  })

  it("offers no Undo for the older of two delayed hides while the newest is pending", async () => {
    await open(`/overview/${PERSONAL}`, PERSONAL)
    const first = delaySave()
    const second = delaySave()
    await hide("added", "Notes added")
    await hide("total", "Notes")
    await first()
    expect(bodies()).toEqual([])
    await second()
    expect(bodies()).toEqual(["Notes hidden."])
    await undo()
    expect(cards()).toEqual(["total", "over-time"])
  })

  it("keeps one message, for the last card hidden, and its Undo brings back only that card", async () => {
    await open(`/overview/${PERSONAL}`, PERSONAL)
    expect(cards()).toEqual(["total", "added", "over-time"])

    await hide("added", "Notes added")
    const first = toasts.list.value[0].id
    await hide("total", "Notes")

    expect(bodies()).toEqual(["Notes hidden."])
    // A new message, not the old one with new words: that one would keep the time it had left.
    expect(toasts.list.value[0].id).not.toBe(first)

    await undo()
    expect(cards()).toEqual(["total", "over-time"])
  })

  it("says a support view is read-only when it refuses a hide or reset", async () => {
    await open(`/overview/${PERSONAL}`, PERSONAL)
    const error = new RealtimeRequestError("forbidden", "no", undefined, { reason: "VIEW_ONLY" })
    Object.assign(preferencesState, {
      save: () => Promise.resolve({ ok: false, reason: "failed", error }),
    })

    await hide("added", "Notes added")

    // With no language provider the shared message shows as its key.
    expect(bodies()).toEqual(["Reason.VIEW_ONLY"])
    toasts.clear()
    await menu("reset")
    expect(bodies()).toEqual(["Reason.VIEW_ONLY"])
  })

  it("keeps a card hidden after the message appeared when Undo is pressed", async () => {
    await open(`/overview/${PERSONAL}`, PERSONAL)
    await hide("added", "Notes added")
    // Another device hides a second card while the message is still on screen.
    await act(() =>
      void preferencesState.save({
        overview: [{ id: "notes.total", hidden: true }, { id: "notes.added", hidden: true }],
      })
    )

    await undo()
    expect(cards()).toEqual(["added", "over-time"])
  })

  it("takes the message of a hide away when the layout is reset, and Undo brings the layout back", async () => {
    await open(`/overview/${PERSONAL}`, PERSONAL)
    await hide("added", "Notes added")
    await menu("reset")

    expect(bodies()).toEqual(["Default layout restored."])
    expect(cards()).toEqual(["total", "added", "over-time"])

    await undo()
    expect(cards()).toEqual(["total", "over-time"])
  })

  it("says so when an Undo could not be saved", async () => {
    await open(`/overview/${PERSONAL}`, PERSONAL)
    await hide("added", "Notes added")
    saves = false

    await undo()
    expect(toasts.list.value.at(-1)!.dataE2E).toBe("overview-save-failed")
    expect(cards()).toEqual(["total", "over-time"])
  })
})

describe("Copy link on the overview", () => {
  const originalClipboard = Object.getOwnPropertyDescriptor(globalThis.navigator, "clipboard")

  beforeEach(() => {
    configureModules({})
  })

  function setClipboard(value: unknown) {
    Object.defineProperty(globalThis.navigator, "clipboard", {
      value,
      configurable: true,
    })
  }

  afterEach(() => {
    toasts.clear()
    if (originalClipboard) {
      Object.defineProperty(globalThis.navigator, "clipboard", originalClipboard)
    } else {
      delete (globalThis.navigator as { clipboard?: unknown }).clipboard
    }
  })

  const clickCopyLink = async () => {
    const menu = root!.querySelector(`[data-e2e="overview-menu"]`) as HTMLElement | null
    if (!menu) throw new Error("missing overview-menu")
    await act(async () => {
      menu.dispatchEvent(
        new window.MouseEvent("click", { bubbles: true, cancelable: true }) as unknown as Event,
      )
      await Promise.resolve()
    })
    const item = window.document.querySelector(`[data-e2e="overview-copy-link"]`)
    if (!item) throw new Error("missing overview-copy-link menuitem")
    await act(async () => {
      item.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true }))
      await Promise.resolve()
    })
  }

  it("shows the error toast without throwing when navigator.clipboard is undefined", async () => {
    setClipboard(undefined)
    await open(`/overview/${PERSONAL}`, PERSONAL)

    await clickCopyLink()

    const toast = toasts.list.value.at(-1)
    expect(toast?.type).toBe("error")
    expect(toast?.title).toBe("Could not copy the link")
    expect(toast?.body).toBe(
      "Your browser blocked it. Copy the link from the address bar.",
    )
  })

  it("shows the error toast when clipboard.writeText rejects", async () => {
    setClipboard({ writeText: () => Promise.reject(new Error("denied")) })
    await open(`/overview/${PERSONAL}`, PERSONAL)

    await clickCopyLink()

    const toast = toasts.list.value.at(-1)
    expect(toast?.type).toBe("error")
    expect(toast?.title).toBe("Could not copy the link")
    expect(toast?.body).toBe(
      "Your browser blocked it. Copy the link from the address bar.",
    )
  })

  it("shows the overview-link-copied success toast when clipboard.writeText succeeds", async () => {
    const copied: string[] = []
    setClipboard({
      writeText: (text: string) => {
        copied.push(text)
        return Promise.resolve()
      },
    })
    await open(`/overview/${PERSONAL}`, PERSONAL)

    await clickCopyLink()

    expect(copied.length).toBe(1)
    const toast = toasts.list.value.at(-1)
    expect(toast?.type).toBe("success")
    expect(toast?.dataE2E).toBe("overview-link-copied")
  })
})
