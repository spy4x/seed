/**
 * The three pages of sign-in with a provider, drawn by the real views over a fake API in a
 * browser DOM (happy-dom): what each asks the API for, and what it shows for the answer. The
 * screens' own tests cannot show that a view makes its request at all. Also the sign-in page's
 * passkey autofill request, and when it starts again, and where the sign-up page shows a refused
 * bot-check token.
 */

import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { FakeTime } from "@std/testing/time"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import { Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import {
  BOT_CHECK_FIELD,
  BOT_CHECK_FIELD_CODE,
  OAUTH_NOTICES,
  type SignInMethod,
  UserMFAStatus,
} from "@domain/identity"
import { memoryStorage } from "@spy4x/platform/browser/storage"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import { languages } from "../i18n.ts"
import { startBotCheck } from "../state/bot-check.ts"
import { lastSignIn } from "../state/last-sign-in.ts"
import { sessionState } from "../state/session.ts"
import { signUpMode } from "../state/demo.ts"
import { toasts } from "../state/toasts.ts"
import { configureAnalytics } from "../analytics.ts"
import { AuthView } from "./AuthView.tsx"
import { KeepView } from "./GuestViews.tsx"
import { ConfirmSignUpView } from "./ConfirmSignUpView.tsx"
import { ProfileView } from "./ProfileView.tsx"
import { emailStore } from "../state/email.ts"

const window = new Window({ url: "http://app.localhost/" })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  getComputedStyle: globalThis.getComputedStyle,
  CSS: globalThis.CSS,
  HTMLElement: globalThis.HTMLElement,
  location: globalThis.location,
  fetch: globalThis.fetch,
  localStorage: Object.getOwnPropertyDescriptor(globalThis, "localStorage"),
  sessionStorage: Object.getOwnPropertyDescriptor(globalThis, "sessionStorage"),
}
/** What the browser keeps: memory, never the real `localStorage`, which lasts between runs. */
let kept = memoryStorage()
/** What the tab keeps, as `sessionStorage`. */
let tabKept = memoryStorage()
const signedOut = sessionState.value

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    FormData: window.FormData,
    getComputedStyle: window.getComputedStyle.bind(window),
    CSS: window.CSS,
    // The sign-up form checks a field with `instanceof HTMLElement` when it moves focus.
    HTMLElement: window.HTMLElement,
    location: window.location,
  })
  Object.defineProperty(globalThis, "localStorage", { configurable: true, get: () => kept })
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, get: () => tabKept })
})

afterAll(async () => {
  const { localStorage, sessionStorage, ...rest } = own
  Object.assign(globalThis, rest)
  if (localStorage) Object.defineProperty(globalThis, "localStorage", localStorage)
  if (sessionStorage) Object.defineProperty(globalThis, "sessionStorage", sessionStorage)
  await window.happyDOM.close()
})

let root: HTMLElement | null = null

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  document.body.innerHTML = ""
  root = null
  sessionState.value = signedOut
  globalThis.fetch = own.fetch
  kept = memoryStorage()
  tabKept = memoryStorage()
  toasts.clear()
})

/** Lets the pending requests answer and the page draw what they changed. */
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 250))

/**
 * An API that answers each `METHOD /path` in `routes` with its status and body, and anything else
 * with `other` (an empty 200 unless given). Returns the calls it received, in order.
 */
function api(
  routes: Record<string, [number, unknown]>,
  other: [number, unknown] = [200, {}],
  /** Receives the JSON body of each call that sent one, by the call's name. */
  bodies: Record<string, unknown> = {},
): string[] {
  const calls: string[] = []
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input, "http://app.localhost")
    const call = `${init?.method ?? "GET"} ${url.pathname}`
    calls.push(call)
    if (typeof init?.body === "string") bodies[call] = JSON.parse(init.body)
    const [status, body] = routes[call] ?? other
    return Promise.resolve(Response.json(body, { status }))
  }) as typeof fetch
  return calls
}

/** The view at `path`, with a router that records where the app went. */
async function open(path: string, view: VNode) {
  // The query string comes with the hook: the router takes its search hook from it.
  const { hook, history } = memoryLocation({ path, record: true })
  root = document.createElement("div")
  document.body.append(root)
  await act(() => render(<Router hook={hook}>{view}</Router>, root!))
  await settle()
  return history
}

