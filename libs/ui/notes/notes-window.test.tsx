/**
 * The notes list draws only the rows in view (`NotesList`), in happy-dom. happy-dom has no layout,
 * so the page's scroll is faked here: `scrollBy` moves a number, and every box starts that far
 * above the window.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import { type NoteRow, NotesScreen, type NotesScreenProps } from "./notes-screen.tsx"
import { NO_NOTE_FILTERS } from "./notes-filter.ts"
import { LIST_GLOBALS } from "../shell/list-testing.ts"

const window = new Window({ url: "http://app.localhost/" })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  location: globalThis.location,
  getComputedStyle: globalThis.getComputedStyle,
}
let scrolled = 0

beforeAll(() => {
  Object.assign(globalThis, {
    ...LIST_GLOBALS,
    document: window.document,
    FormData: window.FormData,
    location: window.location,
    getComputedStyle: window.getComputedStyle.bind(window),
    scrollBy: ({ top }: { top: number }) => scrolled = Math.max(0, scrolled + top),
  })
  window.HTMLElement.prototype.getBoundingClientRect = () => new window.DOMRect(0, -scrolled, 0, 0)
})

afterAll(async () => {
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

let root: HTMLElement | null = null

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  document.body.innerHTML = ""
  root = null
  scrolled = 0
})

const id = (n: number) => `7b6d8d6c-1af5-4f04-8ae4-${String(n).padStart(12, "0")}`

/** `count` notes titled "Note 1" to "Note <count>", in the order the list shows them. */
function notesOf(count: number): NoteRow[] {
  return Array.from({ length: count }, (_, i) => ({
    id: id(i + 1),
    title: `Note ${i + 1}`,
    body: "",
    version: 1,
    // Newest first is the list's own order.
    updatedAt: new Date(Date.UTC(2026, 9, 1) - i * 60_000).toISOString(),
  }))
}

const group = { id: id(0), name: "Team", canWrite: true }
const family = { id: "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111003", name: "Family" }
const many = notesOf(200)

function screen(props: Partial<NotesScreenProps>): VNode {
  return (
    <NotesScreen
      group={group}
      notes={many}
      loading={false}
      listError={null}
      moveTargets={[family]}
      onMove={() => {}}
      onDelete={() => {}}
      {...props}
    />
  )
}

async function mount(node: VNode): Promise<void> {
  root = document.createElement("div")
  document.body.append(root)
  await act(() => render(node, root!))
}

/** Re-renders, then lets a focus that waits for a row to be drawn run. */
async function rerender(node: VNode): Promise<void> {
  await act(() => render(node, root!))
  await act(() => new Promise((resolve) => setTimeout(resolve, 5)))
}

