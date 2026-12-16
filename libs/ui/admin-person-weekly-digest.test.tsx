/**
 * The operator's view of a person's weekly digest, driven in a browser DOM (happy-dom): what an off
 * and an on setting show, and that Turn off asks first, then calls back.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import { FormatContext } from "@spy4x/preact-ui/format"
import { createFormatters } from "@spy4x/time/format"
import type { WeeklyDigestState } from "@domain/notifications"
import { AdminPersonWeeklyDigest } from "./admin-person-weekly-digest.tsx"

const window = new Window({ url: "http://admin.localhost/" })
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

async function mount(node: VNode): Promise<void> {
  root = document.createElement("div")
  document.body.append(root)
  await act(() => render(node, root!))
}

function find<T extends Element = HTMLElement>(selector: string): T {
  const element = document.querySelector(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element as unknown as T
}

async function click(element: Element): Promise<void> {
  await act(() => {
    element.dispatchEvent(
      new window.MouseEvent("click", { bubbles: true, cancelable: true }) as unknown as Event,
    )
  })
}

const ON: WeeklyDigestState = {
  on: true,
  weekday: 3,
  hour: 18,
  timeZone: "America/Argentina/ComodRivadavia",
  nextAt: "2026-12-16T21:00:00.000Z",
}

function panel(
  data: WeeklyDigestState | null,
  extra: Partial<Parameters<typeof AdminPersonWeeklyDigest>[0]> = {},
): VNode {
  return (
    <FormatContext.Provider
      value={createFormatters({ locale: "en-GB", timeZone: "Europe/Berlin", hourCycle: "h23" })}
    >
      <AdminPersonWeeklyDigest
        data={data}
        error={null}
        pending={false}
        actionError={null}
        onTurnOff={() => {}}
        {...extra}
      />
    </FormatContext.Provider>
  )
}

describe("the person's weekly digest on the operator's Notifications tab", () => {
  it("says it is off and offers no button when the person has not turned it on", async () => {
    await mount(panel({ on: false }))
    expect(find("[data-e2e=admin-person-digest]").textContent).toContain("weekly digest is off")
    expect(document.querySelector("[data-e2e=admin-person-digest-off]")).toBeNull()
  })

  it("shows the weekday, the hour, the time zone and the next send when it is on", async () => {
    await mount(panel(ON))
    const text = find("[data-e2e=admin-person-digest]").textContent ?? ""
    for (const part of ["Wednesday", "18:00", "ComodRivadavia", "Next digest"]) {
      expect([part, text.includes(part)]).toEqual([part, true])
    }
  })

  it("shows loading, then the read's error in place of the setting", async () => {
    await mount(panel(null))
    expect(find("[role=status]").getAttribute("aria-label")).toBe("Loading weekly digest")
    await mount(panel(null, { error: "Person not found" }))
    expect(find("[role=alert]").textContent).toContain("Person not found")
  })

  it("asks before it turns off, and calls back only when the operator confirms", async () => {
    const calls: string[] = []
    await mount(panel(ON, { onTurnOff: () => calls.push("off") }))
    await click(find("[data-e2e=admin-person-digest-off]"))
    expect(calls).toEqual([])
    expect(find("dialog").textContent).toContain("Turn off the weekly digest?")
    await click(find("[data-e2e=admin-person-digest-confirm]"))
    expect(calls).toEqual(["off"])
  })

  it("leaves it on and returns focus to the button when the operator cancels", async () => {
    const calls: string[] = []
    await mount(panel(ON, { onTurnOff: () => calls.push("off") }))
    const button = find("[data-e2e=admin-person-digest-off]")
    button.focus()
    await click(button)
    const cancel = [...find("dialog").querySelectorAll("button")]
      .find((candidate) => candidate.textContent?.trim() === "Cancel")!
    await click(cancel)
    expect(calls).toEqual([])
    expect(document.querySelector("dialog")).toBeNull()
    expect(document.activeElement === button).toBe(true)
  })

  it("shows why the API refused inside the dialog and keeps it open", async () => {
    await mount(panel(ON, { actionError: "This weekly digest is already off" }))
    await click(find("[data-e2e=admin-person-digest-off]"))
    expect(find("dialog").textContent).toContain("This weekly digest is already off")
  })
})
