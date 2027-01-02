/**
 * What `SearchPalette` tells `onSearched` (spy4x/seed#3344), in a browser DOM (happy-dom): one
 * event for an opening with a typed query, counting only what the search found.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, beforeEach, describe, it } from "@std/testing/bdd"
import { FakeTime } from "@std/testing/time"
import { type as arktype } from "arktype"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { type SearchEvent, searchEventSchema } from "@domain/search-insights"
import {
  type SearchChoice,
  type SearchNotesAnswer,
  SearchPalette,
  type SearchPaletteProps,
} from "./search-palette.tsx"
import { passTime } from "./clock-testing.ts"

const window = new Window({ url: "http://app.localhost/" })
const own = {
  document: globalThis.document,
  location: globalThis.location,
  getComputedStyle: globalThis.getComputedStyle,
  Element: globalThis.Element,
  HTMLElement: globalThis.HTMLElement,
}

beforeAll(() => {
  // The palette locks the page's scroll after reading its style; its hotkey listener tests its
  // target with `instanceof Element` and `HTMLElement`.
  Object.assign(globalThis, {
    document: window.document,
    location: window.location,
    getComputedStyle: window.getComputedStyle.bind(window),
    Element: window.Element,
    HTMLElement: window.HTMLElement,
  })
})

afterAll(async () => {
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

let root: HTMLElement | null = null
/** The clock the palette's pauses run on, so a test moves it instead of sleeping. */
let time: FakeTime

beforeEach(() => {
  time = new FakeTime()
})

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  document.body.innerHTML = ""
  root = null
  time.restore()
})

const NOTES: SearchNotesAnswer = {
  notes: [
    { id: "note-plan", groupId: "group-home", title: "Weekly plan", snippet: "" },
    { id: "note-list", groupId: "group-home", title: "Shopping list", snippet: "" },
  ],
  onDevice: false,
}
const NO_NOTES: SearchNotesAnswer = { notes: [], onDevice: false }
/** The rows every typed query gets here: New note, New tag and New group with that text. */
const QUICK_CREATE_ROWS = 3

/** The palette with Home current and writable, notes from `searchNotes`, its events collected. */
async function mount(
  searchNotes: SearchPaletteProps["searchNotes"] = () => Promise.resolve(NOTES),
  overrides: Partial<SearchPaletteProps> = {},
) {
  const events: SearchEvent[] = []
  const picked: SearchChoice[] = []
  root = document.createElement("div")
  document.body.append(root)
  await act(() =>
    render(
      <SearchPalette
        searchNotes={searchNotes}
        groups={[]}
        currentGroup={{ id: "group-home", name: "Home", canWrite: true }}
        online
        onSelect={(choice) => void picked.push(choice)}
        onSearched={(event) => void events.push(event)}
        {...overrides}
      />,
      root!,
    )
  )
  return { events, picked }
}

/** Moves the clock past the palette's pause in typing, letting its search and renders finish. */
async function settle(): Promise<void> {
  await act(() => passTime(time, 260))
}

function dialog(): HTMLDialogElement {
  return document.querySelector<HTMLDialogElement>("dialog[data-e2e=search]")!
}

async function click(element: Element): Promise<void> {
  await act(() => {
    element.dispatchEvent(
      new window.MouseEvent("click", { bubbles: true }) as unknown as Event,
    )
  })
  await settle()
}

async function open(): Promise<void> {
  await click(document.querySelector("[data-e2e=search-open]")!)
}

async function close(): Promise<void> {
  await act(() => dialog().close())
  await settle()
}

/** Types `value` and closes nothing, without waiting for the palette to ask for it. */
async function fill(value: string): Promise<void> {
  const field = dialog().querySelector("input")!
  field.value = value
  await act(() => {
    field.dispatchEvent(new window.Event("input", { bubbles: true }) as unknown as Event)
  })
}

async function type(value: string): Promise<void> {
  await fill(value)
  await settle()
}

function options(): Element[] {
  return [...document.querySelectorAll("[data-e2e=search] [role=option]")]
}

/** Clicks the first listed row whose text starts with `start`. */
async function pick(start: string): Promise<void> {
  await click(options().find((row) => row.textContent!.trim().startsWith(start))!)
}

