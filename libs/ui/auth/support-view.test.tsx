// deno-lint-ignore-file ui-text/no-literal
/** The banner of a read-only support view, driven in a browser DOM (happy-dom). */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { SupportViewNotice, type SupportViewNoticeProps } from "./support-view.tsx"

const window = new Window({ url: `http://app.localhost/` })
const own = { document: globalThis.document }

beforeAll(() => {
  Object.assign(globalThis, { document: window.document })
})

afterAll(async () => {
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

let root: HTMLElement | null = null

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  document.body.innerHTML = ``
  root = null
})

let left = 0

async function show(props: Partial<SupportViewNoticeProps> = {}): Promise<void> {
  if (!root) {
    left = 0
    root = document.createElement(`div`)
    document.body.append(root)
  }
  await act(() =>
    render(
      <SupportViewNotice
        person={{ id: 7, name: `Ada Lovelace`, email: `ada@example.com` }}
        operator={{ id: 1, name: `Grace Hopper` }}
        pending={false}
        failed={false}
        onLeave={() => left++}
        {...props}
      />,
      root!,
    )
  )
}

const text = () => document.body.textContent ?? ``
const alert = () => document.querySelector(`[role=alert]`)?.textContent
const button = () => document.querySelector(`button`) as unknown as HTMLButtonElement

describe(`the support view banner`, () => {
  it(`names the person and the operator, with a Leave button`, async () => {
    await show()
    expect(text()).toContain(`Viewing Ada Lovelace’s account`)
    expect(text()).toContain(`Read-only view by Grace Hopper. Nothing can be changed.`)
    expect(button().textContent).toBe(`Leave view`)
    await act(() => button().click())
    expect(left).toBe(1)
  })

  it(`falls back to the person's e-mail, then their id`, async () => {
    await show({ person: { id: 7, name: ``, email: `ada@example.com` } })
    expect(text()).toContain(`Viewing ada@example.com’s account`)
    await show({ person: { id: 7, name: ``, email: null } })
    expect(text()).toContain(`Viewing user #7’s account`)
  })

  it(`shows the operator id when the operator has no name`, async () => {
    await show({ operator: { id: 41, name: null } })
    expect(text()).toContain(`Read-only view by operator #41. Nothing can be changed.`)
  })

  it(`keeps the button focusable while leaving, and takes no second press`, async () => {
    await show({ pending: true })
    expect(button().textContent).toBe(`Leaving…`)
    expect(button().disabled).toBe(false)
    expect(button().getAttribute(`aria-disabled`)).toBe(`true`)
    await act(() => button().click())
    expect(left).toBe(0)
  })

  it(`says that leaving failed in an alert that is there from the start, and focuses Leave`, async () => {
    await show()
    expect(alert()).toBe(``)
    await show({ failed: true })
    expect(alert()).toBe(`Could not leave the view. Check your connection and try again.`)
    expect(document.activeElement === button()).toBe(true)
  })
})