function text(selector: string): string {
  const element = document.querySelector(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element.textContent ?? ""
}

async function press(selector: string): Promise<void> {
  const element = document.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  element.dispatchEvent(
    new window.MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      button: 0,
    }) as unknown as Event,
  )
  await settle()
}

/** Types `value` into the field, as a person does. */
async function type(selector: string, value: string): Promise<void> {
  const field = document.querySelector<HTMLInputElement>(selector)
  if (!field) throw new Error(`nothing matches ${selector}`)
  field.value = value
  field.dispatchEvent(new window.Event("input", { bubbles: true }) as unknown as Event)
  await settle()
}

/** Submits the form around `selector`, as pressing its button does. */
async function submit(selector: string): Promise<void> {
  const form = document.querySelector(selector)?.closest("form")
  if (!form) throw new Error(`${selector} is in no form`)
  form.dispatchEvent(
    new window.SubmitEvent("submit", { bubbles: true, cancelable: true }) as unknown as Event,
  )
  await settle()
}

const waiting = {
  provider: "google",
  email: "ada@example.com",
  expiresAt: "2026-11-04T08:10:00.000Z",
  unconfirmedAccount: true,
}

describe("the sign-in page", () => {
  it("offers the providers the API says are on", async () => {
    const calls = api({ "GET /api/auth/providers": [200, { providers: ["github"] }] })

    await open("/sign-in", <AuthView screen="sign-in" />)

    expect(calls).toContain("GET /api/auth/providers")
    expect(text("[data-e2e=provider-github]")).toBe("Continue with GitHub")
    expect(document.querySelectorAll("[data-e2e=provider-google]").length).toBe(0)
  })

  it("says how the person last signed in here, and forgets it on request", async () => {
    api({})
    lastSignIn.remember("github", "ada@example.com")

    await open("/sign-in", <AuthView screen="sign-in" />)
    expect(text("[data-e2e=last-sign-in] span"))
      .toBe("Last time you signed in with GitHub (a***@example.com).")

    await press("[data-e2e=last-sign-in-forget]")

    expect(lastSignIn.read()).toBe(null)
    expect(document.querySelectorAll("[data-e2e=last-sign-in]").length).toBe(0)
    // Opened again, the page has nothing to say.
    await act(() => render(null, root!))
    await open("/sign-in", <AuthView screen="sign-in" />)
    expect(document.querySelectorAll("[data-e2e=last-sign-in]").length).toBe(0)
    expect(document.querySelectorAll("[data-e2e=last-sign-in-forgotten]").length).toBe(0)
  })

  it("says nothing about a last sign-in on a browser that remembers none", async () => {
    api({})

    await open("/sign-in", <AuthView screen="sign-in" />)

    expect(document.querySelectorAll("[data-e2e=last-sign-in]").length).toBe(0)
  })

  it("says why a provider sign-in that came back with a notice did not work", async () => {
    api({})

    await open("/sign-in?oauth=failed", <AuthView screen="sign-in" />)
    expect(document.body.textContent).toContain(OAUTH_NOTICES.failed)
  })

  it("says to wait when the provider sign-in was sent back by the rate limit", async () => {
    api({})

    await open("/sign-in?oauth=busy", <AuthView screen="sign-in" />)
    expect(document.body.textContent).toContain(OAUTH_NOTICES.busy)
  })

  it("says the server cannot be reached and lets the person try again (#1690)", async () => {
    api({})
    const answer = globalThis.fetch
    globalThis.fetch =
      ((input: RequestInfo | URL, init?: RequestInit) =>
        String(input).endsWith("/api/auth/password/check")
          ? Promise.reject(new TypeError("Failed to fetch"))
          : answer(input, init)) as typeof fetch
    await open("/sign-in", <AuthView screen="sign-in" />)

    await type("[data-e2e=auth-form-login]", "ada@example.com")
    await type("[data-e2e=auth-form-password]", "secret-pass")
    await submit("[data-e2e=auth-form-login]")

    expect(document.body.textContent).toContain("Can't reach the server. Try again.")
    const button = document.querySelector<HTMLButtonElement>("[data-e2e=auth-form-submit]")
    expect(button?.disabled).toBe(false)
  })
})

