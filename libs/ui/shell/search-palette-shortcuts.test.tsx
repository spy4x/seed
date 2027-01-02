/**
 * What the keyboard shortcuts (spy4x/seed#220) change in `SearchPalette`, in a browser DOM
 * (happy-dom): `/` opens it only while the single-key shortcuts are on, and its "New note" action
 * asks for the New note dialog instead of a page.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, beforeEach, describe, it } from "@std/testing/bdd"
import { FakeTime } from "@std/testing/time"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { passTime } from "./clock-testing.ts"
import { type SearchChoice, SearchPalette, type SearchPaletteProps } from "./search-palette.tsx"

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

/** Moves the clock past the palette's pause in typing, letting its search and renders finish. */
async function settle(): Promise<void> {
  await act(() => passTime(time, 260))
}

async function mount(overrides: Partial<SearchPaletteProps> = {}): Promise<SearchChoice[]> {
  const picked: SearchChoice[] = []
  root = document.createElement("div")
  document.body.append(root)
  await act(() =>
    render(
      <SearchPalette
        searchNotes={() => Promise.resolve({ notes: [], onDevice: false })}
        groups={[]}
        currentGroup={{ id: "group-home", name: "Home", canWrite: true }}
        online
        onSelect={(choice) => void picked.push(choice)}
        {...overrides}
      />,
      root!,
    )
  )
  return picked
}

function dialog(): HTMLDialogElement {
  return document.querySelector<HTMLDialogElement>("dialog[data-e2e=search]")!
}

async function press(
  init: { key: string; code: string; ctrlKey?: boolean },
  target: HTMLElement = document.body,
): Promise<void> {
  await act(() => {
    target.dispatchEvent(
      new window.KeyboardEvent("keydown", { ...init, bubbles: true }) as unknown as Event,
    )
  })
  await settle()
}

describe("SearchPalette and the keyboard shortcuts", () => {
  it("does not open on / while the single keys are off, and still opens on Ctrl K", async () => {
    await mount({ slashKey: false })
    await press({ key: "/", code: "Slash" })
    expect(dialog().open).toBe(false)
    await press({ key: "k", code: "KeyK", ctrlKey: true })
    expect(dialog().open).toBe(true)
  })

  it("does not open on Ctrl K pressed in another open dialog, such as the Account sheet", async () => {
    await mount()
    const account = document.createElement("dialog")
    account.setAttribute("aria-label", "Account")
    const inside = document.createElement("button")
    account.append(inside)
    document.body.append(account)
    account.showModal()
    // A modal dialog takes the focus, so the press lands inside it. happy-dom cannot match
    // `:modal`, so a press outside it is not what this test can show.
    await press({ key: "k", code: "KeyK", ctrlKey: true }, inside)

    expect([account.open, dialog().open]).toEqual([true, false])
  })

  it("asks the app for the New note dialog when New note is picked", async () => {
    const picked = await mount()
    await press({ key: "k", code: "KeyK", ctrlKey: true })
    const row = [...document.querySelectorAll("[role=option]")]
      .find((candidate) => candidate.textContent?.startsWith("New note"))!
    expect(row.textContent).toContain("In Home")
    await act(() => {
      row.dispatchEvent(new window.MouseEvent("click", { bubbles: true }) as unknown as Event)
    })
    expect(picked).toEqual([{ kind: "new-note" }])
  })
})
