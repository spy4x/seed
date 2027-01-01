/**
 * The audit log's filters, driven in a browser DOM (happy-dom): the filter bar's search, menus and
 * date range, the IP address field under it, and what Clear takes away.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { FakeTime } from "@std/testing/time"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import {
  accountAuditEvent,
  activityAuditEvent,
  ADMIN_AUDIT_NO_FILTER,
  ADMIN_FILE_OPENED_KIND,
  type AdminAuditFilter,
  AuthAuditEventType,
} from "@domain/identity"
import { AdminAuditScreen, type AdminAuditScreenProps } from "./audit-screen.tsx"
import { ADMIN_SEARCH_DELAY } from "./frame.tsx"

const window = new Window({ url: "http://admin.localhost/audit" })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  getComputedStyle: globalThis.getComputedStyle,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    FormData: window.FormData,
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

async function mount(node: VNode): Promise<HTMLElement> {
  if (!root) {
    root = document.createElement("div")
    document.body.append(root)
  }
  await act(() => render(node, root!))
  return root
}

function find<T extends Element = HTMLElement>(selector: string): T {
  const element = document.querySelector(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element as unknown as T
}

function has(selector: string): boolean {
  return document.querySelector(selector) !== null
}

async function press(element: Element): Promise<void> {
  await act(() => {
    element.dispatchEvent(
      new window.MouseEvent("click", { bubbles: true, cancelable: true }) as unknown as Event,
    )
  })
}

const click = (selector: string) => press(find(selector))

async function type(selector: string, value: string): Promise<void> {
  const field = find<HTMLInputElement>(selector)
  field.value = value
  await act(() => {
    field.dispatchEvent(new window.Event("input", { bubbles: true }) as unknown as Event)
  })
}

/** Presses Enter in the field and returns whether the browser's own handling was stopped. */
async function enter(selector: string): Promise<boolean> {
  const event = new window.KeyboardEvent("keydown", {
    key: "Enter",
    bubbles: true,
    cancelable: true,
  })
  await act(() => {
    find(selector).dispatchEvent(event as unknown as Event)
  })
  return event.defaultPrevented
}

const items = () => [...document.querySelectorAll<HTMLElement>("[role=menuitemradio]")]
const itemTexts = () => items().map((item) => item.textContent?.trim() ?? "")

async function choose(id: string, label: string): Promise<void> {
  await click(`[data-e2e=filter-${id}]`)
  const item = items().find((candidate) => candidate.textContent?.includes(label))
  if (!item) throw new Error(`the ${id} menu has no ${label}`)
  await press(item)
}

const chips = () =>
  [...document.querySelectorAll("[data-filter-chips] li")].map((chip) => chip.textContent)

const IP = "[data-e2e=admin-audit-ip]"
const PERSON = "[data-e2e=filter-search]"
const grace = { id: 7, name: "Grace Hopper", email: "grace@example.com" }
const signedUp = accountAuditEvent(AuthAuditEventType.SIGNED_UP)

const filtered = (part: Partial<AdminAuditFilter>): AdminAuditFilter => ({
  ...ADMIN_AUDIT_NO_FILTER,
  ...part,
})

function screen(
  calls: unknown[][],
  overrides: Partial<AdminAuditScreenProps> = {},
): VNode {
  return (
    <AdminAuditScreen
      filter={ADMIN_AUDIT_NO_FILTER}
      operators={[grace]}
      view="table"
      entries={[]}
      hasMore={false}
      pending={false}
      loadingMore={false}
      error={null}
      exportHref="/api/admin/audit/export.csv"
      onFilter={(filter, replace) => void calls.push(replace ? [filter, replace] : [filter])}
      onView={() => {}}
      onMore={() => {}}
      {...overrides}
    />
  )
}