describe("the question before a provider creates an account", () => {
  it("shows the sign-up the API holds, with its warning", async () => {
    const calls = api({ "GET /api/auth/sign-up/pending": [200, { pending: waiting }] })

    await open("/sign-up/confirm", <ConfirmSignUpView />)

    expect(calls).toEqual(["GET /api/auth/sign-up/pending"])
    expect(text("[data-e2e=confirm-sign-up-email]")).toBe("ada@example.com")
    expect(text("[data-e2e=confirm-sign-up-unconfirmed]")).toContain("never verified it")
  })

  it("says there is nothing to confirm when the API holds no sign-up", async () => {
    api({ "GET /api/auth/sign-up/pending": [200, { pending: null }] })

    await open("/sign-up/confirm", <ConfirmSignUpView />)

    expect(text("[data-e2e=confirm-sign-up-gone]")).toContain("Nothing to confirm")
  })

  it("tells the API when the person goes back, then opens the sign-in page", async () => {
    const calls = api({ "GET /api/auth/sign-up/pending": [200, { pending: waiting }] })
    const history = await open("/sign-up/confirm", <ConfirmSignUpView />)

    await press("[data-e2e=confirm-sign-up-back]")

    expect(calls.slice(1)).toEqual(["POST /api/auth/sign-up/cancel"])
    expect(history.at(-1)).toBe("/sign-in")
  })

  it("asks the API to create the account, and shows its reason when it refuses", async () => {
    const calls = api({
      "GET /api/auth/sign-up/pending": [200, { pending: waiting }],
      "POST /api/auth/sign-up/confirm": [400, { error: "This took too long." }],
    })
    const history = await open("/sign-up/confirm", <ConfirmSignUpView />)

    await press("[data-e2e=confirm-sign-up-create]")

    expect(calls.slice(1)).toEqual(["POST /api/auth/sign-up/confirm"])
    expect(text("[data-e2e=confirm-sign-up-error]")).toContain("This took too long.")
    expect(history.at(-1)).toBe("/sign-up/confirm")
  })
})

describe("the bot check on the sign-up page", () => {
  afterEach(() => startBotCheck(undefined))

  it("shows a refused token from Email me a sign-up code on the sign-up page's widget", async () => {
    startBotCheck(`1x00000000000000000000AA`)
    api({
      "POST /api/auth/code": [400, {
        error: {
          code: `bad_request`,
          message: `Confirm you are a person and try again.`,
          fields: { [BOT_CHECK_FIELD]: { code: BOT_CHECK_FIELD_CODE } },
        },
      }],
    })
    // The app's own catalog, which holds the refusal's sentence.
    await open(
      "/sign-up",
      <I18nContext.Provider value={languages.translator.value}>
        <AuthView screen="sign-up" />
      </I18nContext.Provider>,
    )
    await type("input[name=email]", "ada@example.com")
    await press("[data-e2e=link-sign-up]")

    expect(text("[aria-label='Bot check']")).toContain(`Confirm you are a person, then try again.`)
  })
})