describe("SearchPalette onSearched", () => {
  it("reports a picked note once, with its position and without the quick-create rows", async () => {
    const { events } = await mount()
    await open()
    await type("zebra")
    await pick("Shopping list")
    await settle()

    expect(events).toStrictEqual([
      { query: "zebra", results: 2, chosenPosition: 2, chosenKind: "note" },
    ])
  })

  it("reports a kept-open theme pick as a command, once after the palette closes", async () => {
    const { events } = await mount(() => Promise.resolve(NO_NOTES))
    await open()
    await type("dark")
    const results = options().length - QUICK_CREATE_ROWS
    await pick("Theme → Dark")
    await close()

    expect(events).toStrictEqual([
      { query: "dark", results, chosenPosition: 1, chosenKind: "command" },
    ])
  })

  it("reports the top-level query for a pick in the Theme submenu", async () => {
    const { events } = await mount(() => Promise.resolve(NO_NOTES))
    await open()
    await type("color scheme")
    const results = options().length - QUICK_CREATE_ROWS
    const position = options().findIndex((row) => /^Theme(?! →)/.test(row.textContent!.trim())) + 1
    await click(options()[position - 1])
    await type("Dar")
    await pick("Dark")
    await close()

    expect(events).toStrictEqual([
      { query: "color scheme", results, chosenPosition: position, chosenKind: "command" },
    ])
  })

  it("never reports text typed in a submenu that is then dismissed", async () => {
    const { events } = await mount(() => Promise.resolve(NO_NOTES))
    await open()
    await type("color scheme")
    const results = options().length - QUICK_CREATE_ROWS
    await click(options().find((row) => /^Theme(?! →)/.test(row.textContent!.trim()))!)
    await type("private words")
    await close()

    expect(events).toStrictEqual([{ query: "color scheme", results }])
  })

  it("reports a dismissed search once, with no position or kind", async () => {
    const { events } = await mount()
    await open()
    await type("zebra")
    await close()

    expect(events).toStrictEqual([{ query: "zebra", results: 2 }])
  })

  it("counts a search only the quick-create rows answer as finding nothing", async () => {
    const { events } = await mount(() => Promise.resolve(NO_NOTES))
    await open()
    await type("zebra")
    await close()

    expect(events).toStrictEqual([{ query: "zebra", results: 0 }])
  })

  it("leaves out the row that says only this device was searched", async () => {
    const { events } = await mount(() => Promise.resolve({ notes: [], onDevice: true }))
    await open()
    await type("zebra")
    expect(options()).toHaveLength(QUICK_CREATE_ROWS + 1)
    await close()

    expect(events).toStrictEqual([{ query: "zebra", results: 0 }])
  })

  it("reports nothing when the note search failed and the palette is dismissed", async () => {
    const { events } = await mount(() => Promise.reject(new Error("offline")))
    await open()
    await type("zebra")
    expect(options()).toHaveLength(QUICK_CREATE_ROWS + 1)
    await close()

    expect(events).toStrictEqual([])
  })

  it("reports a command search that matches nothing once", async () => {
    const { events } = await mount()
    await open()
    await type(">zzz")
    await close()

    expect(events).toStrictEqual([{ query: ">zzz", results: 0 }])
  })

  it("reports a picked quick-create row as finding nothing, with no position or kind", async () => {
    const { events } = await mount(() => Promise.resolve(NO_NOTES))
    await open()
    await type("zebra")
    await pick("New tag")

    expect(events).toStrictEqual([
      { query: "zebra", results: 0 },
    ])
  })

  it("reports nothing for an empty, cleared or blank query", async () => {
    const { events } = await mount()
    await open()
    await close()
    await open()
    await type("zebra")
    await type("")
    await close()
    await open()
    await type("   ")
    await close()

    expect(events).toStrictEqual([])
  })

  it("reports nothing when closed before the answer, also once it arrives", async () => {
    let answer = (_answer: SearchNotesAnswer) => {}
    const asked: string[] = []
    const { events } = await mount((query) => {
      asked.push(query)
      if (query === "") return Promise.resolve(NO_NOTES)
      return new Promise((resolve) => answer = resolve)
    })
    await open()
    await type("zebra")
    expect(asked).toContain("zebra")
    await close()
    await act(() => answer(NOTES))
    await settle()

    expect(events).toStrictEqual([])
  })

  it("reports nothing when an edit is undone and closed before it is asked again", async () => {
    const { events } = await mount()
    await open()
    await type(">theme")
    expect(options().length).toBeGreaterThan(0)
    await fill(">themex")
    await fill(">theme")
    await close()

    expect(events).toStrictEqual([])
  })

  it("reports a reopened palette on its own, with nothing left from the opening before", async () => {
    // The empty query is never answered, so nothing of its own replaces what an opening left.
    const { events } = await mount((query) =>
      query === "" ? new Promise(() => {}) : Promise.resolve(NOTES)
    )
    await open()
    await type(">zzz")
    await close()
    await open()
    await fill(">zzz")
    await close()
    await open()
    await close()
    expect(events).toStrictEqual([{ query: ">zzz", results: 0 }])

    await open()
    await type("yak")
    await close()

    expect(events).toStrictEqual([{ query: ">zzz", results: 0 }, { query: "yak", results: 2 }])
  })

  it("passes on that a mistyped query was corrected", async () => {
    const { events } = await mount(() => Promise.resolve(NO_NOTES))
    await open()
    await type("feedbak")
    const results = options().length - QUICK_CREATE_ROWS
    await close()

    expect(events).toStrictEqual([{ query: "feedbak", results, correction: "typo" }])
  })

  it("cuts a long query to what the search event schema accepts", async () => {
    const { events } = await mount(() => Promise.resolve(NO_NOTES))
    await open()
    await type("q".repeat(300))
    await close()

    expect(events).toStrictEqual([{ query: "q".repeat(256), results: 0 }])
    expect(searchEventSchema(events[0]) instanceof arktype.errors).toBe(false)
  })

  it("still picks a note with no onSearched given", async () => {
    const { picked } = await mount(undefined, { onSearched: undefined })
    await open()
    await type("zebra")
    await pick("Weekly plan")

    expect(picked).toEqual([{ kind: "note", noteId: "note-plan", groupId: "group-home" }])
  })

  it("reports accurate count excluding quick-create rows when picked or dismissed on early answer", async () => {
    let showEarly: ((answer: SearchNotesAnswer) => void) | undefined
    const { events } = await mount((query, _signal, show) => {
      if (query === "") return Promise.resolve(NO_NOTES)
      showEarly = show
      return new Promise(() => {})
    })
    await open()
    await fill("zebra")
    await settle()
    expect(showEarly).toBeDefined()

    await act(() => showEarly!(NOTES))
    await settle()
    await pick("Shopping list")
    await settle()

    expect(events).toStrictEqual([
      { query: "zebra", results: 2, chosenPosition: 2, chosenKind: "note" },
    ])

    showEarly = undefined
    await open()
    await fill("zebra")
    await settle()
    await act(() => showEarly!(NOTES))
    await settle()
    await close()

    expect(events).toStrictEqual([
      { query: "zebra", results: 2, chosenPosition: 2, chosenKind: "note" },
      { query: "zebra", results: 2 },
    ])
  })

  it("reports nothing on dismissal when early answer had no notes", async () => {
    let showEarly: ((answer: SearchNotesAnswer) => void) | undefined
    const { events } = await mount((query, _signal, show) => {
      if (query === "") return Promise.resolve(NO_NOTES)
      showEarly = show
      return new Promise(() => {})
    })
    await open()
    await fill("zebra")
    await settle()
    expect(showEarly).toBeDefined()

    await act(() => showEarly!(NO_NOTES))
    await settle()
    await close()

    expect(events).toStrictEqual([])
  })

  it("keeps the newer query count when an earlier slow answer arrives later", async () => {
    let slowSignal: AbortSignal | undefined
    let resolveSlow: ((answer: SearchNotesAnswer) => void) | undefined
    const { events } = await mount((query, signal) => {
      if (query === "") return Promise.resolve(NO_NOTES)
      if (query === "slow") {
        slowSignal = signal
        return new Promise((resolve) => {
          resolveSlow = resolve
        })
      }
      return Promise.resolve(NOTES)
    })
    await open()
    await type("slow")
    expect(resolveSlow).toBeDefined()
    expect(slowSignal?.aborted).toBe(false)

    await type("zebra")
    expect(slowSignal?.aborted).toBe(true)

    await act(() => resolveSlow!(NO_NOTES))
    await settle()
    await close()

    expect(events).toStrictEqual([{ query: "zebra", results: 2 }])
  })
})
