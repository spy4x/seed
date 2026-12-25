/**
 * The admin feedback page, driven in a browser DOM (happy-dom): what each item shows, the
 * filter, the empty states, what a mark sends and where focus goes after it.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import type { AdminFeedbackItem, FeedbackStatus } from "@domain/feedback"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import { AdminFeedbackScreen, type AdminFeedbackScreenProps } from "./feedback-screen.tsx"
import { ADMIN_PSEUDO, englishLeft } from "../shell/i18n-testing.ts"

const window = new Window({ url: "http://admin.localhost/feedback" })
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

function all(selector: string): HTMLElement[] {
  return [...document.querySelectorAll(selector)] as unknown as HTMLElement[]
}

async function clickOn(element: Element): Promise<void> {
  await act(() => {
    element.dispatchEvent(
      new window.MouseEvent("click", { bubbles: true, cancelable: true }) as unknown as Event,
    )
  })
}

const NOW = Date.parse(`2026-12-08T12:00:00.000Z`)

const item = (id: string, more: Partial<AdminFeedbackItem> = {}): AdminFeedbackItem => ({
  id,
  message: `Message ${id}`,
  rating: null,
  mayQuote: false,
  page: `/notes`,
  createdAt: `2026-12-08T11:00:00.000Z`,
  doneAt: null,
  sender: { id: 7, name: `Maya Chen`, email: `maya@example.com` },
  ...more,
})

function props(
  items: AdminFeedbackItem[],
  more: Partial<AdminFeedbackScreenProps> = {},
  status: FeedbackStatus = `new`,
): AdminFeedbackScreenProps {
  return {
    status,
    list: { items, status, page: 1, pageSize: 25, total: items.length },
    error: null,
    marking: null,
    onStatus: () => {},
    onPage: () => {},
    onMark: () => {},
    onRetry: () => {},
    now: NOW,
    ...more,
  }
}

describe("the admin feedback page", () => {
  it("shows an item's message as written, its sender, rating, consent, page and time", async () => {
    const message = `Line one\nLine two <b>not bold</b> ${`a`.repeat(120)}`
    await mount(
      <AdminFeedbackScreen
        {...props([item(`a`, { message, rating: 4, mayQuote: true, page: `/notes/x` })])}
      />,
    )
    const shown = all(`[data-e2e=admin-feedback-message]`)[0]
    expect(shown.textContent).toBe(message)
    expect(shown.querySelector(`b`)).toBeNull()
    expect(shown.className).toContain(`whitespace-pre-wrap`)
    expect(shown.className).toContain(`wrap-anywhere`)
    const sender = all(`[data-e2e=admin-feedback-sender]`)[0]
    expect(sender.className).toContain(`max-sm:min-h-11`)
    expect(sender.className).toContain(`max-sm:min-w-11`)
    expect(sender.textContent).toBe(`Maya Chen`)
    expect(sender.getAttribute(`href`)).toBe(`/users/7`)
    expect(all(`[data-e2e=admin-feedback-item]`)[0].textContent).toContain(`maya@example.com`)
    expect(all(`[data-e2e=admin-feedback-rating]`)[0].textContent).toBe(`4 / 5`)
    expect(all(`[data-e2e=admin-feedback-item]`)[0].textContent).toContain(`May quote`)
    expect(all(`[data-e2e=admin-feedback-page]`)[0].textContent).toBe(`/notes/x`)
    expect(all(`time`).length).toBe(1)
    expect(all(`[data-e2e=admin-feedback-count]`)[0].textContent).toBe(`1 item`)
  })

  it("keeps the path and numeric rating left to right in RTL layouts", async () => {
    await mount(<AdminFeedbackScreen {...props([item(`a`, { rating: 4 })])} />)
    expect(all(`[data-e2e=admin-feedback-page]`)[0].getAttribute(`dir`)).toBe(`ltr`)
    expect(all(`[data-e2e=admin-feedback-rating]`)[0].getAttribute(`dir`)).toBe(`ltr`)
  })

  it("leaves out a rating and the consent badge the sender did not give", async () => {
    await mount(<AdminFeedbackScreen {...props([item(`a`)])} />)
    expect(all(`[data-e2e=admin-feedback-rating]`)).toEqual([])
    expect(all(`[data-e2e=admin-feedback-item]`)[0].textContent).not.toContain(`May quote`)
  })

  it("names a sender with no name by their address", async () => {
    await mount(
      <AdminFeedbackScreen
        {...props([item(`a`, { sender: { id: 7, name: null, email: `maya@example.com` } })])}
      />,
    )
    expect(all(`[data-e2e=admin-feedback-sender]`)[0].textContent).toBe(`maya@example.com`)
  })

  it("switches between New and Done through its callback", async () => {
    const asked: FeedbackStatus[] = []
    await mount(<AdminFeedbackScreen {...props([], { onStatus: (s) => asked.push(s) })} />)
    const done = all(`button, [role=radio], label`).find((el) => el.textContent?.trim() === `Done`)
    if (!done) throw new Error(`no "Done" option`)
    await clickOn(done)
    expect(asked).toEqual([`done`])
  })

  it("says there is no new feedback, or nothing done yet, when its list is empty", async () => {
    await mount(<AdminFeedbackScreen {...props([])} />)
    expect(all(`[data-e2e=admin-feedback-empty]`)[0].textContent).toContain(`No new feedback.`)
    expect(all(`[data-e2e=admin-feedback-count]`)).toEqual([])
    await mount(<AdminFeedbackScreen {...props([], {}, `done`)} />)
    expect(all(`[data-e2e=admin-feedback-empty]`)[0].textContent).toContain(
      `Nothing marked done yet.`,
    )
  })

  it("marks a new item done and a done one new, by their own buttons", async () => {
    const marks: [string, boolean][] = []
    const onMark = (marked: AdminFeedbackItem, done: boolean) => marks.push([marked.id, done])
    await mount(<AdminFeedbackScreen {...props([item(`a`)], { onMark })} />)
    const mark = all(`[data-e2e=admin-feedback-mark]`)[0]
    expect(mark.textContent).toBe(`Mark done`)
    await clickOn(mark)

    const done = item(`b`, { doneAt: `2026-12-08T11:30:00.000Z` })
    await mount(<AdminFeedbackScreen {...props([done], { onMark }, `done`)} />)
    const back = all(`[data-e2e=admin-feedback-mark]`)[0]
    expect(back.textContent).toBe(`Mark as new`)
    await clickOn(back)
    expect(marks).toEqual([[`a`, true], [`b`, false]])
  })

  it("moves focus to the next item's button once the marked one leaves the list", async () => {
    const [a, b, c] = [item(`a`), item(`b`), item(`c`)]
    await mount(<AdminFeedbackScreen {...props([a, b, c])} />)
    await clickOn(all(`[data-e2e=admin-feedback-mark]`)[1])
    await mount(<AdminFeedbackScreen {...props([a, b, c], { marking: `b` })} />)
    await mount(<AdminFeedbackScreen {...props([a, c])} />)
    const buttons = all(`[data-e2e=admin-feedback-mark]`)
    expect(document.activeElement).toBe(buttons[1])
  })

  it("moves focus to the empty state once the last item leaves the list", async () => {
    await mount(<AdminFeedbackScreen {...props([item(`a`)])} />)
    await clickOn(all(`[data-e2e=admin-feedback-mark]`)[0])
    await mount(<AdminFeedbackScreen {...props([])} />)
    expect(document.activeElement).toBe(all(`[data-e2e=admin-feedback-empty]`)[0])
  })

  it("lets only the marked item's button wait, and the others refuse a press meanwhile", async () => {
    await mount(<AdminFeedbackScreen {...props([item(`a`), item(`b`)], { marking: `a` })} />)
    const [busy, other] = all(`[data-e2e=admin-feedback-mark]`) as HTMLButtonElement[]
    expect(busy.getAttribute(`aria-busy`)).toBe(`true`)
    expect(other.disabled).toBe(true)
  })

  it("focuses the count or empty state after a retry, but not on initial load", async () => {
    await mount(<AdminFeedbackScreen {...props([item(`a`)])} />)
    expect(document.activeElement).not.toBe(all(`[data-e2e=admin-feedback-count]`)[0])
    let retried = 0
    await mount(
      <AdminFeedbackScreen
        {...props([], { list: null, error: `boom`, onRetry: () => retried++ })}
      />,
    )
    const error = all(`[data-e2e=admin-feedback-error]`)[0]
    expect(error.textContent).toContain(`Couldn't load feedback.`)
    await clickOn(error.querySelector(`button`)!)
    expect(retried).toBe(1)
    await mount(<AdminFeedbackScreen {...props([item(`a`)])} />)
    expect(document.activeElement?.getAttribute(`data-e2e`)).toBe(`admin-feedback-count`)
    await mount(<AdminFeedbackScreen {...props([], { list: null, error: `boom` })} />)
    await clickOn(all(`[data-e2e=admin-feedback-error] button`)[0])
    await mount(<AdminFeedbackScreen {...props([])} />)
    expect(document.activeElement).toBe(all(`[data-e2e=admin-feedback-empty]`)[0])
  })

  it("pages through more items than one page holds", async () => {
    const pages: number[] = []
    const many = props([item(`a`)], { onPage: (page) => pages.push(page) })
    many.list = { ...many.list!, total: 60 }
    await mount(<AdminFeedbackScreen {...many} />)
    const next = all(`nav button, nav a`).find((el) => el.textContent?.trim() === `2`)
    if (!next) throw new Error(`no page 2`)
    await clickOn(next)
    expect(pages).toEqual([2])
    expect(all(`[data-e2e=admin-feedback-count]`)[0].textContent).toBe(`60 items`)
  })
})

describe("the admin feedback page in en-XA", () => {
  it("shows no English outside the catalog: every word is pseudo-language or data", async () => {
    await mount(
      <I18nContext.Provider value={ADMIN_PSEUDO}>
        <AdminFeedbackScreen
          {...props([
            item(`a`, { rating: 3, mayQuote: true }),
            item(`b`, { sender: { id: 8, name: null, email: null } }),
          ])}
        />
      </I18nContext.Provider>,
    )
    expect(
      englishLeft(document.body, [
        `Message a`,
        `Message b`,
        `Maya Chen`,
        `maya@example.com`,
        `/notes`,
      ]),
    )
      .toEqual([])
  })
})