describe("a sign-up from an invitation link", () => {
  afterEach(() => {
    signUpMode.value = `open`
  })

  const invited = `/sign-up?next=${encodeURIComponent("/invite/AbC_9")}`

  it("sends the invitation with the password sign-up", async () => {
    const bodies: Record<string, unknown> = {}
    api({}, [200, { success: true }], bodies)
    await open(invited, <AuthView screen="sign-up" />)

    await type("input[name=email]", "ann@example.com")
    await type("input[name=password]", "long-enough-password")
    await submit("input[name=email]")

    expect(bodies["POST /api/auth/password/sign-up"]).toMatchObject({ invitation: "AbC_9" })
  })

  it("sends no invitation with a sign-up opened without one", async () => {
    const bodies: Record<string, unknown> = {}
    api({}, [200, { success: true }], bodies)
    await open("/sign-up?next=%2Fnotes", <AuthView screen="sign-up" />)

    await type("input[name=email]", "ann@example.com")
    await type("input[name=password]", "long-enough-password")
    await submit("input[name=email]")

    expect(bodies["POST /api/auth/password/sign-up"]).not.toHaveProperty("invitation")
  })

  it("brings the invitation through a provider's round trip to the account it creates", async () => {
    api({})
    await open(invited, <AuthView screen="sign-up" />)
    await act(() => render(null, root!))

    const bodies: Record<string, unknown> = {}
    const message = "New accounts on this server are by invitation. Ask a member to invite you."
    api(
      {
        "GET /api/auth/sign-up/pending": [200, { pending: waiting }],
        "POST /api/auth/sign-up/confirm": [403, {
          error: { code: "forbidden", reason: "SIGN_UP_CLOSED", message },
        }],
      },
      [200, {}],
      bodies,
    )
    const history = await open("/sign-up/confirm", <ConfirmSignUpView />)
    await press("[data-e2e=confirm-sign-up-create]")

    expect(bodies["POST /api/auth/sign-up/confirm"]).toEqual({ invitation: "AbC_9" })
    // The server's refusal shows as it is, and the page stays.
    expect(text("[data-e2e=confirm-sign-up-error]")).toContain(message)
    expect(history.at(-1)).toBe("/sign-up/confirm")

    await press("[data-e2e=confirm-sign-up-back]")
    expect(history.at(-1)).toBe(`/sign-in?next=${encodeURIComponent("/invite/AbC_9")}`)
  })

  it("forgets the invitation once a sign-in page is opened without one", async () => {
    api({})
    await open(invited, <AuthView screen="sign-up" />)
    await act(() => render(null, root!))
    await open("/sign-in", <AuthView screen="sign-in" />)
    await act(() => render(null, root!))

    const bodies: Record<string, unknown> = {}
    api(
      {
        "GET /api/auth/sign-up/pending": [200, { pending: waiting }],
        "POST /api/auth/sign-up/confirm": [400, { error: "This took too long." }],
      },
      [200, {}],
      bodies,
    )
    await open("/sign-up/confirm", <ConfirmSignUpView />)
    await press("[data-e2e=confirm-sign-up-create]")

    expect(bodies).not.toHaveProperty("POST /api/auth/sign-up/confirm")
  })

  it("hides the sign-up form on an invite-only server without an invitation", async () => {
    signUpMode.value = `invite`
    api({ "GET /api/auth/providers": [200, { providers: ["google"] }] })
    await open("/sign-up", <AuthView screen="sign-up" />)

    expect(document.querySelector("form")).toBeNull()
    expect(document.querySelector("[data-e2e=provider-google]")).toBeNull()
    expect(text("[data-e2e=invite-only]")).toContain("by invitation")
  })
})

