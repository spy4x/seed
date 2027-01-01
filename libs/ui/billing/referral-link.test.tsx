/** The billing tab's referral section, in a happy-dom page: what it says, and what Copy link does. */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import { englishLeft, PSEUDO } from "../shell/i18n-testing.ts"
import { ReferralLink } from "./referral-link.tsx"

const LINK = `https://app.example.com/r/0190a6f2-7c3e-7d1a-9b2c-4e5f6a7b8c9d`

const window = new Window({ url: "http://app.localhost/" })
const own = { document: globalThis.document }

let root: HTMLElement | null = null

async function mount(node: VNode): Promise<HTMLElement> {
  root = document.createElement("div")
  document.body.append(root)
  await act(() => render(node, root!))
  return root
}

function find<T extends Element = HTMLElement>(selector: string): T {
  const element = root?.querySelector(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element as unknown as T
}

describe("ReferralLink", () => {
  beforeAll(() => {
    Object.assign(globalThis, { document: window.document })
  })

  afterAll(async () => {
    Object.assign(globalThis, own)
    await window.happyDOM.close()
  })

  afterEach(async () => {
    if (root) await act(() => render(null, root!))
    document.body.innerHTML = ""
    root = null
  })

  it("names the section and shows the link, labelled and read left to right", async () => {
    await mount(<ReferralLink link={LINK} copy={() => true} />)

    const section = find(`[data-e2e=referral-link]`)
    expect(section.querySelector(`h2`)?.textContent).toBe(`Invite a friend`)
    expect(section.textContent).toContain(
      `Share your link. When a friend signs up through it and pays, each group gets one member's monthly price in credit, capped at its own first payment.`,
    )
    const field = find<HTMLInputElement>(`[data-e2e=referral-link-url]`)
    expect(field.value).toBe(LINK)
    expect(field.readOnly).toBe(true)
    expect(field.getAttribute(`dir`)).toBe(`ltr`)
    expect(find(`label[for="${field.id}"]`).textContent).toBe(`Your referral link`)
  })

  it("copies the link through the port and says so politely", async () => {
    const copied: string[] = []
    await mount(
      <ReferralLink
        link={LINK}
        copy={(text) => {
          copied.push(text)
          return true
        }}
      />,
    )
    const button = find<HTMLButtonElement>(`[data-e2e=referral-link-copy]`)
    expect(button.textContent).toContain(`Copy link`)

    await act(async () => {
      button.click()
      await Promise.resolve()
    })

    expect(copied).toEqual([LINK])
    expect(find(`[role=status][aria-live=polite]`).textContent).toBe(`Link copied`)
  })

  it("translates every word", async () => {
    await mount(
      <I18nContext.Provider value={PSEUDO}>
        <ReferralLink link={LINK} copy={() => true} />
      </I18nContext.Provider>,
    )

    expect(englishLeft(document.body, [LINK])).toEqual([])
  })
})
