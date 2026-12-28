/**
 * The group overview, `OverviewScreen` with the notes' widgets: what each widget shows for its
 * data, and what a person does on the page in a browser DOM (happy-dom): hide a widget from its
 * menu, customise the layout, retry a widget, and where focus goes.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { useState } from "preact/hooks"
import { act } from "preact/test-utils"
import { FormatContext } from "@spy4x/preact-ui/format"
import type { LayoutEntry } from "@spy4x/preact-ui/layout-customiser"
import { ticks } from "@spy4x/preact-charts/scales"
import { createFormatters } from "@spy4x/time/format"
import { createTranslator } from "@spy4x/platform/universal/i18n"
import app from "@i18n/app/en.ts"
import appRu from "@i18n/app/ru.ts"
import { NOTE_WIDGET_IDS } from "@domain/notes"
import {
  OverviewScreen,
  type OverviewScreenProps,
  type OverviewWidget,
  type OverviewWidgetLoad,
} from "./overview-screen.tsx"
import { OVERVIEW_VIEWS, OVERVIEW_WIDGETS } from "./overview-widgets.ts"
import { AdminGroupOverview, type AdminOverviewWidget } from "../admin/group-overview.tsx"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import type { WidgetView } from "../notes/note-widgets.tsx"
import { englishLeft, PSEUDO } from "../shell/i18n-testing.ts"
import { countAxis } from "../notes/note-widgets.tsx"

const window = new Window({ url: "http://app.localhost/" })
const own = {
  document: globalThis.document,
  location: globalThis.location,
  getComputedStyle: globalThis.getComputedStyle,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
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

const { total, added, series } = NOTE_WIDGET_IDS
const NOW = new Date("2026-10-21T10:00:00Z")
const NO_BREAK_SPACE = String.fromCharCode(0xa0)
const LAST_30 = { preset: "last-30-days" as const, range: { from: "2026-09-22", to: "2026-10-21" } }
const DAYS = ["2026-10-19", "2026-10-20", "2026-10-21"]

/** Every widget ready with ordinary data. */
const READY: Record<string, OverviewWidgetLoad> = {
  [total]: { status: "ready", data: { current: 31, previous: 27 }, savedAt: null },
  [added]: { status: "ready", data: { current: 9, previous: 11 }, savedAt: null },
  [series]: {
    status: "ready",
    data: { days: DAYS, current: [27, 30, 31], previous: [20, 22, 27] },
    savedAt: null,
  },
}

interface Seen {
  hidden: string[]
  retried: string[]
  layouts: LayoutEntry[][]
  resets: number
  copies: number
}

/**
 * The screen with the state an app keeps: the layout and whether Customise is open. Hiding and
 * customising change the layout here, as the SPA's preferences do.
 */
function Harness(
  { loads, seen, props }: {
    loads: Record<string, OverviewWidgetLoad>
    seen: Seen
    props?: Partial<OverviewScreenProps>
  },
) {
  const [layout, setLayout] = useState<LayoutEntry[]>(
    OVERVIEW_WIDGETS.map((widget) => ({ id: widget.id, hidden: false })),
  )
  const [customising, setCustomising] = useState(false)
  const widgets: OverviewWidget[] = layout.flatMap((entry) => {
    const widget = OVERVIEW_WIDGETS.find((candidate) => candidate.id === entry.id)!
    return entry.hidden ? [] : [{ ...widget, load: loads[widget.id] }]
  })
  return (
    <FormatContext.Provider
      value={createFormatters({ locale: "en-GB", timeZone: "UTC", hourCycle: null })}
    >
      <OverviewScreen
        group={{ id: "g-1", name: "Acme Studio" }}
        loading={false}
        range={LAST_30}
        timeZone="UTC"
        now={NOW}
        onRangeChange={() => {}}
        widgets={widgets}
        views={OVERVIEW_VIEWS}
        onRetry={(id) => void seen.retried.push(id)}
        onHide={(id) => {
          seen.hidden.push(id)
          setLayout(layout.map((entry) => entry.id === id ? { ...entry, hidden: true } : entry))
        }}
        layout={layout.map((entry) => ({
          ...entry,
          titleKey: OVERVIEW_WIDGETS.find((widget) => widget.id === entry.id)!.titleKey,
        }))}
        customising={customising}
        onCustomise={() => setCustomising(true)}
        onCloseCustomise={() => setCustomising(false)}
        onLayoutChange={(next) => {
          seen.layouts.push(next)
          setLayout(next)
        }}
        onResetLayout={() => void seen.resets++}
        onCopyLink={() => void seen.copies++}
        {...props}
      />
    </FormatContext.Provider>
  )
}

