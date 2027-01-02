/**
 * The profile page wired to the app's stores, in a browser DOM (happy-dom): which section an
 * address opens, the e-mail code a link asks for, and that the first-steps card is not here but on
 * the notes list (`NotesView.test.tsx`). Every read the page starts gets a refusal, so the page
 * never reaches a server.
 */
import "@preact/signals"
import { signal } from "@preact/signals"
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, beforeEach, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { Route, Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import { act } from "preact/test-utils"
import {
  type OnboardingStatus,
  PictureState,
  type SignInMethodsResponse,
  UserMFAStatus,
  UserRole,
} from "@domain/identity"
import { createTranslator } from "@spy4x/platform/universal/i18n"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import appDe from "@i18n/app/de.ts"
import { emailStore } from "../state/email.ts"
import { profileStore } from "../state/profile.ts"
import { onboardingStore } from "../state/onboarding.ts"
import { demoMode, demoSignUpUrl } from "../state/demo.ts"
import { clearSession, sessionState } from "../state/session.ts"
import { toasts } from "../state/toasts.ts"
import { ProfileView } from "./ProfileView.tsx"
import { configureModules } from "../modules.ts"
import { weeklyDigestCalls, weeklyDigestStore } from "../state/weekly-digest.ts"
import type { WeeklyDigestSetting, WeeklyDigestState } from "@domain/notifications"

const window = new Window({ url: "http://app.localhost/" })
const NAMES = [
  "document",
  "location",
  "history",
  "getComputedStyle",
  "requestAnimationFrame",
  "cancelAnimationFrame",
  "HTMLElement",
  "Element",
  "fetch",
  "CSS",
  "FormData",
] as const
const own = Object.fromEntries(
  NAMES.map((name) => [name, (globalThis as Record<string, unknown>)[name]]),
)
const signedOut = sessionState.value
const realStore = { ...onboardingStore }

const fresh: OnboardingStatus = {
  steps: {
    emailVerified: false,
    noteCreated: false,
    memberInvited: false,
    notificationsOn: false,
    twoFactorOn: false,
  },
  dismissed: false,
  tourSeen: false,
}

beforeAll(() => {
  // Preact draws into `document`, the router reads `location` and `history`, the library's tour
  // needs the rest (see `libs/ui/overview/onboarding.test.tsx`), and every read the page starts is refused.
  const refuse = () =>
    Promise.resolve(Response.json({ error: { code: "NO", message: "No" } }, { status: 503 }))
  Object.assign(
    globalThis,
    Object.fromEntries(NAMES.map((name) => {
      if (name === "fetch") return [name, refuse]
      const value = (window as unknown as Record<string, unknown>)[name]
      return [
        name,
        typeof value === "function" && !/^[A-Z]/.test(name) ? value.bind(window) : value,
      ]
    })),
  )
  // The card reads the server through the socket; here it gets the answer of a new account.
  Object.assign(onboardingStore, {
    status: signal(fresh),
    visible: signal(true),
    open: () => Promise.resolve(),
    close: () => {},
  })
  sessionState.value = {
    ...signedOut,
    isReady: true,
    user: {
      id: 1,
      firstName: "Ada",
      lastName: "Lovelace",
      mfa: UserMFAStatus.NOT_CONFIGURED,
      role: UserRole.VIEWER,
      createdAt: new Date("2026-10-01T00:00:00Z"),
      updatedAt: new Date("2026-10-01T00:00:00Z"),
      deletedAt: null,
      lastLoginAt: new Date("2026-10-01T00:00:00Z"),
    },
  }
})

afterAll(async () => {
  Object.assign(globalThis, own)
  Object.assign(onboardingStore, realStore)
  sessionState.value = signedOut
  await window.happyDOM.close()
})

let root: HTMLElement | null = null

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  root?.remove()
  root = null
  emailStore.reset()
  toasts.clear()
})

/** The view at `path`, with a router that records where the app went and can move it. */
async function open(path: string, view: VNode) {
  const { hook, history, navigate } = memoryLocation({ path, record: true })
  root = window.document.createElement("div") as unknown as HTMLElement
  window.document.body.appendChild(root as never)
  await act(() => render(<Router hook={hook}>{view}</Router>, root!))
  return { history, navigate, go: (to: string) => act(() => navigate(to)) }
}

/** The page as the app routes it, so a move between its addresses keeps it mounted. */
const ROUTED = (
  <Route path="/profile/:section?">
    {(params) => <ProfileView section={params.section} />}
  </Route>
)

/** The API's refusal of a first password on an account with no address. */
const PASSWORD_NEEDS_ADDRESS = `Add an email address first: you sign in with it.`

/** Lets the page's refused reads settle. */
const settle = () => act(() => new Promise((done) => setTimeout(done, 0)))

/** Types `value` into the field with this `data-e2e` hook, as a person would. */
const typeInto = (hook: string, value: string) =>
  act(() => {
    const input = root!.querySelector<HTMLInputElement>(`[data-e2e=${hook}]`)!
    input.value = value
    input.dispatchEvent(new window.Event("input", { bubbles: true }) as unknown as Event)
  })

/** Submits the form holding this hook; happy-dom sends no submit for a button's click. */
const submitAt = (hook: string) =>
  act(() => {
    root!.querySelector(`[data-e2e=${hook}]`)!.closest("form")!.dispatchEvent(
      new window.SubmitEvent("submit", { bubbles: true, cancelable: true }) as unknown as Event,
    )
  })

/** When the accounts here got their way in. */
const ADDED = "2026-10-12T09:00:00.000Z"

/** The sign-in methods of an account kept with a passkey, signed in with it a moment ago. */
const PASSKEY_ONLY: SignInMethodsResponse = {
  methods: [{
    id: 7,
    kind: "passkey",
    email: null,
    current: true,
    canUnlink: false,
    createdAt: ADDED,
  }],
  available: [],
  providerProofUntil: new Date(Date.now() + 4 * 60_000).toISOString(),
  emailLink: false,
}

/**
 * Answers the reads and calls this test names, by the end of their path, and refuses the rest as
 * the suite does. Returns the old `fetch`, for the test to put back.
 */
function answer(routes: Record<string, () => Response>): typeof fetch {
  const refuse = globalThis.fetch
  globalThis.fetch = (input, init) => {
    const url = String(input)
    const route = Object.keys(routes).find((path) => url.endsWith(path))
    return route ? Promise.resolve(routes[route]()) : refuse(input, init)
  }
  return refuse
}

/** Opens `/profile/account?verify` and confirms the mailed code, with `routes` answering. */
async function confirmCode(routes: Record<string, () => Response>) {
  emailStore.status.value = { email: "ada@example.com", proven: false, pending: null }
  const refuse = answer({
    "/api/auth/email/verify": () => Response.json({ message: "ok" }),
    "/api/auth/email": () =>
      Response.json({ email: "ada@example.com", proven: true, pending: null }),
    ...routes,
  })
  try {
    const opened = await open("/profile/account?verify", ROUTED)
    await settle()
    await typeInto("email-code", "Ab3_x-9Q")
    await submitAt("email-code")
    await settle()
    return opened
  } finally {
    globalThis.fetch = refuse
  }
}

