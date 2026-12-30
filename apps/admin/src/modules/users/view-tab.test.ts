import { expect } from "@std/expect"
import { afterEach, beforeEach, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { openViewTab } from "./view-tab.ts"

const LINK = `https://app.example.com/api/auth/view-as?code=secret`
const own = { window: globalThis.window, document: globalThis.document }
let page: Window
let tab: { document: unknown; closed: boolean; opener: unknown; close(): void }
let opened: unknown[][]
let blocked: boolean

beforeEach(() => {
  page = new Window({ url: `https://admin.example.com/users/42` })
  page.document.documentElement.lang = `ar`
  page.document.documentElement.dir = `rtl`
  const blank = new Window()
  tab = { document: blank.document, closed: false, opener: page, close: () => tab.closed = true }
  opened = []
  blocked = false
  const open = (...asked: unknown[]) => {
    opened.push(asked)
    return blocked ? null : tab
  }
  Object.assign(globalThis, { window: { open }, document: page.document })
})

afterEach(async () => {
  Object.assign(globalThis, own)
  await page.happyDOM.close()
})

/** Records what each clicked link asked the browser for, and whether it was in the page. */
function clicks(): unknown[] {
  const seen: unknown[] = []
  page.HTMLAnchorElement.prototype.click = function () {
    seen.push([this.href, this.target, this.referrerPolicy, this.isConnected, tab.opener !== null])
  }
  return seen
}

describe(`the tab a read-only view opens in`, () => {
  it(`says the view is on its way, in the page's language and direction`, () => {
    openViewTab()
    const { documentElement, body } = tab.document as Document
    expect([documentElement.lang, documentElement.dir]).toEqual([`ar`, `rtl`])
    expect(body.textContent).toBe(`Opening the view…`)
    expect(opened[0][0]).toBe(``)
  })

  it(`goes to the link with the admin origin as its referrer, then loses its opener`, () => {
    const seen = clicks()
    expect(openViewTab()!.go(LINK)).toBe(true)
    expect(seen).toEqual([[LINK, opened[0][1], `origin`, false, true]])
    expect(tab.opener).toBeNull()
    expect(page.document.documentElement.outerHTML).not.toContain(`secret`)
  })

  it(`gets a name of its own each time, so a view never lands in an earlier tab`, () => {
    openViewTab()
    openViewTab()
    expect(opened[0][1]).not.toBe(opened[1][1])
  })

  it(`follows no link once the operator closed it`, () => {
    const seen = clicks()
    const view = openViewTab()!
    view.close()
    expect(view.go(LINK)).toBe(false)
    expect(seen).toEqual([])
  })

  it(`is null when the browser blocked it`, () => {
    blocked = true
    expect(openViewTab()).toBeNull()
  })
})