describe("the audit log's filter bar", () => {
  it("narrows the event menu to what is typed in it and filters by the chosen kind", async () => {
    const calls: unknown[][] = []
    await mount(screen(calls))
    await click("[data-e2e=filter-event]")
    expect(itemTexts()).toContain("Account: Kept all sign-in methods after password reset")
    await type("[data-e2e=filter-menu-search]", "signed up")
    expect(itemTexts()).toContain("Account: Signed up")
    expect(itemTexts()).not.toContain("Account: Signed in")

    await press(items().find((item) => item.textContent?.trim() === "Account: Signed up")!)

    expect(calls).toEqual([[filtered({ event: signedUp })]])
  })

  it("filters by the operator chosen in its menu", async () => {
    const calls: unknown[][] = []
    await mount(screen(calls))
    await choose("operator", "Grace Hopper")

    expect(calls).toEqual([[filtered({ operator: 7 })]])
  })

  it("shows the address once when it stands in for the operator's name", async () => {
    const cases = [
      [{ ...grace, name: grace.email }, grace.email],
      [grace, "Grace Hopper (grace@example.com)"],
      [{ ...grace, email: null }, grace.name],
    ] as const
    for (const [operator, label] of cases) {
      await mount(screen([], { operators: [operator], filter: filtered({ operator: 7 }) }))
      expect(chips()[0]?.replace(/[\u2066-\u2069]/g, "")).toBe(`Done by operator: ${label}`)
    }
  })

  it("filters by a date range typed into the date menu", async () => {
    const calls: unknown[][] = []
    await mount(screen(calls))
    await click("[data-e2e=filter-dates]")
    await type("[data-e2e=date-range-from]", "2026-10-01")
    await type("[data-e2e=date-range-to]", "2026-10-15")
    await click("[data-e2e=date-range-apply]")

    expect(calls).toEqual([[filtered({ from: "2026-10-01", to: "2026-10-15" })]])
  })

  it("offers the last 7, 30 and 90 UTC days as presets", async () => {
    const calls: unknown[][] = []
    using _time = new FakeTime(new Date("2026-10-15T23:30:00Z"))
    await mount(screen(calls))
    await click("[data-e2e=filter-dates]")
    expect(
      [...document.querySelectorAll("[data-e2e^=date-range-preset-]")].map((b) => b.textContent),
    ).toEqual(["Last 7 days", "Last 30 days", "Last 90 days", "Custom…"])
    expect(has('[data-e2e^=date-range-preset-][aria-pressed="true"]')).toBe(false)
    await click("[data-e2e=date-range-preset-last-7-days]")

    expect(calls).toEqual([[filtered({ from: "2026-10-09", to: "2026-10-15" })]])
  })

  it("marks the matching UTC preset when the date menu reopens", async () => {
    using _time = new FakeTime(new Date("2026-10-15T23:30:00Z"))
    const cases = [
      ["2026-10-09", "last-7-days"],
      ["2026-09-16", "last-30-days"],
      ["2026-07-18", "last-90-days"],
      ["2026-10-15", "custom"],
      [null, "custom"],
    ] as const
    for (const [from, preset] of cases) {
      await mount(screen([], { filter: filtered({ from, to: "2026-10-15" }) }))
      await click("[data-e2e=filter-dates]")
      const button = find(`[data-e2e=date-range-preset-${preset}]`)
      expect(button.getAttribute("aria-pressed")).toBe("true")
      await click("[data-e2e=filter-dates]")
    }
  })

  it("takes both dates away when their chip is removed, keeping the rest", async () => {
    const calls: unknown[][] = []
    const filter = filtered({ person: "ada", from: "2026-10-01", to: "2026-10-15" })
    await mount(screen(calls, { filter }))
    await click("[data-filter-chip-remove]")

    expect(calls).toEqual([[filtered({ person: "ada" })]])
  })

  it("takes only the event or the operator away when its chip is removed", async () => {
    const calls: unknown[][] = []
    const filter = filtered({ event: signedUp, operator: 7, person: "ada" })
    await mount(screen(calls, { filter }))
    const removals = [...document.querySelectorAll("[data-filter-chip-remove]")]
    expect(removals).toHaveLength(2)
    for (const remove of removals) await press(remove)

    expect(calls).toEqual([
      [filtered({ operator: 7, person: "ada" })],
      [filtered({ event: signedUp, person: "ada" })],
    ])
  })

  it("shows a range with one open end as a chip that can be removed", async () => {
    const calls: unknown[][] = []
    await mount(screen(calls, { filter: filtered({ from: "2026-10-01" }) }))
    expect(chips()).toEqual(["Dates: \u20682026-10-01 → …\u2069"])
    await click("[data-filter-chip-remove]")

    await mount(screen(calls, { filter: filtered({ to: "2026-10-15" }) }))
    expect(chips()).toEqual(["Dates: \u2068… → 2026-10-15\u2069"])

    // The picker's field for the missing end starts empty, and filling it completes the range.
    await click("[data-e2e=filter-dates]")
    expect(document.querySelector<HTMLInputElement>("[data-e2e=date-range-from]")!.value).toBe("")
    await type("[data-e2e=date-range-from]", "2026-10-02")
    await click("[data-e2e=date-range-apply]")

    expect(calls).toEqual([
      [ADMIN_AUDIT_NO_FILTER],
      [filtered({ from: "2026-10-02", to: "2026-10-15" })],
    ])
  })

  it("sends the person once typing pauses, trimmed, replacing the history entry", async () => {
    const calls: unknown[][] = []
    using time = new FakeTime()
    await mount(screen(calls, { filter: filtered({ operator: 7 }) }))
    await type(PERSON, "  ada ")
    await act(() => time.tick(ADMIN_SEARCH_DELAY - 1))
    expect(calls).toEqual([])
    await act(() => time.tick(1))

    expect(calls).toEqual([[filtered({ operator: 7, person: "ada" }), true]])
  })

  it("clears every filter but the person from the bar", async () => {
    const calls: unknown[][] = []
    const filter = filtered({
      event: signedUp,
      person: "ada",
      operator: 7,
      from: "2026-10-01",
      to: "2026-10-15",
      ip: "10.",
    })
    await mount(screen(calls, { filter }))
    await click("[data-e2e=filter-clear]")

    expect(calls).toEqual([[filtered({ person: "ada" })]])
  })

  it("offers Clear in the empty state only while something besides the person filters", async () => {
    const CLEAR = "[data-e2e=admin-audit-clear]"
    for (const part of [{}, { person: "ada" }]) {
      await mount(screen([], { filter: filtered(part) }))
      expect(has(CLEAR)).toBe(false)
    }
    const calls: unknown[][] = []
    for (
      const part of [
        { event: signedUp },
        { operator: 7 },
        { from: "2026-10-01" },
        { to: "2026-10-01" },
        { ip: "10." },
      ]
    ) {
      await mount(screen(calls, { filter: filtered({ ...part, person: "ada" }) }))
      find(CLEAR).focus()
      await click(CLEAR)
      expect(document.activeElement === find(PERSON)).toBe(true)
    }
    expect(calls).toEqual(Array(5).fill([filtered({ person: "ada" })]))
  })

  it("shows a chip for an operator and an event the menus do not list", async () => {
    const event = activityAuditEvent("billing.paid")
    await mount(screen([], { operators: [], filter: filtered({ event, operator: 99 }) }))

    expect(chips()).toEqual(["Event: billing.paid", "Done by operator: 99"])
  })

  it("marks the results busy while they load, leaving every field usable", async () => {
    await mount(screen([], { pending: true }))

    expect(has("[aria-busy=true] [data-e2e=admin-audit-empty]")).toBe(true)
    expect(find(IP).matches(":disabled")).toBe(false)
    expect(find(PERSON).matches(":disabled")).toBe(false)
  })

  it("keeps the IP field and its focus when the address changes", async () => {
    await mount(screen([]))
    const field = find(IP)
    field.focus()
    await mount(screen([], { filter: filtered({ ip: "10.", operator: 7 }) }))

    // Compared as booleans: a failing diff of two happy-dom nodes never finishes.
    expect(find(IP) === field).toBe(true)
    expect(document.activeElement === field).toBe(true)
  })
})

