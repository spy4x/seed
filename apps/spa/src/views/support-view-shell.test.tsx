/**
 * The read-only support view on the signed-in shell in a browser DOM (happy-dom): the banner, and
 * leaving from the banner, the account menu and the palette. The test answers the sign-out itself;
 * every other call the shell starts is refused, so it never reaches a server.
 */
import { effect } from "@preact/signals"
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, beforeEach, describe, it } from "@std/testing/bdd"
import { FakeTime } from "@std/testing/time"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import { type EmailStatus, type User, UserMFAStatus, UserRole } from "@domain/identity"
import { emailStore } from "../state/email.ts"
import { leaveGuard } from "../state/leave.ts"
import { type SessionState, sessionState, signOutChosen } from "../state/session.ts"
import { signInReviewStore } from "../state/sign-in-review.ts"
import { themeStore } from "../state/theme.ts"
import { toasts } from "../state/toasts.ts"
import { AppShell } from "./AppShell.tsx"
import { GuestTakenView } from "./GuestViews.tsx"
import { passTime } from "@ui/shell/clock-testing.ts"

const window = new Window({ url: `http://app.localhost/` })
const NAMES = [
  `document`,
  `location`,
  `history`,
  `getComputedStyle`,
  `requestAnimationFrame`,
  `cancelAnimationFrame`,
  `matchMedia`,
  `HTMLElement`,
  `Element`,
  `HTMLAnchorElement`,
  `HTMLInputElement`,
  `FormData`,
  `fetch`,
  `CSS`,
] as const
const own = Object.fromEntries(
  NAMES.map((name) => [name, (globalThis as Record<string, unknown>)[name]]),
)
const signedOut = sessionState.value
const UNPROVEN: EmailStatus = { email: `ada@example.com`, proven: false, pending: null }
const VIEW = { operatorId: 2, operatorName: `Grace Hopper` }
const USER: User = {
  id: 1,
  firstName: `Ada`,
  lastName: `Lovelace`,
  mfa: UserMFAStatus.NOT_CONFIGURED,
  role: UserRole.VIEWER,
  createdAt: new Date(`2026-10-01T00:00:00Z`),
  updatedAt: new Date(`2026-10-01T00:00:00Z`),
  deletedAt: null,
  lastLoginAt: new Date(`2026-10-01T00:00:00Z`),
}

/** What the server says to the next sign-out, and how many it was sent. */
let answers: () => Promise<Response>
let sent = 0
let guestSwitch: string[] = []

function answer(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = input instanceof Request ? input.url : String(input)
  if (url.endsWith(`/api/auth/guest/switch`)) {
    guestSwitch.push(init?.method ?? `GET`)
    return Promise.resolve(Response.json({
      switch: {
        method: `google`,
        maskedEmail: null,
        needsPassword: false,
        needsCode: false,
        groups: [],
        notes: 0,
      },
    }))
  }
  if (url.endsWith(`/api/auth/sign-out`)) {
    sent++
    return answers()
  }
  return Promise.resolve(Response.json({ error: { code: `NO`, message: `No` } }, { status: 503 }))
}

const ended = () => Promise.resolve(Response.json({ success: true }))
const broken = () => Promise.reject(new TypeError(`offline`))

let root: HTMLElement
let page: ReturnType<typeof memoryLocation>

beforeAll(() => {
  Object.assign(
    globalThis,
    Object.fromEntries(NAMES.map((name) => {
      if (name === `fetch`) return [name, answer]
      const value = (window as unknown as Record<string, unknown>)[name]
      return [
        name,
        typeof value === `function` && !/^[A-Z]/.test(name) ? value.bind(window) : value,
      ]
    })),
  )
})

beforeEach(() => {
  answers = ended
  sent = 0
  guestSwitch = []
  emailStore.status.value = UNPROVEN
})

afterEach(async () => {
  await act(() => render(null, root))
  root.remove()
  signInReviewStore.reset()
  emailStore.reset()
  sessionState.value = signedOut
  signOutChosen.value = false
  toasts.clear()
})

