/**
 * The tags list, the tag editor, and the tags on the notes screens: the filter on the list, the
 * labels on its rows and the picker on the note page. What a person does in a browser DOM
 * (happy-dom): make, rename, recolour and delete a tag, pick tags for a note, filter the list, and
 * where focus goes.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { FakeTime } from "@std/testing/time"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import { DEFAULT_TAG_COLOR } from "@domain/tags"
import { NoteEditorScreen, type NoteEditorScreenProps } from "./note-editor-screen.tsx"
import { type NoteDraft, NotesScreen, type NotesScreenProps } from "./notes-screen.tsx"
import { LIST_GLOBALS } from "../shell/list-testing.ts"
import { passTime } from "../shell/clock-testing.ts"
import { NO_NOTE_FILTERS, type NoteFilters } from "./notes-filter.ts"
import { NOTE_PATHS, TAG_PATHS } from "../shell/+lib.ts"
import { colorName, colorStyle, tagDeleteMessage } from "./tag-parts.tsx"
import { TagEditorScreen, type TagEditorScreenProps } from "./tag-editor-screen.tsx"
import { TagsScreen, type TagsScreenProps } from "./tags-screen.tsx"
import { createTranslator } from "@spy4x/platform/universal/i18n"
import app from "@i18n/app/en.ts"

/** The `app` catalog's English, as a screen without a provider reads it. */
const EN = createTranslator({ language: `en`, catalogs: [{ source: app }] })

const window = new Window({ url: "http://app.localhost/" })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  location: globalThis.location,
  getComputedStyle: globalThis.getComputedStyle,
}