describe("the profile page", () => {
  const google: SignInMethod = {
    id: 8,
    kind: "google",
    email: "gia@example.com",
    current: true,
    canUnlink: false,
  }

  it("reads the account's sign-in methods and lists them", async () => {
    // Every other read of the page fails, which each of its sections must survive anyway.
    const calls = api(
      {
        "GET /api/auth/methods": [200, {
          methods: [google],
          available: ["github"],
          providerProofUntil: null,
        }],
      },
      [503, { error: "down" }],
    )
    sessionState.value = {
      ...signedOut,
      isReady: true,
      user: {
        id: 1,
        firstName: "Gia",
        lastName: "",
        mfa: UserMFAStatus.NOT_CONFIGURED,
      } as NonNullable<typeof signedOut.user>,
    }

    await open("/profile/security", <ProfileView section="security" />)

    expect(calls).toContain("GET /api/auth/methods")
    expect(text("[data-e2e=sign-in-method-google]")).toContain("gia@example.com")
    expect(text("[data-e2e=sign-in-method-link-github]")).toBe("Link GitHub")
    // An account without a password is offered a first one.
    expect(text("[data-e2e=password-none]")).toBe("None. You sign in with Google.")
    expect(text("[data-e2e=password-open]")).toBe("Set password")
  })

  /** Signed in as an account made with Google, whose sign-in confirms until `proofUntil`. */
  const signedInWithGoogle = (proofUntil: string | null): Record<string, [number, unknown]> => {
    sessionState.value = {
      ...signedOut,
      isReady: true,
      user: {
        id: 1,
        firstName: "Gia",
        lastName: "",
        mfa: UserMFAStatus.NOT_CONFIGURED,
      } as NonNullable<typeof signedOut.user>,
    }
    return {
      "GET /api/auth/methods": [200, {
        methods: [google],
        available: [],
        providerProofUntil: proofUntil,
      }],
      "GET /api/auth/email": [200, { email: "gia@example.com", proven: true, pending: null }],
      "GET /api/auth/account/deletion": [200, { blockers: [] }],
    }
  }
  const SOON = "2999-01-01T00:00:00.000Z"
  const LONG_AGO = "2020-01-01T00:00:00.000Z"

  it("deletes an account with no password without sending one, after a Google sign-in a moment ago", async () => {
    const bodies: Record<string, unknown> = {}
    const calls = api(
      {
        ...signedInWithGoogle(SOON),
        "POST /api/auth/account/delete": [200, { deleteAfter: "2026-11-12T00:00:00.000Z" }],
      },
      [503, { error: "down" }],
      bodies,
    )
    await open("/profile/danger-zone", <ProfileView section="danger-zone" />)

    await press("[data-e2e=account-delete-open]")
    await submit("[data-e2e=account-delete-submit]")

    expect(calls).toContain("POST /api/auth/account/delete")
    expect(bodies["POST /api/auth/account/delete"]).toEqual({})
  })

  it("sets the first password of an account with none and reads its sign-in methods again", async () => {
    const bodies: Record<string, unknown> = {}
    const calls = api(
      { ...signedInWithGoogle(SOON), "POST /api/auth/password/set": [200, { success: true }] },
      [503, { error: "down" }],
      bodies,
    )
    await open("/profile/security", <ProfileView section="security" />)

    await press("[data-e2e=password-open]")
    await type("[data-e2e=password-new]", "battery-staple")
    await submit("[data-e2e=password-new]")

    expect(bodies["POST /api/auth/password/set"]).toEqual({ newPassword: "battery-staple" })
    expect(calls.filter((call) => call === "GET /api/auth/methods").length).toBe(2)
    expect(calls).not.toContain("POST /api/auth/password/change")
  })

  it("sends the authenticator code with a first password while two-factor is on", async () => {
    const bodies: Record<string, unknown> = {}
    const routes = signedInWithGoogle(SOON)
    sessionState.value = {
      ...sessionState.value,
      user: { ...sessionState.value.user!, mfa: UserMFAStatus.CONFIGURED },
    }
    const calls = api(
      { ...routes, "POST /api/auth/password/set": [200, { success: true }] },
      [503, { error: "down" }],
      bodies,
    )
    await open("/profile/security", <ProfileView section="security" />)
    await press("[data-e2e=password-open]")
    await type("[data-e2e=password-new]", "battery-staple")

    // Without the code nothing is sent, and the field says why.
    await submit("[data-e2e=password-new]")
    expect(calls).not.toContain("POST /api/auth/password/set")
    expect(text("[data-e2e=password-dialog]")).toContain(
      "Enter the code from your authenticator app",
    )

    await type("[data-e2e=password-otp]", "123456")
    await submit("[data-e2e=password-new]")
    expect(bodies["POST /api/auth/password/set"]).toEqual({
      newPassword: "battery-staple",
      otp: "123456",
    })
  })

  it("links a provider with the password typed in the dialog", async () => {
    const bodies: Record<string, unknown> = {}
    signedInWithGoogle(null)
    const password: SignInMethod = { ...google, id: 3, kind: "password" }
    api(
      {
        "GET /api/auth/methods": [200, {
          methods: [password],
          available: ["github"],
          providerProofUntil: null,
        }],
        // Refused, so the page is not left and the body can be read.
        "POST /api/auth/methods/github/link": [400, { error: "Invalid password" }],
      },
      [503, { error: "down" }],
      bodies,
    )
    await open("/profile/security", <ProfileView section="security" />)

    await press("[data-e2e=sign-in-method-link-github]")
    await type("[data-e2e=sign-in-method-link-password]", "Passw0rd!")
    await submit("[data-e2e=sign-in-method-link-password]")

    expect(bodies["POST /api/auth/methods/github/link"]).toEqual({ password: "Passw0rd!" })
    expect(text("[data-e2e=sign-in-method-link-dialog]")).toContain("Invalid password")
  })

  it("offers the way back to Google, and no form, once the sign-in is no longer recent", async () => {
    const calls = api(signedInWithGoogle(LONG_AGO), [503, { error: "down" }])
    await open("/profile/danger-zone", <ProfileView section="danger-zone" />)

    await press("[data-e2e=account-delete-open]")

    expect(text("[data-e2e=provider-proof-google]")).toBe("Sign in with Google again")
    expect(document.querySelectorAll("[data-e2e=account-delete-submit]").length).toBe(0)
    expect(calls).not.toContain("POST /api/auth/account/delete")
  })

  it("changes the address of an account with no password without sending one", async () => {
    const bodies: Record<string, unknown> = {}
    api(
      {
        ...signedInWithGoogle(SOON),
        "POST /api/auth/email/change": [200, { success: true, message: "A code is on its way." }],
      },
      [503, { error: "down" }],
      bodies,
    )
    emailStore.reset()
    await open("/profile/account", <ProfileView section="account" />)

    await press("[data-e2e=email-change-open]")
    expect(document.querySelectorAll("[data-e2e=email-password]").length).toBe(0)
    await type("[data-e2e=email-new]", "gia@new.example")
    await submit("[data-e2e=email-new]")

    expect(bodies["POST /api/auth/email/change"]).toEqual({ email: "gia@new.example" })
  })

  it("asks for no sign-in methods while nobody is signed in", async () => {
    const calls = api({})

    await open("/profile/security", <ProfileView section="security" />)

    expect(calls).not.toContain("GET /api/auth/methods")
  })

  it("says that a provider account linked a second time was linked already, not that it failed", async () => {
    api({})

    const history = await open(
      "/profile/security?oauth=link-exists",
      <ProfileView section="security" />,
    )

    expect(toasts.list.value.map((toast) => [toast.title, toast.body])).toEqual([
      ["Sign-in method already linked", OAUTH_NOTICES["link-exists"]],
    ])
    // Said once: the notice leaves the address, so a reload does not say it again.
    expect(history.at(-1)).toBe("/profile/security")
  })
})

