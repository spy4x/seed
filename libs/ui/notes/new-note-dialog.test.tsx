/**
 * The New note dialog in a browser DOM (happy-dom): where focus goes when it opens, after an
 * error and after an add; what Enter and Ctrl Enter ask for; and what it shows with no group, one
 * group or several.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { createTranslator } from "@spy4x/platform/universal/i18n"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import ui from "@spy4x/preact-ui/i18n/en"
import uiDe from "@spy4x/preact-ui/i18n/de"
import app from "@i18n/app/en.ts"
import appDe from "@i18n/app/de.ts"
import type { PlanRefusal } from "@domain/billing"
import {
  CHOOSE_GROUP_ERROR,
  type NewNoteAdded,
  NewNoteDialog,
  type NewNoteDialogProps,
  type NewNoteGroup,
} from "./new-note-dialog.tsx"
import { GROUP_PATHS, NOTE_PATHS } from "../shell/progressive.tsx"

const window = new Window({ url: "http://app.localhost/" })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  location: globalThis.location,
  getComputedStyle: globalThis.getComputedStyle,
}

beforeAll(() => {
  // EnhancedForm reads a form with the DOM's own FormData; a link is routed only on the page's
  // own origin (`location`); a dialog reads the page's style to lock its scroll.
  Object.assign(globalThis, {
    document: window.document,
    FormData: window.FormData,
    location: window.location,
    getComputedStyle: window.getComputedStyle.bind(window),
  })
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
})

const ACME: NewNoteGroup = { id: "0190a000-0000-7000-8000-000000000001", name: "Acme" }
const HOME: NewNoteGroup = { id: "0190a000-0000-7000-8000-000000000002", name: "Home" }

interface Calls {
  adds: boolean[]
  opened: string[]
  navigated: string[]
  closed: number
}

/** Draws the dialog open with `props` over sensible defaults, and records its callbacks. */
async function draw(props: Partial<NewNoteDialogProps> = {}, calls?: Calls): Promise<Calls> {
  const record = calls ?? { adds: [], opened: [], navigated: [], closed: 0 }
  if (!root) {
    root = document.createElement("div")
    document.body.append(root)
  }
  await act(() =>
    render(
      <NewNoteDialog
        open
        onClose={() => void record.closed++}
        groups={[ACME]}
        groupId={ACME.id}
        onGroupChange={() => {}}
        // deno-lint-ignore ui-text/no-literal -- the person's own title, typed in the test
        title="Buy milk"
        onTitleChange={() => {}}
        pending={false}
        errors={{}}
        added={null}
        onAdd={(openAfter) => void record.adds.push(openAfter)}
        onOpenNote={(id) => void record.opened.push(id)}
        navigate={(href) => void record.navigated.push(href)}
        {...props}
      />,
      root!,
    )
  )
  return record
}

function find<T extends Element = HTMLElement>(selector: string): T {
  const element = document.querySelector(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element as unknown as T
}

/** Clicks a link as a browser does, with the main button. */
async function follow(link: Element): Promise<void> {
  await act(() => {
    link.dispatchEvent(
      new window.MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        button: 0,
      }) as unknown as Event,
    )
  })
}

/**
 * happy-dom names the form itself as the submitter of a bare `requestSubmit()`, where a browser
 * names none, and `FormData` then refuses it. This submits `form` as a browser does.
 */
function submitAsABrowser(form: HTMLFormElement): void {
  form.requestSubmit = () =>
    void form.dispatchEvent(
      new window.SubmitEvent("submit", { bubbles: true, cancelable: true }) as unknown as Event,
    )
}

function focused(): string | null | undefined {
  return document.activeElement?.getAttribute("data-e2e")
}

