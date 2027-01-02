/**
 * The groups page's invitations, drawn by the real view over the real store with a fake API: what
 * the screen's own tests cannot show is when the store takes an answered row out of its list.
 */

import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, beforeEach, describe, it } from "@std/testing/bdd"
import { stub } from "@std/testing/mock"
import { FakeTime } from "@std/testing/time"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import { GroupRole } from "@domain/groups"
import { configureModules } from "../modules.ts"
import { groupsStore } from "../state/groups.ts"
import { selectionStore } from "../state/selection.ts"
import { createInvitationsStore, type InvitationFetch } from "../state/invitations.ts"
import { MyInvitationsView } from "./InvitationView.tsx"
import { passTime } from "@ui/shell/clock-testing.ts"

const window = new Window({ url: "http://app.localhost/groups" })
const own = { document: globalThis.document }

beforeAll(() => {
  Object.assign(globalThis, { document: window.document })
})

afterAll(async () => {
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

let root: HTMLElement | null = null
/** The clock the answers and effects run on, so a test moves it instead of sleeping. */
let time: FakeTime

beforeEach(() => {
  time = new FakeTime()
})

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  document.body.innerHTML = ""
  root = null
  configureModules({})
  time.restore()
})

const invitation = (id: string, groupName: string) => ({
  id,
  groupId: `g-${id}`,
  groupName,
  inviterName: "Olga Owner",
  role: GroupRole.VIEWER,
  addressed: true,
  forYou: true,
  expiresAt: "2026-02-01T00:00:00.000Z",
})

/**
 * Lets the pending requests answer and the page draw what they changed. Not inside `act`, which
 * holds every render back until it ends: the page draws when Preact itself would, so two store
 * updates a moment apart are two renders here, as they are in a browser. Effects run 100 ms after
 * a render where there is no `requestAnimationFrame`.
 */
const settle = () => passTime(time, 250)

/**
 * Moves the clock until `check` holds, for at most five seconds of it, so a state that takes
 * longer than {@link settle} to draw does not fail the test that asserts it.
 */
async function until(check: () => boolean): Promise<void> {
  const deadline = Date.now() + 5_000
  while (!check() && Date.now() < deadline) {
    await passTime(time, 10)
  }
}

/** Reads the invitations again, moving the clock so the fake API can answer. */
async function read(store: ReturnType<typeof createInvitationsStore>): Promise<void> {
  const done = store.loadMine()
  await passTime(time, 10)
  await done
}

/**
 * The groups page with the view on it, over a store whose API holds `rows`. Each answer arrives a
 * moment after its request, as one from a server does. `answerStatus` applies to either answer.
 */
async function page(rows: ReturnType<typeof invitation>[], answerStatus = 200, readStatus = 200) {
  const { hook, history } = memoryLocation({ path: "/groups", record: true })
  const held = { rows, readStatus, reads: [] as string[] }
  const fetch: InvitationFetch = async (url, init) => {
    await new Promise((resolve) => setTimeout(resolve, 2))
    if ((init?.method ?? "GET") === "GET") {
      held.reads.push(url)
      return Response.json({ invitations: held.rows }, { status: held.readStatus })
    }
    if (answerStatus !== 200) {
      return Response.json({ error: { message: "Refused." } }, { status: answerStatus })
    }
    return Response.json(
      url.endsWith("/accept") ? { groupId: `g-1`, role: GroupRole.VIEWER } : {},
    )
  }
  const store = createInvitationsStore({ fetch, origin: () => "http://app.localhost" })
  root = document.createElement("div")
  document.body.append(root)
  await act(() =>
    render(
      <Router hook={hook}>
        <button type="button" data-e2e="page-action">New group</button>
        <MyInvitationsView store={store} />
      </Router>,
      root!,
    )
  )
  await settle()
  return { store, held, history }
}

/** Focuses the button named `label` and presses it. */
async function press(label: string): Promise<void> {
  const button = document.querySelector<HTMLElement>(`button[aria-label="${label}"]`)
  if (!button) throw new Error(`no button "${label}"`)
  button.focus()
  button.dispatchEvent(
    new window.MouseEvent("click", { bubbles: true, cancelable: true }) as unknown as Event,
  )
  await settle()
}

/** What has focus: its accessible name, else its `data-e2e`, else its tag. */
function focused(): string | undefined {
  const element = document.activeElement
  return element?.getAttribute("aria-label") ?? element?.getAttribute("data-e2e") ??
    element?.tagName
}