async function mount(
  loads: Record<string, OverviewWidgetLoad> = READY,
  props?: Partial<OverviewScreenProps>,
): Promise<Seen> {
  const seen: Seen = { hidden: [], retried: [], layouts: [], resets: 0, copies: 0 }
  root = document.createElement("div")
  document.body.append(root)
  await act(() => render(<Harness loads={loads} seen={seen} props={props} />, root!))
  return seen
}

/** The `data-e2e` of the focused element: a short value for a test to compare and print. */
function focused(): string | null {
  return document.activeElement?.getAttribute("data-e2e") ?? null
}

function find<T extends Element = HTMLElement>(selector: string): T {
  const element = document.querySelector(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element as unknown as T
}

function text(selector: string): string {
  return (find(selector).textContent ?? "").replace(/\s+/g, " ").trim()
}

async function clickOn(element: Element): Promise<void> {
  await act(() => {
    element.dispatchEvent(
      new window.MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        button: 0,
      }) as unknown as Event,
    )
  })
}

/** Clicks the button, link or menu item inside `within` whose text is `label`. */
async function clickText(label: string, within = "body"): Promise<void> {
  const target = [...find(within).querySelectorAll("button, a, [role=menuitem]")]
    .find((candidate) => candidate.textContent?.trim() === label)
  if (!target) throw new Error(`nothing reads ${label} in ${within}`)
  await clickOn(target)
}

const card = (id: string) => `[data-e2e="overview-widget-${id}"]`

