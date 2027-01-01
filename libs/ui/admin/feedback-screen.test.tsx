/**
 * The admin feedback page, driven in a browser DOM (happy-dom): what each item shows, the
 * filter, the empty states, what a mark sends and where focus goes after it, the replies and the
 * dialog that writes one.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import type { AdminFeedbackItem, AdminFeedbackReply, FeedbackFilter } from "@domain/feedback"
import { ADMIN_PICTURE_PATH, pictureUrl } from "@domain/identity"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import type { AdminFeedbackReplyDialogProps } from "./feedback-reply-dialog.tsx"
import { AdminFeedbackScreen, type AdminFeedbackScreenProps } from "./feedback-screen.tsx"
import { ADMIN_PSEUDO, englishLeft } from "../shell/i18n-testing.ts"

const window = new Window({ url: "http://admin.localhost/feedback" })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  getComputedStyle: globalThis.getComputedStyle,
}

beforeAll(() => {
  // EnhancedForm reads a form with the DOM's own FormData; a dialog reads the page's style.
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
  testimonialApproved: false,
  quoteName: null,
  quotePictureId: null,
  page: `/notes`,
  createdAt: `2026-12-08T11:00:00.000Z`,
  doneAt: null,
  sender: { id: 7, name: `Maya Chen`, email: `maya@example.com` },
  replyTo: `maya@example.com`,
  replies: [],
  ...more,
})

const reply = (id: string, more: Partial<AdminFeedbackReply> = {}): AdminFeedbackReply => ({
  id,
  message: `Answer ${id}`,
  createdAt: `2026-12-08T11:30:00.000Z`,
  sentAt: `2026-12-08T11:30:05.000Z`,
  sender: { name: `Olga Petrova`, email: `olga@example.com` },
  ...more,
})

const closed: AdminFeedbackReplyDialogProps = {
  item: null,
  onClose: () => {},
  message: ``,
  onMessageChange: () => {},
  pending: false,
  errors: {},
  onSend: () => {},
}

function props(
  items: AdminFeedbackItem[],
  more: Partial<AdminFeedbackScreenProps> = {},
  status: FeedbackFilter = `new`,
): AdminFeedbackScreenProps {
  return {
    status,
    list: { items, status, page: 1, pageSize: 25, total: items.length },
    error: null,
    marking: null,
    preview: null,
    onPreview: () => {},
    onApproval: () => {},
    demo: false,
    saving: false,
    approvalError: null,
    onStatus: () => {},
    onPage: () => {},
    onMark: () => {},
    onRetry: () => {},
    onReply: () => {},
    reply: closed,
    now: NOW,
    ...more,
  }
}

describe("the admin feedback page", () => {
  it(`offers preview only with consent and never substitutes account details`, async () => {
    const quoted = item(`b`, { mayQuote: true, message: `مرحبا\n${`a`.repeat(2000)}` })
    const opened: (AdminFeedbackItem | null)[] = []
    await mount(
      <AdminFeedbackScreen {...props([item(`a`), quoted], { onPreview: (i) => opened.push(i) })} />,
    )
    const open = all(`[data-e2e=admin-feedback-preview]`)
    expect(open).toHaveLength(1)
    await clickOn(open[0])
    expect(opened).toEqual([quoted])
    for (const quoteName of [null, `Lina`]) {
      for (const quotePictureId of [null, `picture-id`]) {
        const preview = { ...quoted, quoteName, quotePictureId }
        await mount(<AdminFeedbackScreen {...props([preview], { preview })} />)
        const modal = all(`[data-e2e=admin-feedback-testimonial]`)[0]
        expect(modal.querySelector(`blockquote`)?.textContent).toBe(quoted.message)
        expect(modal.querySelector(`figcaption`)?.textContent ?? ``).toBe(quoteName ?? ``)
        expect(modal.querySelector(`img`)?.getAttribute(`src`) ?? null).toBe(
          quotePictureId ? pictureUrl(quotePictureId, ADMIN_PICTURE_PATH) : null,
        )
        expect(modal.textContent).not.toContain(`Maya`)
        expect(modal.textContent).not.toContain(`maya@example.com`)
      }
    }
  })

  it(`hides the approval action until the operator is known to be outside the demo`, async () => {
    const preview = item(`b`, { mayQuote: true })
    for (const demo of [true, undefined]) {
      await mount(<AdminFeedbackScreen {...props([preview], { preview, demo })} />)
      expect(all(`[data-e2e=admin-feedback-approval]`)).toHaveLength(0)
      if (demo) {
        expect(all(`[data-e2e=admin-feedback-testimonial]`)[0].textContent).toContain(
          `You can preview testimonials in the demo.`,
        )
      }
    }
  })

  it(`focuses the retry action and then the next preview or empty state after withdrawal`, async () => {
    const preview = item(`a`, { mayQuote: true, testimonialApproved: true })
    const next = { ...preview, id: `b`, doneAt: preview.createdAt }
    let changes = 0
    const options = { preview, onApproval: () => changes++ }
    await mount(<AdminFeedbackScreen {...props([preview, next], options, `approved`)} />)
    expect(all(`[data-e2e=admin-feedback-item]`)[1].textContent).toContain(`Done`)
    const action = all(`[data-e2e=admin-feedback-approval]`)[0]
    expect(action.textContent).toContain(`Withdraw approval`)
    await clickOn(action)
    expect(changes).toBe(1)
    await mount(
      <AdminFeedbackScreen {...props([preview, next], { ...options, saving: true }, `approved`)} />,
    )
    expect(action.getAttribute(`aria-busy`)).toBe(`true`)
    await mount(
      <AdminFeedbackScreen
        {...props([preview, next], { ...options, approvalError: `Retry` }, `approved`)}
      />,
    )
    expect(document.activeElement === action).toBe(true)
    await clickOn(action)
    await mount(<AdminFeedbackScreen {...props([next], {}, `approved`)} />)
    expect(document.activeElement === all(`[data-e2e=admin-feedback-preview]`)[0]).toBe(true)
    await mount(<AdminFeedbackScreen {...props([next], { preview: next }, `approved`)} />)
    await clickOn(all(`[data-e2e=admin-feedback-approval]`)[0])
    await mount(<AdminFeedbackScreen {...props([], {}, `approved`)} />)
    expect(document.activeElement === all(`[data-e2e=admin-feedback-empty]`)[0]).toBe(true)
  })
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
    const asked: FeedbackFilter[] = []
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

  it("says on a line of its own what a quote may show", async () => {
    const shown = { mayQuote: true, quoteName: `Maria Lopez`, quotePictureId: `p` }
    await mount(
      <AdminFeedbackScreen
        {...props([item(`a`, shown), item(`b`, { mayQuote: true }), item(`c`)])}
      />,
    )
    const lines = all(`[data-e2e=admin-feedback-quote]`)
    expect(lines.map((line) => Array.from(line.children, (part) => part.textContent))).toEqual([
      [`May quote`, `Name to show: Maria Lopez`, `With picture`, `Preview testimonial`],
      [`May quote`, `No name to show`, `No picture`, `Preview testimonial`],
    ])
    expect(lines[0].querySelector(`bdi`)?.textContent).toBe(`Maria Lopez`)
    expect(lines[0].querySelector(`bdi`)?.getAttribute(`translate`)).toBe(`no`)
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

describe("replies on the admin feedback page", () => {
  /** Draws the page with the reply dialog open on `answered`. */
  async function open(
    answered: AdminFeedbackItem,
    more: Partial<AdminFeedbackReplyDialogProps> = {},
  ): Promise<void> {
    await mount(
      <AdminFeedbackScreen
        {...props([answered], { reply: { ...closed, item: answered, ...more } })}
      />,
    )
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
  }
  const field = () => all(`[data-e2e=admin-feedback-reply-message]`)[0] as HTMLTextAreaElement

  it("shows each reply with its text, sender, time and whether the mail is out", async () => {
    const replies = [
      reply(`1`, { message: `Line one\nLine <b>two</b>` }),
      reply(`2`, { sentAt: null, sender: { name: null, email: `olga@example.com` } }),
      reply(`3`, { sender: null }),
    ]
    await mount(<AdminFeedbackScreen {...props([item(`a`, { replies })])} />)
    const rows = all(`[data-e2e=admin-feedback-reply-item]`)
    expect(rows.length).toBe(3)
    expect(rows[0].querySelector(`p`)?.textContent).toBe(`Line one\nLine <b>two</b>`)
    expect(rows[0].textContent).toContain(`Reply from Olga Petrova`)
    expect(rows[0].querySelector(`time`)?.getAttribute(`datetime`)).toBe(
      `2026-12-08T11:30:00.000Z`,
    )
    expect(rows[0].textContent).not.toContain(`Not sent yet`)
    expect(rows[1].textContent).toContain(`Reply from olga@example.com`)
    expect(rows[1].textContent).toContain(`Not sent yet`)
    expect(rows[2].textContent).toContain(`Reply from a deleted account`)
  })

  it("offers Reply, named after the sender, only where there is an address to reply to", async () => {
    const asked: string[] = []
    const items = [item(`a`), item(`b`, { replyTo: null })]
    await mount(
      <AdminFeedbackScreen {...props(items, { onReply: (answered) => asked.push(answered.id) })} />,
    )
    const buttons = all(`[data-e2e=admin-feedback-reply]`)
    expect(buttons.length).toBe(1)
    expect(buttons[0].getAttribute(`aria-label`)?.replace(/[\u2066-\u2069]/g, ``)).toBe(
      `Reply to Maya Chen`,
    )
    await clickOn(buttons[0])
    expect(asked).toEqual([`a`])
  })

  it("opens on the text, under the address it goes to and the original message", async () => {
    await open(item(`a`, { replyTo: `proven@example.com` }), { message: `Draft` })
    expect(document.activeElement).toBe(field())
    expect(field().value).toBe(`Draft`)
    expect(all(`[data-e2e=admin-feedback-reply-address]`)[0].textContent).toBe(
      `Goes to proven@example.com`,
    )
    const original = all(`[data-e2e=admin-feedback-reply-original]`)[0]
    expect(original.textContent).toBe(`Message a`)
    expect(original.tabIndex).toBe(0)
  })

  it("reports what is typed, sends on submit and closes on Cancel", async () => {
    const typed: string[] = []
    let [sends, closes] = [0, 0]
    await open(item(`a`), {
      onMessageChange: (message) => typed.push(message),
      onSend: () => sends++,
      onClose: () => closes++,
    })
    await act(async () => {
      field().value = `Fixed.`
      field().dispatchEvent(new window.Event(`input`, { bubbles: true }) as unknown as Event)
      field().closest(`form`)!.dispatchEvent(
        new window.SubmitEvent(`submit`, { bubbles: true, cancelable: true }) as unknown as Event,
      )
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await clickOn(all(`[data-e2e=admin-feedback-reply-cancel]`)[0])
    expect([typed, sends, closes]).toEqual([[`Fixed.`], 1, 1])
  })

  it("ties a refused text to its field, and shows any other refusal under the form", async () => {
    await open(item(`a`), { errors: { message: `Fill this in` } })
    const described = field().getAttribute(`aria-describedby`) ?? ``
    const error = described.split(` `).map((id) => document.getElementById(id)?.textContent)
    expect(error.join(` `)).toContain(`Fill this in`)
    expect(document.activeElement).toBe(field())

    await open(item(`a`), { errors: { form: `This feedback does not exist.` }, message: `Kept` })
    expect(all(`[data-e2e=admin-feedback-reply-dialog] [role=alert]`)[0].textContent).toContain(
      `This feedback does not exist.`,
    )
    expect(field().value).toBe(`Kept`)
  })

  it("waits on Send while a reply is on its way", async () => {
    await open(item(`a`), { pending: true })
    expect(all(`[data-e2e=admin-feedback-reply-send]`)[0].getAttribute(`aria-busy`)).toBe(`true`)
  })
})

describe("the admin feedback page in en-XA", () => {
  it("shows no English outside the catalog: every word is pseudo-language or data", async () => {
    await mount(
      <I18nContext.Provider value={ADMIN_PSEUDO}>
        <AdminFeedbackScreen
          {...props([
            item(`a`, { rating: 3, mayQuote: true, replies: [reply(`1`, { sentAt: null })] }),
            item(`b`, {
              sender: { id: 8, name: null, email: null },
              replies: [reply(`2`, { sender: null })],
            }),
          ], { reply: { ...closed, item: item(`a`) } })}
        />
      </I18nContext.Provider>,
    )
    expect(
      englishLeft(document.body, [
        `Message a`,
        `Message b`,
        `Answer 1`,
        `Answer 2`,
        `Olga Petrova`,
        `Maya Chen`,
        `maya@example.com`,
        `/notes`,
      ]),
    )
      .toEqual([])
  })
})
