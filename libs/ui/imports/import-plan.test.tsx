/**
 * What the import pages say when the group's plan has no room (`docs/imports.md`, "Plan limits"),
 * in a browser DOM (happy-dom): the notice in the picker's place, the notice after a refused save,
 * who is offered the Billing tab, and where focus goes when either comes and goes.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { FakeTime } from "@std/testing/time"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import { FormatContext } from "@spy4x/preact-ui/format"
import { createFormatters } from "@spy4x/time/format"
import type { PlanRefusal } from "@domain/billing"
import { type ImportRefusal, ImportStatus } from "@domain/imports"
import { SellingContext } from "../billing/selling.ts"
import { ImportNewScreen, type ImportNewScreenProps } from "./import-screen.tsx"
import { BANK, NOTES, screen, summary } from "./import-fixtures.tsx"

const window = new Window({ url: "http://app.localhost/" })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  getComputedStyle: globalThis.getComputedStyle,
  location: globalThis.location,
  DataTransfer: globalThis.DataTransfer,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    FormData: window.FormData,
    getComputedStyle: window.getComputedStyle.bind(window),
    location: window.location,
    DataTransfer: window.DataTransfer,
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

const format = createFormatters({ locale: "en-GB", timeZone: "UTC", hourCycle: null })

async function draw(node: VNode, selling = true): Promise<void> {
  if (!root) {
    root = document.createElement("div")
    document.body.append(root)
  }
  await act(() =>
    render(
      <FormatContext.Provider value={format}>
        <SellingContext.Provider value={selling}>{node}</SellingContext.Provider>
      </FormatContext.Provider>,
      root!,
    )
  )
}

const find = (name: string) => document.querySelector<HTMLElement>(`[data-e2e="${name}"]`)
const has = (name: string) => find(name) !== null
const text = (name: string) => find(name)?.textContent ?? null
/** Which `data-e2e` element holds focus, or `null`. */
const focused = () => document.activeElement?.closest("[data-e2e]")?.getAttribute("data-e2e")
const billing = () => find("plan-refusal")?.querySelector("a") ?? null

const NONE: PlanRefusal = {
  code: "PLAN_LIMIT_REACHED",
  entitlement: "maxNotes",
  limit: 0,
  canUpgrade: true,
}
const FULL: PlanRefusal = { ...NONE, limit: 10 }

const picker = (overrides: Partial<ImportNewScreenProps> = {}) => (
  <ImportNewScreen
    kind={BANK}
    groupId="g1"
    groupName="Family"
    recent={[]}
    plan={{ refusal: NONE, refused: false }}
    {...overrides}
  />
)

describe("the picker of a group whose plan has no room", () => {
  it("gives way to the notice, the recent imports staying under it", async () => {
    const refused = summary({ kind: `bank`, refusal: REFUSAL })
    await draw(picker({ recent: [refused, summary({ kind: `bank` })] }))
    expect(has("import-options")).toBe(false)
    expect(document.querySelector("#import-file") === null).toBe(true)
    expect(billing()?.getAttribute("href")).toBe(
      "/groups/g1/billing?picker=accountId%3D%26kind%3Dbank",
    )
    const words = [...document.querySelectorAll(`[data-e2e="import-recent-item"]`)]
      .map((item) => item.textContent)
    expect(words[0]).toContain("Not imported yet")
    expect(words[1]).not.toContain("Not imported yet")
  })

  it("is announced from a region that was there before, and leaves focus alone", async () => {
    await draw(picker({ plan: null }))
    const region = find("import-plan")!
    expect(region.getAttribute("role")).toBe("status")
    expect(region.textContent).toBe("")
    await draw(picker())
    expect(find("import-plan") === region).toBe(true)
    expect(region.contains(find("plan-refusal"))).toBe(true)
    expect(document.activeElement === document.body).toBe(true)
  })

  it("takes the focus of the form it replaces, and gives it back to the first field", async () => {
    await draw(picker({ plan: null }))
    document.querySelector<HTMLElement>("#bank-account")!.focus()
    await draw(picker())
    expect(focused()).toBe("plan-refusal")
    await draw(picker({ plan: null }))
    expect(document.activeElement?.id).toBe("bank-account")
  })

  it("takes focus when it answers an upload", async () => {
    await draw(picker({ plan: null }))
    await draw(picker({ plan: { refusal: NONE, refused: true } }))
    expect(focused()).toBe("plan-refusal")
    expect(find("plan-refusal")!.querySelector("[role=status]") !== null).toBe(true)
  })

  it("keeps focus where it is when the plan is read again", async () => {
    const recent = [summary({ kind: `bank` })]
    await draw(picker({ recent, plan: { refusal: NONE, refused: true } }))
    const link = document.querySelector<HTMLElement>(`[data-e2e="import-recent-item"]`)!
    link.focus()
    await draw(picker({ recent, plan: { refusal: { ...NONE }, refused: false } }))
    expect(document.activeElement === link).toBe(true)
  })

  it("tells a member who does not own the group to ask the owner, with no way to Billing", async () => {
    await draw(picker({ plan: { refusal: { ...NONE, canUpgrade: false }, refused: false } }))
    expect(has("plan-refusal-ask-owner")).toBe(true)
    expect(billing() === null).toBe(true)
  })

  it("says only the viewer's line to a viewer and only the offline line offline", async () => {
    await draw(picker({ forbidden: true }))
    expect(has("import-viewer")).toBe(true)
    expect(has("plan-refusal")).toBe(false)
    await draw(picker({ offline: true }))
    expect(has("import-offline")).toBe(true)
    expect(has("plan-refusal")).toBe(false)
  })

  it("says only its title where the app may not sell", async () => {
    for (const refusal of [NONE, FULL]) {
      await draw(picker({ plan: { refusal, refused: false } }), false)
      const said = text("plan-refusal")!
      expect(said).toContain("Family")
      expect(said).not.toContain(". ")
      expect(said.endsWith(".")).toBe(false)
      expect(billing() === null).toBe(true)
    }
  })
})

