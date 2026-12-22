/**
 * `ConfirmSignUpView` in a browser DOM (happy-dom): "Create a new account" after a provider's
 * sign-in sends the kept invitation and reloads where the new account belongs. On an invite-only
 * server the used invitation's page is no destination, before or after a second factor
 * (spy4x/seed#1322).
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import { memoryStorage } from "@spy4x/platform/browser/storage"
import type { PendingSignUp } from "@domain/identity"
import { signUpMode } from "../state/demo.ts"
import { INVITATION_NEXT_KEY } from "../state/invitation-next.ts"
import { sessionState } from "../state/session.ts"
import { ConfirmSignUpView } from "./ConfirmSignUpView.tsx"

const window = new Window({ url: "http://app.localhost/" })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  getComputedStyle: globalThis.getComputedStyle,
  HTMLElement: globalThis.HTMLElement,
  fetch: globalThis.fetch,
  location: Object.getOwnPropertyDescriptor(globalThis, "location"),
  sessionStorage: Object.getOwnPropertyDescriptor(globalThis, "sessionStorage"),
}
let tabKept = memoryStorage()
// Where the view's reload went: `location.href` is only written.
let reloaded = { href: "" }
const signedOut = sessionState.value

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    FormData: window.FormData,
    getComputedStyle: window.getComputedStyle.bind(window),
    HTMLElement: window.HTMLElement,
  })
  Object.defineProperty(globalThis, "location", { configurable: true, get: () => reloaded })
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, get: () => tabKept })
})

afterAll(async () => {
  const { location, sessionStorage, ...rest } = own
  Object.assign(globalThis, rest)
  for (const [name, descriptor] of Object.entries({ location, sessionStorage })) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor)
    else delete (globalThis as Record<string, unknown>)[name]
  }
  await window.happyDOM.close()
})

let root: HTMLElement | null = null

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  document.body.innerHTML = ""
  root = null
  sessionState.value = signedOut
  signUpMode.value = `open`
  globalThis.fetch = own.fetch
  tabKept = memoryStorage()
  reloaded = { href: "" }
})

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

const PENDING: PendingSignUp = {
  provider: "google",
  email: "ada@example.com",
  name: "Ada",
  avatarUrl: null,
  expiresAt: "2026-12-20T12:00:00.000Z",
  unconfirmedAccount: false,
}

/**
 * Opens the page with `/invite/abc` kept, answers "Create a new account" with a pending second
 * factor (202) or a signed-in account (200), and gives the confirm request's body and where the
 * page reloaded to.
 */
async function create(mfa: boolean): Promise<{ body: unknown; href: string }> {
  tabKept.setItem(INVITATION_NEXT_KEY, "/invite/abc")
  let body: unknown = undefined
  globalThis.fetch = ((input: string, init?: RequestInit) => {
    const path = new URL(input, "http://app.localhost").pathname
    if (path === "/api/auth/sign-up/confirm") {
      body = JSON.parse(String(init?.body))
      return Promise.resolve(
        mfa
          ? Response.json({ secondFactor: "Pending" }, { status: 202 })
          : Response.json({ id: 1, email: "ada@example.com" }),
      )
    }
    return Promise.resolve(Response.json({ pending: PENDING }))
  }) as typeof fetch
  const { hook } = memoryLocation({ path: "/sign-up/confirm" })
  root = document.createElement("div")
  document.body.append(root)
  await act(() => render(<Router hook={hook}>{<ConfirmSignUpView />}</Router>, root!))
  await act(settle)
  const form = root.querySelector("[data-e2e=confirm-sign-up-create]")!.closest("form")!
  await act(async () => {
    form.dispatchEvent(
      new window.SubmitEvent("submit", { bubbles: true, cancelable: true }) as unknown as Event,
    )
    await settle()
  })
  await act(settle)
  return { body, href: reloaded.href }
}

describe("ConfirmSignUpView on an invitation (#1322)", () => {
  it("sends the kept invitation's token with the new account", async () => {
    expect((await create(false)).body).toEqual({ invitation: "abc" })
  })

  const rows: [`invite` | `open`, boolean, string][] = [
    [`invite`, true, "/totp?next=%2F"],
    [`invite`, false, "/"],
    [`open`, true, "/totp?next=%2Finvite%2Fabc"],
    [`open`, false, "/invite/abc"],
  ]
  for (const [mode, mfa, href] of rows) {
    it(`reloads onto ${href} on an ${mode} server ${mfa ? "with" : "without"} a second factor`, async () => {
      signUpMode.value = mode
      expect((await create(mfa)).href).toBe(href)
    })
  }
})
