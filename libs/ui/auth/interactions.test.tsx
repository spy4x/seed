/**
 * Auth, password-reset, guest keep and newsletter screens driven in a browser DOM (happy-dom):
 * typing, submitting through the app's callback, and where focus goes. `screens.test.tsx` covers what the server
 * renders; this file covers what a person does once the page runs.
 *
 * A form's native post is never sent here: a submit is dispatched as an event, and the helper
 * reports whether the app's callback cancelled it. A form that is not cancelled posts natively.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import { AuthScreen, type AuthScreenProps } from "./auth-screen.tsx"
import { KeepScreen, type KeepScreenProps } from "./guest-keep-screens.tsx"
import { FORM_ACTIONS } from "../shell/progressive.tsx"
import { siteEnglishText } from "../newsletter/site-text.ts"
import {
  ForgotPasswordScreen,
  type ForgotPasswordScreenProps,
  ResetPasswordScreen,
  type ResetPasswordScreenProps,
} from "./password-reset-screen.tsx"
import {
  SUBSCRIBE_FAILURES,
  SubscribeForm,
  type SubscribeFormProps,
  SubscriptionConfirmScreen,
  type SubscriptionConfirmScreenProps,
  UnsubscribeScreen,
  type UnsubscribeScreenProps,
} from "../newsletter/subscribe-screen.tsx"

const window = new Window({ url: "http://app.localhost/" })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  getComputedStyle: globalThis.getComputedStyle,
  HTMLElement: globalThis.HTMLElement,
}

beforeAll(() => {
  // Preact draws into `document`; EnhancedForm reads a form with `new FormData(form)`, which only
  // the DOM's own FormData can do. AuthForm checks a field with `instanceof HTMLElement`.
  Object.assign(globalThis, {
    document: window.document,
    FormData: window.FormData,
    HTMLElement: window.HTMLElement,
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

/** Renders `node` into a fresh element in the page, effects run. */
async function mount(node: VNode): Promise<HTMLElement> {
  root = document.createElement("div")
  document.body.append(root)
  await act(() => render(node, root!))
  return root
}

/** Renders `node` in place of what `mount` drew, the way an app re-renders with new props. */
async function rerender(node: VNode): Promise<void> {
  await act(() => render(node, root!))
}