describe("the group overview", () => {
  it("shows each number with what it counts and a neutral comparison with the period before", async () => {
    await mount()

    expect(text(card(total))).toContain("31")
    expect(text(card(total))).toContain("In the group now")
    expect(text(card(total))).toContain("+4 vs previous 30 days")
    expect(text(card(added))).toContain("Added in this range")
    expect(text(card(added))).toContain("−2 vs previous 30 days")
    expect(text("[data-e2e=overview-period]")).toBe(
      "22 Sept – 21 Oct, compared with the 30 days before",
    )
  })

  it("ends the range line with the group's city when the group's zone is not the viewer's", async () => {
    await mount(READY, { timeZone: "Europe/Berlin", viewerTimeZone: "Asia/Tokyo" })
    expect(text("[data-e2e=overview-period]")).toMatch(/\s·\s\u2068Berlin\u2069 time$/)
    // A no-break space before the dot keeps it on the line of the text before it, so a narrow
    // screen never starts a line with "· Berlin time".
    expect(find("[data-e2e=overview-zone-note]").textContent?.startsWith(`${NO_BREAK_SPACE}· `))
      .toBe(true)

    await act(() => render(null, root!))
    await mount(READY, { timeZone: "Europe/Berlin", viewerTimeZone: "Europe/Berlin" })
    expect(text("[data-e2e=overview-period]")).not.toContain("Berlin")
  })

  it("names the last day instead of now for a range that ended before today", async () => {
    await mount(READY, {
      range: { preset: "custom", range: { from: "2026-09-01", to: "2026-09-30" } },
    })

    expect(text(card(total))).toContain("On 30 Sept 2026")
    expect(text(card(total))).not.toContain("In the group now")
  })

  it("leaves the comparison out when the group is younger than the period before", async () => {
    await mount({
      ...READY,
      [total]: { status: "ready", data: { current: 31, previous: null }, savedAt: null },
    })

    expect(text(card(total))).not.toContain("vs previous")
  })

  it("says the chart's range in one sentence and keeps its numbers in a table", async () => {
    await mount()

    expect(text(card(series))).toContain("From 27 to 31")
    expect(document.querySelectorAll(`${card(series)} [data-chart-table] tbody tr`)).toHaveLength(3)
  })

  it("draws no tick of the chart's axis above the plot", async () => {
    await mount({
      ...READY,
      [series]: {
        status: "ready",
        data: { days: DAYS, current: [28, 40, 45], previous: [20, 22, 28] },
        savedAt: null,
      },
    })

    const labels = [...document.querySelectorAll<HTMLElement>(`${card(series)} span.tabular-nums`)]
    expect(labels.at(-1)?.textContent).toBe("50")
    expect(labels.map((label) => label.style.top).filter((top) => top.startsWith("-")))
      .toEqual([])
  })

  it("keeps every count axis's top a whole tick, at or above the largest count", () => {
    const wrong: number[] = []
    for (let top = 0; top <= 2000; top++) {
      const axis = countAxis(top)
      const drawn = ticks(0, axis.max, axis.steps)
      const fits = axis.max >= Math.max(1, top) && drawn.at(-1) === axis.max &&
        drawn.every((tick) => Number.isInteger(tick) && tick >= 0 && tick <= axis.max)
      if (!fits) wrong.push(top)
    }
    expect(wrong).toEqual([])
  })

  it("draws an empty chart as one line at a number's height", async () => {
    await mount({
      ...READY,
      [series]: {
        status: "ready",
        data: { days: DAYS, current: [0, 0, 0], previous: [0, 0, 0] },
        savedAt: null,
      },
    })

    expect(document.querySelectorAll(`${card(series)} .min-h-60`).length).toBe(0)
  })

  it("gives the range picker's trigger a 44 px touch target on a phone", async () => {
    await mount()

    expect(find("[data-e2e=overview-range]").parentElement!.className).toContain(
      "[&>button]:min-h-11",
    )
  })

  it("labels the chart's axis in whole notes when the group has only a few", async () => {
    await mount({
      ...READY,
      [series]: {
        status: "ready",
        data: { days: DAYS, current: [0, 0, 1], previous: null },
        savedAt: null,
      },
    })

    const labels = [...document.querySelectorAll(`${card(series)} span.tabular-nums`)]
      .map((label) => label.textContent)
    expect(labels).toEqual(["0", "1"])
  })

  it("shows one line for a range with no notes, and real zeros in the numbers", async () => {
    await mount({
      [total]: { status: "ready", data: { current: 0, previous: 0 }, savedAt: null },
      [added]: { status: "ready", data: { current: 0, previous: 0 }, savedAt: null },
      [series]: {
        status: "ready",
        data: { days: DAYS, current: [0, 0, 0], previous: [0, 0, 0] },
        savedAt: null,
      },
    })

    expect(text(card(series))).toContain("No notes in this range")
    expect(text(card(added))).toContain("Nothing added in this range")
    expect(text(card(total))).toContain("No change vs previous 30 days")
  })

  const savedAt = Date.parse("2026-10-21T14:02:00Z")
  const SAVED = { status: "ready" as const, data: { current: 31, previous: 27 }, savedAt }

  it("names the time of a saved copy shown offline after the widget's own caption", async () => {
    await mount({ ...READY, [total]: SAVED })

    expect(text(card(total))).toContain("In the group now · As of 14:02")
  })

  it("shows only the time of a saved copy whose widget has no caption", async () => {
    const draw: WidgetView["draw"] = () => ({ status: "ready", content: <p>31</p> })
    const views = { ...OVERVIEW_VIEWS, [total]: { ...OVERVIEW_VIEWS[total], draw } }
    await mount({ ...READY, [total]: SAVED }, { views })

    expect(text(card(total))).toContain("As of 14:02")
    expect(text(card(total))).not.toContain("·")
  })

  it("lets one widget fail on its own and reads it again with Try again, keeping focus on it", async () => {
    const seen = await mount({ ...READY, [added]: { status: "error" } })

    expect(text(card(added))).toContain("We could not load the notes added.")
    expect(text(card(total))).toContain("31")
    await clickText("Try again", card(added))

    expect(seen.retried).toEqual([added])
    expect(focused()).toBe(`overview-widget-${added}`)
  })

  it("hides a widget from its menu and moves focus to the card now in its place", async () => {
    const seen = await mount()

    await clickOn(find(`${card(total)} button[aria-label="Actions for Notes"]`))
    await clickText("Hide widget", card(total))

    expect(seen.hidden).toEqual([total])
    expect(document.querySelectorAll(card(total)).length).toBe(0)
    expect(focused()).toBe(`overview-widget-${added}`)
  })

  it("offers Customise overview when every widget is hidden, and focuses it after the last hide", async () => {
    await mount()
    for (const id of [total, added, series]) {
      await clickOn(find(`${card(id)} button[aria-haspopup]`))
      await clickText("Hide widget", card(id))
    }

    expect(text("[data-e2e=overview-all-hidden]")).toContain("All widgets are hidden")
    expect(focused()).toBe("overview-all-hidden-customise")
  })

  it("customises the layout from More actions, saving each switch as it is flipped", async () => {
    const seen = await mount()

    await clickOn(find("[data-e2e=overview-menu]"))
    await clickText("Customise overview")
    const dialog = find<HTMLDialogElement>("dialog[data-e2e=overview-customiser]")
    expect(dialog.open).toBe(true)
    await clickOn(find('[data-e2e=overview-customiser] [aria-label="Show Notes added"]'))

    expect(seen.layouts.at(-1)).toEqual([
      { id: total, hidden: false },
      { id: added, hidden: true },
      { id: series, hidden: false },
    ])
    expect(document.querySelectorAll(card(added)).length).toBe(0)

    await clickText("Done", "dialog[data-e2e=overview-customiser]")
    expect(dialog.open).toBe(false)
  })

  it("shows c on More actions' Customise, announced, only while the single keys are on", async () => {
    const customise = () => find("[data-e2e=overview-customise]")
    await mount(READY, { singleKeys: true })
    expect(customise().getAttribute("aria-keyshortcuts")).toBe("C")
    expect(customise().querySelector("[data-hotkey-hint]")?.textContent).toBe("C")
    await act(() => render(null, root!))
    await mount(READY, { singleKeys: false })
    expect(customise().hasAttribute("aria-keyshortcuts")).toBe(false)
    expect(customise().querySelector("[data-hotkey-hint]")).toBe(null)
  })

  it("shows d on the date range's button, announced, only while the single keys are on", async () => {
    const range = () => find("[data-e2e=overview-range]")
    await mount(READY, { singleKeys: true })
    expect(range().getAttribute("aria-keyshortcuts")).toBe("D")
    expect(range().querySelector("[data-hotkey-hint]")?.textContent).toBe("D")
    await act(() => render(null, root!))
    await mount(READY, { singleKeys: false })
    expect(range().hasAttribute("aria-keyshortcuts")).toBe(false)
    expect(range().querySelector("[data-hotkey-hint]")).toBe(null)
  })

  it("returns focus to More actions when Customise closes with Done or the ✕", async () => {
    // The menu gives focus back to More actions before the dialog opens, so the dialog's own restore
    // lands there, here and in Chromium alike. This guards that behaviour, not the screen's effect.
    await mount()

    await clickOn(find("[data-e2e=overview-menu]"))
    await clickText("Customise overview")
    await clickText("Done", "dialog[data-e2e=overview-customiser]")
    expect(focused()).toBe("overview-menu")

    await clickOn(find("[data-e2e=overview-menu]"))
    await clickText("Customise overview")
    await clickOn(find('dialog[data-e2e=overview-customiser] button[aria-label="Close"]'))
    expect(document.querySelectorAll("dialog[data-e2e=overview-customiser][open]").length).toBe(0)
    expect(focused()).toBe("overview-menu")
  })

  it("returns focus to the All widgets are hidden card's Customise when it opened the dialog", async () => {
    await mount()
    for (const id of [total, added, series]) {
      await clickOn(find(`${card(id)} button[aria-haspopup]`))
      await clickText("Hide widget", card(id))
    }

    await clickOn(find("[data-e2e=overview-all-hidden-customise]"))
    await clickText("Done", "dialog[data-e2e=overview-customiser]")
    expect(focused()).toBe("overview-all-hidden-customise")
  })

  it("returns focus to More actions when the card that opened Customise is gone on close", async () => {
    await mount()
    for (const id of [total, added, series]) {
      await clickOn(find(`${card(id)} button[aria-haspopup]`))
      await clickText("Hide widget", card(id))
    }

    await clickOn(find("[data-e2e=overview-all-hidden-customise]"))
    await clickOn(find('[data-e2e=overview-customiser] [aria-label="Show Notes"]'))
    expect(document.querySelectorAll("[data-e2e=overview-all-hidden]").length).toBe(0)
    await clickText("Done", "dialog[data-e2e=overview-customiser]")
    expect(focused()).toBe("overview-menu")
  })

  it("leaves focus where the dialog put it back when Customise opened from outside the page, such as the palette", async () => {
    const palette = document.createElement("button")
    palette.setAttribute("data-e2e", "palette-trigger")
    document.body.append(palette)
    try {
      const seen = await mount()
      palette.focus()
      const open = { customising: true }
      await act(() => render(<Harness loads={READY} seen={seen} props={open} />, root!))
      const closed = { customising: false }
      await act(() => render(<Harness loads={READY} seen={seen} props={closed} />, root!))
      expect(focused()).toBe("palette-trigger")
    } finally {
      palette.remove()
    }
  })

  it("marks the page ready only once the group and the stored layout are known", async () => {
    await mount(READY, { layoutLoading: true })
    expect(find("[data-e2e=overview]").getAttribute("data-layout")).toBe("loading")
    await act(() => render(null, root!))
    await mount(READY, { layoutLoading: false, group: null })
    expect(find("[data-e2e=overview]").getAttribute("data-layout")).toBe("loading")
    await act(() => render(null, root!))
    await mount(READY, { layoutLoading: false })
    expect(find("[data-e2e=overview]").getAttribute("data-layout")).toBe("ready")
  })

  it("resets the layout and copies the link from More actions", async () => {
    const seen = await mount()

    await clickOn(find("[data-e2e=overview-menu]"))
    await clickText("Reset layout")
    await clickOn(find("[data-e2e=overview-menu]"))
    await clickText("Copy link to this view")

    expect(seen).toMatchObject({ resets: 1, copies: 1 })
  })

  it("greets an empty group with New note for a person who can add one, its label always shown", async () => {
    await mount(READY, { emptyGroup: { canCreate: true } })

    expect(text("[data-e2e=overview-empty-group]")).toContain(
      "No notes in \u2068Acme Studio\u2069 yet",
    )
    const action = find("[data-e2e=overview-new-note]")
    expect(action.getAttribute("href")).toBe("/notes/new")
    expect(action.textContent).toBe("New note")
    expect(action.querySelectorAll(".sr-only, [class*='sr-only']").length).toBe(0)
  })

  it("shows one quiet card with no menu, range, keys' targets or note card when no widget is registered", async () => {
    // A product with the notes off and no widget of its own: the role sees no widget at all.
    // Customising open too, as a `c` pressed before the widgets were known would leave it.
    await mount({}, { widgets: [], layout: [], emptyGroup: { canCreate: true }, customising: true })

    const card = find("[data-e2e=overview-no-widgets]")
    expect(card.querySelector("h2")?.textContent).toBe("Nothing to show yet")
    expect(card.textContent).toContain("Widgets for ⁨Acme Studio⁩ will appear here.")
    expect(card.querySelectorAll("a, button").length).toBe(0)
    for (
      const gone of [
        "overview-menu",
        "overview-range",
        "overview-empty-group",
        "overview-all-hidden",
        "overview-customiser",
      ]
    ) {
      expect([gone, document.querySelectorAll(`[data-e2e=${gone}]`).length]).toEqual([gone, 0])
    }
  })

  it("keeps the All widgets are hidden card, with Customise, when every registered widget is hidden", async () => {
    await mount(READY, { widgets: [] })

    expect(document.querySelectorAll("[data-e2e=overview-no-widgets]").length).toBe(0)
    expect(find("[data-e2e=overview-all-hidden]").textContent).toContain("All widgets are hidden")
    expect(document.querySelectorAll("[data-e2e=overview-menu]").length).toBe(1)
  })

  it("offers a viewer of an empty group no New note", async () => {
    await mount(READY, { emptyGroup: { canCreate: false } })

    expect(document.querySelectorAll("[data-e2e=overview-new-note]").length).toBe(0)
  })

  it("asks the owner to choose a plan, linking the Billing tab, when the plan allows nothing yet", async () => {
    await mount(READY, {
      emptyGroup: { canCreate: false },
      choosePlanHref: "/groups/g/billing",
    })

    expect(text("[data-e2e=overview-choose-plan]")).toContain(
      "Choose a plan to start adding notes.",
    )
    const action = find("[data-e2e=overview-choose-plan] a")
    expect(action.getAttribute("href")).toBe("/groups/g/billing")
    expect(action.textContent).toBe("Choose a plan")
    expect(document.querySelectorAll("[data-e2e=overview-new-note]").length).toBe(0)
  })

  it("shows no plan line to a group that can add notes", async () => {
    await mount(READY, { emptyGroup: { canCreate: true } })

    expect(document.querySelectorAll("[data-e2e=overview-choose-plan]").length).toBe(0)
  })

  it("tells a person outside the group that it does not exist", async () => {
    await mount(READY, { group: null })

    expect(document.body.textContent).toContain("This group does not exist.")
    expect(document.querySelectorAll("[data-widget-status]").length).toBe(0)
  })

  it("asks for a shorter range instead of loading one longer than a year", async () => {
    await mount(READY, {
      range: { preset: "custom", range: { from: "2025-01-01", to: "2026-10-21" } },
    })

    expect(text("[data-e2e=overview-period]")).toBe("Choose a range of a year or less.")
    expect(document.querySelectorAll("[data-widget-status]").length).toBe(0)
  })
})