beforeAll(() => {
  // Preact draws into `document`; EnhancedForm reads a form with `new FormData(form)`, which only
  // the DOM's own FormData can do. A link is routed only when it points at the page's own origin
  // (`location`), and a dialog locks the page's scroll after reading its style (`getComputedStyle`).
  Object.assign(globalThis, {
    ...LIST_GLOBALS,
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

/** Renders `node` into a fresh element in the page, effects run. */
async function mount(node: VNode): Promise<void> {
  root = document.createElement("div")
  document.body.append(root)
  await act(() => render(node, root!))
}

/** Renders `node` in place of what `mount` drew, the way an app re-renders with new props. */
async function rerender(node: VNode): Promise<void> {
  await act(() => render(node, root!))
}

/** The one element `selector` finds in the page, or a failure naming it. */
function find<T extends Element = HTMLElement>(selector: string): T {
  const element = document.querySelector(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element as unknown as T
}

/** Whether the page draws the app's intro (`<section data-e2e="intro">`) right after its header. */
function introFollowsHeader(): boolean {
  return find("[data-e2e=page-header]").nextElementSibling === find("[data-e2e=intro]")
}

/** How many elements `selector` finds in the page. */
function count(selector: string): number {
  return document.querySelectorAll(selector).length
}

/** Types `value` into a field the way a person does: the value changes, then `input` fires. */
async function type(selector: string, value: string): Promise<void> {
  const field = find<HTMLInputElement>(selector)
  field.value = value
  await act(() => {
    field.dispatchEvent(new window.Event("input", { bubbles: true }) as unknown as Event)
  })
}

/** Clicks `element` and returns whether its default action was cancelled. */
async function clickOn(element: Element): Promise<boolean> {
  const event = new window.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 })
  await act(() => {
    element.dispatchEvent(event as unknown as Event)
  })
  return event.defaultPrevented
}

/** Clicks the element `selector` finds. */
function click(selector: string): Promise<boolean> {
  return clickOn(find(selector))
}

/** Clicks the button or link of the page whose text is `label`, inside `within`. */
async function clickText(label: string, within = "body"): Promise<void> {
  const target = [...find(within).querySelectorAll("button, a")]
    .find((candidate) => candidate.textContent?.trim() === label)
  if (!target) throw new Error(`no button or link reads ${label} in ${within}`)
  await clickOn(target)
}

/** Submits the form that holds the element `selector` finds, and lets its callback run. */
async function submit(selector: string): Promise<boolean> {
  const form = find(selector).closest("form")!
  form.querySelector<HTMLButtonElement>("button[type=submit]")?.focus()
  const event = new window.SubmitEvent("submit", { bubbles: true, cancelable: true })
  await act(async () => {
    form.dispatchEvent(event as unknown as Event)
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
  return event.defaultPrevented
}

/** What has focus: its `data-e2e`, or its tag name when it has none. */
function focused(): string | undefined {
  const element = document.activeElement
  return element?.getAttribute("data-e2e") ?? element?.tagName
}

/** Records every call made to the function it hands out. */
function spy<A extends unknown[]>(): { calls: A[]; fn: (...args: A) => void } {
  const calls: A[] = []
  return { calls, fn: (...args: A) => void calls.push(args) }
}

const team = { id: "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111002", name: "Team", canWrite: true }
const viewerOfTeam = { ...team, canWrite: false }
const urgent = { id: "7b6d8d6c-1af5-4f04-8ae4-b1ee5d112001", name: "Urgent", color: "#b91c1c" }
const home = { id: "7b6d8d6c-1af5-4f04-8ae4-b1ee5d112002", name: "Home", color: "#1d4ed8" }
const tags = [urgent, home]
const groceries = {
  id: "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111001",
  title: "Groceries",
  body: "milk",
  version: 3,
  updatedAt: "2026-10-01T10:00:00.000Z",
  tagIds: [urgent.id, home.id],
}
const trip = {
  ...groceries,
  id: "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111005",
  title: "Trip",
  tagIds: [home.id],
}
const plan = { ...groceries, id: "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111006", title: "Plan", tagIds: [] }

const tagsDefaults: TagsScreenProps = {
  group: team,
  tags,
  loading: false,
  listError: null,
  onDelete: () => {},
}

const notesDefaults: NotesScreenProps = {
  group: team,
  notes: [groceries, trip, plan],
  loading: false,
  listError: null,
  tags,
  filters: NO_NOTE_FILTERS,
  onFiltersChange: () => {},
}

/** The list's filters with these tags chosen, matched as `match` says. */
function tagged(tagIds: string[], match: NoteFilters["match"] = "any"): NoteFilters {
  return { ...NO_NOTE_FILTERS, tagIds, match }
}

const editorDefaults: NoteEditorScreenProps = {
  group: team,
  loading: false,
  notFound: false,
  note: { id: groceries.id, version: 3, conflict: false, savedTitle: groceries.title },
  value: { title: "Groceries", body: "milk", tagIds: [urgent.id] },
  errors: { title: null, form: null },
  saving: false,
  deleting: false,
  tags,
}

describe("TagsScreen", () => {
  it("draws a skeleton with a status line, not an empty-state card, while the tags load", async () => {
    using time = new FakeTime()
    await mount(<TagsScreen {...tagsDefaults} tags={[]} loading />)
    await act(() => passTime(time, 350))
    expect(find("[data-e2e=list-loading] [role=status]").textContent).toBe("Loading tags…")
    expect([...document.querySelectorAll("h2")].map((h) => h.textContent)).toEqual([])
    expect(count("[data-e2e=tag-new-empty]")).toBe(0)

    await rerender(<TagsScreen {...tagsDefaults} tags={[]} />)
    expect(count("[data-e2e=list-loading]")).toBe(0)
    expect(find("h2").textContent).toBe("No tags yet")
    expect(count("[data-e2e=tag-new-empty]")).toBe(1)
  })

  it("draws its intro right under the page header, while loading and with the tags", async () => {
    const intro = <section data-e2e="intro" />
    await mount(<div />)
    const states: Record<string, VNode> = {
      "loading": <TagsScreen {...tagsDefaults} group={null} loading intro={intro} />,
      "the tags": <TagsScreen {...tagsDefaults} intro={intro} />,
    }
    for (const [state, node] of Object.entries(states)) {
      // A key of its own per state, so each one mounts afresh instead of updating the last.
      await rerender(<div key={state}>{node}</div>)
      expect(introFollowsHeader(), state).toBe(true)
    }
  })

  it("heads the page as a main destination, with no back arrow to the notes", async () => {
    await mount(<TagsScreen {...tagsDefaults} />)
    expect(find("h1").textContent).toBe("Tags")
    expect(count("[data-e2e=page-back]")).toBe(0)
    expect(find("body").textContent).not.toContain("Back to notes")
  })

  // happy-dom draws no layout, so the width is read from the classes that would set one.
  it("sets no page width of its own, so the list and the editor fill the app frame's column (class check: no layout here)", async () => {
    await mount(
      <>
        <TagsScreen {...tagsDefaults} />
        <TagEditorScreen {...editHome} />
      </>,
    )
    expect(count("[data-e2e=tag-list]")).toBe(1)
    expect(count("[data-e2e=tag-name]")).toBe(1)
    expect(root!.innerHTML).not.toMatch(/\bmax-w-(?:2xl|3xl|4xl|5xl)\b/)
  })

  it("draws an empty list as a message inside a solid card, not a dashed box", async () => {
    await mount(<TagsScreen {...tagsDefaults} tags={[]} />)
    const empty = find("[role=status]")
    expect(empty.textContent).toContain("No tags yet")
    expect(empty.closest(".pc-card")).not.toBeNull()
    expect(empty.className.split(" ")).not.toContain("border-dashed")
  })

  it("lists the tags, with New tag in the header, and a viewer gets the tags and no controls", async () => {
    await mount(<TagsScreen {...tagsDefaults} />)
    expect(count("[data-e2e=tag-list] li")).toBe(2)
    expect(find("[data-e2e=tag-new]").textContent).toContain("New tag")
    expect(count("[data-e2e=tag-menu]")).toBe(2)

    await rerender(<TagsScreen {...tagsDefaults} group={viewerOfTeam} />)
    expect(count("[data-e2e=tag-list] li")).toBe(2)
    expect(count("[data-e2e=tag-new]")).toBe(0)
    expect(count("[data-e2e=tag-edit]")).toBe(0)
    expect(count("[data-e2e=tag-menu]")).toBe(0)
    expect(count("[data-e2e=tags-read-only]")).toBe(1)
  })

  it("opens the create page from New tag and from the empty list, through the app's router", async () => {
    const navigate = spy<[string]>()
    await mount(<TagsScreen {...tagsDefaults} navigate={navigate.fn} />)
    expect(find("[data-e2e=tag-new]").getAttribute("href")).toBe(TAG_PATHS.new)
    expect(await click("[data-e2e=tag-new]")).toBe(true)

    await mount(<TagsScreen {...tagsDefaults} tags={[]} navigate={navigate.fn} />)
    expect(find("[data-e2e=tag-new-empty]").getAttribute("href")).toBe(TAG_PATHS.new)
    expect(await click("[data-e2e=tag-new-empty]")).toBe(true)
    expect(navigate.calls).toEqual([[TAG_PATHS.new], [TAG_PATHS.new]])
    expect(count("[data-e2e=tag-dialog]")).toBe(0)
  })

  it("links each tag's name to its editor, named Edit and the tag's name", async () => {
    const navigate = spy<[string]>()
    await mount(<TagsScreen {...tagsDefaults} navigate={navigate.fn} />)
    const link = find(`[data-e2e=tag-${home.id}] [data-e2e=tag-edit]`)
    expect(link.tagName).toBe("A")
    expect(link.getAttribute("href")).toBe(TAG_PATHS.tag(home.id))
    expect(link.getAttribute("aria-label")).toBe("Edit Home")
    expect(await clickOn(link)).toBe(true)
    expect(navigate.calls).toEqual([[`/tags/${home.id}`]])
  })

  it("offers Edit tag in each row's menu, leading to the tag's page through the app's router", async () => {
    const navigate = spy<[string]>()
    await mount(<TagsScreen {...tagsDefaults} navigate={navigate.fn} />)
    await click(`[data-e2e=tag-${home.id}] [data-e2e=tag-menu]`)
    const edit = find(`[data-e2e=tag-${home.id}] [data-e2e=tag-menu-edit]`)
    expect(edit.textContent?.trim()).toBe("Edit tag")
    expect(edit.getAttribute("href")).toBe(TAG_PATHS.tag(home.id))
    expect(await clickOn(edit)).toBe(true)
    expect(navigate.calls).toEqual([[TAG_PATHS.tag(home.id)]])
  })

  it("deletes a tag only after the person confirms, and says the notes stay", async () => {
    const remove = spy<[string]>()
    await mount(<TagsScreen {...tagsDefaults} onDelete={remove.fn} />)
    await click(`[data-e2e=tag-${urgent.id}] [data-e2e=tag-menu]`)
    await click(`[data-e2e=tag-${urgent.id}] [data-e2e=tag-delete]`)
    expect(remove.calls).toEqual([])
    const dialog = find("[data-e2e=tag-delete-dialog]").textContent
    expect(dialog).toContain(`Delete tag "Urgent"?`)
    expect(dialog).toContain("It's removed from every note that has it. The notes stay.")

    await clickText("Delete tag", "[data-e2e=tag-delete-dialog]")
    expect(remove.calls).toEqual([[urgent.id]])
    expect(count("[data-e2e=tag-delete-dialog]")).toBe(0)
  })

  it("names how many notes lose the tag in the delete confirmation", async () => {
    await mount(<TagsScreen {...tagsDefaults} tags={[{ ...urgent, noteCount: 3 }]} />)
    await click(`[data-e2e=tag-${urgent.id}] [data-e2e=tag-menu]`)
    await click(`[data-e2e=tag-${urgent.id}] [data-e2e=tag-delete]`)
    expect(find("[data-e2e=tag-delete-dialog]").textContent).toContain(
      "It's removed from 3 notes. The notes stay.",
    )
    expect(tagDeleteMessage(EN, 1)).toBe("It's removed from 1 note. The note stays.")
    expect(tagDeleteMessage(EN, 0)).toBe("No notes have this tag.")
  })

  it("links each tag's note count to the notes filtered by that tag, named for a screen reader", async () => {
    const navigate = spy<[string]>()
    await mount(
      <TagsScreen
        {...tagsDefaults}
        tags={[{ ...urgent, noteCount: 3 }, { ...home, noteCount: 1 }]}
        navigate={navigate.fn}
      />,
    )
    const count3 = find(`[data-e2e=tag-${urgent.id}] [data-e2e=tag-note-count]`)
    expect(count3.tagName).toBe("A")
    expect(count3.textContent).toBe("3 notes")
    expect(count3.getAttribute("href")).toBe(`/notes?tag=${urgent.id}`)
    expect(count3.getAttribute("aria-label")).toBe("Show the 3 notes tagged Urgent")
    const count1 = find(`[data-e2e=tag-${home.id}] [data-e2e=tag-note-count]`)
    expect(count1.textContent).toBe("1 note")
    expect(count1.getAttribute("aria-label")).toBe("Show the note tagged Home")
    expect(await clickOn(count3)).toBe(true)
    expect(navigate.calls).toEqual([[NOTE_PATHS.tagged(urgent.id)]])
  })

  it("says No notes as plain text for a tag no note carries, and nothing while the count is unknown", async () => {
    await mount(<TagsScreen {...tagsDefaults} tags={[{ ...urgent, noteCount: 0 }, home]} />)
    const none = find(`[data-e2e=tag-${urgent.id}] [data-e2e=tag-note-count]`)
    expect(none.tagName).toBe("SPAN")
    expect(none.textContent).toBe("No notes")
    expect(count(`[data-e2e=tag-${home.id}] [data-e2e=tag-note-count]`)).toBe(0)
  })

  it("with the notes off, shows no note count or notes link, and no word note in the list, the empty list or the delete confirmation", async () => {
    const names = /\bnotes?\b/i
    await mount(
      <TagsScreen
        {...tagsDefaults}
        notes={false}
        tags={[{ ...urgent, noteCount: 3 }, { ...home, noteCount: 0 }]}
        onDelete={() => {}}
      />,
    )
    expect(count(`[data-e2e=tag-note-count]`)).toBe(0)
    expect(count(`a[href^="${NOTE_PATHS.list}"]`)).toBe(0)
    expect(document.body.textContent).not.toMatch(names)
    await click(`[data-e2e=tag-${urgent.id}] [data-e2e=tag-menu]`)
    await click(`[data-e2e=tag-${urgent.id}] [data-e2e=tag-delete]`)
    const dialog = find("[data-e2e=tag-delete-dialog]").textContent
    expect(dialog).toContain("It's removed from everything that has it.")
    expect(dialog).not.toMatch(names)

    await rerender(<TagsScreen {...tagsDefaults} notes={false} tags={[]} />)
    expect(document.body.textContent).toContain("Create tags to make things easy to find later.")
    expect(document.body.textContent).not.toMatch(names)
  })

  it("shows a viewer the counts too, as links: reading notes is everyone's", async () => {
    await mount(
      <TagsScreen {...tagsDefaults} group={viewerOfTeam} tags={[{ ...urgent, noteCount: 2 }]} />,
    )
    expect(find(`[data-e2e=tag-${urgent.id}] [data-e2e=tag-note-count]`).tagName).toBe("A")
  })

  it("draws each tag in its own colour, with text that reads on it", async () => {
    await mount(
      <TagsScreen {...tagsDefaults} tags={[{ ...urgent, color: "#facc15" }, home]} />,
    )
    const yellow = find<HTMLElement>(`[data-e2e=tag-${urgent.id}] [data-e2e=tag-edit] span`)
    expect(yellow.style.backgroundColor).toBe("#facc15")
    expect(yellow.style.color).toBe("#000000")
    const blue = find<HTMLElement>(`[data-e2e=tag-${home.id}] [data-e2e=tag-edit] span`)
    expect(blue.style.backgroundColor).toBe("#1d4ed8")
    expect(blue.style.color).toBe("#ffffff")
  })

  it("draws a colour that is no hex, such as an old copy on the device, in the default gray", () => {
    expect(colorStyle("blue").backgroundColor).toBe("#4b5563")
    expect(colorName("#B91C1C")).toBe("Red")
    expect(colorName("#59168b")).toBe("#59168b")
  })

  it("moves focus to the next row's menu, else the previous row's, else the New tag action, once a tag is deleted", async () => {
    const row = () => document.activeElement?.closest("li")?.getAttribute("data-e2e")
    const third = { ...home, id: "7b6d8d6c-1af5-4f04-8ae4-b1ee5d112003", name: "Work" }
    const three = [urgent, home, third]
    const remove = async (id: string) => {
      await click(`[data-e2e=tag-${id}] [data-e2e=tag-menu]`)
      await click(`[data-e2e=tag-${id}] [data-e2e=tag-delete]`)
      await clickText("Delete tag", "[data-e2e=tag-delete-dialog]")
    }

    await mount(<TagsScreen {...tagsDefaults} tags={three} />)
    await remove(home.id)
    await rerender(<TagsScreen {...tagsDefaults} tags={[urgent, third]} />)
    expect([focused(), row()]).toEqual(["tag-menu", `tag-${third.id}`])

    await remove(third.id)
    await rerender(<TagsScreen {...tagsDefaults} tags={[urgent]} />)
    expect([focused(), row()]).toEqual(["tag-menu", `tag-${urgent.id}`])

    await remove(urgent.id)
    await rerender(<TagsScreen {...tagsDefaults} tags={[]} />)
    expect(focused()).toBe("tag-new")
  })

  it("shows the tag being deleted as pending, Deleting… with its delete disabled, and the other rows as they were", async () => {
    const remove = spy<[string]>()
    await mount(<TagsScreen {...tagsDefaults} deleting={urgent.id} onDelete={remove.fn} />)
    const row = find(`[data-e2e=tag-${urgent.id}]`)
    expect(row.getAttribute("aria-busy")).toBe("true")
    expect(find(`[data-e2e=tag-${urgent.id}] [data-e2e=tag-deleting]`).textContent).toBe(
      "Deleting…",
    )
    await click(`[data-e2e=tag-${urgent.id}] [data-e2e=tag-menu]`)
    const item = find<HTMLButtonElement>(`[data-e2e=tag-${urgent.id}] [data-e2e=tag-delete]`)
    expect([item.disabled, item.textContent]).toEqual([true, "Deleting…"])
    await clickOn(item)
    expect(count("[data-e2e=tag-delete-dialog]")).toBe(0)

    expect(find(`[data-e2e=tag-${home.id}]`).hasAttribute("aria-busy")).toBe(false)
    expect(count(`[data-e2e=tag-${home.id}] [data-e2e=tag-deleting]`)).toBe(0)
    await click(`[data-e2e=tag-${home.id}] [data-e2e=tag-menu]`)
    expect(find<HTMLButtonElement>(`[data-e2e=tag-${home.id}] [data-e2e=tag-delete]`).disabled)
      .toBe(false)
  })

  it("shows no row as pending when no delete is under way", async () => {
    await mount(<TagsScreen {...tagsDefaults} />)
    expect(count("li[aria-busy]")).toBe(0)
    expect(count("[data-e2e=tag-deleting]")).toBe(0)
  })

  it("deletes nothing when the person keeps the tag", async () => {
    const remove = spy<[string]>()
    await mount(<TagsScreen {...tagsDefaults} onDelete={remove.fn} />)
    await click(`[data-e2e=tag-${urgent.id}] [data-e2e=tag-menu]`)
    await click(`[data-e2e=tag-${urgent.id}] [data-e2e=tag-delete]`)
    await clickText("Cancel", "[data-e2e=tag-delete-dialog]")
    expect(remove.calls).toEqual([])
    expect(count("[data-e2e=tag-delete-dialog]")).toBe(0)
  })

  it("shows the list's message above the tags", async () => {
    const message = "Could not delete the tag"
    await mount(<TagsScreen {...tagsDefaults} listError={message} />)
    expect(document.body.textContent).toContain(message)
  })

  it("invites an editor to make the first tag, and a viewer to nothing", async () => {
    await mount(<TagsScreen {...tagsDefaults} tags={[]} />)
    expect(count("[data-e2e=tag-new-empty]")).toBe(1)
    await rerender(<TagsScreen {...tagsDefaults} tags={[]} group={viewerOfTeam} />)
    expect(count("[data-e2e=tag-new-empty]")).toBe(0)
  })
})

const tagEditorDefaults: TagEditorScreenProps = {
  group: team,
  loading: false,
  notFound: false,
  tag: null,
  value: { name: "", color: "#4b5563" },
  errors: { name: null, form: null },
  saving: false,
  dirty: false,
}

/** The editor of the saved tag Home, as the app draws it once the tag is read. */
const editHome: TagEditorScreenProps = {
  ...tagEditorDefaults,
  tag: home,
  value: { name: home.name, color: home.color },
  onDelete: () => {},
}

describe("TagEditorScreen", () => {
  it("draws its intro right under the page header in every state of the page", async () => {
    const intro = <section data-e2e="intro" />
    await mount(<div />)
    const states: Record<string, VNode> = {
      "no group": <TagEditorScreen {...tagEditorDefaults} group={null} intro={intro} />,
      "not found": <TagEditorScreen {...editHome} tag={null} notFound intro={intro} />,
      "loading": <TagEditorScreen {...editHome} tag={null} loading intro={intro} />,
      "the form": <TagEditorScreen {...editHome} intro={intro} />,
    }
    for (const [state, node] of Object.entries(states)) {
      // A key of its own per state, so each one mounts afresh instead of updating the last.
      await rerender(<div key={state}>{node}</div>)
      expect(introFollowsHeader(), state).toBe(true)
    }
  })

  it("titles the create page New tag, with Create tag and a Cancel that leads back to the tags", async () => {
    const navigate = spy<[string]>()
    await mount(<TagEditorScreen {...tagEditorDefaults} navigate={navigate.fn} />)
    expect(find("h1").textContent).toBe("New tag")
    expect(find("[data-e2e=tags-group]").textContent).toBe("Team")
    expect(find("[data-e2e=tag-save]").textContent).toBe("Create tag")
    expect(find("[data-e2e=page-back]").getAttribute("href")).toBe(TAG_PATHS.list)
    expect(count("[data-e2e=tag-editor-menu]")).toBe(0)
    expect(find("body").textContent).toContain("Everyone in Team sees this tag.")
    expect(await click("[data-e2e=tag-cancel]")).toBe(true)
    expect(navigate.calls).toEqual([[TAG_PATHS.list]])
  })

  it("offers the 16 named presets and a custom colour, with no None: a tag always has a colour", async () => {
    await mount(<TagEditorScreen {...tagEditorDefaults} />)
    const labels = [...document.querySelectorAll("[data-e2e=tag-color] label")]
      .map((label) => label.textContent?.trim())
    expect(labels).toHaveLength(17)
    expect(labels.slice(0, 3)).toEqual(["Grey", "Red", "Orange"])
    expect(labels.at(-1)).toBe("Pick a custom colour")
    expect(find("[data-e2e=tag-color] legend").textContent).toBe("Colour")
  })

  it("previews the chip with the name typed so far, or a stand-in while it is empty", async () => {
    await mount(
      <TagEditorScreen {...tagEditorDefaults} value={{ name: " Errands ", color: "#facc15" }} />,
    )
    const chip = find<HTMLElement>("[data-e2e=tag-color] [data-e2e=color-field-preview] span")
    expect(chip.textContent).toBe("Errands")
    expect(chip.style.color).toBe("#000000")
    await rerender(<TagEditorScreen {...tagEditorDefaults} />)
    expect(find("[data-e2e=color-field-preview]").textContent).toBe("Tag name")
  })

  it("reports the typed name and the picked colour", async () => {
    const change = spy<[{ name: string; color: string }]>()
    await mount(<TagEditorScreen {...tagEditorDefaults} onChange={change.fn} />)
    await type("[data-e2e=tag-name]", "Errands")
    expect(change.calls).toEqual([[{ name: "Errands", color: "#4b5563" }]])

    await click("[type=radio][value='#15803d']")
    expect(change.calls.at(-1)).toEqual([{ name: "", color: "#15803d" }])

    await click("[type=radio][value=custom]")
    await type("[data-e2e=tag-color] input.font-mono", "#59168B")
    expect(change.calls.at(-1)).toEqual([{ name: "", color: "#59168b" }])
  })

  it("submits through the app's callback and keeps the browser from posting the form", async () => {
    const save = spy<[]>()
    const value = { name: "Errands", color: "#4b5563" as const }
    await mount(<TagEditorScreen {...tagEditorDefaults} value={value} onSave={save.fn} />)
    expect(await submit("[data-e2e=tag-name]")).toBe(true)
    expect(save.calls).toHaveLength(1)
  })

  it("refuses a second submit while the tag is being created, and says Creating…", async () => {
    const save = spy<[]>()
    const value = { name: "Errands", color: "#4b5563" as const }
    await mount(<TagEditorScreen {...tagEditorDefaults} value={value} saving onSave={save.fn} />)
    await submit("[data-e2e=tag-name]")
    expect(save.calls).toHaveLength(0)
    expect(find("[data-e2e=tag-save]").textContent).toContain("Creating…")
  })

  it("titles an existing tag's page with its saved name, not the one being typed", async () => {
    await mount(<TagEditorScreen {...editHome} value={{ name: "Hom", color: "#1d4ed8" }} dirty />)
    expect(find("h1").textContent).toBe("Home")
    expect(find<HTMLInputElement>("[data-e2e=tag-name]").value).toBe("Hom")
  })

  it("shows Save tag and Cancel on an existing tag only once a field changed, and Cancel puts it back", async () => {
    const revert = spy<[]>()
    await mount(<TagEditorScreen {...editHome} onRevert={revert.fn} />)
    expect(count("[data-e2e=tag-save]")).toBe(0)
    expect(count("[data-e2e=tag-cancel]")).toBe(0)

    await rerender(
      <TagEditorScreen
        {...editHome}
        value={{ name: "Hom", color: "#1d4ed8" }}
        dirty
        onRevert={revert.fn}
      />,
    )
    expect(find("[data-e2e=tag-save]").textContent).toBe("Save tag")
    await click("[data-e2e=tag-cancel]")
    expect(revert.calls).toHaveLength(1)
  })

  it("puts focus on the name field when the name is refused, and ties the message to it", async () => {
    const value = { name: "Home", color: "#4b5563" as const }
    await mount(<TagEditorScreen {...tagEditorDefaults} value={value} />)
    await rerender(
      <TagEditorScreen
        {...tagEditorDefaults}
        value={value}
        errors={{ name: "Taken.", form: null }}
      />,
    )
    expect(focused()).toBe("tag-name")
    const described = find("[data-e2e=tag-name]").getAttribute("aria-describedby") ?? ""
    const ids = described.split(" ").filter(Boolean)
    expect(ids.map((id) => document.getElementById(id)?.textContent).join(" ")).toContain("Taken.")
  })

  it("shows an error that no field owns under the form", async () => {
    await mount(
      <TagEditorScreen
        {...editHome}
        errors={{ name: null, form: "Could not save the tag. Try again." }}
      />,
    )
    const form = find("form")
    expect(form.textContent).toContain("Could not save the tag. Try again.")
  })

  it("deletes the tag from the page's menu only after the person confirms", async () => {
    const remove = spy<[]>()
    await mount(<TagEditorScreen {...editHome} onDelete={remove.fn} />)
    await click("[data-e2e=tag-editor-menu]")
    await click("[data-e2e=tag-editor-delete]")
    expect(remove.calls).toEqual([])
    const dialog = find("[data-e2e=tag-delete-dialog]").textContent
    expect(dialog).toContain(`Delete tag "Home"?`)
    expect(dialog).toContain("It's removed from every note that has it. The notes stay.")

    await clickText("Cancel", "[data-e2e=tag-delete-dialog]")
    expect(remove.calls).toEqual([])

    await click("[data-e2e=tag-editor-menu]")
    await click("[data-e2e=tag-editor-delete]")
    await clickText("Delete tag", "[data-e2e=tag-delete-dialog]")
    expect(remove.calls).toHaveLength(1)
  })

  it("with the notes off, names no notes in the delete confirmation, whatever the count", async () => {
    await mount(
      <TagEditorScreen
        {...editHome}
        tag={{ ...editHome.tag!, noteCount: 2 }}
        notes={false}
        onDelete={() => {}}
      />,
    )
    await click("[data-e2e=tag-editor-menu]")
    await click("[data-e2e=tag-editor-delete]")
    const dialog = find("[data-e2e=tag-delete-dialog]").textContent
    expect(dialog).toContain("It's removed from everything that has it.")
    expect(dialog).not.toMatch(/\bnotes?\b/i)
  })

  it("opens the delete confirmation when the app asks, deletes only on confirm, and Cancel returns focus to More actions", async () => {
    const remove = spy<[]>()
    const requested = spy<[]>()
    await mount(<TagEditorScreen {...editHome} onDelete={remove.fn} />)
    await rerender(
      <TagEditorScreen
        {...editHome}
        onDelete={remove.fn}
        requestDialog="delete"
        onDialogRequested={requested.fn}
      />,
    )

    expect(find("[data-e2e=tag-delete-dialog]").textContent).toContain(`Delete tag "Home"?`)
    expect(remove.calls).toEqual([])
    expect(requested.calls).toHaveLength(1)
    await clickText("Cancel", "[data-e2e=tag-delete-dialog]")
    expect(remove.calls).toEqual([])
    expect(focused()).toBe("tag-editor-menu")

    // The app clears its request, and the next one opens the confirmation again.
    await rerender(<TagEditorScreen {...editHome} onDelete={remove.fn} requestDialog={null} />)
    await rerender(<TagEditorScreen {...editHome} onDelete={remove.fn} requestDialog="delete" />)
    await clickText("Delete tag", "[data-e2e=tag-delete-dialog]")
    expect(remove.calls).toHaveLength(1)
  })

  it("opens no confirmation the menu does not offer, and still clears the request", async () => {
    const requested = spy<[]>()
    const asks: Record<string, TagEditorScreenProps> = {
      "a viewer": { ...editHome, group: viewerOfTeam },
      "the create page": { ...tagEditorDefaults, onDelete: () => {} },
      "no delete": { ...editHome, onDelete: undefined },
      "a delete in flight": { ...editHome, deleting: true },
    }
    for (const [name, props] of Object.entries(asks)) {
      await mount(<TagEditorScreen {...props} />)
      await rerender(
        <TagEditorScreen {...props} requestDialog="delete" onDialogRequested={requested.fn} />,
      )
      expect(count("[data-e2e=tag-delete-dialog]"), name).toBe(0)
    }
    expect(requested.calls).toHaveLength(4)
  })

  it("says the tag does not exist, with the way back to the tags", async () => {
    await mount(<TagEditorScreen {...tagEditorDefaults} notFound />)
    const missing = find("[data-e2e=tag-not-found]")
    expect(missing.textContent).toContain("This tag does not exist.")
    expect(missing.textContent).toContain("It may have been deleted.")
    expect(missing.querySelector("a")?.getAttribute("href")).toBe(TAG_PATHS.list)
    expect(count("form")).toBe(0)
  })

  it("draws a placeholder for the form only after 300 ms, so a quick read never flickers, and says it is loading", async () => {
    using time = new FakeTime()
    await mount(<TagEditorScreen {...tagEditorDefaults} loading />)
    expect(find("h1").textContent).toBe("Tag")
    expect(count("[data-e2e=tag-loading]")).toBe(0)
    expect(count("form")).toBe(0)
    await act(() => passTime(time, 200))
    expect(count("[data-e2e=tag-loading]")).toBe(0)
    await act(() => passTime(time, 150))
    expect(find("[data-e2e=tag-loading] [role=status]").textContent).toBe("Loading the tag…")
    // The placeholder is the library's skeleton, which a screen reader skips.
    expect(count("[data-e2e=tag-loading] [aria-hidden=true] .animate-pulse")).toBeGreaterThan(0)
  })

  it("moves focus to the name field when Cancel takes the footer away", async () => {
    const changed = { name: "Hom", color: "#1d4ed8" as const }
    await mount(<TagEditorScreen {...editHome} value={changed} dirty />)
    find("[data-e2e=tag-cancel]").focus()
    await rerender(<TagEditorScreen {...editHome} />)
    expect(count("[data-e2e=tag-cancel]")).toBe(0)
    expect(focused()).toBe("tag-name")
  })

  it("moves focus to the name field once a save went through, not while it is still running", async () => {
    const changed = { name: "Hom", color: "#1d4ed8" as const }
    await mount(<TagEditorScreen {...editHome} value={changed} dirty />)
    find("[data-e2e=tag-save]").focus()
    await rerender(<TagEditorScreen {...editHome} value={changed} saving />)
    expect(focused()).not.toBe("tag-name")
    await rerender(<TagEditorScreen {...editHome} value={changed} />)
    expect(focused()).toBe("tag-name")
  })

  it("leaves focus in the fields when typing puts the saved name back", async () => {
    await mount(<TagEditorScreen {...editHome} value={{ name: "Hom", color: "#1d4ed8" }} dirty />)
    find("[type=radio][value='#b91c1c']").focus()
    await rerender(<TagEditorScreen {...editHome} />)
    expect(document.activeElement?.getAttribute("value")).toBe("#b91c1c")
  })

  it("does nothing on Enter in an existing tag with nothing changed", async () => {
    const save = spy<[]>()
    await mount(<TagEditorScreen {...editHome} onSave={save.fn} />)
    await submit("[data-e2e=tag-name]")
    expect(save.calls).toHaveLength(0)
  })

  it("keeps the fields to a form's width, with the footer under them, on a wide column", async () => {
    await mount(<TagEditorScreen {...editHome} value={{ name: "Hom", color: "#1d4ed8" }} dirty />)
    const column = find("[data-e2e=tag-name]").closest(".max-w-md")
    expect(column).not.toBeNull()
    expect(column?.contains(find("[data-e2e=tag-save]"))).toBe(true)
  })

  it("shows a viewer the tag read-only, with who may change it, and no actions", async () => {
    await mount(<TagEditorScreen {...editHome} group={viewerOfTeam} dirty />)
    expect(find("[data-e2e=tag-read-only]").textContent).toBe(
      "Only editors can change tags in this group.",
    )
    expect(count("form")).toBe(0)
    expect(count("input")).toBe(0)
    expect(count("[data-e2e=tag-save]")).toBe(0)
    expect(count("[data-e2e=tag-editor-menu]")).toBe(0)
  })

  it("shows a viewer the saved name and colour, not the draft, and a refused save's message", async () => {
    const value = { name: "Draft", color: "#facc15" as const }
    const errors = { name: null, form: "The save was refused." }
    await mount(
      <TagEditorScreen {...editHome} group={viewerOfTeam} value={value} errors={errors} dirty />,
    )
    expect(find("[data-e2e=tag-read-name] dt").textContent).toBe("Name")
    expect(find("[data-e2e=tag-read-name] dd bdi").textContent).toBe("Home")
    expect(find("[data-e2e=tag-read-color] dt").textContent).toBe("Colour")
    expect(find("[data-e2e=tag-read-color] dd [aria-hidden=true] [title=Home]").textContent)
      .toBe("Home")
    expect(find("[data-e2e=tag-read-color] dd bdi[dir=ltr]").textContent).toBe("#1d4ed8")
    expect(document.body.textContent).not.toContain("Draft")
    expect(document.body.textContent).toContain("The save was refused.")
  })

  it("shows a viewer the hex code of the colour the chip is drawn in", async () => {
    const cases = { "#123abc": "#123abc", "red": DEFAULT_TAG_COLOR }
    await mount(<div />)
    for (const [color, drawn] of Object.entries(cases)) {
      const tag = { ...home, color: color as typeof DEFAULT_TAG_COLOR }
      await rerender(<TagEditorScreen {...editHome} group={viewerOfTeam} tag={tag} />)
      expect(find("[data-e2e=tag-read-color] dd bdi[dir=ltr]").textContent, color).toBe(drawn)
    }
  })

  it("shows a viewer of the create page the read-only line and nothing to fill in", async () => {
    await mount(<TagEditorScreen {...tagEditorDefaults} group={viewerOfTeam} />)
    expect(count("[data-e2e=tag-read-only]")).toBe(1)
    expect(count("form")).toBe(0)
    expect(count("[data-e2e=fact-list]")).toBe(0)
  })

  it("links the blank-name error to the field, and clears it once a name is typed", async () => {
    const errors = { name: "TagMessages.nameRequired", form: null }
    const blank = { name: "  ", color: home.color }
    await mount(<TagEditorScreen {...editHome} value={blank} errors={errors} dirty />)
    const input = find<HTMLInputElement>("[data-e2e=tag-name]")
    const described = () =>
      (input.getAttribute("aria-describedby") ?? "").split(" ")
        .map((id) => document.getElementById(id)?.textContent ?? "").join(" ")
    expect(input.hasAttribute("required")).toBe(false)
    expect(input.getAttribute("aria-required")).toBe("true")
    expect(input.getAttribute("aria-invalid")).toBe("true")
    expect(described()).toContain("Enter a name.")
    expect(focused()).toBe("tag-name")
    // The saved name typed back: nothing is unsaved, so the footer goes and so does the error.
    await rerender(<TagEditorScreen {...editHome} errors={errors} />)
    expect(document.body.textContent).not.toContain("Enter a name.")
    expect(input.getAttribute("aria-invalid")).toBe("false")
    expect(count("[data-e2e=tag-save]")).toBe(0)
    expect(focused()).toBe("tag-name")
  })

  it("keeps a taken name and a server's words under the field while the person types", async () => {
    const refusals = {
      "TagMessages.nameTaken": "This group already has a tag with that name.",
      "The server said no.": "The server said no.",
    }
    await mount(<div />)
    for (const [name, words] of Object.entries(refusals)) {
      const value = { name: "Errands", color: home.color }
      await rerender(
        <TagEditorScreen {...tagEditorDefaults} value={value} errors={{ name, form: null }} />,
      )
      expect(find("[data-e2e=tag-name]").getAttribute("aria-invalid"), name).toBe("true")
      expect(document.body.textContent).toContain(words)
    }
  })

  it("moves focus to the name field again on a second blank submit", async () => {
    const save = spy<[]>()
    await mount(<TagEditorScreen {...tagEditorDefaults} onSave={save.fn} />)
    const errors = { name: "TagMessages.nameRequired", form: null }
    await rerender(<TagEditorScreen {...tagEditorDefaults} errors={errors} onSave={save.fn} />)
    expect(focused()).toBe("tag-name")
    await submit("[data-e2e=tag-name]")
    expect(save.calls).toHaveLength(1)
    expect(focused()).toBe("tag-name")
  })

  it("says the changes stay on the device while it is offline", async () => {
    await mount(<TagEditorScreen {...tagEditorDefaults} offline />)
    expect(find("[data-e2e=tag-offline]").textContent).toContain(
      "Your changes are saved on this device and sync when you're back online.",
    )
    await rerender(<TagEditorScreen {...tagEditorDefaults} />)
    expect(count("[data-e2e=tag-offline]")).toBe(0)
  })
})

describe("NotesScreen tags", () => {
  const row = (note: { id: string }) => `[data-e2e=note-${note.id}]`

  it("labels each note with its tags and leaves an untagged note bare", async () => {
    await mount(<NotesScreen {...notesDefaults} />)
    expect(find(`${row(groceries)} [data-e2e=note-tags]`).textContent).toContain("Urgent")
    expect(count(`${row(trip)} [data-e2e=note-tag]`)).toBe(1)
    expect(count(`${row(plan)} [data-e2e=note-tags]`)).toBe(0)
  })

  it("shows the notes with any of the chosen tags, or with all of them", async () => {
    await mount(<NotesScreen {...notesDefaults} filters={tagged([home.id, urgent.id])} />)
    expect(count(row(groceries))).toBe(1)
    expect(count(row(trip))).toBe(1)
    expect(count(row(plan))).toBe(0)

    await rerender(<NotesScreen {...notesDefaults} filters={tagged([home.id, urgent.id], "all")} />)
    expect(count(row(groceries))).toBe(1)
    expect(count(row(trip))).toBe(0)
  })

  it("reports the tag the person ticks in the Tags menu, with how many notes carry each", async () => {
    const change = spy<[NoteFilters]>()
    await mount(<NotesScreen {...notesDefaults} onFiltersChange={change.fn} />)
    await click("[data-e2e=filter-tags]")
    const items = [...document.querySelectorAll("[role=menuitemcheckbox]")]
    expect(items.map((item) => item.textContent)).toEqual(["Urgent1", "Home2"])
    await clickOn(items[0])
    expect(change.calls.map(([filters]) => filters.tagIds)).toEqual([[urgent.id]])
  })

  it("counts a note once for a tag it lists twice, and shows 0 for a tag no note carries", async () => {
    const twice = { ...trip, tagIds: [home.id, home.id] }
    const unused = { id: "7b6d8d6c-1af5-4f04-8ae4-b1ee5d112003", name: "Spare", color: "#1d4ed8" }
    await mount(
      <NotesScreen {...notesDefaults} notes={[twice, plan]} tags={[urgent, home, unused]} />,
    )
    await click("[data-e2e=filter-tags]")
    const items = [...document.querySelectorAll("[role=menuitemcheckbox]")]
    expect(items.map((item) => item.textContent)).toEqual(["Urgent0", "Home1", "Spare0"])
  })

  it("draws a row's tags in the tags' order, each once, and drops ids of deleted tags", async () => {
    const mixed = { ...trip, tagIds: [home.id, "gone", urgent.id, home.id] }
    await mount(<NotesScreen {...notesDefaults} notes={[mixed]} />)
    const names = [...document.querySelectorAll(`${row(mixed)} [data-e2e=note-tag]`)]
      .map((tag) => tag.textContent)
    expect(names).toEqual(["Urgent", "Home"])
  })

  it("switches the Tags menu between any and all of the chosen tags", async () => {
    const change = spy<[NoteFilters]>()
    await mount(
      <NotesScreen {...notesDefaults} filters={tagged([urgent.id])} onFiltersChange={change.fn} />,
    )
    await click("[data-e2e=filter-tags]")
    await click("[data-e2e=notes-tags-all]")
    expect(change.calls.map(([filters]) => [filters.match, filters.tagIds])).toEqual([
      ["all", [urgent.id]],
    ])
  })

  it("says no note matches the filters, and clears them as one change", async () => {
    const clear = spy<[]>()
    await mount(
      <NotesScreen
        {...notesDefaults}
        notes={[plan]}
        filters={tagged([urgent.id])}
        onClearFilters={clear.fn}
      />,
    )
    expect(find("body").textContent).toContain("No notes match these filters")
    expect(find("body").textContent).toContain("Try fewer tags or another author.")
    await click("[data-e2e=notes-filters-clear]")
    expect(clear.calls).toEqual([[]])
  })

  it("ignores a filtered tag that no longer exists instead of hiding every note", async () => {
    await mount(<NotesScreen {...notesDefaults} filters={tagged(["gone"])} />)
    expect(count(row(groceries))).toBe(1)
    expect(count(row(plan))).toBe(1)
  })

  it("offers the tags page from the header's menu", async () => {
    await mount(<NotesScreen {...notesDefaults} />)
    expect(count("[data-e2e=notes-tags]")).toBe(1)
  })

  it("opens the tags page from the header's menu through the app's router, not a page load", async () => {
    const navigate = spy<[string]>()
    await mount(<NotesScreen {...notesDefaults} navigate={navigate.fn} />)
    await click("[data-e2e=notes-menu]")
    expect(find("[data-e2e=notes-tags]").getAttribute("href")).toBe(TAG_PATHS.list)
    expect(await click("[data-e2e=notes-tags]")).toBe(true)
    expect(navigate.calls).toEqual([[TAG_PATHS.list]])
  })
})

describe("NoteEditorScreen tags", () => {
  it("shows the group's tags as a picker and reports the tags the person ticks", async () => {
    const change = spy<[NoteDraft]>()
    await mount(<NoteEditorScreen {...editorDefaults} onChange={change.fn} />)
    await clickText("Home", "[data-e2e=note-tags-picker]")
    expect(change.calls).toEqual([[{
      title: "Groceries",
      body: "milk",
      tagIds: [urgent.id, home.id],
    }]])
  })

  it("labels the picker Tags on the page and ticks the chosen tags with a check mark", async () => {
    await mount(<NoteEditorScreen {...editorDefaults} />)
    const picker = find("[data-e2e=note-tags-picker]")
    expect(picker.firstElementChild?.textContent).toBe("Tags")
    expect(picker.querySelector("[role=group]")?.getAttribute("aria-label")).toBe("Tags")
    const urgentChip = [...picker.querySelectorAll("button")].find((b) =>
      b.textContent === "Urgent"
    )
    expect(urgentChip?.getAttribute("aria-pressed")).toBe("true")
    expect(urgentChip?.querySelector("svg")).not.toBeNull()
  })

  it("draws each tag chip in the tag's own colour, filled when ticked and as a dot when not", async () => {
    await mount(<NoteEditorScreen {...editorDefaults} />)
    const chip = (name: string) =>
      [...find("[data-e2e=note-tags-picker]").querySelectorAll("button")].find((b) =>
        b.textContent === name
      )!
    expect(chip("Urgent").getAttribute("style")).toContain(`background-color: ${urgent.color}`)
    expect(chip("Home").querySelector("span[aria-hidden=true]")?.getAttribute("style"))
      .toContain(`background-color: ${home.color}`)
  })

  it("draws a tag chip whose stored colour is no hex code in the default gray, as its label", async () => {
    await mount(<NoteEditorScreen {...editorDefaults} tags={[{ ...urgent, color: "red" }, home]} />)
    const chip = [...find("[data-e2e=note-tags-picker]").querySelectorAll("button")].find((b) =>
      b.textContent === "Urgent"
    )!
    expect(chip.getAttribute("style")).toContain(`background-color: ${DEFAULT_TAG_COLOR}`)
  })

  it("takes a tag off when the person unticks it", async () => {
    const change = spy<[NoteDraft]>()
    await mount(<NoteEditorScreen {...editorDefaults} onChange={change.fn} />)
    await clickText("Urgent", "[data-e2e=note-tags-picker]")
    expect(change.calls[0][0].tagIds).toEqual([])
  })

  it("offers no picker in a group without tags, and a viewer sees the labels only", async () => {
    await mount(<NoteEditorScreen {...editorDefaults} tags={[]} />)
    expect(count("[data-e2e=note-tags-picker]")).toBe(0)

    await mount(<NoteEditorScreen {...editorDefaults} group={viewerOfTeam} />)
    expect(count("[data-e2e=note-tags-picker]")).toBe(0)
    expect(find("[data-e2e=note-tags]").textContent).toContain("Urgent")
  })
})

describe("TagsScreen after a refused delete", () => {
  it("leaves focus where the person put it when the refused tag disappears later in a live change", async () => {
    await mount(<TagsScreen {...tagsDefaults} />)
    await click(`[data-e2e=tag-${home.id}] [data-e2e=tag-menu]`)
    await click(`[data-e2e=tag-${home.id}] [data-e2e=tag-delete]`)
    await clickText("Delete tag", "[data-e2e=tag-delete-dialog]")
    await rerender(<TagsScreen {...tagsDefaults} listError="Could not delete the tag" />)
    find(`[data-e2e=tag-${urgent.id}] [data-e2e=tag-edit]`).focus()

    await rerender(<TagsScreen {...tagsDefaults} tags={[urgent]} />)

    expect(focused()).toBe("tag-edit")
  })
})