function find<T extends Element = HTMLElement>(selector: string): T {
  const element = document.querySelector(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element as unknown as T
}

const row = (n: number) => `[data-e2e=note-${id(n)}]`

/** The positions, in the whole list, of the rows the page holds, in page order. */
function drawn(list = "note-list"): number[] {
  return [...document.querySelectorAll(`[data-e2e=${list}] [role=listitem]`)]
    .map((item) => Number(item.getAttribute("aria-posinset")))
}

/** Scrolls the page so that `top` pixels of the list are above the window. */
async function scrollTo(top: number): Promise<void> {
  scrolled = top
  await act(() => void globalThis.dispatchEvent(new Event("scroll")))
}

async function click(selector: string): Promise<void> {
  await act(() => find<HTMLElement>(selector).click())
}

async function focus(selector: string): Promise<void> {
  await act(() => find<HTMLElement>(selector).focus())
}

/** The row that holds what has focus, else the focused element's hook or tag. */
function focused(): string | null | undefined {
  const element = document.activeElement
  return element?.closest("[role=listitem]")?.getAttribute("aria-posinset") ??
    element?.getAttribute("data-e2e") ?? element?.tagName
}

async function tick(n: number): Promise<void> {
  const box = find<HTMLInputElement>(`${row(n)} input`)
  box.checked = true
  await act(() => {
    box.dispatchEvent(new window.Event("change", { bubbles: true }) as unknown as Event)
  })
}

async function submitMove(): Promise<void> {
  const form = find("[data-e2e=notes-move]").closest("form")!
  await act(async () => {
    form.dispatchEvent(
      new window.SubmitEvent("submit", { bubbles: true, cancelable: true }) as unknown as Event,
    )
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

async function deleteNote(n: number): Promise<void> {
  await focus(`${row(n)} [data-e2e=note-menu]`)
  await click(`${row(n)} [data-e2e=note-menu]`)
  await click(`${row(n)} [data-e2e=note-delete]`)
}

const without = (notes: NoteRow[], n: number) => notes.filter((note) => note.id !== id(n))

describe("NotesScreen's windowed list", () => {
  it("draws only the rows in view of 10,000 notes, each saying its place in the whole list", async () => {
    await mount(screen({ notes: notesOf(10_000) }))

    const places = drawn()
    expect(places.length).toBeLessThan(20)
    expect(places).toEqual(places.map((_, i) => i + 1))
    expect(find(`${row(1)}`).getAttribute("aria-setsize")).toBe("10000")

    await scrollTo(1_000_000)
    expect(drawn().at(-1)).toBe(10_000)
    expect(drawn().length).toBeLessThan(20)
  })

  it("draws only the rows in view of the deleted notes", async () => {
    await mount(screen({ showDeleted: true, onShowDeletedChange: () => {}, deletedNotes: many }))

    expect(drawn("deleted-note-list").length).toBeLessThan(20)
    expect(find(row(1)).getAttribute("aria-setsize")).toBe("200")
  })

  it("moves every ticked note, also one scrolled out of view, and keeps it ticked", async () => {
    const moves: string[][] = []
    await mount(screen({ onMove: (input) => moves.push(input.noteIds) }))
    await click("[data-e2e=notes-select]")

    await tick(1)
    await scrollTo(1_000_000)
    expect(document.querySelector(row(1)) === null).toBe(true)
    await tick(200)
    expect(find("[data-e2e=notes-move]").textContent).toContain("2 ")
    await submitMove()
    expect(moves).toEqual([[id(1), id(200)]])

    await scrollTo(0)
    expect(find<HTMLInputElement>(`${row(1)} input`).checked).toBe(true)
  })

  it("does not move a ticked note that a filter has since hidden", async () => {
    const moves: string[][] = []
    const props = { onMove: (input: { noteIds: string[] }) => moves.push(input.noteIds) }
    await mount(screen(props))
    await click("[data-e2e=notes-select]")
    await tick(2)
    await tick(3)

    await rerender(screen({ ...props, filters: { ...NO_NOTE_FILTERS, q: "Note 3" } }))
    await submitMove()

    expect(moves).toEqual([[id(3)]])
  })

  it("draws the next row once the last drawn one takes focus, so Tab reaches it", async () => {
    await mount(screen({}))
    const last = drawn().at(-1)!

    await focus(`${row(last)} [data-e2e=note-item-title] a`)

    expect(drawn()).toContain(last + 1)
  })

  for (
    const [name, count, gone, next] of [
      ["the first of two", 2, 1, "1"],
      ["the last of two", 2, 2, "1"],
      ["the only note", 1, 1, "notes-menu"],
      ["a middle note", 200, 5, "5"],
    ] as const
  ) {
    it(`after deleting ${name}, moves focus to the next row, else the previous, else More actions`, async () => {
      const notes = notesOf(count)
      await mount(screen({ notes }))
      await deleteNote(gone)

      await rerender(screen({ notes: without(notes, gone) }))

      expect(focused()).toBe(next)
    })
  }

  it("focuses the next row also when the person has scrolled it out of view", async () => {
    await mount(screen({}))
    await deleteNote(3)
    // A focused row keeps its neighbours drawn; a delete that takes a while may find focus elsewhere.
    await focus("[data-e2e=notes-menu]")
    await scrollTo(1_000_000)
    expect(document.querySelector(row(4)) === null).toBe(true)

    await rerender(screen({ notes: without(many, 3) }))

    expect(focused()).toBe("3")
    expect(document.activeElement?.closest("[role=listitem]")?.getAttribute("data-e2e")).toBe(
      `note-${id(4)}`,
    )
  })

  it("after a restore, focuses the Restore of the note now in its place", async () => {
    const list = (notes: NoteRow[]) =>
      screen({
        showDeleted: true,
        onShowDeletedChange: () => {},
        deletedNotes: notes,
        onRestore: () => {},
      })
    await mount(list(many))
    await focus(`${row(3)} [data-e2e=note-restore]`)
    await click(`${row(3)} [data-e2e=note-restore]`)
    await scrollTo(1_000_000)

    await rerender(list(without(many, 3)))

    expect(focused()).toBe("3")
    expect(document.activeElement?.getAttribute("data-e2e")).toBe("note-restore")
  })

  it("after Undo, scrolls to a restored note that is out of view and focuses it", async () => {
    await mount(screen({ notes: without(many, 150) }))

    await rerender(screen({ undoOutcome: { id: id(150), restored: true } }))

    expect(focused()).toBe("150")
  })

  it("leaves focus alone when a live change removes the focused row", async () => {
    await mount(screen({}))
    await focus(`${row(2)} [data-e2e=note-menu]`)

    await rerender(screen({ notes: without(many, 2) }))

    expect(focused()).toBe("BODY")
    expect(drawn().slice(0, 3)).toEqual([1, 2, 3])
  })
})