describe("the admin group page's overview widgets", () => {
  async function mountAdmin(widgets: AdminOverviewWidget[]) {
    root = document.createElement("div")
    document.body.append(root)
    await act(() =>
      render(
        <FormatContext.Provider
          value={createFormatters({ locale: "en-GB", timeZone: "UTC", hourCycle: null })}
        >
          <AdminGroupOverview
            groupName="Acme Studio"
            range={LAST_30}
            timeZone="UTC"
            now={NOW}
            onRangeChange={() => {}}
            widgets={widgets}
            views={OVERVIEW_VIEWS}
            onRetry={() => {}}
          />
        </FormatContext.Provider>,
        root!,
      )
    )
  }

  /** The notes' widgets, ready, with the one named marked members-only. */
  const widgetsWith = (never: string[]): AdminOverviewWidget[] =>
    OVERVIEW_WIDGETS.map((widget) => ({
      ...widget,
      operatorView: never.includes(widget.id) ? "never" : widget.operatorView,
      load: READY[widget.id],
    }))

  const membersOnly = () => document.querySelector("[data-e2e=admin-group-overview-members-only]")

  it("shows every widget in the default layout, read-only, with what the section is", async () => {
    await mountAdmin(widgetsWith([]))

    expect(text("[data-e2e=admin-group-overview] h2")).toBe("Overview widgets")
    expect(text("[data-e2e=admin-group-overview]")).toContain(
      "their own layouts aren't shown here.",
    )
    expect(document.querySelectorAll("[data-widget-status=ready]")).toHaveLength(3)
    expect(document.querySelectorAll("[data-widget-status] button[aria-haspopup]").length).toBe(0)
    expect(membersOnly()).toBe(null)
  })

  it("draws no members-only widget, and says under the cards that its figures are for members", async () => {
    await mountAdmin(widgetsWith([NOTE_WIDGET_IDS.added]))

    expect(document.querySelectorAll("[data-widget-status=ready]")).toHaveLength(2)
    expect(text("[data-e2e=admin-group-overview]")).not.toContain("Notes added")
    expect(membersOnly()?.textContent).toBe(
      "Widgets that show this group's own figures are visible to its members only.",
    )
    // The line closes the section, after the cards, as the eye reads it.
    expect(document.querySelector("[data-e2e=admin-group-overview]")!.lastElementChild).toBe(
      membersOnly(),
    )
  })

  it("keeps only the title and the reason when every widget is members-only", async () => {
    await mountAdmin(widgetsWith(OVERVIEW_WIDGETS.map((widget) => widget.id)))

    expect(document.querySelectorAll("[data-widget-status]")).toHaveLength(0)
    expect(document.querySelector("[data-e2e=admin-group-overview-range]")).toBe(null)
    expect(text("[data-e2e=admin-group-overview]")).not.toContain("their own layouts")
    expect(membersOnly()?.textContent).toBe(
      "Every widget on this group's Overview page shows the group's own figures, so only its members can see them.",
    )
  })

  it("shows a member overview's empty card under the title when there is no widget at all, as with the notes off", async () => {
    await mountAdmin([])

    expect(text("[data-e2e=admin-group-overview] h2")).toBe("Overview widgets")
    const card = document.querySelector(
      "[data-e2e=admin-group-overview] [data-e2e=overview-no-widgets]",
    )
    expect(card?.querySelector("h3")?.textContent).toBe("Nothing to show yet")
    expect(card?.textContent).toContain("Widgets for \u2068Acme Studio\u2069 will appear here.")
    expect(document.querySelector("[data-e2e=admin-group-overview-range]")).toBe(null)
    expect(membersOnly()).toBe(null)
  })
})