/** The one element `selector` finds, or a failure naming it. */
function find<T extends Element = HTMLElement>(selector: string): T {
  const element = root?.querySelector(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element as unknown as T
}

/** Types `value` into a field the way a person does: the value changes, then `input` fires. */
async function type(selector: string, value: string): Promise<void> {
  const field = find<HTMLInputElement>(selector)
  field.value = value
  await act(() => {
    field.dispatchEvent(new window.Event("input", { bubbles: true }) as unknown as Event)
  })
}

/**
 * Submits the form that holds the element `selector` finds, from its submit button, and lets
 * EnhancedForm's callback run. Returns whether the native post was cancelled.
 */
async function submit(selector: string): Promise<boolean> {
  const form = find(selector).closest("form")!
  form.querySelector<HTMLButtonElement>("button[type=submit]")?.focus()
  const event = new window.SubmitEvent("submit", { bubbles: true, cancelable: true })
  await act(async () => {
    form.dispatchEvent(event as unknown as Event)
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
  return event.defaultPrevented
}

/**
 * What has focus: its `data-e2e`, or its tag name when it has none. A string, so a failed check
 * prints two names instead of diffing two DOM nodes, which never finishes.
 */
function focused(): string | undefined {
  const element = document.activeElement
  return element?.getAttribute("data-e2e") ?? element?.tagName
}

/** Records every call made to the function it hands out. */
function spy<A extends unknown[]>(): { calls: A[]; fn: (...args: A) => void } {
  const calls: A[] = []
  return { calls, fn: (...args: A) => void calls.push(args) }
}

const authDefaults: AuthScreenProps = {
  screen: "sign-in",
  isSignedIn: false,
  isMfaRequired: false,
  busy: false,
  error: null,
}

describe("AuthScreen in the browser", () => {
  it("signs in with what the person typed through the app's callback instead of the native post", async () => {
    const signIn = spy<[{ login: string; password: string }]>()
    await mount(<AuthScreen {...authDefaults} onSignIn={signIn.fn} />)

    await type("input[name=login]", "ada@example.com")
    await type("input[name=password]", "long-enough")

    expect(await submit("input[name=login]")).toBe(true)
    expect(signIn.calls).toEqual([[{ login: "ada@example.com", password: "long-enough" }]])
  })

  it("hands what a bot typed into the honeypot field to the app with the sign-up", async () => {
    const signUp = spy<[{ login: string; password: string }, string]>()
    await mount(<AuthScreen {...authDefaults} screen="sign-up" onSignUp={signUp.fn} />)

    await type("input[name=email]", "ada@example.com")
    await type("input[name=password]", "long-enough")
    await type("input[name=hp-field]", "http://spam.example")

    expect(await submit("input[name=email]")).toBe(true)
    expect(signUp.calls.map(([, honeypot]) => honeypot)).toEqual(["http://spam.example"])
  })

  it("moves focus to the error when a sign-in comes back refused", async () => {
    await mount(<AuthScreen {...authDefaults} onSignIn={() => {}} />)
    await type("input[name=login]", "ada@example.com")
    await type("input[name=password]", "long-enough")
    await submit("input[name=login]")

    // The app marks the form busy, which disables the submit button and drops its focus.
    await rerender(<AuthScreen {...authDefaults} busy onSignIn={() => {}} />)
    await rerender(
      <AuthScreen {...authDefaults} error="Wrong email or password." onSignIn={() => {}} />,
    )

    expect(focused()).toBe("auth-form-error")
  })

  it(`switches to recovery only for a pending challenge and refocuses after a refusal`, async () => {
    const code = spy<[string]>()
    const change = spy<[boolean]>()
    const props = {
      ...authDefaults,
      screen: `one-time-code` as const,
      onOneTimeCode: code.fn,
      onRecoveryChange: change.fn,
    }
    await mount(<AuthScreen {...props} />)
    expect(root!.querySelectorAll(`[data-e2e=use-recovery]`)).toHaveLength(0)
    const challenge = { ...props, isMfaRequired: true }
    await rerender(<AuthScreen {...challenge} />)
    await act(() => find(`[data-e2e=use-recovery]`).click())
    expect(change.calls).toEqual([[true]])
    await rerender(<AuthScreen {...challenge} recovery />)
    const field = `input[name=code]`
    expect(focused()).toBe(`recovery-code`)
    await submit(field)
    expect(root!.textContent).toContain(`Enter a recovery code.`)
    expect(code.calls).toEqual([])
    await type(field, ` abcd-EFGH ijkl-mnop `)
    await submit(field)
    await rerender(<AuthScreen {...challenge} recovery busy />)
    await submit(field)
    expect(code.calls).toEqual([[`abcd-EFGH ijkl-mnop`]])
    await rerender(<AuthScreen {...challenge} recovery error="Refused" />)
    expect(focused()).toBe(`recovery-code`)
    expect(root!.textContent).toContain(`Refused`)
    window.dispatchEvent(new window.Event(`pagehide`))
    expect(find<HTMLInputElement>(field).value).toBe(``)
    await act(() => find(`[data-e2e=use-authenticator]`).click())
    expect(change.calls).toEqual([[true], [false]])
    await rerender(<AuthScreen {...challenge} />)
    expect(focused()).toBe(`auth-form-code`)
    expect(root!.textContent).not.toContain(`Refused`)
  })

  it("sends the one-time code through the app's callback", async () => {
    const code = spy<[string]>()
    await mount(
      <AuthScreen {...authDefaults} screen="one-time-code" isMfaRequired onOneTimeCode={code.fn} />,
    )

    await type("input[name=otp]", "012345")

    expect(await submit("input[name=otp]")).toBe(true)
    expect(code.calls).toEqual([["012345"]])
  })

  it("names the invitation on sign-up and sign-in, and keeps it in the link to the other", async () => {
    const next = "/invite/AbC_9"
    await mount(<AuthScreen {...authDefaults} screen="sign-up" next={next} guest />)
    expect(find("h1").textContent).toBe("You're invited to a group")
    expect(find("a[href^='/sign-in']").getAttribute("href")).toBe("/sign-in?next=%2Finvite%2FAbC_9")
    // Joining needs an account: no guest "Try it now" competes with the form.
    expect(root!.querySelector("[data-e2e=try-it-now]")).toBeNull()

    await rerender(<AuthScreen {...authDefaults} screen="sign-in" next={next} guest />)
    expect(find("h1").textContent).toBe("You're invited to a group")
    expect(find("h1 + p").textContent).toBe("Sign in to see the invitation and join.")
    expect(root!.querySelector("[data-e2e=no-account-yet]")).toBeNull()
    expect(find("a[href^='/sign-up']").getAttribute("href")).toBe("/sign-up?next=%2Finvite%2FAbC_9")

    await rerender(<AuthScreen {...authDefaults} screen="sign-in" next="/notes" />)
    expect(find("h1").textContent).toBe("Welcome back")
  })

  it("offers an account and a guest on sign-in while sign-up is open and guests are on", async () => {
    await mount(<AuthScreen {...authDefaults} guest />)
    expect(find("a[href^='/sign-up']").textContent).toBe("Create an account")
    expect(root!.querySelector("[data-e2e=no-account-yet]")).not.toBeNull()
    expect(root!.querySelector("[data-e2e=invite-only]")).toBeNull()

    await rerender(<AuthScreen {...authDefaults} screen="sign-up" guest />)
    expect(find("[data-e2e=try-it-now]").textContent).toContain("keep your work")
  })

  it("offers guest entry before sign-in only on the demo and keeps the destination", async () => {
    for (const demo of [true, false]) {
      await mount(
        <AuthScreen
          {...authDefaults}
          guest
          demo={demo}
          next="/notes"
          lastSignIn={{ method: "password", email: null }}
        />,
      )
      const order = root!.querySelectorAll(
        "[data-e2e=try-from-sign-in], [data-e2e=last-sign-in], input[name=login]",
      )
      expect([...order].map((el) => el.getAttribute("data-e2e"))).toEqual(
        demo
          ? ["try-from-sign-in", "last-sign-in", "auth-form-login"]
          : ["last-sign-in", "auth-form-login", "try-from-sign-in"],
      )
      expect(find("[data-e2e=try-from-sign-in]").getAttribute("href")).toBe("/try?next=%2Fnotes")
    }
  })

  it("keeps guest entry off the demo when an account is required", async () => {
    for (
      const props of [
        { guest: false },
        { inviteOnly: true },
        { next: "/invite/AbC_9" },
        { next: "/authorize" },
        { screen: "one-time-code", isMfaRequired: true },
      ] as const
    ) {
      await mount(<AuthScreen {...authDefaults} demo guest {...props} />)
      expect(root!.querySelectorAll("[data-e2e=try-from-sign-in]").length).toBe(0)
    }
  })

  it("warns about the daily wipe instead of promising retention on demo sign-up", async () => {
    const legal = { terms: "/terms", privacy: "/privacy" }
    await mount(<AuthScreen {...authDefaults} screen="sign-up" guest demo legal={legal} />)
    const offer = find("[data-e2e=try-it-now]")
    expect(offer.textContent).toContain("every day")
    expect(offer.textContent).not.toContain("keep your work")
    expect([...offer.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual([
      "/try",
      "/terms",
      "/privacy",
    ])
  })

  it("offers an account but no guest while sign-up is open and guests are off", async () => {
    await mount(<AuthScreen {...authDefaults} />)
    expect(find("a[href^='/sign-up']").textContent).toBe("Create an account")
    expect(root!.querySelector("[data-e2e=no-account-yet]")).toBeNull()

    await rerender(<AuthScreen {...authDefaults} screen="sign-up" />)
    expect(root!.querySelector("[data-e2e=try-it-now]")).toBeNull()
    expect(root!.querySelector("input[name=email]")).not.toBeNull()
  })

  it("says sign-up is by invitation on an invite-only server's sign-in, with no way to sign up or try", async () => {
    await mount(<AuthScreen {...authDefaults} guest inviteOnly />)
    expect(find("[data-e2e=invite-only]").textContent).toBe(
      "Sign-up is by invitation on this server. Ask a member to send you an invitation link.",
    )
    expect(root!.querySelector("a[href^='/sign-up']")).toBeNull()
    expect(root!.querySelector("[data-e2e=no-account-yet]")).toBeNull()
    // The sign-in form itself stays.
    expect(root!.querySelector("input[name=login]")).not.toBeNull()
  })

  it("keeps the way to sign up on an invite-only server's sign-in opened by an invitation link", async () => {
    await mount(<AuthScreen {...authDefaults} guest inviteOnly next="/invite/AbC_9" />)
    expect(find("a[href^='/sign-up']").getAttribute("href")).toBe("/sign-up?next=%2Finvite%2FAbC_9")
    expect(root!.querySelector("[data-e2e=invite-only]")).toBeNull()
    expect(root!.querySelector("[data-e2e=no-account-yet]")).toBeNull()
  })

  it("draws no sign-up form or provider on an invite-only server without an invitation, only the way to sign in", async () => {
    await mount(
      <AuthScreen
        {...authDefaults}
        screen="sign-up"
        guest
        inviteOnly
        next="/notes"
        providers={["google"]}
        onSignUp={() => {}}
        onEmailLink={() => {}}
      />,
    )
    expect(find("h1").textContent).toBe("You need an invitation")
    expect(find("[data-e2e=invite-only]").textContent).toContain("Sign-up is by invitation")
    expect(root!.querySelector("form")).toBeNull()
    expect(root!.querySelector("[data-e2e^=provider-]")).toBeNull()
    expect(root!.querySelector("[data-e2e=link-sign-up]")).toBeNull()
    expect(root!.querySelector("[data-e2e=try-it-now]")).toBeNull()
    const signIn = find("a[href^='/sign-in']")
    expect(signIn.textContent).toBe("Sign in")
    expect(signIn.getAttribute("href")).toBe("/sign-in?next=%2Fnotes")
  })

  it("draws the sign-up form and providers on an invite-only server opened by an invitation link, with no guest", async () => {
    await mount(
      <AuthScreen
        {...authDefaults}
        screen="sign-up"
        guest
        inviteOnly
        next="/invite/AbC_9"
        providers={["google"]}
        onSignUp={() => {}}
      />,
    )
    expect(find("h1").textContent).toBe("You're invited to a group")
    expect(root!.querySelector("input[name=email]")).not.toBeNull()
    expect(find("[data-e2e=provider-google]").getAttribute("href")).toContain(
      "next=%2Finvite%2FAbC_9",
    )
    expect(root!.querySelector("[data-e2e=try-it-now]")).toBeNull()
    expect(root!.querySelector("[data-e2e=invite-only]")).toBeNull()
  })

  it("shows the API's refusal of a closed sign-up under the form without breaking it", async () => {
    await mount(
      <AuthScreen
        {...authDefaults}
        screen="sign-up"
        inviteOnly
        next="/invite/AbC_9"
        error="New accounts on this server are by invitation. Ask a member to invite you."
        onSignUp={() => {}}
      />,
    )
    expect(find("[data-e2e=auth-form-error]").textContent).toContain(
      "New accounts on this server are by invitation.",
    )
    expect(root!.querySelector("input[name=email]")).not.toBeNull()
  })

  it("shows no demo line while the demo is off", async () => {
    await mount(<AuthScreen {...authDefaults} />)
    expect(root!.querySelector("[data-e2e=demo-notice]")).toBeNull()
  })

  it("says on sign-in and sign-up that the demo is public and wiped every day, and folds the rest away", async () => {
    for (
      const { screen, inviteOnly } of [
        { screen: "sign-in", inviteOnly: false },
        { screen: "sign-up", inviteOnly: false },
        { screen: "sign-up", inviteOnly: true },
      ] as const
    ) {
      for (const guest of [false, true]) {
        await mount(
          <AuthScreen
            {...authDefaults}
            screen={screen}
            inviteOnly={inviteOnly}
            guest={guest}
            demo
          />,
        )
        const notice = find("[data-e2e=demo-notice]")
        const more = notice.querySelector("details")!
        expect(more.open).toBe(false)
        expect(more.querySelector("summary")!.textContent).toBe("More about the demo")
        expect(more.textContent).toContain(
          guest && !inviteOnly
            ? "Every new account, guest or not, comes with demo data"
            : "New accounts come with demo data",
        )
        expect(more.textContent).toContain("admin panel is public")
        expect(more.textContent).toContain("your email address and IP address")

        more.remove()
        expect(notice.textContent).toContain("public demo")
        expect(notice.textContent).toContain("every day")
        // The public admin panel lists every account, so a visitor learns it before signing up.
        expect(notice.textContent).toContain("other visitors can see your email address")
      }
      await mount(<AuthScreen {...authDefaults} screen={screen} demo />)
      const notice = find("[data-e2e=demo-notice]")
      // Standing information, found while reading: no live region announces it.
      expect(notice.getAttribute("role")).toBeNull()
      // The line comes before the form, which keeps the page's one primary action.
      expect(
        notice.compareDocumentPosition(find("form")) & window.Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy()
      expect(notice.querySelector("button, a")).toBeNull()
    }

    await rerender(<AuthScreen {...authDefaults} screen="one-time-code" isMfaRequired demo />)
    expect(root!.querySelector("[data-e2e=demo-notice]")).toBeNull()
  })
})

const forgotDefaults: ForgotPasswordScreenProps = {
  email: "",
  onEmailChange: () => {},
  error: null,
  pending: false,
}

describe("ForgotPasswordScreen in the browser", () => {
  it("starts in the address field and asks for the code through the app's callback", async () => {
    const change = spy<[string]>()
    const send = spy<[]>()
    await mount(
      <ForgotPasswordScreen {...forgotDefaults} onEmailChange={change.fn} onSubmit={send.fn} />,
    )
    await act(() => Promise.resolve())
    expect(focused()).toBe("forgot-password-email")

    await type("[data-e2e=forgot-password-email]", "ada@example.com")

    expect(change.calls).toEqual([["ada@example.com"]])
    expect(await submit("[data-e2e=forgot-password-email]")).toBe(true)
    expect(send.calls).toHaveLength(1)
  })

  it("hands what a bot typed into the honeypot field to the app", async () => {
    const send = spy<[string]>()
    await mount(<ForgotPasswordScreen {...forgotDefaults} onSubmit={send.fn} />)

    await type("[data-e2e=forgot-password-email]", "ada@example.com")
    await type("input[name=hp-field]", "http://spam.example")

    expect(await submit("[data-e2e=forgot-password-email]")).toBe(true)
    expect(send.calls).toEqual([["http://spam.example"]])
  })

  it("ties an error to the address field and moves focus there", async () => {
    await mount(<ForgotPasswordScreen {...forgotDefaults} />)
    find("[data-e2e=forgot-password-submit]").focus()

    await rerender(
      <ForgotPasswordScreen {...forgotDefaults} error="Enter a valid e-mail address" />,
    )

    const field = find("[data-e2e=forgot-password-email]")
    const describedBy = field.getAttribute("aria-describedby") ?? ""
    expect(field.getAttribute("aria-invalid")).toBe("true")
    expect(describedBy.split(" ").map((id) => document.getElementById(id)?.textContent))
      .toContain("Enter a valid e-mail address")
    expect(focused()).toBe("forgot-password-email")
  })

  it("keeps focus where it is when the address changes without an error", async () => {
    await mount(<ForgotPasswordScreen {...forgotDefaults} />)
    await act(() => Promise.resolve())
    find("[data-e2e=forgot-password-submit]").focus()

    await rerender(
      <ForgotPasswordScreen {...forgotDefaults} email="ada@example.com" error={null} />,
    )

    expect(focused()).toBe("forgot-password-submit")
  })
})

const resetDefaults: ResetPasswordScreenProps = {
  email: "ada@example.com",
  newPassword: "",
  onNewPasswordChange: () => {},
  done: false,
  error: null,
  pending: false,
  onStartOver: () => {},
}

describe("ResetPasswordScreen in the browser", () => {
  it("reports the new password and saves it through the app's callback", async () => {
    const change = spy<[string]>()
    const save = spy<[]>()
    await mount(
      <ResetPasswordScreen
        {...resetDefaults}
        onNewPasswordChange={change.fn}
        onSubmit={save.fn}
      />,
    )

    await type("[data-e2e=reset-password-new]", "battery-staple")

    expect(change.calls).toEqual([["battery-staple"]])
    expect(await submit("[data-e2e=reset-password-new]")).toBe(true)
    expect(save.calls).toHaveLength(1)
  })

  it("ties an error to the new password field and moves focus there", async () => {
    await mount(<ResetPasswordScreen {...resetDefaults} />)
    find("[data-e2e=reset-password-submit]").focus()

    await rerender(<ResetPasswordScreen {...resetDefaults} error="Use 8 characters or more" />)

    const field = find("[data-e2e=reset-password-new]")
    const describedBy = field.getAttribute("aria-describedby") ?? ""
    expect(describedBy.split(" ").map((id) => document.getElementById(id)?.textContent))
      .toContain("Use 8 characters or more")
    expect(focused()).toBe("reset-password-new")
  })

  it("starts over through the app's callback when the code took too long", async () => {
    const startOver = spy<[]>()
    await mount(<ResetPasswordScreen {...resetDefaults} onStartOver={startOver.fn} />)

    find("[data-e2e=reset-password-start-over]").click()

    expect(startOver.calls).toHaveLength(1)
  })
})

const keepDefaults: KeepScreenProps = {
  isGuest: true,
  providers: [],
  passkeys: false,
  busy: null,
  error: null,
  kept: null,
  onProvider: () => {},
  onPasskey: () => {},
  onEmail: () => {},
  onDone: () => {},
}

describe("KeepScreen in the browser", () => {
  it("hands the address, the password and what a bot typed into the honeypot field to the app", async () => {
    const email = spy<[string, string, string]>()
    await mount(<KeepScreen {...keepDefaults} onEmail={email.fn} />)

    await type("[data-e2e=keep-email]", "ada@example.com")
    await type("input[name=password]", "long-enough")
    await type("input[name=hp-field]", "http://spam.example")

    expect(await submit("[data-e2e=keep-email]")).toBe(true)
    expect(email.calls).toEqual([["ada@example.com", "long-enough", "http://spam.example"]])
  })
})

const subscribeDefaults: SubscribeFormProps = {
  email: "",
  onEmailChange: () => {},
  list: "news",
  sent: false,
  error: null,
  pending: false,
}

describe("SubscribeForm in the browser", () => {
  it("reports the typed address and subscribes through the app's callback", async () => {
    const change = spy<[string]>()
    const send = spy<[]>()
    await mount(
      <SubscribeForm {...subscribeDefaults} onEmailChange={change.fn} onSubmit={send.fn} />,
    )

    await type("[data-e2e=subscribe-email]", "ada@example.com")

    expect(change.calls).toEqual([["ada@example.com"]])
    expect(await submit(`form[action="${FORM_ACTIONS.subscribe}"]`)).toBe(true)
    expect(send.calls).toHaveLength(1)
  })

  it("posts the address, the list, the page's language and the empty honeypot natively when the app takes nothing over", async () => {
    await mount(<SubscribeForm {...subscribeDefaults} email="ada@example.com" language="de" />)

    const form = find<HTMLFormElement>(`form[action="${FORM_ACTIONS.subscribe}"]`)
    expect(Object.fromEntries(new FormData(form))).toEqual({
      list: "news",
      email: "ada@example.com",
      language: "de",
      "hp-field": "",
    })
    expect(await submit(`form[action="${FORM_ACTIONS.subscribe}"]`)).toBe(false)
  })

  it("ties an error to the address field and moves focus there", async () => {
    await mount(<SubscribeForm {...subscribeDefaults} />)
    find("[data-e2e=subscribe-submit]").focus()

    await rerender(<SubscribeForm {...subscribeDefaults} error="Enter a valid e-mail address" />)

    const field = find("[data-e2e=subscribe-email]")
    const describedBy = field.getAttribute("aria-describedby") ?? ""
    expect(describedBy.split(" ").map((id) => document.getElementById(id)?.textContent))
      .toContain("Enter a valid e-mail address")
    expect(focused()).toBe("subscribe-email")
  })

  it("moves focus to the outcome once the link is sent", async () => {
    await mount(<SubscribeForm {...subscribeDefaults} />)
    find("[data-e2e=subscribe-submit]").focus()

    await rerender(<SubscribeForm {...subscribeDefaults} sent />)

    expect(focused()).toBe("subscribe-sent-status")
  })

  it("leaves focus alone on a page that opens on the outcome", async () => {
    await mount(<SubscribeForm {...subscribeDefaults} sent />)

    expect(focused()).not.toBe("subscribe-sent-status")
  })
})

const confirmDefaults: SubscriptionConfirmScreenProps = {
  state: "confirm",
  list: "news",
  token: "token-from-the-link",
  error: null,
  pending: false,
}

describe("SubscriptionConfirmScreen in the browser", () => {
  it("confirms through the app's callback", async () => {
    const confirm = spy<[]>()
    await mount(<SubscriptionConfirmScreen {...confirmDefaults} onSubmit={confirm.fn} />)

    expect(await submit(`form[action="${FORM_ACTIONS.subscribeConfirm}"]`)).toBe(true)
    expect(confirm.calls).toHaveLength(1)
  })

  it("posts the link's list and token and the page's language natively when the app takes nothing over", async () => {
    await mount(<SubscriptionConfirmScreen {...confirmDefaults} language="en" />)

    const form = find<HTMLFormElement>(`form[action="${FORM_ACTIONS.subscribeConfirm}"]`)
    expect(Object.fromEntries(new FormData(form)))
      .toEqual({ list: "news", token: "token-from-the-link", language: "en" })
    expect(await submit(`form[action="${FORM_ACTIONS.subscribeConfirm}"]`)).toBe(false)
  })

  it("shows a failed confirm under the form and moves focus there", async () => {
    await mount(<SubscriptionConfirmScreen {...confirmDefaults} />)
    find("[data-e2e=subscription-confirm-submit]").focus()

    await rerender(<SubscriptionConfirmScreen {...confirmDefaults} state="error" />)

    expect(find("[data-e2e=subscription-confirm-error]").textContent)
      .toBe(siteEnglishText().t(SUBSCRIBE_FAILURES.confirm))
    expect(focused()).toBe("subscription-confirm-error")
  })

  it("moves focus to the outcome once the subscription is confirmed", async () => {
    await mount(<SubscriptionConfirmScreen {...confirmDefaults} />)
    find("[data-e2e=subscription-confirm-submit]").focus()

    await rerender(<SubscriptionConfirmScreen {...confirmDefaults} state="done" />)

    expect(focused()).toBe("subscription-confirm-done-status")
  })
})

const unsubscribeDefaults: UnsubscribeScreenProps = {
  state: "confirm",
  list: "news",
  token: "token-from-the-link",
  error: null,
  pending: false,
}

describe("UnsubscribeScreen in the browser", () => {
  it("unsubscribes through the app's callback", async () => {
    const leave = spy<[]>()
    await mount(<UnsubscribeScreen {...unsubscribeDefaults} onSubmit={leave.fn} />)

    expect(await submit(`form[action="${FORM_ACTIONS.unsubscribe}"]`)).toBe(true)
    expect(leave.calls).toHaveLength(1)
  })

  it("posts the link's list and token natively when the app takes nothing over", async () => {
    await mount(<UnsubscribeScreen {...unsubscribeDefaults} />)

    const form = find<HTMLFormElement>(`form[action="${FORM_ACTIONS.unsubscribe}"]`)
    expect(Object.fromEntries(new FormData(form)))
      .toEqual({ list: "news", token: "token-from-the-link" })
    expect(await submit(`form[action="${FORM_ACTIONS.unsubscribe}"]`)).toBe(false)
  })

  it("shows a failed unsubscribe under the form and moves focus there", async () => {
    await mount(<UnsubscribeScreen {...unsubscribeDefaults} />)
    find("[data-e2e=unsubscribe-submit]").focus()

    await rerender(<UnsubscribeScreen {...unsubscribeDefaults} state="error" />)

    expect(find("[data-e2e=unsubscribe-error]").textContent).toBe(
      siteEnglishText().t(SUBSCRIBE_FAILURES.unsubscribe),
    )
    expect(focused()).toBe("unsubscribe-error")
  })

  it("moves focus to the outcome once the address is removed", async () => {
    await mount(<UnsubscribeScreen {...unsubscribeDefaults} />)
    find("[data-e2e=unsubscribe-submit]").focus()

    await rerender(<UnsubscribeScreen {...unsubscribeDefaults} state="done" />)

    expect(focused()).toBe("unsubscribe-done-status")
  })
})
