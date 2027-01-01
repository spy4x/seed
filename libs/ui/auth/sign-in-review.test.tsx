// deno-lint-ignore-file ui-text/no-literal
/**
 * The review of a person's other ways in after a password reset, driven in a browser DOM
 * (happy-dom): the notice, and the dialog in each of its states with where focus goes.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import type { SignInReview } from "@domain/identity"
import {
  SignInReviewDialog,
  type SignInReviewDialogProps,
  SignInReviewNotice,
} from "./sign-in-review.tsx"

const window = new Window({ url: `http://app.localhost/` })
const own = {
  document: globalThis.document,
  location: globalThis.location,
  FormData: globalThis.FormData,
  getComputedStyle: globalThis.getComputedStyle,
  CSS: globalThis.CSS,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    location: window.location,
    FormData: window.FormData,
    getComputedStyle: window.getComputedStyle.bind(window),
    CSS: window.CSS,
  })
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

const REVIEW: SignInReview = {
  resetAt: `2026-12-26T09:00:00.000Z`,
  methods: [
    {
      id: 12,
      kind: `passkey`,
      email: null,
      current: false,
      createdAt: `2026-12-03T09:00:00.000Z`,
      passkey: {
        name: `Laptop`,
        createdAt: `2026-12-03T09:00:00.000Z`,
        lastUsedAt: null,
      },
    },
    {
      id: 8,
      kind: `google`,
      email: `ada@example.com`,
      current: false,
      createdAt: `2026-11-12T09:00:00.000Z`,
    },
  ],
}

/** What the dialog asked of the app, in order. */
let asked: unknown[] = []

/** The page around the dialog, as the shell draws it: the notice while there is a review. */
function page(props: Partial<SignInReviewDialogProps> = {}): VNode {
  const dialog: SignInReviewDialogProps = {
    open: true,
    review: REVIEW,
    loading: false,
    loadFailed: false,
    pending: null,
    error: null,
    onRetry: () => void asked.push(`retry`),
    onAnswer: (answer, password) => void asked.push([answer, password]),
    onClose: () => void asked.push(`close`),
    navigate: (href) => void asked.push(href),
    ...props,
  }
  return (
    <main>
      {dialog.review && <SignInReviewNotice onReview={() => void asked.push(`review`)} />}
      <h1>Notes</h1>
      <SignInReviewDialog {...dialog} />
    </main>
  )
}

/** Draws the page, again when it is there already, as a change of the app's state does. */
async function show(props: Partial<SignInReviewDialogProps> = {}): Promise<void> {
  if (!root) {
    asked = []
    root = document.createElement(`div`)
    document.body.append(root)
  }
  await act(() => render(page(props), root!))
}

/** Opens the dialog from "Review", as the app does: the list is read again first. */
async function open(props: Partial<SignInReviewDialogProps> = {}): Promise<void> {
  await show({ open: false })
  find(`[data-e2e=sign-in-review-open]`).focus()
  await show({ ...props, loading: true })
  await show(props)
}

