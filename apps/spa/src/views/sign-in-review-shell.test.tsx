/**
 * The review of other ways in after a password reset, on the signed-in shell in a browser DOM
 * (happy-dom): when its notice shows, and where an answer leaves the person. The test answers the
 * review's calls itself; every other call the shell starts is refused, so it never reaches a server.
 */
import "@preact/signals"
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, beforeEach, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import {
  type EmailStatus,
  type SignInReview,
  type User,
  UserMFAStatus,
  UserRole,
} from "@domain/identity"
import { emailStore } from "../state/email.ts"
import { type SessionState, sessionState } from "../state/session.ts"
import { signInReviewStore } from "../state/sign-in-review.ts"
import { toasts } from "../state/toasts.ts"
import { AppShell } from "./AppShell.tsx"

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
  `FormData`,
  `fetch`,
  `CSS`,
] as const
const own = Object.fromEntries(
  NAMES.map((name) => [name, (globalThis as Record<string, unknown>)[name]]),
)
const signedOut = sessionState.value

const REVIEW: SignInReview = {
  resetAt: `2026-12-26T09:00:00.000Z`,
  methods: [{
    id: 8,
    kind: `google`,
    email: `ada@example.com`,
    current: false,
    createdAt: `2026-11-12T09:00:00.000Z`,
  }],
}
const UNPROVEN: EmailStatus = { email: `ada@example.com`, proven: false, pending: null }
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

/** The API's reply to a review answer. */
let reply: { signedOut: boolean; alreadyEnded?: boolean }
let switchUser = false
let review = REVIEW

function answer(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = input instanceof Request ? input.url : String(input)
  if (!url.endsWith(`/api/auth/methods/review`)) {
    return Promise.resolve(
      Response.json({ error: { code: `NO`, message: `No` } }, { status: 503 }),
    )
  }
  const method = input instanceof Request ? input.method : init?.method
  if (method === `POST` && switchUser) {
    signInReviewStore.reset()
    sessionState.value = { ...sessionState.value, user: { ...USER, id: 2 } }
  }
  return Promise.resolve(Response.json(method === `POST` ? reply : { review }))
}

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
  reply = { signedOut: false }
  switchUser = false
  review = REVIEW
  emailStore.status.value = UNPROVEN
  signInReviewStore.review.value = REVIEW
})

afterEach(async () => {
  await act(() => render(null, root))
  root.remove()
  signInReviewStore.reset()
  emailStore.reset()
  toasts.clear()
  sessionState.value = signedOut
})

afterAll(async () => {
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

async function openShell(
  path = `/profile/account`,
  viewAs?: SessionState["viewAs"],
): Promise<void> {
  sessionState.value = { ...signedOut, isReady: true, user: USER, viewAs }
  page = memoryLocation({ path, record: true })
  root = document.createElement(`div`)
  document.body.append(root)
  await act(() =>
    render(
      <Router hook={page.hook}>
        <AppShell user={USER} wsStatus="open">
          <h1>Page</h1>
        </AppShell>
      </Router>,
      root,
    )
  )
}

const shows = (hook: string) => document.querySelector(`[data-e2e=${hook}]`) !== null

async function press(hook: string): Promise<void> {
  await act(async () => {
    document.querySelector<HTMLElement>(`[data-e2e=${hook}]`)!.click()
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

/** Opens the review, types the password and chooses an answer. */
async function answerReview(choice: `keep` | `remove`): Promise<void> {
  await press(`sign-in-review-open`)
  const input = document.querySelector<HTMLInputElement>(`[data-e2e=sign-in-review-password]`)!
  await act(async () => {
    input.value = `New-passw0rd`
    input.dispatchEvent(new window.Event(`input`, { bubbles: true }) as unknown as Event)
    await Promise.resolve()
  })
  await press(`sign-in-review-${choice}`)
}

describe(`the sign-in review on the shell`, () => {
  it(`comes before the e-mail notice, on profile pages too`, async () => {
    for (const path of [`/profile/account`, `/groups`]) {
      await openShell(path)
      expect(shows(`sign-in-review-notice`)).toBe(true)
      expect(shows(`email-banner`)).toBe(false)
      await act(() => render(null, root))
      root.remove()
    }
    await openShell(`/groups`)
    await act(() => signInReviewStore.reset())
    expect(shows(`sign-in-review-notice`)).toBe(false)
    expect(shows(`email-banner`)).toBe(true)
  })

  it(`is not offered to an operator viewing as the person`, async () => {
    await openShell(undefined, { operatorId: 2, operatorName: `Grace` })
    expect(shows(`sign-in-review-notice`)).toBe(false)
  })

  it(`reports only the chat unlink when there were no sign-ins to remove`, async () => {
    review = {
      ...REVIEW,
      methods: [{
        id: 21,
        kind: `telegram`,
        current: false,
        createdAt: REVIEW.resetAt,
      }],
    }
    await openShell()
    await answerReview(`remove`)
    expect(toasts.list.value.map((toast) => toast.body))
      .toEqual([`Your Telegram chat was unlinked. Your password still works.`])
  })

  it(`says where to remove access later after keeping it`, async () => {
    await openShell()
    await answerReview(`keep`)
    expect(toasts.list.value.map((toast) => toast.body))
      .toEqual([`You can remove any of these anytime in your profile.`])
  })

  it(`ends the notice and says what was removed`, async () => {
    await openShell()
    await answerReview(`remove`)

    expect(shows(`sign-in-review-notice`)).toBe(false)
    expect(toasts.list.value.map((toast) => [toast.title, toast.body])).toEqual([[
      `Removed from your account`,
      `The devices that signed in this way were signed out. Your password still works.`,
    ]])
    expect(sessionState.value.user).toEqual(USER)
    expect(page.history).toEqual([`/profile/account`])
  })

  it(`closes without a success message when another tab already answered`, async () => {
    reply = { signedOut: false, alreadyEnded: true }
    await openShell()
    await answerReview(`remove`)
    expect(toasts.list.value).toEqual([])
    expect(shows(`sign-in-review-password`)).toBe(false)
    expect(shows(`sign-in-review-notice`)).toBe(false)
    expect(sessionState.value.user).toEqual(USER)
    expect(page.history).toEqual([`/profile/account`])
  })

  it(`leaves the next session alone when the previous answer arrives`, async () => {
    reply = { signedOut: true }
    switchUser = true
    await openShell()
    await answerReview(`remove`)
    expect(sessionState.value.user?.id).toBe(2)
    expect(page.history).toEqual([`/profile/account`])
    expect(toasts.list.value).toEqual([])
  })

  it(`goes to plain sign-in, signed out, when this device was signed out too`, async () => {
    reply = { signedOut: true }
    await openShell()
    await answerReview(`remove`)

    expect(sessionState.value.user).toBe(null)
    expect(page.history?.at(-1)).toBe(`/sign-in`)
    expect(toasts.list.value.map((toast) => toast.body))
      .toEqual([`This device was signed out too. Sign in with your password.`])
  })
})