describe("the audit log's IP address field", () => {
  it("keeps partial addresses left to right", async () => {
    await mount(screen([], { filter: filtered({ ip: "10." }) }))
    expect(find(IP).getAttribute("dir")).toBe("ltr")
  })

  it("requests a text keyboard for IPv6 prefixes", async () => {
    const calls: unknown[][] = []
    await mount(screen(calls))
    expect(find(IP).getAttribute("inputmode")).toBe("text")
    await type(IP, "2001:db8:")
    await enter(IP)
    expect(calls).toEqual([[filtered({ ip: "2001:db8:" }), true]])
  })

  it("sends the address once typing pauses, trimmed, replacing the history entry", async () => {
    const calls: unknown[][] = []
    using time = new FakeTime()
    await mount(screen(calls))
    await type(IP, " 192.0.2. ")
    await act(() => time.tick(ADMIN_SEARCH_DELAY - 1))
    expect(calls).toEqual([])
    await act(() => time.tick(1))

    expect(calls).toEqual([[filtered({ ip: "192.0.2." }), true]])
  })

  it("sends at once on Enter, and does not send again when the pause ends", async () => {
    const calls: unknown[][] = []
    using time = new FakeTime()
    await mount(screen(calls))
    await type(IP, "10. ")
    expect(await enter(IP)).toBe(true)
    expect(calls).toEqual([[filtered({ ip: "10." }), true]])
    await act(() => time.tick(ADMIN_SEARCH_DELAY))

    expect(calls).toHaveLength(1)
  })

  it("sends at once when the field is emptied", async () => {
    const calls: unknown[][] = []
    await mount(screen(calls, { filter: filtered({ ip: "10." }) }))
    await type(IP, "")

    expect(calls).toEqual([[ADMIN_AUDIT_NO_FILTER, true]])
  })

  it("never sends text that is not part of an address, and leaves Enter to the browser", async () => {
    const calls: unknown[][] = []
    using time = new FakeTime()
    await mount(screen(calls))
    await type(IP, "10.x")
    await act(() => time.tick(ADMIN_SEARCH_DELAY))
    expect(find(IP).getAttribute("aria-invalid")).toBe("true")
    expect(await enter(IP)).toBe(false)
    expect(calls).toEqual([])

    await type(IP, "10.")
    expect(find(IP).getAttribute("aria-invalid")).not.toBe("true")
  })

  it("sends nothing when the text is back to the applied address", async () => {
    const calls: unknown[][] = []
    using time = new FakeTime()
    await mount(screen(calls, { filter: filtered({ ip: "10." }) }))
    await type(IP, "10.1")
    await type(IP, "10.")
    await act(() => time.tick(ADMIN_SEARCH_DELAY))
    await enter(IP)

    expect(calls).toEqual([])
  })

  it("applies over the newest filter, not the one at the time of typing", async () => {
    const before: unknown[][] = []
    const after: unknown[][] = []
    using time = new FakeTime()
    await mount(screen(before))
    await type(IP, "10.")
    await mount(screen(after, { filter: filtered({ operator: 7 }) }))
    await act(() => time.tick(ADMIN_SEARCH_DELAY))

    expect(before).toEqual([])
    expect(after).toEqual([[filtered({ operator: 7, ip: "10." }), true]])
  })

  it("drops the waiting address and its text on Clear", async () => {
    const calls: unknown[][] = []
    using time = new FakeTime()
    await mount(screen(calls, { filter: filtered({ operator: 7 }) }))
    await type(IP, "10.")
    await click("[data-e2e=filter-clear]")
    await act(() => time.tick(ADMIN_SEARCH_DELAY))

    expect(calls).toEqual([[ADMIN_AUDIT_NO_FILTER]])
    expect(find<HTMLInputElement>(IP).value).toBe("")
  })

  it("sends nothing after the screen is gone", async () => {
    const calls: unknown[][] = []
    using time = new FakeTime()
    const mounted = await mount(screen(calls))
    await type(IP, "10.")
    await act(() => render(null, mounted))
    await act(() => time.tick(ADMIN_SEARCH_DELAY))

    expect(calls).toEqual([])
  })

  it("shows the address's IP when history changes it, but not over newer typing", async () => {
    using time = new FakeTime()
    await mount(screen([]))
    await type(IP, "10.")
    await act(() => time.tick(ADMIN_SEARCH_DELAY))
    await type(IP, "10.1")
    await mount(screen([], { filter: filtered({ ip: "10." }) }))
    expect(find<HTMLInputElement>(IP).value).toBe("10.1")

    await mount(screen([], { filter: filtered({ ip: "192." }) }))
    expect(find<HTMLInputElement>(IP).value).toBe("192.")
  })
})