describe("the keep page, back from a provider", () => {
  /** Turns the product events on with a fetch that records the names it was sent. */
  function recordEvents(): string[] {
    const names: string[] = []
    configureAnalytics(
      {
        origin: "https://stats.example.com",
        websiteId: "0199f1a2-0000-7000-8000-00000000e2e0",
      },
      ((_url: string, init?: RequestInit) => {
        names.push(JSON.parse(String(init?.body)).payload.name)
        return Promise.resolve(new Response("{}"))
      }) as unknown as typeof fetch,
    )
    return names
  }
  afterEach(() => configureAnalytics({}))

  it("sends signed-up once when the provider kept the guest's account, and clears the notice", async () => {
    api({})
    const names = recordEvents()

    const history = await open("/keep?oauth=kept", <KeepView />)

    expect(names).toEqual(["signed-up"])
    expect(history.at(-1)).toBe("/keep")
  })

  it("sends nothing when the provider refused", async () => {
    api({})
    const names = recordEvents()

    await open("/keep?oauth=failed", <KeepView />)

    expect(names).toEqual([])
  })

  it("sends nothing when the e-mail path comes back, which sent signed-up with its code", async () => {
    api({})
    const names = recordEvents()

    await open("/keep?kept=email", <KeepView />)

    expect(names).toEqual([])
  })
})