afterAll(async () => {
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

async function openShell(
  path = `/notes`,
  { viewAs = VIEW as SessionState["viewAs"] | null, user = USER, page: body = <h1>Page</h1> } = {},
): Promise<void> {
  sessionState.value = { ...signedOut, isReady: true, user, viewAs: viewAs ?? undefined }
  page = memoryLocation({ path, record: true })
  root = document.createElement(`div`)
  document.body.append(root)
  await act(() =>
    render(
      <Router hook={page.hook}>
        <AppShell user={user} wsStatus="open">
          {body}
        </AppShell>
      </Router>,
      root,
    )
  )
}

const find = (selector: string) => document.querySelector<HTMLElement>(selector)
const shows = (hook: string) => find(`[data-e2e=${hook}]`) !== null
const leaveButton = () => find(`[data-e2e=support-view-leave]`)!
const error = () => find(`[data-e2e=support-view-error]`)?.textContent

async function click(element: HTMLElement): Promise<void> {
  await act(async () => {
    element.click()
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

/** The three ways out. The palette's opens first; the menu's is in the DOM while closed. */
const ENTRIES: Record<string, () => Promise<void>> = {
  "the banner": () => click(leaveButton()),
  "the account menu": () => click(accountMenuSignOut()),
  "the palette": async () => {
    await searchFor(`sign out`)
    await click(paletteRow(`Sign out`))
  },
}

/** Opens the palette and types `text`. */
async function searchFor(text: string): Promise<void> {
  await click(find(`[data-e2e=search-root] button[aria-haspopup=dialog]`)!)
  const field = find(`[data-e2e=search] input`) as HTMLInputElement
  using time = new FakeTime()
  await act(async () => {
    field.value = text
    field.dispatchEvent(new window.Event(`input`, { bubbles: true }) as unknown as Event)
    await passTime(time, 300)
  })
}

function byText(selector: string, text: string): HTMLElement {
  const found = [...document.querySelectorAll<HTMLElement>(selector)]
    .find((element) => element.textContent?.trim() === text)
  if (!found) throw new Error(`no ${selector} reads ${text}`)
  return found
}

const accountMenuSignOut = () => byText(`[role=menuitem]`, `Sign out`)
const paletteRow = (text: string) => {
  const found = [...document.querySelectorAll<HTMLElement>(`[role=option]`)]
    .find((option) => option.textContent?.includes(text))
  if (!found) throw new Error(`the palette offers no ${text}`)
  return found
}

describe(`the support view on the shell`, () => {
  it(`comes before the guest, review and e-mail notices, on every page`, async () => {
    signInReviewStore.review.value = { resetAt: `2026-12-26T09:00:00.000Z`, methods: [] }
    for (const user of [USER, { ...USER, guestSince: new Date(`2026-10-01T00:00:00Z`) }]) {
      for (const path of [`/notes`, `/profile/account`]) {
        await openShell(path, { user })
        expect(shows(`support-view-banner`)).toBe(true)
        expect(shows(`guest-banner`)).toBe(false)
        expect(shows(`sign-in-review-notice`)).toBe(false)
        expect(shows(`email-banner`)).toBe(false)
        await act(() => render(null, root))
        root.remove()
      }
    }
    await openShell()
    expect(find(`[data-e2e=support-view-banner]`)!.textContent).toContain(`Ada Lovelace`)
  })

  it(`is absent from an ordinary session`, async () => {
    await openShell(`/notes`, { viewAs: null })
    expect(shows(`support-view-banner`)).toBe(false)
    expect(shows(`email-banner`)).toBe(true)
  })

  for (const [entry, press] of Object.entries(ENTRIES)) {
    it(`keeps the view after a failed leave from ${entry}, and a retry ends it`, async () => {
      answers = broken
      await openShell()
      await press()

      expect(sent).toBe(1)
      expect(sessionState.value.viewAs).toEqual(VIEW)
      expect(error()).toBe(`Could not leave the view. Check your connection and try again.`)
      expect(document.activeElement === leaveButton()).toBe(true)
      expect(page.history).toEqual([`/notes`])

      answers = ended
      await click(leaveButton())
      expect(sessionState.value.user).toBeNull()
      expect(page.history).toEqual([`/sign-in`])
    })
  }

  // The sign-in gate reads the address once the session is empty and would keep it as `next`.
  it(`is on plain sign-in by the time the session is cleared`, async () => {
    await openShell()
    const at: (string | undefined)[] = []
    const stop = effect(() => {
      if (!sessionState.value.user) at.push(page.history.at(-1))
    })
    await click(leaveButton())
    stop()
    expect(at).toEqual([`/sign-in`])
  })

  it(`sends one sign-out while leaving, whichever way out is pressed again`, async () => {
    const reply = Promise.withResolvers<Response>()
    answers = () => reply.promise
    await openShell()
    await click(leaveButton())
    await click(accountMenuSignOut())
    expect(leaveButton().textContent).toBe(`Leaving…`)
    expect(sent).toBe(1)
    await act(async () => {
      reply.resolve(Response.json({ success: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  })

  it(`says nothing and stays when another view replaced this one meanwhile`, async () => {
    const reply = Promise.withResolvers<Response>()
    answers = () => reply.promise
    await openShell()
    await click(leaveButton())
    await act(async () => {
      sessionState.value = { ...sessionState.value, viewAs: { ...VIEW, operatorId: 3 } }
      reply.resolve(Response.json({ success: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(error()).toBe(``)
    expect(page.history).toEqual([`/notes`])
  })

  it(`lands on plain sign-in when the session ended meanwhile`, async () => {
    const reply = Promise.withResolvers<Response>()
    answers = () => reply.promise
    await openShell()
    await click(leaveButton())
    await act(async () => {
      sessionState.value = { ...sessionState.value, user: null, viewAs: undefined }
      reply.reject(new TypeError(`offline`))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(page.history).toEqual([`/sign-in`])
  })

  it(`says the view is read-only when the palette is asked for a theme`, async () => {
    const before = themeStore.preference.value
    await openShell()
    await searchFor(`dark`)
    expect(find(`dialog[open]`) !== null).toBe(true)
    await click(paletteRow(`ark`))
    expect(themeStore.preference.value).toBe(before)
    expect(toasts.list.value.map((toast) => toast.dataE2E)).toEqual([`view-only`])
    expect(find(`dialog[open]`) === null).toBe(true)
  })

  it(`frees the page after a refused language, and the dialog opens again`, async () => {
    const openLanguages = () => click(find(`[role=menuitem][data-e2e$=-language]`)!)
    const dialogOpen = () => find(`dialog[data-e2e=language-dialog][open]`) !== null
    await openShell()
    await openLanguages()
    expect(dialogOpen()).toBe(true)
    expect(document.documentElement.style.overflow).toBe(`hidden`)

    await click(find(`dialog[data-e2e=language-dialog] [data-value=de]`)!)

    expect(toasts.list.value.map((toast) => toast.dataE2E)).toEqual([`view-only`])
    expect(dialogOpen()).toBe(false)
    expect(document.documentElement.style.overflow).toBe(``)
    await openLanguages()
    expect(dialogOpen()).toBe(true)
  })

  for (const choice of [`keep`, `move`, `delete`]) {
    it(`says the view is read-only when a guest's waiting switch is answered with ${choice}`, async () => {
      const guest = { ...USER, guestSince: new Date(`2026-12-01T00:00:00Z`) }
      await openShell(`/keep/taken`, { user: guest, page: <GuestTakenView /> })
      await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
      await click(find(`[name=choice][value=${choice}]`)!)
      await click(find(`[data-e2e=taken-submit]`)!)
      expect(guestSwitch).toEqual([`GET`])
      expect(page.history).toEqual([`/keep/taken`])
      expect(shows(`taken-error`) || shows(`taken-confirm`)).toBe(false)
      expect(toasts.list.value.map((toast) => toast.dataE2E)).toEqual([`view-only`])
    })
  }

  it(`asks nothing about unsaved text`, async () => {
    // A page with unsaved text holds every way through the guard until the person answers.
    const navigate = leaveGuard.navigate
    leaveGuard.navigate = () => {}
    try {
      await openShell()
      await click(accountMenuSignOut())
      expect(sent).toBe(1)
    } finally {
      leaveGuard.navigate = navigate
    }
  })
})
