/**
 * The Send feedback dialog in a browser DOM (happy-dom): what it asks, what typing, choosing and
 * sending report, where each error shows and where focus goes.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import { FeedbackDialog, type FeedbackDialogProps } from "./feedback-dialog.tsx"
import { ENGLISH, englishLeft, PSEUDO } from "./i18n-testing.ts"

const window = new Window({ url: "http://app.localhost/" })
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

interface Calls {
  messages: string[]
  ratings: (number | null)[]
  quotes: boolean[]
  names: string[]
  pictures: boolean[]
  sends: number
  closed: number
}

/** Draws the dialog open with `props` over empty defaults, and records its callbacks. */
async function draw(props: Partial<FeedbackDialogProps> = {}, wrap = false): Promise<Calls> {
  const calls: Calls = {
    messages: [],
    ratings: [],
    quotes: [],
    names: [],
    pictures: [],
    sends: 0,
    closed: 0,
  }
  if (!root) {
    root = document.createElement("div")
    document.body.append(root)
  }
  const dialog = (
    <FeedbackDialog
      open
      onClose={() => void calls.closed++}
      message=""
      onMessageChange={(message) => void calls.messages.push(message)}
      rating={null}
      onRatingChange={(rating) => void calls.ratings.push(rating)}
      mayQuote={false}
      onMayQuoteChange={(mayQuote) => void calls.quotes.push(mayQuote)}
      quoteName=""
      onQuoteNameChange={(name) => void calls.names.push(name)}
      pictureUrl={null}
      quotePicture={false}
      onQuotePictureChange={(shown) => void calls.pictures.push(shown)}
      pending={false}
      errors={{}}
      onSend={() => void calls.sends++}
      {...props}
    />
  )
  await act(async () => {
    // The app's translator holds the `errors` catalog that field errors read; so do these two.
    const value = wrap ? PSEUDO : ENGLISH
    render(<I18nContext.Provider value={value}>{dialog}</I18nContext.Provider>, root!)
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
  return calls
}

function find<T extends Element = HTMLElement>(selector: string): T {
  const element = document.querySelector(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element as unknown as T
}

function radio(value: string): HTMLInputElement {
  return find<HTMLInputElement>(`input[name=rating][value="${value}"]`)
}

async function fire(element: Element, type: string, init: EventInit = {}): Promise<void> {
  await act(() => {
    element.dispatchEvent(
      new window.Event(type, { bubbles: true, cancelable: true, ...init }) as unknown as Event,
    )
  })
}

describe("the Send feedback dialog", () => {
  it("asks for a message, an optional rating and the consent to quote, with Send and Cancel", async () => {
    await draw()
    const text = find(`[data-e2e=feedback-dialog]`).textContent
    expect(text).toContain(`Send feedback`)
    expect(find(`label[for=feedback-message]`).textContent).toContain(`Message`)
    expect(find(`fieldset legend`).textContent).toBe(`Rating (optional)`)
    expect(radio(``).checked).toBe(true)
    expect(radio(`1`).closest(`label`)!.parentElement!.className).toContain(
      `max-sm:[&>label]:min-w-11`,
    )
    expect(find(`[data-e2e=feedback-may-quote]`).closest(`label`)!.textContent).toContain(
      `You may quote me on the website`,
    )
    expect(find(`[data-e2e=feedback-message]`).getAttribute(`maxlength`)).toBe(`2000`)
    expect(find(`[data-e2e=feedback-send]`).textContent).toBe(`Send`)
    expect(find(`[data-e2e=feedback-cancel]`).textContent).toBe(`Cancel`)
  })

  it("opens with the message focused", async () => {
    await draw()
    expect(document.activeElement?.getAttribute(`data-e2e`)).toBe(`feedback-message`)
  })

  it("reports what is typed, the rating chosen or cleared, and the consent", async () => {
    const calls = await draw()
    const message = find<HTMLTextAreaElement>(`[data-e2e=feedback-message]`)
    message.value = `Love it`
    await fire(message, `input`)
    radio(`4`).checked = true
    await fire(radio(`4`), `change`)
    radio(``).checked = true
    await fire(radio(``), `change`)
    const quote = find<HTMLInputElement>(`[data-e2e=feedback-may-quote]`)
    quote.checked = true
    await fire(quote, `change`)
    expect([calls.messages, calls.ratings, calls.quotes]).toEqual([[`Love it`], [4, null], [true]])
  })

  it("sends through its callback on submit, and Cancel closes it", async () => {
    const calls = await draw({ message: `Hi` })
    await act(async () => {
      find(`[data-e2e=feedback-message]`).closest(`form`)!.dispatchEvent(
        new window.SubmitEvent(`submit`, { bubbles: true, cancelable: true }) as unknown as Event,
      )
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    find(`[data-e2e=feedback-cancel]`).click()
    expect([calls.sends, calls.closed]).toEqual([1, 1])
  })

  it("shows a message error under the message, tied to it, and focuses it", async () => {
    await draw({ errors: { fields: { message: { code: `required` } } } })
    const field = find(`[data-e2e=feedback-message]`)
    const described = field.getAttribute(`aria-describedby`) ?? ``
    const error = described.split(` `).map((id) => document.getElementById(id)?.textContent)
    expect(error.join(` `)).toContain(`Fill this in`)
    expect(document.activeElement).toBe(field)
  })

  it("returns focus to the message on a second blank submission", async () => {
    await draw({ errors: { fields: { message: { code: `required` } } } })
    find(`[data-e2e=feedback-send]`).focus()
    await draw({ errors: { fields: { message: { code: `required` } } } })
    expect(document.activeElement?.getAttribute(`data-e2e`)).toBe(`feedback-message`)
  })

  it("shows a rating error on the rating group and focuses its chosen option", async () => {
    await draw({ rating: 3, errors: { fields: { rating: { code: `max`, values: { rule: 5 } } } } })
    const group = radio(`3`).closest(`fieldset`)!
    const id = group.getAttribute(`aria-describedby`)!
    expect(document.getElementById(id)?.textContent).toContain(`5`)
    expect(find(`[data-e2e=feedback-rating-error]`)).toBeTruthy()
    expect(document.activeElement).toBe(radio(`3`))
  })

  it("shows a refused page, or a refusal of no field, under the form", async () => {
    await draw({ errors: { fields: { page: { code: `pattern` } } } })
    expect(find(`[data-e2e=feedback-dialog] form`).textContent).toContain(
      `isn't in the right format`,
    )
    await draw({ errors: { form: `Too many sends today.` } })
    expect(find(`[data-e2e=feedback-dialog] form`).textContent).toContain(`Too many sends today.`)
  })

  it("waits on Send while a send is on its way", async () => {
    await draw({ pending: true })
    expect(find(`[data-e2e=feedback-send]`).getAttribute(`aria-busy`)).toBe(`true`)
  })
})

describe("the name and picture shown with a quote", () => {
  const consent = () => find<HTMLInputElement>(`[data-e2e=feedback-may-quote]`)
  const name = () => find<HTMLInputElement>(`[data-e2e=feedback-quote-name]`)
  const picture = () => document.querySelector(`[data-e2e=feedback-quote-picture]`)
  const refused = { fields: { quoteName: { code: `maxLength`, values: { rule: 101 } } } }

  it("is absent without the consent, which says it is collapsed", async () => {
    await draw({ pictureUrl: `/p.webp` })
    expect(document.querySelector(`[data-e2e=feedback-quote-name]`)).toBeNull()
    expect(picture()).toBeNull()
    expect(consent().getAttribute(`aria-expanded`)).toBe(`false`)
    expect(consent().hasAttribute(`aria-controls`)).toBe(false)
  })

  it("asks for the name under the ticked consent, which points at it", async () => {
    await draw({ mayQuote: true, quoteName: `Maria Lopez` })
    expect(consent().getAttribute(`aria-expanded`)).toBe(`true`)
    const block = document.getElementById(consent().getAttribute(`aria-controls`)!)!
    expect(block.contains(name())).toBe(true)
    expect([name().value, name().getAttribute(`maxlength`), name().getAttribute(`autocomplete`)])
      .toEqual([`Maria Lopez`, `101`, `name`])
    expect(name().getAttribute(`dir`)).toBe(`auto`)
    expect(block.textContent).toContain(`Name to show (optional)`)
    expect(block.textContent).toContain(`Leave empty to be quoted without a name.`)
  })

  it("offers the picture, unticked, only when there is a ready one", async () => {
    await draw({ mayQuote: true })
    expect(picture()).toBeNull()
    await draw({ mayQuote: true, pictureUrl: `/p.webp` })
    const box = picture() as HTMLInputElement
    expect(box.checked).toBe(false)
    expect(box.closest(`label`)!.textContent).toContain(`Show my profile picture`)
    // Decorative: a face with no name, so the label reads as its words alone.
    expect(box.closest(`label`)!.querySelector(`img[alt=""], [aria-hidden="true"]`)).not.toBeNull()
    expect(box.closest(`label`)!.textContent).toBe(`Show my profile picture`)
  })

  it("reports the name typed and the picture ticked", async () => {
    const calls = await draw({ mayQuote: true, pictureUrl: `/p.webp` })
    name().value = `M.`
    await fire(name(), `input`)
    const box = picture() as HTMLInputElement
    box.checked = true
    await fire(box, `change`)
    expect([calls.names, calls.pictures]).toEqual([[`M.`], [true]])
  })

  it("shows a refused name under its field and focuses it", async () => {
    await draw({ mayQuote: true, errors: refused })
    const described = name().getAttribute(`aria-describedby`)!.split(` `)
    expect(described.map((id) => document.getElementById(id)?.textContent).join(` `))
      .toContain(`101`)
    expect(document.activeElement).toBe(name())
  })

  it("focuses the message and then the rating before a refused name", async () => {
    const message = { code: `required` }
    const rating = { code: `max`, values: { rule: 5 } }
    await draw({ mayQuote: true, errors: { fields: { ...refused.fields, message } } })
    expect(document.activeElement).toBe(find(`[data-e2e=feedback-message]`))
    await draw({ mayQuote: true, rating: 3, errors: { fields: { ...refused.fields, rating } } })
    expect(document.activeElement).toBe(radio(`3`))
  })

  it("keeps focus on the consent when unticking takes a refused name away", async () => {
    await draw({ mayQuote: true, errors: refused })
    consent().focus()
    await draw({ mayQuote: false, errors: refused })
    expect(document.querySelector(`[data-e2e=feedback-quote-name]`)).toBeNull()
    expect(document.activeElement === consent()).toBe(true)
  })

  it("scrolls the block into view on ticking, without a smooth scroll", async () => {
    const scrolled: unknown[] = []
    const proto = window.HTMLElement.prototype
    const real = proto.scrollIntoView
    proto.scrollIntoView = function (options?: unknown) {
      scrolled.push(options)
    }
    try {
      await draw()
      consent().checked = true
      await fire(consent(), `change`)
      await draw({ mayQuote: true })
      expect(scrolled).toEqual([{ block: `nearest`, behavior: `instant` }])
    } finally {
      proto.scrollIntoView = real
    }
  })

  it("is disabled with the rest of the form while a send is on its way", async () => {
    await draw({ mayQuote: true, pictureUrl: `/p.webp`, pending: true })
    expect(name().closest(`fieldset[disabled]`)).not.toBeNull()
    expect(picture()!.closest(`fieldset[disabled]`)).not.toBeNull()
  })
})

describe("the Send feedback dialog in en-XA", () => {
  it("shows no English outside the catalog", async () => {
    await draw({ errors: { form: `Feedback.failed` }, mayQuote: true, pictureUrl: `/p.webp` }, true)
    expect(englishLeft(document.body, [`1`, `2`, `3`, `4`, `5`])).toEqual([])
  })
})