const REFUSAL: ImportRefusal = {
  code: "PLAN_LIMIT_REACHED",
  entitlement: "maxNotes",
  limit: 10,
  tooMany: true,
  cleared: false,
}
const waiting = (overrides: Partial<ImportRefusal> = {}) =>
  summary({
    refusal: { ...REFUSAL, ...overrides },
    keptUntil: new Date(`2026-12-30T14:05:00Z`),
    commitRequestedAt: new Date(`2026-12-29T14:05:00Z`),
  })
const committing = summary({ status: ImportStatus.COMMITTING })

function expectRefusalBeforePreview() {
  const form = find("import-submit")!.closest("form")!
  const notices = form.querySelectorAll('[data-e2e="plan-refusal"]')
  expect(notices.length).toBe(1)
  for (const target of ["select", "tbody tr"]) {
    expect(notices[0].compareDocumentPosition(form.querySelector(target)!) & 4).toBe(4)
  }
}

describe("an import whose save the plan refused", () => {
  it("explains a reopened refusal before the mapper and preview and allows another save", async () => {
    let commits = 0
    const onCommit = () => commits++
    const mapping = { title: 0, content: 1 }
    await draw(screen({ summary: waiting(), mapping, mayUpgrade: true, onCommit }))
    expect(text("plan-refusal-kept")).toContain("30 Dec 2026, 14:05")
    expect(billing()?.getAttribute("href")).toBe(`/groups/${summary().groupId}/billing`)
    const submit = find("import-submit")!
    expectRefusalBeforePreview()
    const press = new window.SubmitEvent("submit", { bubbles: true, cancelable: true })
    await act(() => void submit.closest("form")!.dispatchEvent(press as unknown as Event))
    expect(commits).toBe(1)
  })

  it("says too many for the room left, apart from a limit used up", async () => {
    await draw(screen({ summary: waiting() }))
    const many = text("plan-refusal")
    await draw(screen({ summary: waiting({ tooMany: false }) }))
    expect(text("plan-refusal")).not.toBe(many)
    expect(many).toContain("Nothing was imported")
  })

  it("focuses a region named by the full refusal after the mapper settles", async () => {
    using time = new FakeTime()
    await draw(screen({ summary: committing }))
    await draw(screen({ summary: waiting() }))
    expectRefusalBeforePreview()
    expect(focused()).not.toBe("plan-refusal")
    time.tick(1000)
    expect(focused()).toBe("plan-refusal")
    const notice = find("plan-refusal")!
    expect(notice.getAttribute("role")).toBe("region")
    const label = document.getElementById(notice.getAttribute("aria-labelledby")!)
    expect(label?.textContent).toBe(notice.textContent)
    expect(notice.querySelectorAll("[role=status], [role=alert], [aria-live]").length).toBe(0)
    expect(text("import-status")).toBe("")
  })

  it("leaves focus on a control reached before the announcement", async () => {
    using time = new FakeTime()
    await draw(screen({ summary: committing }))
    await draw(screen({ summary: { ...waiting(), keptUntil: null } }))
    find("import-submit")!.focus()
    time.tick(1000)
    expect(focused()).toBe("import-submit")
  })

  it("keeps focus where it is when the page is read again", async () => {
    using time = new FakeTime()
    await draw(screen({ summary: committing }))
    await draw(screen({ summary: waiting() }))
    time.tick(1000)
    find("import-submit")!.focus()
    await draw(screen({ summary: waiting() }))
    time.tick(1000)
    expect(focused()).toBe("import-submit")
  })

  it("leaves focus alone when the page opens on it", async () => {
    await draw(screen({ summary: waiting() }))
    expect(find("plan-refusal")!.querySelector("[role=status]") !== null).toBe(true)
    expect(document.activeElement === document.body).toBe(true)
    expect(text("import-status")).not.toBe("")
  })

  it("moves focus to its heading on any other step", async () => {
    await draw(screen({ summary: committing }))
    await draw(screen({ summary: summary({ status: ImportStatus.COMMITTED, savedCount: 3 }) }))
    expect(focused()).toBe("import-heading")
  })

  it("loses the notice once the plan has room, focus in it moving to Import", async () => {
    await draw(screen({ summary: waiting(), mayUpgrade: true }))
    billing()!.focus()
    await draw(screen({ summary: waiting({ cleared: true }), mayUpgrade: true }))
    expect(has("plan-refusal")).toBe(false)
    expect(focused()).toBe("import-submit")
  })

  it("keeps the notice offline without its button", async () => {
    await draw(screen({ summary: waiting(), mayUpgrade: true, offline: true }))
    expect(has("plan-refusal")).toBe(true)
    expect(billing() === null).toBe(true)
  })

  it("asks a member who does not own the group to ask the owner", async () => {
    await draw(screen({ summary: waiting() }))
    expect(has("plan-refusal-ask-owner")).toBe(true)
    expect(has("plan-refusal-kept")).toBe(true)
  })

  it("says its title and the kept line only where the app may not sell", async () => {
    await draw(screen({ summary: waiting(), mayUpgrade: true }), false)
    const kept = text("plan-refusal-kept")!
    expect(text("plan-refusal")!.replace(kept, "")).not.toContain("Nothing was imported")
    expect(billing() === null).toBe(true)
  })

  it("shows nothing for an import no plan refused", async () => {
    await draw(screen({ kind: NOTES }))
    expect(has("import-plan")).toBe(false)
  })
})