/** Presses `key` in the title field, with Control held when `ctrl`. */
async function pressInTitle(key: string, ctrl = false): Promise<void> {
  const field = find("[data-e2e=new-note-title]")
  submitAsABrowser(field.closest("form")!)
  await act(async () => {
    field.dispatchEvent(
      new window.KeyboardEvent("keydown", {
        key,
        ctrlKey: ctrl,
        bubbles: true,
        cancelable: true,
      }) as unknown as Event,
    )
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

/** Submits the form the way Enter in the field does. */
async function submit(): Promise<void> {
  const form = find("[data-e2e=new-note-title]").closest("form")!
  await act(async () => {
    form.dispatchEvent(
      new window.SubmitEvent("submit", { bubbles: true, cancelable: true }) as unknown as Event,
    )
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

const ADDED: NewNoteAdded = {
  noteId: "0190a000-0000-7000-8000-0000000000aa",
  groupId: ACME.id,
  title: "Buy milk",
  groupName: "Acme",
  onDevice: false,
}

/** The refusal of a group that holds the 10 notes its plan allows, as its owner gets it. */
const FULL: PlanRefusal = {
  code: "PLAN_LIMIT_REACHED",
  entitlement: "maxNotes",
  limit: 10,
  canUpgrade: true,
}

describe("the New note dialog", () => {
  it("sets automatic direction on the new note title", async () => {
    await draw()
    expect(find("[data-e2e=new-note-title]").getAttribute("dir")).toBe("auto")
  })

  it("opens with the title focused and names the one group in a hint", async () => {
    await draw()
    expect(focused()).toBe("new-note-title")
    expect(document.querySelector("[data-e2e=new-note-group]")).toBeNull()
    expect(find("dialog").textContent).toContain("In \u2068Acme\u2069")
    expect(find<HTMLInputElement>("[data-e2e=new-note-title]").value).toBe("Buy milk")
  })

  it("focuses the title when the groups arrive after the dialog opened", async () => {
    const calls = await draw({ groups: [], groupId: null })
    await draw({}, calls)
    expect(focused()).toBe("new-note-title")
  })

  it("adds on Enter, and adds and opens on Ctrl Enter", async () => {
    const calls = await draw()
    await submit()
    await pressInTitle("Enter", true)
    expect(calls.adds).toEqual([false, true])
  })

  it("names the Ctrl key Strg in the German hint", async () => {
    const german = createTranslator({
      language: `de`,
      catalogs: [{ source: ui, translation: uiDe }, { source: app, translation: appDe }],
    })
    root = document.createElement("div")
    document.body.append(root)
    await act(() =>
      render(
        <I18nContext.Provider value={german}>
          <NewNoteDialog
            open
            onClose={() => {}}
            groups={[ACME]}
            groupId={ACME.id}
            onGroupChange={() => {}}
            title=""
            onTitleChange={() => {}}
            pending={false}
            errors={{}}
            added={null}
            onAdd={() => {}}
            onOpenNote={() => {}}
          />
        </I18nContext.Provider>,
        root!,
      )
    )
    const text = find("dialog").textContent
    expect(text).toContain("fügt hinzu und öffnet")
    expect(text).toContain("Strg")
    expect(text).not.toContain("Ctrl")
  })

  it("ignores a second submit while an add is on its way", async () => {
    const calls = await draw({ pending: true })
    await submit()
    expect(calls.adds).toEqual([])
    expect(find<HTMLButtonElement>("[data-e2e=new-note-submit]").getAttribute("aria-busy"))
      .toBe("true")
  })

  it("shows a title error under the field, tied to it, and focuses the field", async () => {
    const calls = await draw()
    find<HTMLButtonElement>("[data-e2e=new-note-submit]").focus()
    await draw({ errors: { title: "Enter a title." }, title: "" }, calls)
    const field = find("[data-e2e=new-note-title]")
    expect(focused()).toBe("new-note-title")
    const describedBy = field.getAttribute("aria-describedby") ?? ""
    const text = describedBy.split(" ").map((id) => document.getElementById(id)?.textContent)
    expect(text).toContain("Enter a title.")
  })

  it("starts several groups on the chosen one, and focuses the select when only it is wrong", async () => {
    const calls = await draw({ groups: [ACME, HOME], groupId: HOME.id })
    expect(find<HTMLSelectElement>("[data-e2e=new-note-group]").value).toBe(HOME.id)
    expect(find("dialog").textContent).not.toContain("In Home")
    await draw(
      { groups: [ACME, HOME], groupId: null, errors: { group: CHOOSE_GROUP_ERROR } },
      calls,
    )
    expect(focused()).toBe("new-note-group")
    expect(find("dialog").textContent).toContain("Choose a group for this note.")
  })

  it("says what it added in a live region, with a link that opens the note", async () => {
    const calls = await draw()
    await draw({ title: "", added: ADDED }, calls)
    const status = find("[data-e2e=new-note-added]")
    expect(status.getAttribute("role")).toBe("status")
    expect(status.textContent).toContain("Added “Buy milk” to Acme.")
    expect(status.textContent).not.toContain(
      "Saved on this device. It'll sync when you're back online.",
    )
    expect(focused()).toBe("new-note-title")
    const link = find<HTMLAnchorElement>("[data-e2e=new-note-open]")
    expect(link.getAttribute("href")).toBe(NOTE_PATHS.note(ADDED.noteId))
    await act(() => {
      link.dispatchEvent(
        new window.MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          button: 0,
        }) as unknown as Event,
      )
    })
    expect(calls.opened).toEqual([ADDED.noteId])
  })

  it("says a note made offline is saved on this device", async () => {
    await draw({ added: { ...ADDED, onDevice: true } })
    expect(find("[data-e2e=new-note-added]").textContent).toContain(
      "Saved on this device. It'll sync when you're back online.",
    )
  })

  const notice = () => document.querySelector("[data-e2e=plan-refusal]")
  const before = (first: Element, second: Element) =>
    (first.compareDocumentPosition(second) & window.Node.DOCUMENT_POSITION_FOLLOWING) !== 0

  it("says above the title that the group is full, in a live region that was there before", async () => {
    const groups = [ACME, HOME]
    const calls = await draw({ groups })
    const region = find("[data-e2e=new-note-full]")
    expect([region.getAttribute("role"), region.textContent]).toEqual(["status", ""])

    await draw({ groups, full: FULL }, calls)
    expect(find("[data-e2e=new-note-full]")).toBe(region)
    expect(region.textContent).toContain("\u2068Acme\u2069 has reached its note limit")
    expect(region.querySelector("a")?.getAttribute("href")).toBe(GROUP_PATHS.billing(ACME.id))
    expect(before(notice()!, find("[data-e2e=new-note-title]"))).toBe(true)
  })

  it("leaves focus in the title when the full group's notice arrives, and the form usable", async () => {
    const calls = await draw()
    const title = find<HTMLInputElement>("[data-e2e=new-note-title]")
    await draw({ full: FULL }, calls)
    expect(notice()).not.toBeNull()
    expect(focused()).toBe("new-note-title")
    expect(title.value).toBe("Buy milk")
    await submit()
    expect(calls.adds).toEqual([false])
  })

  it("replaces the full group's notice with the refusal of an add and focuses it", async () => {
    const calls = await draw({ full: FULL })
    await draw({ full: FULL, pending: true }, calls)
    await draw({ full: FULL, errors: { plan: FULL } }, calls)
    expect(document.querySelectorAll("[data-e2e=plan-refusal]")).toHaveLength(1)
    expect(before(find("[data-e2e=new-note-title]"), notice()!)).toBe(true)
    expect(focused()).toBe("plan-refusal")
    expect(notice()!.querySelector('[role="status"]')).not.toBeNull()
  })

  it("shows no early notice while an add is sent, so a retry moves no field", async () => {
    await draw({ full: FULL, pending: true })
    expect(document.querySelectorAll("[data-e2e=plan-refusal]").length).toBe(0)
  })

  it("closes on the way to the Billing tab, from the notice and from the refusal of an add", async () => {
    const calls = await draw({ full: FULL })
    await follow(notice()!.querySelector("a")!)
    await draw({ errors: { plan: FULL } }, calls)
    await follow(notice()!.querySelector("a")!)
    expect(calls.closed).toBe(2)
    expect(calls.navigated).toEqual([GROUP_PATHS.billing(ACME.id), GROUP_PATHS.billing(ACME.id)])
  })

  it("tells a writer of a full group who is not its owner to ask the owner, with no button", async () => {
    await draw({ full: { ...FULL, canUpgrade: false } })
    expect(notice()!.querySelector("[data-e2e=plan-refusal-ask-owner]")).not.toBeNull()
    expect(notice()!.querySelector("a, button")).toBeNull()
  })

  it("offers New group instead of the form when the person can write to no group", async () => {
    const calls = await draw({ groups: [], groupId: null })
    expect(document.querySelector("[data-e2e=new-note-title]")).toBeNull()
    expect(find("[data-e2e=new-note-no-group]").textContent).toBe(
      "You need a group you can write to. Create one to get started.",
    )
    const button = find<HTMLAnchorElement>("[data-e2e=new-note-new-group]")
    expect(button.getAttribute("href")).toBe(GROUP_PATHS.new)
    await follow(button)
    expect(calls.closed).toBe(1)
    expect(calls.navigated).toEqual([GROUP_PATHS.new])
  })
})
