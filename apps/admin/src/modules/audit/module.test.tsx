/**
 * The audit page wired as `app.tsx` wires it: which filter changes add a history entry and which
 * replace it, and that the chosen view stays in the address.
 */
import { expect } from "@std/expect"
import { afterAll, beforeAll, describe, it } from "@std/testing/bdd"
import { FakeTime } from "@std/testing/time"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { signal } from "@preact/signals"
import { Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import { UserRole } from "@domain/identity"
import type { User } from "@domain/identity"
import type { AdminApiResult, AdminFetch } from "../../state.ts"
import type { AdminContext } from "../types.ts"
import { auditModule } from "./module.tsx"

const window = new Window({ url: `http://admin.localhost/` })
const own = {
  document: globalThis.document,
  getComputedStyle: globalThis.getComputedStyle,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    getComputedStyle: window.getComputedStyle.bind(window),
  })
})

afterAll(async () => {
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

async function send(selector: string, event: string, value?: string): Promise<void> {
  const element = document.querySelector<HTMLInputElement>(selector)!
  if (value !== undefined) element.value = value
  await act(() => {
    element.dispatchEvent(new window.Event(event, { bubbles: true }) as unknown as Event)
  })
}

describe(`the audit page's address`, () => {
  it(`replaces the entry while typing, adds one for a choice, and keeps the view`, async () => {
    const memory = memoryLocation({ path: `/audit?view=timeline`, record: true })
    const context: AdminContext = {
      request: (() =>
        Promise.resolve(
          { ok: false, status: 500, error: { message: `not in this test` } } as AdminApiResult<
            unknown
          >,
        )) as AdminFetch,
      signedOut: () => {},
      toasts: {} as AdminContext["toasts"],
      operator: { id: 7, role: UserRole.OPERATOR } as User,
      navigate: memory.navigate,
      leaveGuard: {} as AdminContext["leaveGuard"],
      personTabs: [],
      moduleIds: signal(null),
      format: () => ({}) as ReturnType<AdminContext["format"]>,
    }
    const { View } = auditModule.routes[0]
    const root = document.createElement(`div`)
    document.body.append(root)
    using time = new FakeTime()
    await act(() =>
      render(
        <Router hook={memory.hook}>
          <View context={context} params={{}} />
        </Router>,
        root,
      )
    )

    await send(`[data-e2e=filter-search]`, `input`, `ada`)
    await act(() => time.tickAsync(300))
    expect(memory.history).toEqual([`/audit?person=ada&view=timeline`])

    await send(`[data-e2e=admin-audit-ip]`, `input`, `10.`)
    await act(() => time.tickAsync(300))
    expect(memory.history).toEqual([`/audit?person=ada&ip=10.&view=timeline`])

    await send(`[data-e2e=filter-event]`, `click`)
    const item = [...document.querySelectorAll<HTMLElement>(`[role=menuitemradio]`)]
      .find((candidate) => candidate.textContent?.trim() === `Account: Signed up`)!
    await act(() => {
      item.dispatchEvent(new window.MouseEvent(`click`, { bubbles: true }) as unknown as Event)
    })
    expect(memory.history).toEqual([
      `/audit?person=ada&ip=10.&view=timeline`,
      `/audit?event=account%3A1&person=ada&ip=10.&view=timeline`,
    ])
    await act(() => render(null, root))
  })
})