describe("the audit event filter with the notes switched", () => {
  const notesLabel = /\b(notes?|files?)\b/i

  it("offers the note, tag and file events with the notes on or left out", async () => {
    for (const notes of [true, undefined]) {
      await mount(screen([], { notes }))
      await click("[data-e2e=filter-event]")
      expect(itemTexts()).toContain("Group: Note added")
      expect(itemTexts()).toContain("Group: Tag deleted")
      expect(itemTexts()).toContain("Operator: File opened by an operator")
      expect(itemTexts()).toContain("Operator: File downloaded by an operator")
      await act(() => render(null, root!))
    }
  })

  it("offers the tag events but no note or file event with the notes off", async () => {
    await mount(screen([], { notes: false }))
    await click("[data-e2e=filter-event]")

    expect(itemTexts().filter((label) => notesLabel.test(label))).toEqual([])
    expect(itemTexts().filter((label) => /: Tag /.test(label))).toHaveLength(3)
    expect(itemTexts()).toContain("Group: Group renamed")
    expect(itemTexts()).toContain("Operator: Job run again by an operator")
  })

  it("still shows the note or file event the address filters by with the notes off", async () => {
    for (
      const [kind, chip] of [
        ["note.created", "Event: Note added"],
        [ADMIN_FILE_OPENED_KIND, "Event: File opened by an operator"],
      ]
    ) {
      const filter = filtered({ event: activityAuditEvent(kind) })
      await mount(screen([], { notes: false, filter }))
      expect(chips()).toEqual([chip])
    }
  })
})