describe("the sign-in page's passkey autofill", () => {
  const renewal = 4.5 * 60_000

  /** The sign-in page in a browser with passkey autofill, and what that browser saw. */
  interface PasskeyPage {
    /** Whether the page has focus; `focus()` gives it back. */
    focused: boolean
    /** Autofill requests the page started. */
    started: number
    /** Autofill requests the page aborted. */
    aborted: number
    focus(): Promise<void>
    wait(ms: number): Promise<void>
    /** The browser turns the waiting autofill request down by itself. */
    refuse(): Promise<void>
    /** Presses "Sign in with a passkey", whose own device dialog stays open. */
    pressPasskeyButton(): Promise<void>
  }

  /**
   * Opens the sign-in page, with focus or without, in a browser that offers passkey autofill and
   * whose autofill requests wait until aborted, and hands it to `run`.
   */
  async function withPasskeyPage(focused: boolean, run: (page: PasskeyPage) => Promise<void>) {
    const time = new FakeTime()
    const page: PasskeyPage = {
      focused,
      started: 0,
      aborted: 0,
      async focus() {
        page.focused = true
        globalThis.dispatchEvent(new Event("focus"))
        await time.tickAsync(0)
      },
      async wait(ms) {
        await time.tickAsync(ms)
        // The renewed request asks the API for a challenge before it reaches the browser.
        await time.tickAsync(0)
      },
      async refuse() {
        refuseRequest?.(new DOMException("refused", "NotAllowedError"))
        await page.wait(0)
      },
      async pressPasskeyButton() {
        const button = [...document.querySelectorAll("button")].find((candidate) =>
          candidate.textContent === "Sign in with a passkey"
        )
        if (!button) throw new Error("no button labelled Sign in with a passkey")
        const click = new window.MouseEvent("click", { bubbles: true, button: 0 })
        button.dispatchEvent(click as unknown as Event)
        await page.wait(0)
      },
    }
    let refuseRequest: ((reason: unknown) => void) | undefined
    const hasFocus = Object.getOwnPropertyDescriptor(document, "hasFocus")
    const scope = globalThis as { PublicKeyCredential?: unknown }
    const credentials = Object.getOwnPropertyDescriptor(navigator, "credentials")
    scope.PublicKeyCredential = {
      parseCreationOptionsFromJSON: (options: unknown) => options,
      parseRequestOptionsFromJSON: (options: unknown) => options,
      isConditionalMediationAvailable: () => Promise.resolve(true),
    }
    Object.defineProperty(navigator, "credentials", {
      configurable: true,
      value: {
        create: () => Promise.resolve(null),
        get: ({ signal, mediation }: CredentialRequestOptions) => {
          // Only autofill requests count: the button's own request waits for the device dialog.
          const autofill = mediation === "conditional"
          if (autofill) page.started++
          return new Promise((_, reject) => {
            if (autofill) refuseRequest = reject
            signal?.addEventListener("abort", () => {
              if (autofill) page.aborted++
              reject(new DOMException("aborted", "AbortError"))
            })
          })
        },
      },
    })
    document.hasFocus = () => page.focused
    api({ "POST /api/auth/passkeys/sign-in/options": [200, { challenge: "c" }] })
    try {
      const { hook } = memoryLocation({ path: "/sign-in" })
      root = document.createElement("div")
      document.body.append(root)
      await act(() =>
        render(
          <Router hook={hook}>
            <AuthView screen="sign-in" />
          </Router>,
          root!,
        )
      )
      await time.tickAsync(0)
      await run(page)
      await act(() => render(null, root!))
      root = null
    } finally {
      time.restore()
      delete scope.PublicKeyCredential
      if (hasFocus) Object.defineProperty(document, "hasFocus", hasFocus)
      else delete (document as { hasFocus?: unknown }).hasFocus
      if (credentials) Object.defineProperty(navigator, "credentials", credentials)
      else delete (navigator as { credentials?: unknown }).credentials
    }
  }

  it("renews the waiting request on time while the page has focus", async () => {
    await withPasskeyPage(true, async (page) => {
      expect([page.started, page.aborted]).toEqual([1, 0])
      await page.wait(renewal)
      expect([page.started, page.aborted]).toEqual([2, 1])
    })
  })

  it("leaves the request alone in the background and renews it on focus", async () => {
    await withPasskeyPage(true, async (page) => {
      page.focused = false
      await page.wait(renewal * 3)
      // An abort here is what makes a password manager pull the tab to the front.
      expect([page.started, page.aborted]).toEqual([1, 0])
      await page.focus()
      expect([page.started, page.aborted]).toEqual([2, 1])
    })
  })

  it("starts the request in a background tab only once the tab gets focus", async () => {
    await withPasskeyPage(false, async (page) => {
      await page.wait(renewal)
      expect(page.started).toBe(0)
      await page.focus()
      expect([page.started, page.aborted]).toEqual([1, 0])
    })
  })

  it("aborts the waiting request once when the page closes and starts none later", async () => {
    await withPasskeyPage(true, async (page) => {
      await act(() => render(null, root!))
      expect([page.started, page.aborted]).toEqual([1, 1])
      await page.wait(renewal)
      expect(page.started).toBe(1)
    })
  })

  it("starts no autofill request while the device dialog of the button is open", async () => {
    await withPasskeyPage(true, async (page) => {
      await page.pressPasskeyButton()
      expect([page.started, page.aborted]).toEqual([1, 1])
      await page.wait(renewal)
      expect([page.started, page.aborted]).toEqual([1, 1])
    })
  })

  it("starts no request on focus after the browser refused one in the background", async () => {
    await withPasskeyPage(true, async (page) => {
      page.focused = false
      await page.wait(renewal)
      await page.refuse()
      await page.focus()
      expect(page.started).toBe(1)
    })
  })
})
