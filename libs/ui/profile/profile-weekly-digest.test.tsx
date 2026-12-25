/**
 * The profile's weekly digest setting, driven in a browser DOM (happy-dom): what an off and an on
 * setting show, what the app receives on Save and where focus goes when a save fails.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import type { WeeklyDigestSetting, WeeklyDigestState } from "@domain/notifications"
import { FormatContext } from "@spy4x/preact-ui/format"
import { createFormatters } from "@spy4x/time/format"
import { WeeklyDigestSection } from "./profile-weekly-digest.tsx"

const window = new Window({ url: "http://app.localhost/" })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  getComputedStyle: globalThis.getComputedStyle,
  CSS: globalThis.CSS,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    FormData: window.FormData,
    getComputedStyle: window.getComputedStyle.bind(window),
    CSS: window.CSS,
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

async function mount(node: VNode): Promise<void> {
  if (!root) {
    root = document.createElement("div")
    document.body.append(root)
  }
  await act(() => render(node, root!))
}

function find<T extends Element = HTMLElement>(selector: string): T {
  const element = document.querySelector(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element as unknown as T
}

async function click(selector: string): Promise<void> {
  await act(() => {
    find(selector).dispatchEvent(
      new window.MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        button: 0,
      }) as unknown as Event,
    )
  })
}

async function choose(selector: string, value: string): Promise<void> {
  await act(() => {
    const select = find<HTMLSelectElement>(selector)
    select.value = value
    select.dispatchEvent(new window.Event("change", { bubbles: true }) as unknown as Event)
  })
}

async function submit(): Promise<void> {
  await act(() => {
    find("[data-e2e=digest-section] form").dispatchEvent(
      new window.Event("submit", { bubbles: true, cancelable: true }) as unknown as Event,
    )
  })
}

const OFF: WeeklyDigestState = { on: false }
const ON: WeeklyDigestState = {
  on: true,
  weekday: 5,
  hour: 18,
  timeZone: "Europe/Berlin",
  nextAt: "2026-12-18T17:00:00.000Z",
}

function section(props: Partial<Parameters<typeof WeeklyDigestSection>[0]> = {}) {
  const calls: WeeklyDigestSetting[] = []
  const node = (
    <FormatContext.Provider
      value={createFormatters({ locale: "en-GB", timeZone: "Asia/Tokyo", hourCycle: "h23" })}
    >
      <WeeklyDigestSection
        value={OFF}
        error={null}
        pending={false}
        onSave={(setting) => calls.push(setting)}
        {...props}
      />
    </FormatContext.Provider>
  )
  return { node, calls }
}

describe("WeeklyDigestSection", () => {
  it("shows only the switch, off, when no digest is set", async () => {
    await mount(section().node)

    expect(find("[data-e2e=digest-on] [role=switch]").getAttribute("aria-checked")).toBe("false")
    for (const hook of ["weekday", "hour", "time-zone", "next"]) {
      expect(document.querySelector(`[data-e2e=digest-${hook}]`)).toBeNull()
    }
  })

  it("turns the digest on at Monday, 09:00 in the person's own zone and sends it on Save", async () => {
    const { node, calls } = section()
    await mount(node)

    await click("[data-e2e=digest-on] [role=switch]")
    expect(find<HTMLSelectElement>("[data-e2e=digest-weekday]").value).toBe("1")
    expect(find<HTMLSelectElement>("[data-e2e=digest-hour]").value).toBe("9")
    await submit()

    expect(calls).toEqual([{ on: true, weekday: 1, hour: 9, timeZone: "Asia/Tokyo" }])
  })

  it("sends the weekday and the hour the person picked, as numbers", async () => {
    const { node, calls } = section()
    await mount(node)

    await click("[data-e2e=digest-on] [role=switch]")
    await choose("[data-e2e=digest-weekday]", "7")
    await choose("[data-e2e=digest-hour]", "21")
    await submit()

    expect(calls).toEqual([{ on: true, weekday: 7, hour: 21, timeZone: "Asia/Tokyo" }])
  })

  it("names the weekdays and the hours in the person's language and clock", async () => {
    await mount(section({ value: ON }).node)

    const days = [...find("[data-e2e=digest-weekday]").querySelectorAll("option")]
    expect(days.map((option) => option.textContent)).toContain("Monday")
    const hours = [...find("[data-e2e=digest-hour]").querySelectorAll("option")]
    expect(hours).toHaveLength(24)
    expect(hours[18].textContent).toBe("18:00")
  })

  it("shows the saved day, hour, zone and the next send when the digest is on", async () => {
    await mount(section({ value: ON }).node)

    expect(find("[data-e2e=digest-on] [role=switch]").getAttribute("aria-checked")).toBe("true")
    expect(find<HTMLSelectElement>("[data-e2e=digest-weekday]").value).toBe("5")
    expect(find<HTMLSelectElement>("[data-e2e=digest-hour]").value).toBe("18")
    expect(find<HTMLInputElement>("[data-e2e=digest-time-zone] input").value).toContain("Berlin")
    expect(find("[data-e2e=digest-next]").textContent).toContain("Next digest")
    expect(find("[data-e2e=digest-next]").textContent).toContain("19 Dec 2026")
  })

  it("hides the controls again when the person switches the digest off, and saves { on: false }", async () => {
    const { node, calls } = section({ value: ON })
    await mount(node)

    await click("[data-e2e=digest-on] [role=switch]")
    expect(document.querySelector("[data-e2e=digest-weekday]")).toBeNull()
    expect(document.querySelector("[data-e2e=digest-hour]")).toBeNull()
    expect(document.querySelector("[data-e2e=digest-time-zone]")).toBeNull()
    await submit()

    expect(calls).toEqual([{ on: false }])
  })

  it("draws no controls while the setting loads or when it could not be read", async () => {
    await mount(section({ value: null }).node)
    expect(document.querySelector("[data-e2e=digest-on]")).toBeNull()

    await mount(section({ value: null, error: { text: "Not today" } }).node)
    expect(document.querySelector("[data-e2e=digest-on]")).toBeNull()
    expect(find("[role=alert]").textContent).toContain("Not today")
  })

  it("keeps the person's choices and moves focus to the error when a save fails", async () => {
    const { node } = section({ value: ON })
    await mount(node)
    await choose("[data-e2e=digest-hour]", "7")

    await mount(section({ value: ON, error: { text: "Can't save" } }).node)

    expect(find<HTMLSelectElement>("[data-e2e=digest-hour]").value).toBe("7")
    expect(document.activeElement).toBe(find("[role=alert]"))
  })

  it("disables the form while a save is in flight", async () => {
    await mount(section({ value: ON, pending: true }).node)

    expect(find("[data-e2e=digest-section] fieldset").hasAttribute("disabled")).toBe(true)
  })
})