describe("the group overview in another language", () => {
  /** A widget's words, which its aggregate owns: keys the pseudo-language wraps. */
  const VIEW: WidgetView = {
    loadingKey: "NoteWidgets.totalLoading",
    errorKey: "NoteWidgets.totalError",
    draw: () => ({ status: "ready", content: "⟦31⟧" }),
  }

  it("shows no English outside the catalogs: an en-XA render of the page, its widgets' states and titles, and Customise is all pseudo-language or data", async () => {
    // The real widgets, so each title comes from its aggregate's definition, as in the apps.
    const widget = (id: string, load: OverviewWidgetLoad): OverviewWidget => ({
      ...OVERVIEW_WIDGETS.find((candidate) => candidate.id === id)!,
      load,
    })
    const page = (props: Partial<OverviewScreenProps>) => (
      <I18nContext.Provider value={PSEUDO}>
        <FormatContext.Provider
          value={createFormatters({ locale: "en-GB", timeZone: "UTC", hourCycle: "h23" })}
        >
          <OverviewScreen
            group={{ id: "g-1", name: "Acme Studio" }}
            loading={false}
            range={LAST_30}
            timeZone="UTC"
            now={NOW}
            onRangeChange={() => {}}
            widgets={[
              widget(total, { status: "loading" }),
              widget(added, { status: "error" }),
              widget(series, { status: "ready", data: {}, savedAt: NOW.getTime() }),
            ]}
            views={{ [total]: VIEW, [added]: VIEW, [series]: VIEW }}
            onRetry={() => {}}
            onHide={() => {}}
            layout={OVERVIEW_WIDGETS.map(({ id, titleKey }) => ({ id, hidden: false, titleKey }))}
            customising
            onCustomise={() => {}}
            onCloseCustomise={() => {}}
            onLayoutChange={() => {}}
            onResetLayout={() => {}}
            layoutError="⟦not saved⟧"
            onCopyLink={() => {}}
            emptyGroup={{ canCreate: true }}
            choosePlanHref="/groups/g/billing"
            {...props}
          />
        </FormatContext.Provider>
      </I18nContext.Provider>
    )
    // Data: the group's name and the days the range covers.
    const data = ["Acme Studio", "Sept", "Oct"]

    root = document.createElement("div")
    document.body.append(root)
    await act(() => render(page({}), root!))
    expect(englishLeft(document.body, data)).toEqual([])
    let text = document.body.textContent ?? ""
    for (
      const key of [
        "OverviewScreen.title",
        "OverviewScreen.emptyGroupText",
        "OverviewScreen.choosePlanText",
        "OverviewScreen.choosePlan",
        "OverviewScreen.customiseText",
        "OverviewScreen.last30Days",
      ]
    ) {
      expect(text).toContain(PSEUDO.t(key))
    }
    // A widget drawn from the device's saved copy says when that copy was taken.
    expect(text).toContain(PSEUDO.t("OverviewScreen.asOf", { time: "10:00" }))
    // Each widget's name, on its card and in the Customise list.
    const customise = document.querySelector("[data-e2e=overview-customiser]")?.textContent ?? ""
    for (const { id, titleKey } of OVERVIEW_WIDGETS) {
      expect(document.querySelector(card(id))?.textContent).toContain(PSEUDO.t(titleKey))
      expect(customise).toContain(PSEUDO.t(titleKey))
    }
    // The dialog's ✕ is named from the catalog, not left as the component's English default.
    expect(
      document.querySelectorAll(
        `[data-e2e=overview-customiser] button[aria-label="${PSEUDO.t("LayoutCustomiser.close")}"]`,
      ).length,
    ).toBe(1)

    await act(() => render(page({ widgets: [], customising: false, emptyGroup: null }), root!))
    expect(englishLeft(document.body, data)).toEqual([])
    expect(document.body.textContent).toContain(PSEUDO.t("OverviewScreen.allHidden"))

    await act(() => render(page({ group: null, customising: false }), root!))
    expect(englishLeft(document.body, data)).toEqual([])
    expect(document.body.textContent).toContain(PSEUDO.t("OverviewScreen.missing"))

    const tooLong = { preset: "custom" as const, range: { from: "2024-01-01", to: "2026-10-21" } }
    await act(() => render(page({ range: tooLong, customising: false }), root!))
    expect(englishLeft(document.body, data)).toEqual([])
    text = document.body.textContent ?? ""
    expect(text).toContain(PSEUDO.t("OverviewScreen.rangeTooLong"))
    expect(text).toContain(PSEUDO.t("OverviewScreen.customRange"))
  })
})

describe("the overview's range in the person's language", () => {
  it("names the months in the chosen language, not in the region format's, in the line and the chart", async () => {
    const russian = createTranslator({
      language: "ru",
      catalogs: [{ source: app, translation: appRu }],
    })
    root = document.createElement("div")
    document.body.append(root)
    const seen: Seen = { hidden: [], retried: [], layouts: [], resets: 0, copies: 0 }
    await act(() =>
      render(
        <I18nContext.Provider value={russian}>
          <Harness loads={READY} seen={seen} />
        </I18nContext.Provider>,
        root!,
      )
    )
    // The harness's region format is en-GB, which would say "22 Sept – 21 Oct".
    const period = text("[data-e2e=overview-period]")
    expect(period).toMatch(
      /^\u2068?22 сент\. – 21 окт\.\u2069?, в сравнении с предыдущими 30 днями$/,
    )
    const axis = text(card(series))
    expect(axis).toContain("окт.")
    expect(axis).not.toMatch(/Sept|Oct\b/)
  })
})