describe("ProfileView", () => {
  for (const section of ["account", "security"]) {
    for (const url of [null, "", "https://app.example.com/sign-up"]) {
      it(`shows demo guests the reset and only configured signup in ${section} (${url})`, async () => {
        const session = sessionState.value
        try {
          demoMode.value = true
          demoSignUpUrl.value = url
          sessionState.value = {
            ...session,
            user: { ...session.user!, guestSince: new Date("2026-10-21T00:00:00Z") },
          }
          await open(`/profile/${section}`, ROUTED)
          const page = root!.querySelector("[data-e2e=settings-section]")!
          expect(page.querySelectorAll('a[href="/keep"]').length).toBe(0)
          expect(page.textContent).toContain("every day")
          expect(page.textContent).not.toContain("Keep your account")
          expect(page.textContent?.includes("doesn't transfer")).toBe(Boolean(url))
          const links = Array.from(page.querySelectorAll("a")).filter((a) =>
            a.textContent === "Create your real account"
          )
          expect(links.map((a) => a.getAttribute("href"))).toEqual(url ? [url] : [])
        } finally {
          sessionState.value = session
          demoMode.value = false
          demoSignUpUrl.value = null
        }
      })
    }
  }

  it("opens the section its address names, alone, and shows no first-steps card", async () => {
    await open("/profile/security", <ProfileView section="security" />)

    expect(root!.querySelector("[data-e2e=settings-heading]")?.textContent)
      .toBe("Sign-in and security")
    expect(root!.querySelector("[data-e2e=two-factor]")).not.toBe(null)
    expect(root!.querySelector("[data-e2e=danger-zone]")).toBe(null)
    expect(root!.querySelector("[data-e2e=onboarding]")).toBe(null)
  })

  it(`shows recovery codes only after successful setup and forgets them on leaving security`, async () => {
    const session = sessionState.value
    let accepted = false
    const refuse = answer({
      "/api/auth/totp/connect/start": () => Response.json({ qrcode: `<svg/>`, secret: `test` }),
      "/api/auth/totp/connect/finish": () =>
        accepted
          ? Response.json({ success: true, recoveryCodes: [`test code`] })
          : Response.json({ error: `Incorrect` }, { status: 400 }),
    })
    try {
      const { go } = await open(`/profile/security`, ROUTED)
      await settle()
      const list = () => root!.querySelector(`[data-e2e=recovery-codes]`)?.textContent
      await act(() => root!.querySelector<HTMLElement>(`[data-e2e=totp-start]`)!.click())
      await typeInto(`totp-start-password`, `long enough`)
      await submitAt(`totp-start-submit`)
      await settle()
      await typeInto(`totp-connect-otp`, `123456`)
      await submitAt(`totp-connect-finish`)
      await settle()
      expect(list()).toBeUndefined()
      accepted = true
      await submitAt(`totp-connect-finish`)
      await settle()
      expect(list()).toContain(`test code`)
      expect(document.activeElement?.getAttribute(`data-e2e`)).toBe(`recovery-heading`)
      await go(`/profile/account`)
      await go(`/profile/security`)
      expect(list()).toBeUndefined()
    } finally {
      globalThis.fetch = refuse
      sessionState.value = session
    }
  })

  it("lists the sections at /profile and draws Account in the column a phone hides", async () => {
    const { history } = await open("/profile", <ProfileView />)

    expect(root!.querySelector("[data-e2e=settings-nav]")).not.toBe(null)
    const column = root!.querySelector("[data-e2e=settings-section]")
    expect(column?.className).toContain("max-md:hidden")
    expect(column?.querySelector("[data-e2e=profile-name]")?.textContent).toBe("Ada Lovelace")
    expect(history.at(-1)).toBe("/profile")
  })

  it("opens the e-mail code when a link asks for it while Account stays on screen", async () => {
    emailStore.status.value = { email: "ada@example.com", proven: false, pending: null }
    const { go } = await open("/profile", ROUTED)
    const dialog = () =>
      root!.querySelector<HTMLDialogElement>("dialog[data-e2e=email-change-dialog]")
    expect(dialog()?.open ?? false).toBe(false)

    await go("/profile/account?verify")

    expect(dialog()?.open).toBe(true)
    expect(root!.querySelector("[data-e2e=email-code]")).not.toBe(null)
  })

  it("drops ?verify from the address, replacing it, once the code dialog has opened", async () => {
    emailStore.status.value = { email: "ada@example.com", proven: false, pending: null }
    const { history } = await open("/profile/account?verify", ROUTED)

    expect(root!.querySelector<HTMLDialogElement>("dialog[data-e2e=email-change-dialog]")?.open)
      .toBe(true)
    expect(history).toEqual(["/profile/account"])
  })

  it("keeps ?verify while the address is unread, and drops it once the dialog opens", async () => {
    const { history } = await open("/profile/account?verify", ROUTED)
    expect(history).toEqual(["/profile/account?verify"])

    await act(() => {
      emailStore.status.value = { email: "ada@example.com", proven: false, pending: null }
    })

    expect(root!.querySelector<HTMLDialogElement>("dialog[data-e2e=email-change-dialog]")?.open)
      .toBe(true)
    expect(history).toEqual(["/profile/account"])
  })

  it("leaves the address alone and the dialog shut when no link asks for it", async () => {
    const unproven = { email: "ada@example.com", proven: false, pending: null }
    emailStore.status.value = unproven
    const refuse = answer({ "/api/auth/email": () => Response.json(unproven) })
    try {
      const { history } = await open("/profile/account", ROUTED)
      await settle()

      // The row is drawn, so the dialog could open; it is not there while it is shut.
      expect(root!.querySelector("[data-e2e=email-code-open]")).not.toBe(null)
      const dialog = root!.querySelector<HTMLDialogElement>("dialog[data-e2e=email-change-dialog]")
      expect(dialog?.open ?? false).toBe(false)
      expect(history).toEqual(["/profile/account"])
    } finally {
      globalThis.fetch = refuse
    }
  })

  it("forgets the password typed in the e-mail dialog when the section changes and comes back", async () => {
    emailStore.status.value = { email: "ada@example.com", proven: true, pending: null }
    const { go } = await open("/profile/account", ROUTED)
    const click = (hook: string) =>
      act(() => root!.querySelector<HTMLElement>(`[data-e2e=${hook}]`)!.click())

    await click("email-change-open")
    await typeInto("email-password", "hunter2")
    expect(root!.querySelector<HTMLInputElement>("[data-e2e=email-password]")?.value)
      .toBe("hunter2")

    await go("/profile/security")
    await go("/profile/account")
    await click("email-change-open")

    expect(root!.querySelector<HTMLInputElement>("[data-e2e=email-password]")?.value).toBe("")
  })

  it("changes section with the e-mail dialog shut without breaking the page", async () => {
    emailStore.status.value = { email: "ada@example.com", proven: true, pending: null }
    const { go } = await open("/profile/account", ROUTED)

    await go("/profile/security")
    await go("/profile/account")

    expect(root!.querySelector("[data-e2e=email-change-open]")).not.toBe(null)
    expect(
      root!.querySelector<HTMLDialogElement>("dialog[data-e2e=email-change-dialog]")?.open ?? false,
    )
      .toBe(false)
  })

  it("offers Set password on the confirmed-email toast of an account with no password, back on Sign-in and security", async () => {
    const { history } = await confirmCode({
      "/api/auth/methods": () => Response.json(PASSKEY_ONLY),
    })

    const toast = toasts.list.value.find((entry) => entry.dataE2E === "email-verified")
    expect(toast?.action?.label).toBe("Set password")
    await act(() => toast!.action!.onAction())
    expect(history.at(-1)).toBe("/profile/security")
  })

  it("offers nothing more on the confirmed-email toast of an account with a password", async () => {
    await confirmCode({})

    const toast = toasts.list.value.find((entry) => entry.dataE2E === "email-verified")
    expect(toast).not.toBe(undefined)
    expect(toast?.action).toBe(undefined)
  })

  it("shows why the address is missing, with a retry, when it could not be read", async () => {
    const reads: string[] = []
    const refuse = globalThis.fetch
    globalThis.fetch = (input, init) => {
      reads.push(String(input))
      return refuse(input, init)
    }
    try {
      await open("/profile/account", <ProfileView section="account" />)
      await settle()

      expect(root!.querySelector("[data-e2e=email-unavailable] [role=alert]")?.textContent)
        .toBe("Could not load your email")
      const before = reads.filter((url) => url.endsWith("/api/auth/email")).length
      await act(() => root!.querySelector<HTMLElement>("[data-e2e=email-retry]")!.click())
      expect(reads.filter((url) => url.endsWith("/api/auth/email")).length).toBe(before + 1)
    } finally {
      globalThis.fetch = refuse
    }
  })

  it("shows a failed read of the sign-in methods with a retry that is busy while it reads them again", async () => {
    const reads: string[] = []
    const refuse = globalThis.fetch
    // The read the retry starts answers only when the test lets it, so the busy retry is drawn.
    let answerRetry = () => {}
    const retried = new Promise<void>((done) => answerRetry = done)
    globalThis.fetch = async (input, init) => {
      const url = String(input)
      reads.push(url)
      const methodReads = reads.filter((read) => read.endsWith("/api/auth/methods")).length
      if (url.endsWith("/api/auth/methods") && methodReads > 1) await retried
      return refuse(input, init)
    }
    try {
      await open("/profile/security", <ProfileView section="security" />)
      await settle()
      const methodReads = () => reads.filter((url) => url.endsWith("/api/auth/methods")).length
      const retry = () => root!.querySelector<HTMLElement>("[data-e2e=sign-in-methods-retry]")
      expect(methodReads()).toBe(1)
      expect(retry()?.parentElement?.querySelector("[role=alert]")).not.toBe(null)
      expect(retry()?.textContent).not.toContain("Loading sign-in methods")

      await act(() => retry()!.click())
      await settle()

      expect(methodReads()).toBe(2)
      expect(retry()?.textContent).toContain("Loading sign-in methods")
      await act(() => answerRetry())
      await settle()
      expect(retry()?.textContent).not.toContain("Loading sign-in methods")
    } finally {
      globalThis.fetch = refuse
    }
  })

  it("names the unlinked provider and explains what happened to its devices", async () => {
    const linked: SignInMethodsResponse = {
      ...PASSKEY_ONLY,
      methods: [
        ...PASSKEY_ONLY.methods,
        {
          id: 8,
          kind: "google",
          email: "ada@example.com",
          current: false,
          canUnlink: true,
          createdAt: ADDED,
        },
      ],
    }
    let methods = linked
    const refuse = answer({
      "/api/auth/methods": () => Response.json(methods),
      "/api/auth/methods/8": () => {
        methods = PASSKEY_ONLY
        return Response.json({ signedOut: false })
      },
    })
    try {
      await open("/profile/security", ROUTED)
      await settle()
      await act(() =>
        root!.querySelector<HTMLElement>("[data-e2e=sign-in-method-unlink-google]")!.click()
      )
      await submitAt("sign-in-method-unlink-submit")
      await settle()
      const toast = toasts.list.value.find((entry) => entry.dataE2E === "sign-in-method-unlinked")
      expect(toast?.title).toBe("Google unlinked")
      expect(toast?.body).toBe("The devices that signed in with it were signed out.")
    } finally {
      globalThis.fetch = refuse
    }
  })

  it("ends the wait and says the server is out of reach when the password change cannot be sent", async () => {
    const methods: SignInMethodsResponse = {
      methods: [{
        id: 3,
        kind: "password",
        email: "ada@example.com",
        current: true,
        canUnlink: false,
        createdAt: ADDED,
      }],
      available: [],
      providerProofUntil: null,
      emailLink: false,
    }
    const refuse = answer({ "/api/auth/methods": () => Response.json(methods) })
    const answered = globalThis.fetch
    globalThis.fetch = (input, init) =>
      String(input).endsWith("/api/auth/password/change")
        ? Promise.reject(new TypeError("Failed to fetch"))
        : answered(input, init)
    try {
      await open("/profile/security", <ProfileView section="security" />)
      await settle()
      await act(() => root!.querySelector<HTMLElement>("[data-e2e=password-open]")!.click())
      await typeInto("password-current", "the old password")
      await typeInto("password-new", "a long new password")
      await submitAt("password-new")
      await settle()

      const dialog = root!.querySelector<HTMLDialogElement>("dialog[data-e2e=password-dialog]")
      expect(dialog?.open).toBe(true)
      expect(dialog?.querySelector("[role=alert]")?.textContent)
        .toBe("Can't reach the server. Try again.")
      // The shared button marks a wait with `aria-busy`, never with `disabled`.
      expect(dialog?.querySelector("[data-e2e=password-save]")?.hasAttribute("aria-busy"))
        .toBe(false)
    } finally {
      globalThis.fetch = refuse
    }
  })

  it("keeps the first-password dialog open with the server's refusal in it (#463)", async () => {
    // An account kept with a passkey, two-factor on, no password and no address: the server
    // refuses the password, and the dialog must say why instead of closing as if it worked.
    const signedIn = sessionState.value
    sessionState.value = {
      ...signedIn,
      user: { ...signedIn.user!, mfa: UserMFAStatus.CONFIGURED },
    }
    const refuse = globalThis.fetch
    const methods: SignInMethodsResponse = {
      methods: [{
        id: 7,
        kind: "passkey",
        email: null,
        current: true,
        canUnlink: false,
        createdAt: ADDED,
      }],
      available: [],
      providerProofUntil: new Date(Date.now() + 4 * 60_000).toISOString(),
      emailLink: false,
    }
    // The list read after the refusal answers only when the test lets it, as a network would
    // take its time: the page draws in between.
    let refused = false
    let answerList = () => {}
    const listAfterRefusal = new Promise<void>((done) => answerList = done)
    globalThis.fetch = async (input, init) => {
      const url = String(input)
      if (url.endsWith("/api/auth/methods")) {
        if (refused) await listAfterRefusal
        return Response.json(methods)
      }
      if (url.endsWith("/api/auth/password/set")) {
        refused = true
        const error = { code: "bad_request", message: PASSWORD_NEEDS_ADDRESS }
        return Response.json({ error }, { status: 400 })
      }
      return refuse(input, init)
    }
    try {
      await open("/profile/security", <ProfileView section="security" />)
      await settle()
      await act(() => root!.querySelector<HTMLElement>("[data-e2e=password-open]")!.click())
      const type = (hook: string, value: string) => {
        const input = root!.querySelector<HTMLInputElement>(`[data-e2e=${hook}]`)!
        input.value = value
        input.dispatchEvent(new window.Event("input", { bubbles: true }) as unknown as Event)
      }
      await act(() => type("password-new", "a long new password"))
      await act(() => type("password-otp", "123456"))
      // happy-dom sends no submit for a button's click: the event is dispatched as a browser would.
      const form = root!.querySelector("[data-e2e=password-new]")!.closest("form")!
      await act(() => {
        form.dispatchEvent(
          new window.SubmitEvent("submit", { bubbles: true, cancelable: true }) as unknown as Event,
        )
      })
      await settle()
      const dialog = () =>
        root!.querySelector<HTMLDialogElement>("dialog[data-e2e=password-dialog]")
      const alert = () => dialog()?.querySelector("[role=alert]")?.textContent
      expect(dialog()?.open).toBe(true)
      expect(alert()).toBe(PASSWORD_NEEDS_ADDRESS)
      await act(() => answerList())
      await settle()

      expect(dialog()?.open).toBe(true)
      expect(alert()).toBe(PASSWORD_NEEDS_ADDRESS)
    } finally {
      globalThis.fetch = refuse
      sessionState.value = signedIn
    }
  })

  it("sends an account with no address from the password dialog to add one first (#463)", async () => {
    emailStore.status.value = { email: null, proven: false, pending: null }
    const refuse = globalThis.fetch
    const methods: SignInMethodsResponse = {
      methods: [{
        id: 7,
        kind: "passkey",
        email: null,
        current: true,
        canUnlink: false,
        createdAt: ADDED,
      }],
      available: [],
      providerProofUntil: new Date(Date.now() + 4 * 60_000).toISOString(),
      emailLink: false,
    }
    globalThis.fetch = (input, init) =>
      String(input).endsWith("/api/auth/methods")
        ? Promise.resolve(Response.json(methods))
        : refuse(input, init)
    try {
      const { history } = await open("/profile/security", ROUTED)
      await settle()
      await act(() => root!.querySelector<HTMLElement>("[data-e2e=password-open]")!.click())

      expect(root!.querySelectorAll("[data-e2e=password-new]").length).toBe(0)
      await act(() => root!.querySelector<HTMLElement>("[data-e2e=password-add-email]")!.click())
      await settle()

      // The ask is dropped once the dialog is open, so a reload does not open it again.
      expect(history).toEqual(["/profile/security", "/profile/account"])
      expect(root!.querySelector<HTMLDialogElement>("dialog[data-e2e=email-change-dialog]")?.open)
        .toBe(true)
    } finally {
      globalThis.fetch = refuse
    }
  })

  it("shows why the other devices could not be signed out, above the list it keeps", async () => {
    const device = {
      id: 7,
      deviceName: "Firefox on Linux",
      ipHint: "203.0.113.*",
      createdAt: "2026-10-01T08:00:00.000Z",
      lastUsedAt: "2026-10-04T08:00:00.000Z",
      current: true,
    }
    const phone = { ...device, id: 9, deviceName: "Safari on iPhone", current: false }
    const refuse = answer({
      "/api/auth/sessions": () => Response.json({ sessions: [device, phone] }),
      "/api/auth/sessions/others": () =>
        Response.json({ error: { code: "NO", message: "Try again later" } }, { status: 503 }),
    })
    try {
      await open("/profile/security", <ProfileView section="security" />)
      await settle()
      await act(() => root!.querySelector<HTMLElement>("[data-e2e=sessions-end-others]")!.click())
      const confirm = [
        ...root!.querySelectorAll<HTMLElement>("[data-e2e=sessions-end-others-confirm] button"),
      ].find((button) => button.textContent === "Sign out")!
      await act(() => confirm.click())
      await settle()

      const section = root!.querySelector("[data-e2e=sessions]")!
      expect(section.querySelector("[role=alert]")?.textContent).toBe("Try again later")
      expect(section.textContent).toContain("Safari on iPhone")
      expect(toasts.list.value.some((toast) => toast.dataE2E === "sessions-ended")).toBe(false)
    } finally {
      globalThis.fetch = refuse
    }
  })

  describe("a palette address that names a risky button", () => {
    const device = {
      id: 7,
      deviceName: "Firefox on Linux",
      ipHint: "203.0.113.*",
      createdAt: "2026-10-01T08:00:00.000Z",
      lastUsedAt: "2026-10-04T08:00:00.000Z",
      current: true,
    }
    const phone = { ...device, id: 9, deviceName: "Safari on iPhone", current: false }
    // `land` sets two-factor, the API's answers and the address for its test only: the suite's
    // account, its refusing `fetch` and the address are put back after each.
    let user = sessionState.value.user
    let refuse = globalThis.fetch
    beforeAll(() => {
      user = sessionState.value.user
      refuse = globalThis.fetch
    })
    afterEach(() => {
      sessionState.value = { ...sessionState.value, user }
      globalThis.fetch = refuse
      history.replaceState(null, "", "/")
    })

    /**
     * Opens `/profile/<section>#<id>` with the signed-in devices `sessions` and two-factor `mfa`.
     * Returns every request the page makes, as `METHOD path`, while the test runs, and `move`,
     * which goes to another `/profile/<section>#<id>` the way the palette does: the router's
     * `pushState`, outside `act`, so the page's effects run on the browser's own timing.
     */
    async function land(
      section: string,
      id: string,
      { sessions = [device, phone], mfa = UserMFAStatus.NOT_CONFIGURED } = {},
    ) {
      const calls: string[] = []
      globalThis.fetch = (input, init) => {
        const url = new URL(String(input), "http://app.localhost/")
        calls.push(`${init?.method ?? "GET"} ${url.pathname}`)
        return url.pathname === "/api/auth/sessions"
          ? Promise.resolve(Response.json({ sessions }))
          : refuse(input, init)
      }
      sessionState.value = { ...sessionState.value, user: { ...sessionState.value.user!, mfa } }
      history.replaceState(null, "", `/profile/${section}#${id}`)
      const { navigate } = await open(`/profile/${section}`, ROUTED)
      await settle()
      await settle()
      /**
       * Navigates as the palette does. With `opens`, waits up to 3 s for a dialog to open, since a
       * loaded CI machine needs more turns than one frame; without, waits a fixed 300 ms.
       */
      const move = async (to: string, hash: string, opens = true) => {
        history.pushState(null, "", `/profile/${to}#${hash}`)
        navigate(`/profile/${to}`)
        dispatchEvent(new Event("pushState"))
        // Longer than Preact's wait for a frame (35 ms) before it runs effects.
        const deadline = Date.now() + (opens ? 3_000 : 300)
        do {
          await new Promise((done) => setTimeout(done, 50))
          await settle()
        } while (Date.now() < deadline && !(opens && root!.querySelector("dialog[open]")))
      }
      return { calls, move }
    }

    /** Presses Cancel in the open dialog. */
    const cancel = () =>
      act(() =>
        [...root!.querySelectorAll<HTMLElement>("dialog[open] button")]
          .find((button) => button.textContent === "Cancel")!.click()
      )

    /** The `data-e2e` hooks of the dialogs open now. */
    const openDialogs = () =>
      [...root!.querySelectorAll("dialog[open]")].map((open) => open.getAttribute("data-e2e"))

    /**
     * Asserts the page only read, a while after landing: nothing deleted, turned off or signed
     * out, not even by a press that came after the dialog opened.
     */
    const onlyReads = async (calls: string[]) => {
      await settle()
      await settle()
      expect(calls.filter((call) => !call.startsWith("GET "))).toEqual([])
    }

    it("#account-delete-open opens the deletion confirmation, focused, and deletes nothing", async () => {
      const { calls } = await land("danger-zone", "account-delete-open")

      expect(openDialogs()).toEqual(["account-delete-dialog"])
      expect(document.activeElement?.id).toBe("account-delete-open")
      await onlyReads(calls)
    })

    it("#totp-disable opens the turn-off confirmation, focused, while two-factor is on", async () => {
      const { calls } = await land("security", "totp-disable", { mfa: UserMFAStatus.CONFIGURED })

      expect(openDialogs()).toEqual(["totp-disable-confirm"])
      expect(document.activeElement?.id).toBe("totp-disable")
      await onlyReads(calls)
    })

    it("#sessions-end-others opens its confirmation, focused, and signs nothing out", async () => {
      const { calls } = await land("security", "sessions-end-others")

      expect(openDialogs()).toEqual(["sessions-end-others-confirm"])
      expect(document.activeElement?.id).toBe("sessions-end-others")
      await onlyReads(calls)
    })

    it("#sessions-end-others with no other device opens no dialog", async () => {
      const { calls } = await land("security", "sessions-end-others", { sessions: [device] })

      expect(openDialogs()).toEqual([])
      await onlyReads(calls)
    })

    it("presses the next section's button only after that section's heading took the focus, so Cancel gives the focus back to the button", async () => {
      const { calls, move } = await land("danger-zone", "account-delete-open")
      await cancel()
      expect(document.activeElement?.id).toBe("account-delete-open")

      await move("security", "sessions-end-others")
      expect(openDialogs()).toEqual(["sessions-end-others-confirm"])
      await cancel()

      expect(openDialogs()).toEqual([])
      expect(document.activeElement?.id).toBe("sessions-end-others")
      await onlyReads(calls)
    })

    it("opens the dialog again when the same command is picked a second time", async () => {
      const { move } = await land("security", "sessions-end-others")
      await cancel()

      await move("security", "sessions-end-others")

      expect(openDialogs()).toEqual(["sessions-end-others-confirm"])
    })

    it("drops the hash once acted on, so coming back to the page does not open the dialog again", async () => {
      const { calls } = await land("security", "sessions-end-others")
      await cancel()
      await act(() => render(null, root!))
      root!.remove()

      // Back to this history entry: the page mounts again on the address it left.
      await open(location.pathname, ROUTED)
      await settle()
      await settle()

      expect(openDialogs()).toEqual([])
      expect(location.pathname + location.hash).toBe("/profile/security")
      await onlyReads(calls)
    })

    it("lands on nothing for an id the section does not draw, one it draws that no command names, or a hash like #__proto__", async () => {
      for (const id of ["account-delete-open", "__proto__", "constructor"]) {
        await land("security", id, { mfa: UserMFAStatus.CONFIGURED })
        expect(openDialogs(), id).toEqual([])
        expect(document.activeElement?.id, id).not.toBe(id)
        await act(() => render(null, root!))
        root!.remove()
        root = null
      }
      // The section's heading has an id on the page, but no command lands on it.
      const { move } = await land("danger-zone", "")
      const heading = root!.querySelector("h2[id]")!.id
      expect(heading).not.toBe("")
      await move("danger-zone", heading, false)
      expect(document.activeElement?.id).not.toBe(heading)
      expect(openDialogs()).toEqual([])
    })
  })

  it("sends an address with no such section back to /profile", async () => {
    const { history } = await open("/profile/billing", <ProfileView section="billing" />)

    expect(history.at(-1)).toBe("/profile")
  })

  describe("a name with a line break or a tab", () => {
    /** Opens the name dialog in `view`, types the names, saves, and returns what was sent. */
    async function saveName(view: VNode, firstName: string, lastName: string) {
      const sent: string[][] = []
      const realSave = profileStore.saveProfile
      profileStore.saveProfile = (first, last) => {
        sent.push([first, last])
        return Promise.resolve({ ok: true })
      }
      try {
        await open("/profile/account", view)
        await settle()
        await act(() => root!.querySelector<HTMLElement>("[data-e2e=profile-edit]")!.click())
        await typeInto("profile-first-name", firstName)
        await typeInto("profile-last-name", lastName)
        await submitAt("profile-first-name")
        await settle()
      } finally {
        profileStore.saveProfile = realSave
      }
      return sent
    }

    /** The message tied to the field with this hook through `aria-describedby`. */
    const messageOf = (hook: string) => {
      const input = root!.querySelector<HTMLInputElement>(`[data-e2e=${hook}]`)!
      const ids = (input.getAttribute("aria-describedby") ?? "").split(" ").filter(Boolean)
      return ids.map((id) => window.document.getElementById(id)?.textContent ?? "").join(" ")
    }

    it("shows the translated refusal under the first name, focuses it and sends nothing", async () => {
      const sent = await saveName(<ProfileView section="account" />, "Ada King", "Lovelace")

      expect(sent).toEqual([])
      expect(messageOf("profile-first-name")).toContain(
        "Use 1 to 50 characters on one line, with no hidden characters.",
      )
      expect(messageOf("profile-last-name")).not.toContain("hidden characters")
      expect(window.document.activeElement?.getAttribute("data-e2e")).toBe("profile-first-name")
    })

    it("shows the refusal in the person's language, never arktype's English", async () => {
      const german = createTranslator({ language: `de`, catalogs: [{ source: appDe }] })
      const sent = await saveName(
        <I18nContext.Provider value={german}>
          <ProfileView section="account" />
        </I18nContext.Provider>,
        "Ada",
        "Love\tlace",
      )

      expect(sent).toEqual([])
      expect(messageOf("profile-last-name")).toContain(
        "1 bis 50 Zeichen in einer Zeile, ohne unsichtbare Zeichen.",
      )
      expect(messageOf("profile-last-name")).not.toContain("must be")
    })
  })

  describe("push key", () => {
    const UNAVAILABLE = "Can't add this device right now. Try again later."
    let refuse: typeof fetch | null = null
    // This DOM has no push: the page offers the button only with a service worker and a push
    // manager, so both are stubbed. The service worker has no registration to subscribe.
    beforeEach(() => {
      Object.defineProperty(navigator, `serviceWorker`, {
        configurable: true,
        value: { getRegistration: () => Promise.resolve(undefined) },
      })
      Object.assign(globalThis, { PushManager: class {} })
    })
    afterEach(() => {
      if (refuse) globalThis.fetch = refuse
      refuse = null
      delete (navigator as { serviceWorker?: unknown }).serviceWorker
      delete (globalThis as { PushManager?: unknown }).PushManager
    })
    /**
     * The push section once the page's reads settled, with `key` answering every read of the key
     * until the test ends.
     */
    async function pushSection(key: () => Promise<Response>) {
      const others = refuse = globalThis.fetch
      globalThis.fetch = (input, init) =>
        String(input).endsWith("/api/push/public-key") ? key() : others(input, init)
      await open("/profile/notifications", <ProfileView section="notifications" />)
      await settle()
      return () => root!.querySelector("[data-e2e=push-devices]")!.textContent
    }
    const press = () =>
      act(() => root!.querySelector<HTMLElement>("[data-e2e=push-register]")!.click())

    it("lets Add this device ask the browser when the key was read", async () => {
      const text = await pushSection(() => Promise.resolve(Response.json({ publicKey: "AQAB" })))
      expect(text()).not.toContain(UNAVAILABLE)

      // Past the key, the browser is asked; the stubbed service worker fails that step.
      await press()
      await settle()
      expect(text()).toContain("Could not add this device.")
    })

    it("says no device can be added when the server refuses the key, and still says it once Add this device is pressed", async () => {
      const text = await pushSection(() =>
        Promise.resolve(Response.json({ error: { message: "No" } }, { status: 503 }))
      )
      expect(text()).toContain(UNAVAILABLE)

      await press()
      await settle()
      expect(text()).toContain(UNAVAILABLE)
    })

    it("reads the key again when Add this device is pressed after a failed read", async () => {
      let reads = 0
      const text = await pushSection(() => {
        reads++
        return reads === 1
          ? Promise.reject(new TypeError("Failed to fetch"))
          : Promise.resolve(Response.json({ publicKey: "AQAB" }))
      })
      expect(text()).toContain(UNAVAILABLE)

      // The second read answers, so the browser is asked, and the stubbed service worker fails.
      await press()
      await settle()
      expect(reads).toBe(2)
      expect(text()).not.toContain(UNAVAILABLE)
      expect(text()).toContain("Could not add this device.")
    })

    it("registers this browser under the device id it stored before, not a new one", async () => {
      const subscription = {
        toJSON: () => ({
          endpoint: `https://push.example.invalid/kept`,
          keys: { auth: `auth`, p256dh: `p256dh` },
        }),
      }
      const registration = { pushManager: { subscribe: () => Promise.resolve(subscription) } }
      Object.defineProperty(navigator, `serviceWorker`, {
        configurable: true,
        value: {
          ready: Promise.resolve(registration),
          getRegistration: () => Promise.resolve(undefined),
        },
      })
      localStorage.setItem(`push:device-id`, `device-kept`)
      const real = profileStore.registerPush
      const ids: string[] = []
      profileStore.registerPush = (deviceId) => {
        ids.push(deviceId)
        return Promise.resolve({ ok: true })
      }
      try {
        await pushSection(() => Promise.resolve(Response.json({ publicKey: `AQAB` })))
        await press()
        await settle()
        expect(ids).toEqual([`device-kept`])
      } finally {
        profileStore.registerPush = real
        localStorage.removeItem(`push:device-id`)
      }
    })

    it("says no device can be added when the server cannot be reached for the key", async () => {
      const text = await pushSection(() => Promise.reject(new TypeError("Failed to fetch")))
      expect(text()).toContain(UNAVAILABLE)
    })
  })

  it("says push cannot work here, with no button, key read or retry message", async () => {
    const reads: string[] = []
    const refuse = globalThis.fetch
    globalThis.fetch = (input, init) => {
      reads.push(String(input))
      return refuse(input, init)
    }
    try {
      await open("/profile/notifications", <ProfileView section="notifications" />)
      await settle()
    } finally {
      globalThis.fetch = refuse
    }

    const section = root!.querySelector("[data-e2e=push-devices]")!.textContent
    expect(root!.querySelector("[data-e2e=push-register]") === null).toBe(true)
    expect(section).toContain("This browser or app can't receive push notifications.")
    expect(section).not.toContain("Try again later.")
    expect(reads.filter((url) => url.endsWith("/api/push/public-key"))).toEqual([])
  })

  it("shows the API tokens section, its link and its read with the notes on or off", async () => {
    const reads: string[] = []
    const refuse = globalThis.fetch
    globalThis.fetch = (input, init) => {
      reads.push(String(input))
      return refuse(input, init)
    }
    const visit = async () => {
      reads.length = 0
      const { history } = await open("/profile/api-tokens", ROUTED)
      await settle()
      const seen = {
        at: history.at(-1),
        link: root!.querySelector(`[data-e2e=settings-nav] a[href="/profile/api-tokens"]`) !== null,
        section: root!.querySelector("[data-e2e=api-tokens]") !== null,
        read: reads.some((url) => url.endsWith("/api/tokens")),
      }
      await act(() => render(null, root!))
      root!.remove()
      root = null
      return seen
    }

    try {
      const on = await visit()
      configureModules({ notes: false })
      const off = await visit()

      expect(on).toEqual({ at: "/profile/api-tokens", link: true, section: true, read: true })
      expect(off).toEqual(on)
    } finally {
      globalThis.fetch = refuse
      configureModules({})
    }
  })

  describe("revoking two apps and a token at once", () => {
    const apps = ["one.example.org", "two.example.org", "Backup script"].map((name, index) => ({
      id: `7b6d8d6c-1af5-4f04-8ae4-b1ee5d11100${index}`,
      name,
      groupId: "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111009",
      groupName: "Personal",
      access: 1,
      createdAt: "2026-10-01T10:00:00.000Z",
      expiresAt: null,
      lastUsedAt: null,
      app: name === "Backup script" ? undefined : { host: name, selfName: null },
    }))
    const [one, two, script] = apps
    const revokeOf = (id: string) =>
      root!.querySelector<HTMLElement>(`[data-e2e=api-token-revoke-${id}]`)
    const press = (button: Element | null | undefined) =>
      act(() => {
        button!.dispatchEvent(
          new window.MouseEvent("click", { bubbles: true, cancelable: true }) as unknown as Event,
        )
      })
    /** Presses Revoke on a row and confirms, each drawn before the next. */
    const revoke = async (id: string) => {
      revokeOf(id)!.focus()
      await press(revokeOf(id))
      await press(
        Array.from(
          globalThis.document.querySelectorAll("[data-e2e=api-token-revoke-confirm] button"),
        ).find((button) => button.textContent?.startsWith("Revoke")),
      )
    }

    /** Confirms every revoke before the server answers either, then lets it answer in turn. */
    async function revokeAll(firstAnswer: () => Response) {
      const refuse = globalThis.fetch
      const sent: string[] = []
      const live = new Set(apps)
      const answers = new Map<string, () => void>()
      globalThis.fetch = (input, init) => {
        const url = String(input)
        if (url.endsWith("/api/tokens")) {
          return Promise.resolve(Response.json({ tokens: [...live] }))
        }
        const app = apps.find((each) => url.endsWith(`/api/tokens/${each.id}`))
        if (!app || init?.method !== "DELETE") return refuse(input, init)
        sent.push(app.name)
        return new Promise((done) =>
          answers.set(app.id, () => {
            const answer = app === one ? firstAnswer() : Response.json({ ok: true })
            if (answer.ok) live.delete(app)
            done(answer)
          })
        )
      }
      try {
        await open("/profile/api-tokens", ROUTED)
        await settle()
        for (const app of apps) await revoke(app.id)
        const busy = apps.map((app) => revokeOf(app.id)?.getAttribute("aria-busy"))
        for (const app of apps) {
          answers.get(app.id)?.()
          await settle()
          await settle()
        }
        return {
          sent,
          busy,
          rows: apps.filter((app) => revokeOf(app.id)).map((app) => app.name),
          said: toasts.list.value.map(({ title, body }) => [title, body]),
          alerts: Array.from(
            root!.querySelectorAll("[data-e2e=api-tokens] [role=alert]"),
            (alert) => alert.textContent,
          ).filter((text) => text?.includes("example.org")),
        }
      } finally {
        globalThis.fetch = refuse
      }
    }

    it("sends all, ends all and names each in a message of its own", async () => {
      expect(await revokeAll(() => Response.json({ ok: true }))).toEqual({
        sent: [one.name, two.name, script.name],
        busy: ["true", "true", "true"],
        rows: [],
        said: [
          ["Access revoked", `${one.name} can no longer use your group.`],
          ["Access revoked", `${two.name} can no longer use your group.`],
          ["Token revoked", `“${script.name}” no longer works.`],
        ],
        alerts: [],
      })
    })

    it("keeps the first app with its failure when the server refuses it and ends the others", async () => {
      const refusal = () =>
        Response.json({ error: { code: "NO", message: "Not now." } }, { status: 409 })
      expect(await revokeAll(refusal)).toEqual({
        sent: [one.name, two.name, script.name],
        busy: ["true", "true", "true"],
        rows: [one.name],
        said: [
          ["Access revoked", `${two.name} can no longer use your group.`],
          ["Token revoked", `“${script.name}” no longer works.`],
        ],
        alerts: [`Could not revoke “${one.name}”. Not now.`],
      })
    })
  })

  describe("with an app or credentials that ended elsewhere", () => {
    const clientId = "0197a3c2-5b1e-7f04-8ae4-b1ee5d111009"
    const approval = (id: string, name: string, groupName = "Personal") => ({
      id: `7b6d8d6c-1af5-4f04-8ae4-b1ee5d1110${id}`,
      name,
      groupId: `group of ${groupName}`,
      groupName,
      access: 1,
      createdAt: "2026-10-01T10:00:00.000Z",
      expiresAt: null,
      lastUsedAt: null,
      app: { host: "oauth.example.com", selfName: null, clientId },
    })
    const pair = (id: string, name: string) => ({
      id,
      name,
      redirectUri: "https://oauth.example.com/callback",
      createdAt: "2026-10-04T10:00:00.000Z",
    })
    const gemini = pair(clientId, "Gemini")
    const helper = pair("0197b4d3-6c2f-7f04-8ae4-b1ee5d111009", "Helper")
    const press = (selector: string, label?: string) =>
      act(() => {
        const button = Array.from(globalThis.document.querySelectorAll(selector))
          .find((one) => label === undefined || one.textContent?.trim() === label)
        button!.dispatchEvent(
          new window.MouseEvent("click", { bubbles: true, cancelable: true }) as unknown as Event,
        )
      })
    const confirmDelete = () =>
      press("[data-e2e=app-credentials-delete-confirm] button", "Delete credentials")
    const text = (hook: string) => root!.querySelector(`[data-e2e=${hook}]`)?.textContent

    interface Held {
      tokens: ReturnType<typeof approval>[]
      credentials: ReturnType<typeof pair>[]
    }

    /**
     * The page over a server holding `held`, which the test changes in place. Each delete waits
     * until the test lets it `answer`; a row not held is a 404.
     */
    async function visit(
      held: Held,
      run: (
        answer: (id: string) => Promise<void>,
        sent: ReadonlyMap<string, unknown>,
      ) => Promise<void>,
    ) {
      const refuse = globalThis.fetch
      const answers = new Map<string, () => void>()
      globalThis.fetch = (input, init) => {
        const url = String(input)
        if (init?.method === "DELETE") {
          const id = url.split("/").at(-1)!
          return new Promise((done) =>
            answers.set(id, () => {
              const known = [...held.tokens, ...held.credentials].some((one) => one.id === id)
              held.tokens = held.tokens.filter((one) => one.id !== id)
              held.credentials = held.credentials.filter((one) => one.id !== id)
              done(
                known
                  ? Response.json({ ok: true })
                  : Response.json({ error: { code: "NO", message: "Not found" } }, { status: 404 }),
              )
            })
          )
        }
        if (url.endsWith("/api/tokens")) return Promise.resolve(Response.json(held))
        if (url.endsWith("/api/app-credentials")) return Promise.resolve(Response.json(held))
        return refuse(input, init)
      }
      try {
        await open("/profile/api-tokens", ROUTED)
        await settle()
        await run(async (id) => {
          answers.get(id)!()
          await settle()
          await settle()
        }, answers)
      } finally {
        globalThis.fetch = refuse
      }
    }

    it("names an app whose row left the list while its dialog was open, and says it still has access", async () => {
      const [backup, old, elsewhere] = [
        approval("01", "Backup"),
        approval("02", "Gemini"),
        approval("03", "Gemini", "Work"),
      ]
      const held: Held = { tokens: [backup, old, elsewhere], credentials: [] }
      await visit(held, async (answer) => {
        await press(`[data-e2e=api-token-revoke-${backup.id}]`)
        await press("[data-e2e=api-token-revoke-confirm] button", "Revoke access")
        await press(`[data-e2e=api-token-revoke-${old.id}]`)
        held.tokens = [backup, elsewhere]
        await answer(backup.id)
        expect(text(`api-token-${old.id}`)).toBeUndefined()

        await press("[data-e2e=api-token-revoke-confirm] button", "Revoke access")
        await answer(old.id)
        expect(text(`api-token-revoke-failed-${old.id}`)).toBe(
          "Could not revoke “Gemini”. The app was approved more than once and still has access. Revoke it in the list.",
        )
      })
    })

    // https://github.com/spy4x/seed/issues/2611
    it("sends both deletes confirmed one after the other, before the first is answered", async () => {
      await visit({ tokens: [], credentials: [helper, gemini] }, async (_answer, sent) => {
        for (const one of [helper, gemini]) {
          await press(`[data-e2e=app-credentials-delete-${one.id}]`)
          await confirmDelete()
        }
        expect([...sent.keys()]).toEqual([helper.id, gemini.id])
      })
    })

    it("names credentials that left the list while their dialog was open", async () => {
      const held: Held = { tokens: [], credentials: [helper, gemini] }
      await visit(held, async (answer) => {
        await press(`[data-e2e=app-credentials-delete-${helper.id}]`)
        await confirmDelete()
        await press(`[data-e2e=app-credentials-delete-${gemini.id}]`)
        held.credentials = [helper]
        await answer(helper.id)
        expect(text(`app-credentials-${gemini.id}`)).toBeUndefined()

        await confirmDelete()
        await answer(gemini.id)
        expect(text(`app-credentials-delete-failed-${gemini.id}`))
          .toBe("The credentials “Gemini” are already deleted.")
      })
    })

    it("takes an app off the page when its credentials turn out to be deleted already", async () => {
      const app = approval("02", "Gemini")
      const held: Held = { tokens: [app], credentials: [gemini] }
      await visit(held, async (answer) => {
        expect(text(`api-token-${app.id}`)).toContain("Gemini")
        await press(`[data-e2e=app-credentials-delete-${gemini.id}]`)
        await confirmDelete()
        Object.assign(held, { tokens: [], credentials: [] })
        await answer(gemini.id)
        expect(text(`app-credentials-delete-failed-${gemini.id}`)).toContain("already deleted")
        expect(text(`api-token-${app.id}`)).toBeUndefined()
      })
    })
  })

  it("draws no picture row, data export, its read or the delete card's export link with files off, and draws them on", async () => {
    const reads: string[] = []
    const refuse = globalThis.fetch
    globalThis.fetch = (input, init) => {
      reads.push(String(input))
      return refuse(input, init)
    }
    const has = (hook: string) => root!.querySelector(`[data-e2e=${hook}]`) !== null
    const visit = async () => {
      reads.length = 0
      await open("/profile/account", ROUTED)
      await settle()
      const account = {
        picture: has("profile-picture-row"),
        dataExport: has("data-export-row"),
        read: reads.some((url) => url.endsWith("/api/account/data-export")),
      }
      await act(() => render(null, root!))
      root!.remove()
      await open("/profile/danger-zone", ROUTED)
      await settle()
      const seen = { ...account, exportLink: has("account-delete-export-link") }
      await act(() => render(null, root!))
      root!.remove()
      root = null
      return seen
    }

    try {
      const on = await visit()
      configureModules({ files: false })
      const off = await visit()

      expect(on).toEqual({ picture: true, dataExport: true, read: true, exportLink: true })
      expect(off).toEqual({ picture: false, dataExport: false, read: false, exportLink: false })
    } finally {
      globalThis.fetch = refuse
      configureModules({})
    }
  })

  it("says in the picture row that a preparing picture is prepared and a refused one could not be used, and says neither for a ready one or none", async () => {
    const signedIn = sessionState.value
    const shown = async (pictureState: PictureState | null) => {
      sessionState.value = {
        ...signedIn,
        user: { ...signedIn.user!, pictureId: pictureState ? `p1` : null, pictureState },
      }
      await open("/profile/account", ROUTED)
      await settle()
      const status = root!.querySelector(`[data-e2e=profile-picture-status]`)!
      const seen = { text: status.textContent, hidden: status.classList.contains("sr-only") }
      await act(() => render(null, root!))
      root!.remove()
      root = null
      return seen
    }

    try {
      expect(await shown(PictureState.Preparing)).toEqual({
        text: "Preparing your picture…",
        hidden: false,
      })
      expect(await shown(PictureState.Refused)).toEqual({
        text: "We could not use that picture. Choose another one.",
        hidden: false,
      })
      expect(await shown(PictureState.Ready)).toEqual({ text: "", hidden: true })
      expect(await shown(null)).toEqual({ text: "", hidden: true })
    } finally {
      sessionState.value = signedIn
    }
  })

  it("says the data file holds the profile and groups, without notes, with the notes off", async () => {
    const state = () => root!.querySelector("[data-e2e=data-export-state]")?.textContent ?? ""
    await open("/profile/account", <ProfileView section="account" />)
    await settle()
    const on = state()
    await act(() => render(null, root!))
    root!.remove()
    configureModules({ notes: false })

    try {
      await open("/profile/account", <ProfileView section="account" />)
      await settle()

      expect(on).toMatch(
        /^A ZIP of your account data as JSON and CSV files, including your profile, groups and notes\./,
      )
      expect(state()).toMatch(
        /^A ZIP of your account data as JSON and CSV files, including your profile and groups\./,
      )
    } finally {
      configureModules({})
    }
  })

  describe("weekly digest", () => {
    const on: WeeklyDigestState = {
      on: true,
      weekday: 2,
      hour: 8,
      timeZone: "Europe/Berlin",
      nextAt: "2026-12-22T07:00:00.000Z",
    }
    const real = { ...weeklyDigestCalls }
    afterEach(() => {
      Object.assign(weeklyDigestCalls, real)
      weeklyDigestStore.reset()
    })

    it("shows the saved setting under Notifications and saves a change through the save operation", async () => {
      const saved: WeeklyDigestSetting[] = []
      Object.assign(weeklyDigestCalls, {
        get: () => Promise.resolve(on),
        save: (setting: WeeklyDigestSetting) => {
          saved.push(setting)
          return Promise.resolve({ on: false })
        },
      })
      await open("/profile/notifications", ROUTED)
      await settle()
      expect(root!.querySelector("[data-e2e=digest-hour]")).not.toBeNull()

      await act(() => {
        const hour = root!.querySelector<HTMLSelectElement>("[data-e2e=digest-hour]")!
        hour.value = "21"
        hour.dispatchEvent(new window.Event("change", { bubbles: true }) as unknown as Event)
      })
      await submitAt("digest-save")
      await settle()

      expect(saved).toEqual([{ on: true, weekday: 2, hour: 21, timeZone: "Europe/Berlin" }])
    })

    it("shows the error alone, with no control, when the setting cannot be read", async () => {
      Object.assign(weeklyDigestCalls, { get: () => Promise.reject(new Error("down")) })
      await open("/profile/notifications", ROUTED)
      await settle()

      expect(root!.querySelector("[data-e2e=digest-on]")).toBeNull()
      expect(root!.querySelector("[data-e2e=digest-section]")!.textContent).toContain(
        "Can't read your digest setting",
      )
    })

    it("flips the switch off and hides weekday and hour when a hint refreshes the setting", async () => {
      let current: WeeklyDigestState = on
      Object.assign(weeklyDigestCalls, {
        get: () => Promise.resolve(current),
      })
      await open("/profile/notifications", ROUTED)
      await settle()
      expect(root!.querySelector("[data-e2e=digest-weekday]")).not.toBeNull()
      expect(root!.querySelector("[data-e2e=digest-hour]")).not.toBeNull()
      expect(
        root!.querySelector("[data-e2e=digest-on] [role=switch]")!.getAttribute("aria-checked"),
      )
        .toBe("true")

      current = { on: false }
      await act(() => weeklyDigestStore.hint())
      await settle()

      expect(
        root!.querySelector("[data-e2e=digest-on] [role=switch]")!.getAttribute("aria-checked"),
      )
        .toBe("false")
      expect(root!.querySelector("[data-e2e=digest-weekday]")).toBeNull()
      expect(root!.querySelector("[data-e2e=digest-hour]")).toBeNull()
    })
  })

  describe("when a revoke or delete finishes after leaving /profile/api-tokens", () => {
    const clientId = "0197a3c2-5b1e-7f04-8ae4-b1ee5d111009"
    const approval = (id: string, name: string, groupName = "Personal") => ({
      id: `7b6d8d6c-1af5-4f04-8ae4-b1ee5d1110${id}`,
      name,
      groupId: `group of ${groupName}`,
      groupName,
      access: 1,
      createdAt: "2026-10-01T10:00:00.000Z",
      expiresAt: null,
      lastUsedAt: null,
      app: { host: "oauth.example.com", selfName: null, clientId },
    })
    const scriptToken = {
      id: "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111099",
      name: "Backup script",
      groupId: "group-1",
      groupName: "Personal",
      access: 1,
      createdAt: "2026-10-01T10:00:00.000Z",
      expiresAt: null,
      lastUsedAt: null,
      app: null,
    }
    const creds = {
      id: clientId,
      name: "Gemini",
      redirectUri: "https://oauth.example.com/callback",
      createdAt: "2026-10-04T10:00:00.000Z",
    }
    const press = (selector: string, label?: string) =>
      act(() => {
        const button = Array.from(globalThis.document.querySelectorAll(selector))
          .find((one) => label === undefined || one.textContent?.trim() === label)
        button!.dispatchEvent(
          new window.MouseEvent("click", { bubbles: true, cancelable: true }) as unknown as Event,
        )
      })

    async function setupServer(held: {
      tokens: (ReturnType<typeof approval> | typeof scriptToken)[]
      credentials: (typeof creds)[]
    }, replyForDelete: (id: string) => Response) {
      const refuse = globalThis.fetch
      const answers = new Map<string, () => void>()
      const reads: string[] = []
      globalThis.fetch = (input, init) => {
        const url = String(input)
        if (init?.method === "DELETE") {
          const id = url.split("/").at(-1)!
          return new Promise((done) =>
            answers.set(id, () => {
              done(replyForDelete(id))
            })
          )
        }
        if (url.endsWith("/api/tokens")) {
          reads.push(url)
          return Promise.resolve(Response.json({ tokens: held.tokens }))
        }
        if (url.endsWith("/api/app-credentials")) {
          reads.push(url)
          return Promise.resolve(Response.json({ credentials: held.credentials }))
        }
        return refuse(input, init)
      }
      const view = await open("/profile/api-tokens", ROUTED)
      await settle()
      reads.length = 0
      const mountedRoot = root
      return {
        ...view,
        reads,
        answer: async (id: string) => {
          answers.get(id)!()
          await settle()
          await settle()
        },
        restore: async () => {
          globalThis.fetch = refuse
          if (mountedRoot) {
            await act(() => render(null, mountedRoot))
            mountedRoot.remove()
            if (root === mountedRoot) root = null
          }
        },
      }
    }

    it("toasts a failed revoke after moving to another profile section and navigates back", async () => {
      const app = approval("01", "Gemini")
      const server = await setupServer(
        { tokens: [app, scriptToken], credentials: [] },
        () => Response.json({ error: { code: "NO", message: "Not now." } }, { status: 409 }),
      )
      try {
        await press(`[data-e2e=api-token-revoke-${app.id}]`)
        await press("[data-e2e=api-token-revoke-confirm] button", "Revoke access")
        await press(`[data-e2e=api-token-revoke-${scriptToken.id}]`)
        await press("[data-e2e=api-token-revoke-confirm] button", "Revoke")
        await server.go("/profile/account")
        await server.answer(app.id)
        await server.answer(scriptToken.id)

        const errors = toasts.list.value.filter((t) => t.dataE2E === "api-token-revoke-failed")
        expect(errors).toHaveLength(2)
        expect(errors[0].body).toBe("Could not revoke “Gemini”. Not now.")
        expect(errors[0].duration).toBe(0)
        expect(errors[1].body).toBe("Could not revoke “Backup script”. Not now.")
        expect(errors[1].duration).toBe(0)

        await act(() => errors[0].action!.onAction())
        expect(server.history.at(-1)).toBe("/profile/api-tokens")
      } finally {
        await server.restore()
      }
    })

    it("toasts a failed revoke after leaving /profile (unmounted) and navigates back", async () => {
      const app = approval("01", "Gemini")
      const server = await setupServer(
        { tokens: [app], credentials: [] },
        () => Response.json({ error: { code: "NO", message: "Server busy." } }, { status: 500 }),
      )
      try {
        await press(`[data-e2e=api-token-revoke-${app.id}]`)
        await press("[data-e2e=api-token-revoke-confirm] button", "Revoke access")
        await server.go("/notes")
        await server.answer(app.id)

        const [toast] = toasts.list.value
        expect(toast?.dataE2E).toBe("api-token-revoke-failed")
        expect(toast?.body).toBe("Could not revoke “Gemini”. Server busy.")
        expect(toast?.duration).toBe(0)

        await act(() => toast.action!.onAction())
        expect(server.history.at(-1)).toBe("/profile/api-tokens")
      } finally {
        await server.restore()
      }
    })

    it("toasts a failed credentials delete after leaving to another section or unmounting", async () => {
      for (const destination of ["/profile/account", "/notes"]) {
        toasts.clear()
        const server = await setupServer(
          { tokens: [], credentials: [creds] },
          () => Response.json({ error: { code: "NO", message: "Try later." } }, { status: 409 }),
        )
        try {
          await press(`[data-e2e=app-credentials-delete-${creds.id}]`)
          await press("[data-e2e=app-credentials-delete-confirm] button", "Delete credentials")
          await server.go(destination)
          await server.answer(creds.id)

          const [toast] = toasts.list.value
          expect(toast?.dataE2E).toBe("app-credentials-delete-failed")
          expect(toast?.body).toBe("Could not delete “Gemini”. Try later.")
          expect(toast?.duration).toBe(0)

          await act(() => toast.action!.onAction())
          expect(server.history.at(-1)).toBe("/profile/api-tokens")
        } finally {
          await server.restore()
        }
      }
    })

    it("does not toast when a 404 revoke or delete confirms the row is already gone", async () => {
      const app = approval("01", "Gemini")
      const held = { tokens: [app], credentials: [creds] }
      const server = await setupServer(
        held,
        () => Response.json({ error: { code: "NO", message: "Not found" } }, { status: 404 }),
      )
      try {
        await press(`[data-e2e=api-token-revoke-${app.id}]`)
        await press("[data-e2e=api-token-revoke-confirm] button", "Revoke access")
        await press(`[data-e2e=app-credentials-delete-${creds.id}]`)
        await press("[data-e2e=app-credentials-delete-confirm] button", "Delete credentials")
        held.tokens = []
        held.credentials = []
        await server.go("/notes")
        await server.answer(app.id)
        await server.answer(creds.id)

        expect(toasts.list.value).toEqual([])
      } finally {
        await server.restore()
      }
    })

    it("toasts stillApproved when a 404 app revoke leaves another approval behind", async () => {
      const old = approval("01", "Gemini")
      const other = approval("02", "Gemini", "Work")
      const held = { tokens: [old, other], credentials: [] }
      const server = await setupServer(
        held,
        () => Response.json({ error: { code: "NO", message: "Not found" } }, { status: 404 }),
      )
      try {
        await press(`[data-e2e=api-token-revoke-${old.id}]`)
        await press("[data-e2e=api-token-revoke-confirm] button", "Revoke access")
        held.tokens = [other]
        await server.go("/notes")
        await server.answer(old.id)

        const [toast] = toasts.list.value
        expect(toast?.dataE2E).toBe("api-token-revoke-failed")
        expect(toast?.body).toBe(
          "Could not revoke “Gemini”. The app was approved more than once and still has access. Revoke it in the list.",
        )
      } finally {
        await server.restore()
      }
    })

    it("emits no toast and skips tokens.load after sign-out during in-flight revoke or delete", async () => {
      const signedInUser = sessionState.value
      for (const ok of [true, false]) {
        toasts.clear()
        const app = approval("01", "Gemini")
        const server = await setupServer(
          { tokens: [app], credentials: [creds] },
          () =>
            ok
              ? Response.json({ ok: true })
              : Response.json({ error: { code: "NO", message: "Refused." } }, { status: 409 }),
        )
        try {
          await press(`[data-e2e=app-credentials-delete-${creds.id}]`)
          await press("[data-e2e=app-credentials-delete-confirm] button", "Delete credentials")
          server.reads.length = 0
          await act(() => clearSession())
          await server.answer(creds.id)

          expect(toasts.list.value).toEqual([])
          expect(server.reads.filter((url) => url.endsWith("/api/tokens"))).toEqual([])
        } finally {
          await server.restore()
          sessionState.value = signedInUser
        }

        toasts.clear()
        const revokeServer = await setupServer(
          { tokens: [app], credentials: [] },
          () =>
            ok
              ? Response.json({ ok: true })
              : Response.json({ error: { code: "NO", message: "Refused." } }, { status: 409 }),
        )
        try {
          await press(`[data-e2e=api-token-revoke-${app.id}]`)
          await press("[data-e2e=api-token-revoke-confirm] button", "Revoke access")
          await act(() => clearSession())
          await revokeServer.answer(app.id)

          expect(toasts.list.value).toEqual([])
        } finally {
          await revokeServer.restore()
          sessionState.value = signedInUser
        }
      }
    })
  })
})