describe("MyInvitationsView", () => {
  it("opens the overview only after a successful accept when notes are off", async () => {
    configureModules({ notes: false })
    using _groups = stub(groupsStore, `refreshFromUser`, () => Promise.resolve())
    using _selection = stub(selectionStore, `refresh`, () => Promise.resolve())
    const { history } = await page([invitation(`1`, `Team`)])
    await press(`Accept the invitation to Team`)
    expect(history).toEqual([`/groups`, `/overview`])
  })

  it("stays on groups when accepting the invitation fails", async () => {
    configureModules({ notes: false })
    const { history, store } = await page([invitation(`1`, `Team`)], 403)
    await press(`Accept the invitation to Team`)
    expect(store.answerError.value?.ref).toBe(`1`)
    expect(history).toEqual([`/groups`])
  })

  it("hides an empty list after a successful first read", async () => {
    const { held } = await page([])
    expect(held.reads).toEqual(["/api/invitations/mine"])
    expect(document.querySelectorAll("[data-e2e=my-invitations]")).toHaveLength(0)
  })

  it("keeps focus on Try again after another failure and allows another retry", async () => {
    const { held, store } = await page([], 200, 503)
    const retry = document.querySelector<HTMLButtonElement>("[data-e2e=my-invitations-retry]")!
    retry.focus()
    retry.click()
    await settle()
    await until(() => held.reads.length === 2 && !store.mineLoading.value)
    expect(focused()).toBe("my-invitations-retry")
    held.readStatus = 200
    retry.click()
    await settle()
    await until(() => document.querySelector("[data-e2e=my-invitations]") === null)
    expect(held.reads).toHaveLength(3)
    expect(document.querySelectorAll("[data-e2e=my-invitations]")).toHaveLength(0)
  })

  for (const rows of [[], [invitation("i-1", "Team")]]) {
    it(`retries a failed invitation read and recovers ${rows.length ? "a row" : "an empty list"}`, async () => {
      const { held } = await page(rows, 200, 503)
      const section = "[data-e2e=my-invitations]"
      expect(document.querySelector(section)?.textContent).toContain(
        "Could not complete the invitation request.",
      )
      const retry = document.querySelector<HTMLButtonElement>(`${section} button`)!
      expect(retry.textContent).toContain("Try again")
      held.readStatus = 200
      retry.focus()
      retry.click()
      retry.click()
      await settle()
      const next = rows.length ? "Decline the invitation to Team" : "page-action"
      await until(() => focused() === next)
      expect(held.reads).toEqual(["/api/invitations/mine", "/api/invitations/mine"])
      expect(document.querySelectorAll(`${section} [role=alert]`)).toHaveLength(0)
      if (rows.length) {
        expect(document.querySelector(section)?.textContent).toContain("Team")
      } else {
        expect(document.querySelectorAll(section)).toHaveLength(0)
      }
      expect(focused()).toBe(next)
    })
  }

  it("keeps earlier rows actionable and a refused decline separate from a failed refresh", async () => {
    const { held, store } = await page([invitation("i-1", "Team")], 409)
    held.readStatus = 503
    await act(() => read(store))
    await press("Decline the invitation to Team")
    await until(() => focused() === "invitation-answer-error")
    expect(document.querySelector("[data-e2e=my-invitations-retry]")).not.toBeNull()
    expect(focused()).toBe("invitation-answer-error")
    held.readStatus = 200
    await act(() => read(store))
    expect(document.querySelectorAll("[data-e2e=my-invitations-retry]")).toHaveLength(0)
    expect(document.querySelector("[data-e2e=invitation-answer-error]")).not.toBeNull()
  })

  it("moves focus to the next invitation once the store took a declined one away, and to the page's first button after the last", async () => {
    await page([invitation("i-1", "Team"), invitation("i-2", "Family")])

    await press("Decline the invitation to Team")
    await until(() => focused() === `Decline the invitation to Family`)
    expect(focused()).toBe("Decline the invitation to Family")

    await press("Decline the invitation to Family")
    await until(() => focused() === `page-action`)
    expect(focused()).toBe("page-action")
  })

  it("leaves focus alone when an invitation goes without an answer from this page", async () => {
    const { store, held } = await page(
      [invitation("i-1", "Team"), invitation("i-2", "Family")],
      409,
    )
    await press("Decline the invitation to Team")
    await until(() => focused() === `invitation-answer-error`)
    expect(focused()).toBe("invitation-answer-error")
    document.querySelector<HTMLElement>("[data-e2e=page-action]")!.focus()

    // The refused invitation was withdrawn meanwhile, and the list is read again.
    held.rows = held.rows.slice(1)
    await read(store)
    await settle()
    await until(() => document.querySelectorAll(`[data-e2e=invitation-card]`).length === 1)

    expect(document.querySelectorAll("[data-e2e=invitation-card]").length).toBe(1)
    expect(focused()).toBe("page-action")
  })
})