function find<T extends Element = HTMLElement>(selector: string): T {
  const element = document.querySelector(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element as unknown as T
}

const count = (selector: string) => document.querySelectorAll(selector).length
const dialogText = () => find(`dialog`).textContent ?? ``

async function dispatch(selector: string, event: unknown): Promise<void> {
  await act(async () => {
    find(selector).dispatchEvent(event as Event)
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

const click = (selector: string) =>
  dispatch(
    selector,
    new window.MouseEvent(`click`, { bubbles: true, cancelable: true, button: 0 }),
  )

async function typePassword(value: string): Promise<void> {
  find<HTMLInputElement>(PASSWORD).value = value
  await dispatch(PASSWORD, new window.Event(`input`, { bubbles: true }))
}

/** What has focus: its `data-e2e`, or its tag name when it has none. */
const focused = () =>
  document.activeElement?.getAttribute(`data-e2e`) ?? document.activeElement?.tagName

const PASSWORD = `[data-e2e=sign-in-review-password]`
const KEEP = `[data-e2e=sign-in-review-keep]`
const REMOVE = `[data-e2e=sign-in-review-remove]`

describe(`SignInReviewNotice`, () => {
  it(`says the other ways in still work, opens the review and cannot be dismissed`, async () => {
    await show({ open: false })

    const notice = find(`[data-e2e=sign-in-review-notice]`)
    expect(notice.textContent)
      .toContain(`You reset your password. There are still other ways into your account.`)
    expect([...notice.querySelectorAll(`button`)].map((button) => button.textContent))
      .toEqual([`Review`])
    await click(`[data-e2e=sign-in-review-open]`)
    expect(asked).toEqual([`review`])
  })
})

describe(`SignInReviewDialog`, () => {
  it(`opens on its text, with every way in, its day and what each answer does`, async () => {
    await open()

    expect(focused()).toBe(`sign-in-review-intro`)
    expect(find(`dialog h2`).textContent).toBe(`Other ways into your account`)
    expect(dialogText()).toContain(`Not sure? Remove it. You can add it again.`)
    expect(find(`[data-e2e=sign-in-review-intro] time`).getAttribute(`datetime`))
      .toBe(REVIEW.resetAt)
    const rows = [...document.querySelectorAll(`[data-e2e=sign-in-review-list] > li`)]
    expect(rows.map((row) => [
      row.querySelector(`bdi`)?.textContent,
      row.querySelector(`time`)?.getAttribute(`datetime`),
    ])).toEqual([
      [`Laptop`, `2026-12-03T09:00:00.000Z`],
      [`ada@example.com`, `2026-11-12T09:00:00.000Z`],
    ])
    expect(rows[0].textContent).toContain(`Passkey`)
    expect(rows[1].textContent).toContain(`Google`)
    // Nothing here says a way in cannot be removed: all of them can.
    expect(dialogText()).not.toContain(`only way to sign in`)
    expect(dialogText()).toContain(`Your password still works.`)
    expect(dialogText()).toContain(`Delete removed passkeys from your password manager too.`)
    expect(find<HTMLInputElement>(PASSWORD).autocomplete).toBe(`current-password`)
    expect(find(`label[for=sign-in-review-password]`).textContent).toContain(`Your new password`)
    expect(dialogText()).toContain(`Both choices need your password.`)
  })

  it(`reads the text, the link, the password, then "Keep all" and "Remove all"`, async () => {
    await open()

    const order = [...find(`dialog form`).querySelectorAll(`[data-e2e]`)]
      .map((element) => element.getAttribute(`data-e2e`))
      .filter((name) => name?.startsWith(`sign-in-review-`))
    expect(order).toEqual([
      `sign-in-review-intro`,
      `sign-in-review-list`,
      `sign-in-review-security`,
      `sign-in-review-password`,
      `sign-in-review-keep`,
      `sign-in-review-remove`,
    ])
    // Closing means later, so there is no Cancel; the header closes the dialog.
    expect([...document.querySelectorAll(`dialog form button`)].map((button) => button.textContent))
      .toEqual([`Keep all`, `Remove all`])
  })

  it(`says first that this device is signed out when it signed in with one of them`, async () => {
    const [passkey, google] = REVIEW.methods
    await open({ review: { ...REVIEW, methods: [{ ...passkey, current: true }, google] } })

    expect(dialogText()).toContain(`this one included. Sign in again with your password.`)
    expect(dialogText()).not.toContain(`Your password still works.`)
  })

  it(`shows one linked account without the link and without a word about passkeys`, async () => {
    await open({ review: { ...REVIEW, methods: [REVIEW.methods[1]] } })

    expect(count(`[data-e2e=sign-in-review-security]`)).toBe(0)
    expect(dialogText()).not.toContain(`password manager`)
    expect(dialogText()).not.toContain(`passkey`)
    const address = find(`[data-e2e=sign-in-method-email]`)
    expect(address.getAttribute(`dir`)).toBe(`ltr`)
    expect(address.innerHTML).toBe(`ada@<wbr>example.com`)
    expect(find(REMOVE).textContent).toBe(`Remove all`)
  })

  it(`lists the Telegram chat with the day it was linked, and says how to unlink it alone`, async () => {
    const chat = {
      id: 21,
      kind: `telegram`,
      current: false,
      createdAt: `2026-12-27T09:00:00.000Z`,
    } as const
    await open({ review: { ...REVIEW, methods: [chat, REVIEW.methods[1]] } })

    const row = find(`[data-e2e=sign-in-review-list] > li`)
    expect(row.textContent).toMatch(/^Telegram.*Linked/)
    expect(row.querySelector(`time`)?.getAttribute(`datetime`)).toBe(chat.createdAt)
    expect(find(`[data-e2e=sign-in-review-security]`).textContent)
      .toBe(`Manage sign-in methods in Security`)
    await show({ review: { ...REVIEW, methods: [chat, ...REVIEW.methods] } })
    const paragraphs = [...document.querySelectorAll(`dialog p`)].map((p) => p.textContent)
    expect(paragraphs).toContain(`Delete removed passkeys from your password manager too.`)
    expect(paragraphs).toContain(
      `This also unlinks your Telegram chat, which can act for you. To unlink only the chat, go to Notifications in your profile.`,
    )
    await show({ review: { ...REVIEW, methods: [chat] } })
    expect(dialogText()).toContain(
      `Removing unlinks your Telegram chat, which gets your notifications and can act for you. Your password still works. To use the chat again, link it in Notifications in your profile.`,
    )
    expect(dialogText()).not.toMatch(/device|sign in|Security|passkey/i)
    await show()
    expect(dialogText()).not.toContain(`Telegram`)
  })

  it(`offers no answer while the list is read, then moves focus to the text`, async () => {
    await open({ loading: true })

    expect(dialogText()).toContain(`Loading your sign-in methods…`)
    expect(count(`dialog form`)).toBe(0)

    await show()
    expect(focused()).toBe(`sign-in-review-intro`)
  })

  it(`offers no answer when the list could not be read, only "Try again"`, async () => {
    await open({ loading: true })
    await show({ loadFailed: true })

    expect(dialogText()).toContain(`Could not load your sign-in methods.`)
    expect(count(`dialog form`)).toBe(0)
    expect(focused()).toBe(`sign-in-review-retry`)
    await click(`[data-e2e=sign-in-review-retry]`)
    expect(asked).toEqual([`retry`])

    // The button stays while it reads again, so focus stays on it.
    await show({ loadFailed: true, loading: true })
    expect(focused()).toBe(`sign-in-review-retry`)
    await show()
    expect(focused()).toBe(`sign-in-review-intro`)
  })

  it(`requires the password and an explicit choice, leaving Enter in the field neutral`, async () => {
    await open()

    // The browser's own check stops an answer with no password.
    await click(KEEP)
    await click(REMOVE)
    expect(asked).toEqual([])
    expect(find<HTMLInputElement>(PASSWORD).required).toBe(true)

    await typePassword(`New-passw0rd`)
    find(PASSWORD).focus()
    for (let i = 0; i < 2; i++) {
      await dispatch(
        `dialog form`,
        new window.SubmitEvent(`submit`, { bubbles: true, cancelable: true }),
      )
      expect(focused()).toBe(`sign-in-review-password`)
    }
    expect(asked).toEqual([])
    expect(find(KEEP).getAttribute(`type`)).toBe(`button`)
    expect(find(REMOVE).getAttribute(`type`)).toBe(`button`)
  })

  for (const [pending, busy] of [[`keep`, `Saving…`], [`remove`, `Removing…`]] as const) {
    it(`focuses the intro before disabling the controls for ${pending}`, async () => {
      await open()
      await typePassword(`New-passw0rd`)
      const button = pending === `keep` ? KEEP : REMOVE
      find(button).focus()
      await click(button)
      expect(asked).toEqual([[pending, `New-passw0rd`]])
      expect(focused()).toBe(`sign-in-review-intro`)
      await show({ pending })
      expect(focused()).toBe(`sign-in-review-intro`)
      expect(dialogText()).toContain(busy)
      expect(find(`dialog fieldset`).hasAttribute(`disabled`)).toBe(true)
    })
  }

  it(`announces a wrong password on each answer and clears it on retry (#3749)`, async () => {
    await open()
    await typePassword(`Wrong-passw0rd`)
    const field = find(PASSWORD)
    const hint = field.getAttribute(`aria-describedby`)
    for (const pending of [`keep`, `remove`] as const) {
      await show({ pending })
      expect(field.getAttribute(`aria-invalid`)).toBeNull()
      expect(field.getAttribute(`aria-describedby`)).toBe(hint)
      await show({ error: { error: { reason: `PASSWORD_INVALID`, message: `Invalid password` } } })
      expect(field.getAttribute(`aria-invalid`)).toBe(`true`)
      const live = find(`dialog [aria-live=polite][id]`)
      expect(live.textContent).toBe(`Reason.PASSWORD_INVALID`)
      expect(field.getAttribute(`aria-describedby`)?.split(` `)).toEqual([live.id, hint])
      expect(document.querySelector(`dialog [role=alert]`)).toBeNull()
      expect(focused()).toBe(`sign-in-review-password`)
    }
  })

  it(`shows a general refusal above the answers without marking the password invalid`, async () => {
    await open()
    await typePassword(`Wrong-passw0rd`)
    find(REMOVE).focus()
    await show({ pending: `remove` })
    await show({ error: { text: `Try again later` } })
    expect(find(PASSWORD).getAttribute(`aria-invalid`)).toBeNull()

    const alert = find(`dialog [role=alert]`)
    expect(alert.textContent).toBe(`Try again later`)
    // Between the field and the buttons.
    expect(find(PASSWORD).compareDocumentPosition(alert) & 4).toBe(4)
    expect(alert.compareDocumentPosition(find(KEEP)) & 4).toBe(4)
    expect(find<HTMLInputElement>(PASSWORD).value).toBe(`Wrong-passw0rd`)
    expect(focused()).toBe(`sign-in-review-password`)
  })

  it(`closed without an answer returns focus to "Review" and forgets the password`, async () => {
    await open()
    await typePassword(`New-passw0rd`)
    await click(`dialog button[aria-label="Close"]`)
    expect(asked).toEqual([`close`])

    await show({ open: false })
    expect(focused()).toBe(`sign-in-review-open`)

    await show()
    expect(find<HTMLInputElement>(PASSWORD).value).toBe(``)
  })

  it(`goes to Security to remove only some, and closes`, async () => {
    await open()
    await click(`[data-e2e=sign-in-review-security]`)
    expect(asked).toEqual([`close`, `/profile/security`])
    await show({ open: false })
    expect(focused()).toBe(`H1`)

    await open()
    await show({ open: false })
    expect(focused()).toBe(`sign-in-review-open`)
  })

  it(`moves focus to the page's heading once nothing is left to review`, async () => {
    await open()
    await show({ open: false, review: null })

    expect(count(`[data-e2e=sign-in-review-notice]`)).toBe(0)
    expect(focused()).toBe(`H1`)
  })
})
