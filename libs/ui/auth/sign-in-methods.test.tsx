// deno-lint-ignore-file ui-text/no-literal
/**
 * Sign-in with a provider, driven in a browser DOM (happy-dom): the "Continue with" links on the
 * auth pages, the question before a provider creates an account, and the profile's sign-in
 * methods. What is offered, what asks first, what the app receives and where focus goes.
 */
import { createTranslator } from "@spy4x/platform/universal/i18n"
import appEn from "@i18n/app/en.ts"
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import { Button } from "@spy4x/preact-ui/button"
import { type PendingSignUp, type SignInMethod, UserMFAStatus } from "@domain/identity"
import {
  ProfileScreen,
  type ProfileScreenProps,
  providerOnlyNames,
} from "../profile/profile-screen.tsx"
import { AuthScreen, type AuthScreenProps } from "./auth-screen.tsx"
import { ConfirmSignUpScreen, type ConfirmSignUpScreenProps } from "./confirm-sign-up-screen.tsx"
import {
  SIGN_IN_METHODS_FAILURE,
  SIGN_IN_METHODS_LOAD_FAILURE,
  SignInMethods,
  type SignInMethodsProps,
} from "./sign-in-methods.tsx"
import { SCREEN_PATHS } from "../shell/progressive.tsx"
import { providerProofOf } from "./provider-proof.tsx"

/** The product's English, as a screen without a provider reads it. */
const EN = createTranslator({ language: "en", catalogs: [{ source: appEn }] })

const window = new Window({ url: "http://app.localhost/" })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  getComputedStyle: globalThis.getComputedStyle,
  CSS: globalThis.CSS,
  location: globalThis.location,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    FormData: window.FormData,
    getComputedStyle: window.getComputedStyle.bind(window),
    CSS: window.CSS,
    // A link asks whether its address is this page's own before it hands a click to the router.
    location: window.location,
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
  root = document.createElement("div")
  document.body.append(root)
  await act(() => render(node, root!))
  return root
}

function find<T extends Element = HTMLElement>(selector: string): T {
  const element = document.querySelector(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element as unknown as T
}

async function click(selector: string): Promise<void> {
  await act(() => {
    find(selector).dispatchEvent(
      new window.MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        button: 0,
      }) as unknown as Event,
    )
  })
}

/** Submits the form around `selector`, as pressing its button does. */
async function submit(selector: string): Promise<void> {
  const form = find(selector).closest("form")
  if (!form) throw new Error(`${selector} is in no form`)
  await act(async () => {
    form.dispatchEvent(
      new window.SubmitEvent("submit", { bubbles: true, cancelable: true }) as unknown as Event,
    )
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

async function type(selector: string, value: string): Promise<void> {
  const field = find<HTMLInputElement>(selector)
  field.value = value
  await act(() => {
    field.dispatchEvent(new window.Event("input", { bubbles: true }) as unknown as Event)
  })
}

/** Clicks the button labelled `label` inside the dialog `dialog` names by its `data-e2e`. */
async function clickInDialog(dialog: string, label: string): Promise<void> {
  const button = [...document.querySelectorAll(`[data-e2e=${dialog}] button`)]
    .find((candidate) => candidate.textContent?.trim() === label)
  if (!button) throw new Error(`the ${dialog} dialog has no ${label} button`)
  await act(() => {
    button.dispatchEvent(new window.MouseEvent("click", { bubbles: true }) as unknown as Event)
  })
}

/** What has focus: its `data-e2e`, or its tag name when it has none. */
function focused(): string {
  const element = document.activeElement
  return element?.getAttribute("data-e2e") ?? element?.tagName ?? "nothing"
}

const authDefaults: AuthScreenProps = {
  screen: "sign-in",
  isSignedIn: false,
  isMfaRequired: false,
  busy: false,
  error: null,
}

describe("AuthScreen last sign-in", () => {
  const last = { method: "google", email: "a***@example.com" } as const

  it("says on the sign-in screen which method was used last, with the masked address", async () => {
    await mount(<AuthScreen {...authDefaults} lastSignIn={last} />)

    expect(find("[data-e2e=last-sign-in] span").textContent)
      .toBe("Last time you signed in with Google (a***@example.com).")
    expect(find("[data-e2e=last-sign-in-forget]").textContent).toBe("Not you? Use another account")
  })

  it("names a password sign-in that kept no address", async () => {
    await mount(<AuthScreen {...authDefaults} lastSignIn={{ method: "password", email: null }} />)

    expect(find("[data-e2e=last-sign-in] span").textContent)
      .toBe("Last time you signed in with your password.")
  })

  it("shows nothing when the browser remembers nothing, or on another screen", async () => {
    await mount(<AuthScreen {...authDefaults} />)
    expect(document.querySelectorAll("[data-e2e=last-sign-in]").length).toBe(0)

    for (const screen of ["sign-up", "one-time-code"] as const) {
      await act(() =>
        render(<AuthScreen {...authDefaults} screen={screen} lastSignIn={last} />, root!)
      )
      expect(document.querySelectorAll("[data-e2e=last-sign-in]").length).toBe(0)
    }
  })

  it("forgets on request, says so and moves focus to that sentence", async () => {
    let forgotten = 0
    await mount(
      <AuthScreen {...authDefaults} lastSignIn={last} onForgetLastSignIn={() => forgotten++} />,
    )

    await click("[data-e2e=last-sign-in-forget]")

    expect(forgotten).toBe(1)
    expect(document.querySelectorAll("[data-e2e=last-sign-in]").length).toBe(0)
    expect(find("[data-e2e=last-sign-in-forgotten]").getAttribute("role")).toBe("status")
    expect(focused()).toBe("last-sign-in-forgotten")
  })
})

describe("AuthScreen provider links", () => {
  it("offers one link per provider that is on, to the API's start route", async () => {
    await mount(<AuthScreen {...authDefaults} providers={["google", "github"]} />)

    const links = [...document.querySelectorAll<HTMLAnchorElement>("a[data-e2e^=provider-]")]
    expect(links.map((link) => [link.textContent?.trim(), link.getAttribute("href")])).toEqual([
      ["Continue with Google", "/api/auth/google/start"],
      ["Continue with GitHub", "/api/auth/github/start"],
    ])
  })

  it("shows no provider link when none is on", async () => {
    await mount(<AuthScreen {...authDefaults} />)
    expect(document.querySelectorAll("[data-e2e^=provider-]").length).toBe(0)

    await mount(<AuthScreen {...authDefaults} screen="sign-up" providers={["github"]} />)
    expect([...document.querySelectorAll("[data-e2e^=provider-]")].map((link) => link.textContent))
      .toEqual(["Continue with GitHub"])
  })

  it("carries the page to return to into the provider link", async () => {
    await mount(<AuthScreen {...authDefaults} providers={["google"]} next="/notes/abc?tab=2" />)

    expect(find("[data-e2e=provider-google]").getAttribute("href"))
      .toBe("/api/auth/google/start?next=%2Fnotes%2Fabc%3Ftab%3D2")
  })

  it("leaves the app for the provider instead of routing inside it", async () => {
    const routed: string[] = []
    await mount(
      <AuthScreen
        {...authDefaults}
        providers={["google"]}
        navigate={(path) => void routed.push(path)}
      />,
    )

    // A link inside the app goes through the router: without it this test would prove nothing.
    await click(`a[href="/forgot-password"]`)
    expect(routed).toEqual(["/forgot-password"])

    await click("[data-e2e=provider-google]")

    expect(routed).toEqual(["/forgot-password"])
  })

  it("hands a provider click to the app instead of following the link, when the app asks", async () => {
    const started: string[] = []
    await mount(
      <AuthScreen
        {...authDefaults}
        providers={["google", "github"]}
        next="/notes"
        onProviderStart={(provider) => void started.push(provider)}
      />,
    )

    const link = find<HTMLAnchorElement>("[data-e2e=provider-github]")
    const event = new window.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 })
    await act(() => void link.dispatchEvent(event as unknown as Event))

    expect(started).toEqual(["github"])
    expect(event.defaultPrevented).toBe(true)
    // The link still works where a page without the app reads it, such as a new tab.
    expect(link.getAttribute("href")).toBe("/api/auth/github/start?next=%2Fnotes")
  })

  it("offers no provider on the one-time-code page", async () => {
    await mount(
      <AuthScreen {...authDefaults} screen="one-time-code" isMfaRequired providers={["google"]} />,
    )

    expect(document.querySelectorAll("[data-e2e^=provider-]").length).toBe(0)
  })
})

/** How a button is drawn: its classes without the width, in a fixed order. */
function look(button: Element): string {
  return [...button.classList].filter((name) => name !== "w-full").sort().join(" ")
}

const waiting: PendingSignUp = {
  provider: "google",
  email: "ada@example.com",
  name: null,
  avatarUrl: null,
  expiresAt: "2026-11-04T08:10:00.000Z",
  unconfirmedAccount: false,
}

/** The question with a sign-up waiting, recording which answer the app received. */
function confirmProps(
  answers: string[],
  props: Partial<ConfirmSignUpScreenProps> = {},
): ConfirmSignUpScreenProps {
  return {
    pending: waiting,
    busy: false,
    error: null,
    onBack: () => void answers.push("back"),
    onCreate: () => void answers.push("create"),
    ...props,
  }
}

describe("ConfirmSignUpScreen", () => {
  it("asks before creating, naming the provider and the address", async () => {
    await mount(<ConfirmSignUpScreen {...confirmProps([])} />)

    expect(find("h1").textContent).toBe("Create a new account?")
    const card = find("[data-e2e=confirm-sign-up]").textContent
    expect(card).toContain("This Google account isn't linked to any account here:")
    expect(find("[data-e2e=confirm-sign-up-email]").textContent).toBe("ada@example.com")
    expect(card).toContain("Nothing has been created yet.")
  })

  it("warns before creating that an unconfirmed account with this address gets locked", async () => {
    const mounted = await mount(<ConfirmSignUpScreen {...confirmProps([])} />)
    expect(document.querySelectorAll("[data-e2e=confirm-sign-up-unconfirmed]").length).toBe(0)

    await act(() => {
      render(
        <ConfirmSignUpScreen
          {...confirmProps([], { pending: { ...waiting, unconfirmedAccount: true } })}
        />,
        mounted,
      )
    })

    const warning = find("[data-e2e=confirm-sign-up-unconfirmed]")
    expect(warning.textContent).toContain("already uses this email but never verified it.")
    expect(warning.textContent).toContain("its password stops working")
    expect(warning.textContent).toContain("To keep it, go back, sign in with its password")
    // Read before either answer can be given.
    const back = find("[data-e2e=confirm-sign-up-back]")
    expect(warning.compareDocumentPosition(back) & 4).toBe(4)
  })

  it("makes going back the first and the main action, and creating the second", async () => {
    await mount(<ConfirmSignUpScreen {...confirmProps([])} />)

    const buttons = [...document.querySelectorAll("[data-e2e=confirm-sign-up] button")]
    expect(buttons.map((button) => button.textContent?.trim())).toEqual([
      "I already have an account. Back to sign in",
      "Create a new account",
    ])
    // Drawn as the library draws its main and its secondary button.
    const [back, create] = buttons.map(look)
    const reference = await mount(
      <>
        <Button>Main</Button>
        <Button variant="secondary">Second</Button>
      </>,
    )
    const [main, second] = [...reference.querySelectorAll("button")].map(look)
    expect(main).not.toBe(second)
    expect(back).toBe(main)
    expect(create).toBe(second)
  })

  // happy-dom draws no layout, so the width is read from the class that sets it.
  it("spans the card with going back, and with Back to sign in once nothing is left to confirm (class check: no layout here)", async () => {
    await mount(<ConfirmSignUpScreen {...confirmProps([])} />)
    expect(find("[data-e2e=confirm-sign-up-back]").classList.contains("w-full")).toBe(true)

    await mount(<ConfirmSignUpScreen {...confirmProps([], { pending: null })} />)
    const back = [...find("[data-e2e=confirm-sign-up-gone]").querySelectorAll("a")]
      .find((link) => link.textContent?.trim() === "Back to sign in")
    expect(back?.getAttribute("href")).toBe(SCREEN_PATHS.signIn)
    expect(back?.classList.contains("w-full")).toBe(true)
  })

  it("tells the app which answer was given", async () => {
    const answers: string[] = []
    await mount(<ConfirmSignUpScreen {...confirmProps(answers)} />)

    await click("[data-e2e=confirm-sign-up-back]")
    expect(answers).toEqual(["back"])

    await submit("[data-e2e=confirm-sign-up-create]")
    expect(answers).toEqual(["back", "create"])
  })

  it("takes no second answer while one is in flight", async () => {
    const answers: string[] = []
    await mount(<ConfirmSignUpScreen {...confirmProps(answers, { busy: true })} />)

    await submit("[data-e2e=confirm-sign-up-create]")
    await click("[data-e2e=confirm-sign-up-back]")

    expect(answers).toEqual([])
    expect(find<HTMLButtonElement>("[data-e2e=confirm-sign-up-back]").disabled).toBe(true)
  })

  it("moves focus to the reason when creating the account failed", async () => {
    const mounted = await mount(<ConfirmSignUpScreen {...confirmProps([])} />)
    expect(focused()).not.toBe("confirm-sign-up-error")

    await act(() =>
      render(<ConfirmSignUpScreen {...confirmProps([], { error: "Try again later" })} />, mounted)
    )

    expect(focused()).toBe("confirm-sign-up-error")
    expect(find("[data-e2e=confirm-sign-up-error]").textContent).toContain("Try again later")
  })

  it("names the provider alone when it shared neither a name nor an address", async () => {
    await mount(
      <ConfirmSignUpScreen
        {...confirmProps([], { pending: { ...waiting, provider: "github", email: null } })}
      />,
    )

    expect(find("[data-e2e=confirm-sign-up]").textContent)
      .toContain("This GitHub account isn't linked to any account here.")
    expect(document.querySelector("[data-e2e=confirm-sign-up-identity]")).toBe(null)
  })

  it("shows the provider's picture, name and address side by side, the picture decorative", async () => {
    const picture = "https://lh3.googleusercontent.com/a/ada=s96-c"
    // happy-dom loads no image, so every one reads as finished and empty, which the Avatar takes
    // for a failure on mount. In a browser the picture is still loading then.
    const complete = Object.getOwnPropertyDescriptor(window.HTMLImageElement.prototype, "complete")
    Object.defineProperty(window.HTMLImageElement.prototype, "complete", {
      configurable: true,
      get: () => false,
    })
    try {
      await mount(
        <ConfirmSignUpScreen
          {...confirmProps([], {
            pending: { ...waiting, name: "Ada Lovelace", avatarUrl: picture },
          })}
        />,
      )
    } finally {
      if (complete) Object.defineProperty(window.HTMLImageElement.prototype, "complete", complete)
      else delete (window.HTMLImageElement.prototype as { complete?: boolean }).complete
    }

    const identity = find("[data-e2e=confirm-sign-up-identity]")
    expect(find("[data-e2e=confirm-sign-up-name]").textContent).toBe("Ada Lovelace")
    expect(find("[data-e2e=confirm-sign-up-email]").textContent).toBe("ada@example.com")
    // Decorative: the image has an empty text alternative, as the name beside it says who it is.
    const image = identity.querySelector("img")!
    expect(image.getAttribute("src")).toBe(picture)
    expect(image.getAttribute("alt")).toBe("")

    // A picture that fails, such as one the page's policy blocks, gives way to the initials.
    await act(() => void image.dispatchEvent(new window.Event("error") as unknown as Event))
    const avatar = identity.firstElementChild!
    expect(avatar.querySelector("img")).toBe(null)
    expect(avatar.textContent).toBe("AL")
    expect(avatar.getAttribute("aria-hidden")).toBe("true")
  })

  it("falls back to the name's initials without a picture, and to an icon without a name", async () => {
    const mounted = await mount(
      <ConfirmSignUpScreen
        {...confirmProps([], { pending: { ...waiting, name: "Ada Lovelace" } })}
      />,
    )
    const avatar = () => find("[data-e2e=confirm-sign-up-identity]").firstElementChild!
    expect(avatar().querySelector("img")).toBe(null)
    expect(avatar().textContent).toBe("AL")

    await act(() => render(<ConfirmSignUpScreen {...confirmProps([])} />, mounted))

    expect(avatar().textContent).toBe("")
    expect(avatar().querySelector("svg")).not.toBe(null)
    expect(document.querySelector("[data-e2e=confirm-sign-up-name]")).toBe(null)
    expect(find("[data-e2e=confirm-sign-up-email]").textContent).toBe("ada@example.com")
  })

  it("shows the name alone when the provider shared no address", async () => {
    await mount(
      <ConfirmSignUpScreen
        {...confirmProps([], {
          pending: { ...waiting, provider: "github", email: null, name: "Ada Lovelace" },
        })}
      />,
    )

    expect(find("[data-e2e=confirm-sign-up-name]").textContent).toBe("Ada Lovelace")
    expect(document.querySelector("[data-e2e=confirm-sign-up-email]")).toBe(null)
    expect(find("[data-e2e=confirm-sign-up]").textContent).toContain("any account here:")
  })

  it("offers only the way back to sign-in when nothing waits", async () => {
    await mount(<ConfirmSignUpScreen {...confirmProps([], { pending: null })} />)

    const gone = find("[data-e2e=confirm-sign-up-gone]")
    expect(gone.textContent).toContain("No account was created")
    expect(gone.querySelectorAll("button").length).toBe(0)
    expect(gone.querySelector("a")?.getAttribute("href")).toBe("/sign-in")
  })

  it("offers no answer while it is not known whether a sign-up waits", async () => {
    await mount(<ConfirmSignUpScreen {...confirmProps([], { pending: undefined })} />)

    expect(document.querySelectorAll("button").length).toBe(0)
  })
})

const password: SignInMethod = {
  id: 3,
  kind: "password",
  email: "ada@example.com",
  current: true,
  canUnlink: false,
  createdAt: "2026-10-01T09:00:00.000Z",
}
const google: SignInMethod = {
  id: 8,
  kind: "google",
  email: "ada@example.com",
  current: false,
  canUnlink: true,
  createdAt: "2026-10-12T09:00:00.000Z",
}

/** The card with a password and Google, recording what the app was asked to do. */
function methodsProps(
  asked: (string | number)[],
  props: Partial<SignInMethodsProps> = {},
): SignInMethodsProps {
  return {
    methods: [password, google],
    available: ["github"],
    pending: false,
    error: null,
    onLink: (provider) => void asked.push(provider),
    onUnlink: (id) => void asked.push(id),
    ...props,
  }
}

function isOpen(dialog: string): boolean {
  return document.querySelector<HTMLDialogElement>(`dialog[data-e2e=${dialog}]`)?.open === true
}

describe("SignInMethods", () => {
  it("lists each method with its address and marks the one this device used", async () => {
    await mount(<SignInMethods {...methodsProps([])} />)

    const passwordRow = find("[data-e2e=sign-in-method-password]").textContent
    expect(passwordRow).toContain("Password")
    expect(passwordRow).toContain("ada@example.com")
    expect(passwordRow).toContain("Used on this device")
    const googleRow = find("[data-e2e=sign-in-method-google]").textContent
    expect(googleRow).toContain("Google")
    expect(googleRow).not.toContain("Used on this device")
  })

  it("says Linked account on a provider that shared no address", async () => {
    const noAddress = { ...google, email: null }
    const passwordNoAddress = { ...password, email: null }
    await mount(
      <SignInMethods {...methodsProps([], { methods: [passwordNoAddress, noAddress] })} />,
    )

    expect(find("[data-e2e=sign-in-method-google]").textContent).toContain("Linked account")
    expect(find("[data-e2e=sign-in-method-password]").textContent).not.toContain("Linked account")
  })

  it("shows a provider's address and no Linked account hint when it has one", async () => {
    await mount(<SignInMethods {...methodsProps([])} />)

    const withAddress = find("[data-e2e=sign-in-method-google]").textContent
    expect(withAddress).toContain("ada@example.com")
    expect(withAddress).not.toContain("Linked account")
  })

  it("offers Unlink only on a method the server says can go", async () => {
    await mount(<SignInMethods {...methodsProps([])} />)

    expect(find("[data-e2e=sign-in-method-password]").querySelectorAll("button").length).toBe(0)
    expect(find("[data-e2e=sign-in-method-unlink-google]").textContent).toBe("Unlink Google")
  })

  it("says when a linked account was added", async () => {
    await mount(<SignInMethods {...methodsProps([])} />)

    expect(find("[data-e2e=sign-in-method-google] time").getAttribute("datetime"))
      .toBe("2026-10-12T09:00:00.000Z")
    expect(document.querySelectorAll("[data-e2e=sign-in-method-password] time").length).toBe(0)
  })

  it("says why the only method has no Unlink", async () => {
    const only = { ...google, current: true, canUnlink: false }
    await mount(<SignInMethods {...methodsProps([], { methods: [only] })} />)

    const row = find("[data-e2e=sign-in-method-google]")
    expect(row.querySelectorAll("button").length).toBe(0)
    expect(row.textContent).toContain("This is your only way to sign in")
  })

  it("does not say a single unlinkable method cannot be unlinked when emailLink covers the account (#1606)", async () => {
    const removable = { ...google, current: true, canUnlink: true }
    await mount(<SignInMethods {...methodsProps([], { methods: [removable], emailLink: true })} />)

    const row = find("[data-e2e=sign-in-method-google]")
    expect(find("[data-e2e=sign-in-method-unlink-google]").textContent).toBe("Unlink Google")
    expect(row.textContent).not.toContain("This is your only way to sign in")
  })

  it("asks before unlinking, and unlinks nothing when the person cancels", async () => {
    const asked: (string | number)[] = []
    await mount(<SignInMethods {...methodsProps(asked)} />)

    await click("[data-e2e=sign-in-method-unlink-google]")
    expect(isOpen("sign-in-method-unlink-confirm")).toBe(true)
    expect(find("[data-e2e=sign-in-method-unlink-confirm]").textContent)
      .toContain("This device stays signed in.")
    expect(asked).toEqual([])

    await clickInDialog("sign-in-method-unlink-confirm", "Cancel")
    expect(asked).toEqual([])
    expect(isOpen("sign-in-method-unlink-confirm")).toBe(false)
  })

  it("asks an account with a password for it before an unlink, and hands it to the app", async () => {
    const asked: [number, string | undefined][] = []
    await mount(
      <SignInMethods
        {...methodsProps([])}
        onUnlink={(id, typed) => void asked.push([id, typed])}
      />,
    )

    await click("[data-e2e=sign-in-method-unlink-google]")

    // Nothing is unlinked until the password is given.
    expect(asked).toEqual([])
    await type("[data-e2e=sign-in-method-unlink-password]", "Passw0rd!")
    await submit("[data-e2e=sign-in-method-unlink-password]")
    expect(asked).toEqual([[8, "Passw0rd!"]])
  })

  it(`announces a wrong unlink password only in the active dialog (#3749)`, async () => {
    const mounted = await mount(<SignInMethods {...methodsProps([])} />)
    await click(`[data-e2e=sign-in-method-unlink-google]`)
    const error = { error: { reason: `PASSWORD_INVALID`, message: `Invalid password` } }
    await act(() => render(<SignInMethods {...methodsProps([], { error })} />, mounted))
    const field = find(`[data-e2e=sign-in-method-unlink-password]`)
    expect(field.getAttribute(`aria-invalid`)).toBe(`true`)
    const live = find(`dialog [aria-live=polite][id]`)
    expect(field.getAttribute(`aria-describedby`)).toBe(live.id)
    expect(live.textContent).toBe(`Reason.PASSWORD_INVALID`)
    expect(focused()).toBe(`sign-in-method-unlink-password`)
    expect(mounted.querySelector(`[role=alert]`)).toBeNull()
    await clickInDialog(`sign-in-method-unlink-confirm`, `Cancel`)
    expect(mounted.textContent).not.toContain(`Reason.PASSWORD_INVALID`)
    await click(`[data-e2e=sign-in-method-unlink-google]`)
    expect(find(`[data-e2e=sign-in-method-unlink-password]`).getAttribute(`aria-invalid`))
      .toBeNull()
    await clickInDialog(`sign-in-method-unlink-confirm`, `Cancel`)
    await click(`[data-e2e=sign-in-method-link-github]`)
    expect(mounted.textContent).not.toContain(`Reason.PASSWORD_INVALID`)
  })

  it(`does not describe an unlink password with a previous link refusal`, async () => {
    const mounted = await mount(<SignInMethods {...methodsProps([])} />)
    await click(`[data-e2e=sign-in-method-link-github]`)
    const error = { error: { reason: `PASSWORD_INVALID`, message: `Invalid password` } }
    await act(() => render(<SignInMethods {...methodsProps([], { error })} />, mounted))
    await clickInDialog(`sign-in-method-link-dialog`, `Cancel`)
    await click(`[data-e2e=sign-in-method-unlink-google]`)
    expect(find(`[data-e2e=sign-in-method-unlink-password]`).getAttribute(`aria-invalid`))
      .toBeNull()
    expect(find(`[data-e2e=sign-in-method-unlink-confirm]`).textContent)
      .not.toContain(`Reason.PASSWORD_INVALID`)
  })

  it(`keeps an unlink refusal without a password reason at form level`, async () => {
    const mounted = await mount(<SignInMethods {...methodsProps([])} />)
    await click("[data-e2e=sign-in-method-unlink-google]")

    await act(() =>
      render(<SignInMethods {...methodsProps([], { error: "Invalid password" })} />, mounted)
    )

    expect(isOpen("sign-in-method-unlink-confirm")).toBe(true)
    expect(find(`[data-e2e=sign-in-method-unlink-password]`).getAttribute(`aria-invalid`))
      .toBeNull()
    expect(find("[data-e2e=sign-in-method-unlink-confirm] [role=alert]").textContent)
      .toContain("Invalid password")
    expect(focused()).toBe("sign-in-method-unlink-password")
  })

  it("closes the unlink dialog once the method has gone, and moves focus to the list", async () => {
    const mounted = await mount(<SignInMethods {...methodsProps([])} />)
    await click("[data-e2e=sign-in-method-unlink-google]")

    await act(() => {
      render(<SignInMethods {...methodsProps([], { methods: [password] })} />, mounted)
    })

    expect(isOpen("sign-in-method-unlink-confirm")).toBe(false)
    expect(focused()).toBe("sign-in-methods-list")
  })

  it("unlinks after a confirmation, asking no password, after a Google sign-in a moment ago", async () => {
    const asked: [number, string | undefined][] = []
    const github = { ...google, id: 9, kind: "github" as const }
    await mount(
      <SignInMethods
        {...methodsProps([], { methods: [google, github] })}
        providerProof={{ providers: ["google", "github"], fresh: true }}
        onUnlink={(id, typed) => void asked.push([id, typed])}
      />,
    )

    await click("[data-e2e=sign-in-method-unlink-github]")

    expect(document.querySelectorAll("[data-e2e=sign-in-method-unlink-password]").length).toBe(0)
    expect(asked).toEqual([])
    await submit("[data-e2e=sign-in-method-unlink-submit]")
    expect(asked).toEqual([[9, undefined]])
  })

  it(`shows a failed passkey sign-in once inside the unlink dialog`, async () => {
    let pressed = false
    const props = methodsProps([], {
      methods: [google],
      providerProof: {
        providers: ["google"],
        fresh: false,
        passkeys: true,
        onPasskey: () => {
          pressed = true
        },
      },
    })
    const mounted = await mount(<SignInMethods {...props} />)
    await click("[data-e2e=sign-in-method-unlink-google]")
    await click("[data-e2e=sign-in-method-unlink-confirm] [data-e2e=provider-proof-passkey]")
    expect(pressed).toBe(true)

    await act(() => render(<SignInMethods {...props} error="Passkey failed" />, mounted))

    expect(document.querySelectorAll("[role=alert]").length).toBe(1)
    expect(find("[data-e2e=sign-in-method-unlink-confirm] [role=alert]").textContent)
      .toContain("Passkey failed")
    await clickInDialog(`sign-in-method-unlink-confirm`, `Close`)
    expect(mounted.querySelector("[role=alert]")).toBeNull()
    await click("[data-e2e=sign-in-method-unlink-google]")
    expect(mounted.querySelector("[role=alert]")).toBeNull()
  })

  it("sends the person to Google before an unlink when the sign-in is not recent", async () => {
    const asked: (string | number)[] = []
    const github = { ...google, id: 9, kind: "github" as const }
    await mount(
      <SignInMethods
        {...methodsProps(asked, { methods: [google, github] })}
        providerProof={{ providers: ["google", "github"], fresh: false }}
      />,
    )

    await click("[data-e2e=sign-in-method-unlink-github]")

    expect(isOpen("sign-in-method-unlink-confirm")).toBe(true)
    expect(find("[data-e2e=provider-proof-google]").getAttribute("href"))
      .toBe("/api/auth/google/start?next=%2Fprofile%2Fsecurity")
    expect(document.querySelectorAll("[data-e2e=sign-in-method-unlink-password]").length).toBe(0)
    expect(document.querySelectorAll("[data-e2e=sign-in-method-unlink-submit]").length).toBe(0)
    expect(asked).toEqual([])
  })

  it("warns that unlinking the method this device used signs it out", async () => {
    const used = { ...google, current: true }
    await mount(
      <SignInMethods {...methodsProps([], { methods: [{ ...password, current: false }, used] })} />,
    )

    await click("[data-e2e=sign-in-method-unlink-google]")

    const dialog = find("[data-e2e=sign-in-method-unlink-confirm]").textContent
    expect(dialog).toContain("this device is signed out too")
    expect(dialog).not.toContain("This device stays signed in.")
  })

  it("offers to link each provider that is not linked yet", async () => {
    await mount(<SignInMethods {...methodsProps([])} />)

    expect(find("[data-e2e=sign-in-method-link-github]").textContent).toBe("Link GitHub")
    expect(document.querySelectorAll("[data-e2e=sign-in-method-link-google]").length).toBe(0)
  })

  it("asks an account with a password for it before a link, and hands it to the app", async () => {
    const asked: [string, string | undefined][] = []
    await mount(
      <SignInMethods
        {...methodsProps([])}
        onLink={(provider, typed) => void asked.push([provider, typed])}
      />,
    )

    await click("[data-e2e=sign-in-method-link-github]")

    // Nothing starts until the password is given.
    expect(asked).toEqual([])
    expect(isOpen("sign-in-method-link-dialog")).toBe(true)
    expect(find("[data-e2e=sign-in-method-link-submit]").textContent).toBe("Continue to GitHub")
    await type("[data-e2e=sign-in-method-link-password]", "Passw0rd!")
    await submit("[data-e2e=sign-in-method-link-password]")
    expect(asked).toEqual([["github", "Passw0rd!"]])
  })

  it("shows a refused password in the link dialog and puts focus back on its field", async () => {
    const mounted = await mount(<SignInMethods {...methodsProps([])} />)
    await click("[data-e2e=sign-in-method-link-github]")

    await act(() =>
      render(<SignInMethods {...methodsProps([], { error: "Invalid password" })} />, mounted)
    )

    expect(find("[data-e2e=sign-in-method-link-dialog]").textContent).toContain("Invalid password")
    expect(focused()).toBe("sign-in-method-link-password")
  })

  it("links at once, asking nothing, after a Google sign-in a moment ago", async () => {
    const asked: [string, string | undefined][] = []
    await mount(
      <SignInMethods
        {...methodsProps([], { methods: [{ ...google, canUnlink: false }] })}
        providerProof={{ providers: ["google"], fresh: true }}
        onLink={(provider, typed) => void asked.push([provider, typed])}
      />,
    )

    await click("[data-e2e=sign-in-method-link-github]")

    expect(asked).toEqual([["github", undefined]])
    expect(isOpen("sign-in-method-link-dialog")).toBe(false)
  })

  it("sends the person to Google before a link when the sign-in is not recent", async () => {
    const asked: (string | number)[] = []
    await mount(
      <SignInMethods
        {...methodsProps(asked, { methods: [{ ...google, canUnlink: false }] })}
        providerProof={{ providers: ["google"], fresh: false }}
      />,
    )

    await click("[data-e2e=sign-in-method-link-github]")

    expect(asked).toEqual([])
    expect(isOpen("sign-in-method-link-dialog")).toBe(true)
    // A plain link out of the app, which comes back to the profile.
    expect(find("[data-e2e=provider-proof-google]").getAttribute("href"))
      .toBe("/api/auth/google/start?next=%2Fprofile%2Fsecurity")
    expect(document.querySelectorAll("[data-e2e=sign-in-method-link-password]").length).toBe(0)
  })

  it("lets nothing be pressed while a change is in flight", async () => {
    const asked: (string | number)[] = []
    await mount(<SignInMethods {...methodsProps(asked, { pending: true })} />)

    await click("[data-e2e=sign-in-method-link-github]")
    await click("[data-e2e=sign-in-method-unlink-google]")

    expect(asked).toEqual([])
    expect(isOpen("sign-in-method-unlink-confirm")).toBe(false)
  })

  it("moves focus to the reason when a change failed", async () => {
    const mounted = await mount(<SignInMethods {...methodsProps([])} />)

    await act(() =>
      render(
        <SignInMethods {...methodsProps([], { error: "This is your only way to sign in." })} />,
        mounted,
      )
    )

    expect(focused()).toBe("sign-in-methods-error")
    expect(find("[data-e2e=sign-in-methods-error]").textContent)
      .toContain("This is your only way to sign in.")
  })

  it("says offline that the list could not be loaded, not that a change failed", async () => {
    await mount(
      <SignInMethods {...methodsProps([], { methods: null, available: [], loadError: "" })} />,
    )

    const section = find("[data-e2e=sign-in-methods]").textContent ?? ""
    expect(find("[data-e2e=sign-in-methods-load-error]").textContent)
      .toContain(EN.t(SIGN_IN_METHODS_LOAD_FAILURE))
    expect(section).not.toContain(EN.t(SIGN_IN_METHODS_FAILURE))
    expect(section).not.toContain("Loading your sign-in methods…")
    expect(find("[data-e2e=sign-in-methods-retry]").textContent).toContain("Try again")
  })

  it("says a failed change failed, with no Try again", async () => {
    await mount(
      <SignInMethods {...methodsProps([], { error: { key: SIGN_IN_METHODS_FAILURE } })} />,
    )

    expect(find("[data-e2e=sign-in-methods-error]").textContent).toContain(
      EN.t(SIGN_IN_METHODS_FAILURE),
    )
    expect(document.querySelector("[data-e2e=sign-in-methods-load-error]") !== null).toBe(false)
    expect(document.querySelector("[data-e2e=sign-in-methods-retry]") !== null).toBe(false)
  })

  it("reads the list again from Try again, keeping focus on it while the read runs", async () => {
    let retries = 0
    const failed = methodsProps([], {
      methods: null,
      available: [],
      loadError: "",
      onRetry: () => void retries++,
    })
    const mounted = await mount(<SignInMethods {...failed} />)

    find("[data-e2e=sign-in-methods-retry]").focus()
    await click("[data-e2e=sign-in-methods-retry]")
    expect(retries).toBe(1)

    await act(() => render(<SignInMethods {...failed} loading />, mounted))
    expect(find("[data-e2e=sign-in-methods-retry]").textContent)
      .toContain("Loading sign-in methods…")
    expect(focused()).toBe("sign-in-methods-retry")

    // A read that answers brings the list and takes the message away.
    await act(() => render(<SignInMethods {...methodsProps([])} />, mounted))
    expect(document.querySelector("[data-e2e=sign-in-methods-load-error]") !== null).toBe(false)
    expect(find("[data-e2e=sign-in-methods-list]")).toBeTruthy()
  })

  it("moves focus to the list when the unlinked method leaves it", async () => {
    const mounted = await mount(<SignInMethods {...methodsProps([])} />)
    find("[data-e2e=sign-in-method-unlink-google]").focus()

    // The same list again moves nothing.
    await act(() => {
      render(<SignInMethods {...methodsProps([], { methods: [password, google] })} />, mounted)
    })
    expect(focused()).toBe("sign-in-method-unlink-google")

    await act(() => {
      render(<SignInMethods {...methodsProps([], { methods: [password] })} />, mounted)
    })
    expect(focused()).toBe("sign-in-methods-list")
  })

  it("shows that the list is loading before it is known", async () => {
    await mount(<SignInMethods {...methodsProps([], { methods: null, available: [] })} />)

    expect(find("[data-e2e=sign-in-methods]").textContent).toContain("Loading")
    expect(document.querySelectorAll("button").length).toBe(0)
  })
})

describe("ProfileScreen for an account without a password", () => {
  const profile = {
    onRemovePush: () => {},
    user: { id: 1, firstName: "Gia", lastName: "", mfa: UserMFAStatus.NOT_CONFIGURED },
    isMfaRequired: false,
    email: { email: "gia@example.com", proven: true, pending: null },
    values: {
      firstName: "Gia",
      lastName: "",
      currentPassword: "",
      newPassword: "",
      passwordOtp: "",
      otp: "",
      totpPassword: "",
      twoFactorProof: "",
    },
    onValueChange: () => {},
    errors: { fields: {}, profile: null, password: null, totp: null, push: null },
    pending: { profile: false, password: false, totp: false, push: false },
    enrolment: null,
    pushDevices: [],
    section: "security",
  } as unknown as ProfileScreenProps
  const onlyGoogle = { ...google, current: true, canUnlink: false }

  it("offers to sign in again with a passkey where it asks for proof, using the app's handler", async () => {
    const passkey: SignInMethod = {
      id: 12,
      kind: "passkey",
      email: null,
      current: true,
      canUnlink: false,
      createdAt: "2026-10-21T09:00:00.000Z",
      passkey: { name: "Chrome on macOS", createdAt: "2026-10-21T09:00:00.000Z", lastUsedAt: null },
    }
    let pressed = 0
    const proof = { ...providerProofOf([passkey], false)!, onPasskey: () => void pressed++ }
    await mount(
      <ProfileScreen
        {...profile}
        methods={methodsProps([], { methods: [passkey] })}
        providerProof={proof}
        onSetPassword={() => {}}
      />,
    )

    await click("[data-e2e=password-open]")
    expect(find("[data-e2e=provider-proof-needed]").textContent).toContain(
      "Sign in with a passkey again",
    )
    await click("[data-e2e=provider-proof-passkey]")
    expect(pressed).toBe(1)
  })

  it("offers a change of address and a first password", async () => {
    const methods = methodsProps([], { methods: [onlyGoogle] })
    const emailChange = {
      values: { code: "", email: "", password: "" },
      onValueChange: () => {},
      errors: { verify: null, send: null, change: null },
      notices: { send: null },
      pending: { verify: false, send: false, change: false },
    }
    await mount(
      <ProfileScreen {...profile} section="account" methods={methods} emailChange={emailChange} />,
    )

    const account = document.body.textContent ?? ""
    expect(account).not.toContain("You sign in with your username")
    expect(account).not.toContain("cannot be changed here")
    expect(find("[data-e2e=email-current]").textContent).toBe("gia@example.com")
    expect(find("[data-e2e=email-change-open]").textContent).toBe("Change email")

    await mount(<ProfileScreen {...profile} methods={methods} />)
    expect(find("[data-e2e=password-none]").textContent).toBe("None. You sign in with Google.")
    expect(find("[data-e2e=password-open]").textContent).toBe("Set password")
  })

  it("shows a guest the account type with no e-mail row, one way to keep it under security, and the typed-word delete", async () => {
    const guest = { pending: false, error: null, onDelete: () => {} }
    const email = { email: null, proven: false, pending: null }
    await mount(
      <ProfileScreen
        {...profile}
        section="account"
        email={email}
        methods={methodsProps([], { methods: [] })}
        guest={guest}
      />,
    )

    expect(find("[data-e2e=profile-account-type]").textContent).toContain("Guest account")
    expect(document.querySelectorAll("[data-e2e=email-change-open]").length).toBe(0)
    expect(document.body.textContent).not.toContain("You sign in with your username")
    // The account row leads to /keep, but not as a primary.
    expect(find("[data-e2e=profile-keep]").className).not.toMatch(/\bbg-primary-fill\b/)

    await act(() => render(null, root!))
    await mount(
      <ProfileScreen
        {...profile}
        section="security"
        email={email}
        methods={methodsProps([], { methods: [] })}
        guest={guest}
      />,
    )

    // In place of the password, two-factor and methods rows: one way to keep the account.
    expect(find("[data-e2e=methods-keep]").className).not.toMatch(/\bbg-primary-fill\b/)
    expect(document.querySelectorAll("[data-e2e=password-open]").length).toBe(0)
    expect(document.body.textContent).not.toContain("Two-factor off")

    await act(() => render(null, root!))
    await mount(
      <ProfileScreen
        {...profile}
        section="danger-zone"
        email={email}
        methods={methodsProps([], { methods: [] })}
        guest={guest}
      />,
    )

    // A guest deletes with a typed word, not the password form.
    expect(document.querySelectorAll("[data-e2e=guest-delete-open]").length).toBe(1)
  })

  it("sets a first password after a Google sign-in a moment ago, asking for no current one", async () => {
    const asked: string[] = []
    await mount(
      <ProfileScreen
        {...profile}
        methods={methodsProps([], { methods: [onlyGoogle] })}
        providerProofFresh
        onSetPassword={() => void asked.push("set")}
        onChangePassword={() => void asked.push("change")}
        onSignOutOthersChange={() => {}}
      />,
    )

    await click("[data-e2e=password-open]")

    expect(isOpen("password-dialog")).toBe(true)
    expect(document.querySelectorAll("[data-e2e=password-current]").length).toBe(0)
    expect(document.querySelectorAll("[data-e2e=password-sign-out-others]").length).toBe(0)
    expect(find("[data-e2e=provider-proof-fresh]").textContent).toContain("Google")
    expect(find("[data-e2e=password-save]").textContent).toBe("Set password")
    await submit("[data-e2e=password-new]")
    expect(asked).toEqual(["set"])
  })

  it("asks for the authenticator code with a first password only while two-factor is on", async () => {
    const withTwoFactor = { ...profile.user!, mfa: UserMFAStatus.CONFIGURED }
    const mounted = await mount(
      <ProfileScreen
        {...profile}
        methods={methodsProps([], { methods: [onlyGoogle] })}
        providerProofFresh
        onSetPassword={() => {}}
      />,
    )
    await click("[data-e2e=password-open]")
    expect(document.querySelectorAll("[data-e2e=password-otp]").length).toBe(0)

    await act(() =>
      render(
        <ProfileScreen
          {...profile}
          user={withTwoFactor}
          methods={methodsProps([], { methods: [onlyGoogle] })}
          providerProofFresh
          onSetPassword={() => {}}
        />,
        mounted,
      )
    )

    const code = find<HTMLInputElement>("[data-e2e=password-otp]")
    expect(code.required).toBe(true)
    expect(code.labels?.[0]?.textContent).toContain("Code from your authenticator app")
  })

  for (
    const [state, pending, label, called, text] of [
      [
        "no address",
        null,
        "Add email",
        "add",
        "this account has no email yet. Add one first",
      ],
      [
        "an address waiting for its code",
        "ada@example.com",
        "Verify email",
        "code",
        "Verify ada@example.com first with the code we sent there",
      ],
    ] as const
  ) {
    it(`asks for no password or code with ${state}, only for the address first (#463)`, async () => {
      const asked: string[] = []
      await mount(
        <ProfileScreen
          {...profile}
          user={{ ...profile.user!, mfa: UserMFAStatus.CONFIGURED }}
          methods={methodsProps([], { methods: [onlyGoogle] })}
          providerProofFresh
          passwordNeedsEmail={{ pending }}
          onSetPassword={() => void asked.push("set")}
          onAddEmail={() => void asked.push("add")}
          onEnterEmailCode={() => void asked.push("code")}
        />,
      )

      await click("[data-e2e=password-open]")

      expect(isOpen("password-dialog")).toBe(true)
      const dialog = find("dialog[data-e2e=password-dialog]")
      expect(dialog.querySelectorAll("form, input").length).toBe(0)
      expect(dialog.querySelectorAll("[data-e2e=provider-proof-fresh]").length).toBe(0)
      const reason = find(`#${dialog.getAttribute("aria-describedby")}`)
      expect(reason.textContent).toContain(text)
      expect(focused()).toBe("password-add-email")
      expect(find("[data-e2e=password-add-email]").textContent).toBe(label)

      await click("[data-e2e=password-add-email]")

      expect(asked).toEqual([called])
      expect(isOpen("password-dialog")).toBe(false)
    })
  }

  it("sets the waiting address apart, left to right, in the Set a password notice", async () => {
    await mount(
      <ProfileScreen
        {...profile}
        methods={methodsProps([], { methods: [onlyGoogle] })}
        providerProofFresh
        passwordNeedsEmail={{ pending: "ada-lee@example.com" }}
      />,
    )

    await click("[data-e2e=password-open]")

    const address = find("#password-needs-email bdi")
    expect(address.getAttribute("dir")).toBe("ltr")
    expect(address.textContent).toBe("ada-lee@example.com")
  })

  it("asks a stale provider sign-in for no new one while the address is missing (#463)", async () => {
    await mount(
      <ProfileScreen
        {...profile}
        methods={methodsProps([], { methods: [onlyGoogle] })}
        providerProofFresh={false}
        passwordNeedsEmail={{ pending: null }}
        onSetPassword={() => {}}
      />,
    )

    await click("[data-e2e=password-open]")

    expect(document.querySelectorAll("[data-e2e=password-add-email]").length).toBe(1)
    expect(document.querySelectorAll("[data-e2e=provider-proof-needed]").length).toBe(0)
  })

  it("hands the account's proof to the link buttons, so an old sign-in links nothing", async () => {
    const asked: (string | number)[] = []
    await mount(
      <ProfileScreen {...profile} methods={methodsProps(asked, { methods: [onlyGoogle] })} />,
    )

    await click("[data-e2e=sign-in-method-link-github]")

    expect(asked).toEqual([])
    expect(isOpen("sign-in-method-link-dialog")).toBe(true)
    expect(document.querySelectorAll("[data-e2e=sign-in-method-link-password]").length).toBe(0)
  })

  it("sends the person to Google before a first password when the sign-in is not recent", async () => {
    await mount(
      <ProfileScreen
        {...profile}
        methods={methodsProps([], { methods: [onlyGoogle] })}
        onSetPassword={() => {}}
      />,
    )

    await click("[data-e2e=password-open]")

    // A plain link out of the app, which comes back to the profile.
    expect(find("[data-e2e=provider-proof-google]").getAttribute("href"))
      .toBe("/api/auth/google/start?next=%2Fprofile%2Fsecurity")
    expect(find("[data-e2e=provider-proof-needed]").textContent).toContain("within 5 minutes")
    expect(document.querySelectorAll("[data-e2e=password-new]").length).toBe(0)
    expect(document.querySelectorAll("[data-e2e=password-save]").length).toBe(0)
  })

  it("keeps the password change, asking for the current one, for an account that has a password", async () => {
    await mount(
      <ProfileScreen {...profile} methods={methodsProps([], { methods: [password, google] })} />,
    )

    expect(find("[data-e2e=password-open]").textContent).toBe("Change password")
    expect(document.querySelectorAll("[data-e2e=password-none]").length).toBe(0)
    await click("[data-e2e=password-open]")
    expect(find("[data-e2e=password-current]").getAttribute("name")).toBe("password")
    expect(document.querySelectorAll("[data-e2e^=provider-proof]").length).toBe(0)
  })

  const deletion = {
    blockers: [],
    values: { password: "", otp: "" },
    onValueChange: () => {},
    errors: { form: null },
    pending: false,
  }

  it("deletes the account after a Google sign-in a moment ago, asking for no password", async () => {
    const asked: string[] = []
    await mount(
      <ProfileScreen
        {...profile}
        section="danger-zone"
        methods={methodsProps([], { methods: [onlyGoogle] })}
        providerProofFresh
        accountDeletion={{ ...deletion, onDelete: () => void asked.push("delete") }}
      />,
    )

    await click("[data-e2e=account-delete-open]")

    expect(isOpen("account-delete-dialog")).toBe(true)
    expect(document.body.textContent).not.toContain("cannot be deleted here")
    expect(document.querySelectorAll("[data-e2e=account-delete-password]").length).toBe(0)
    expect(find("[data-e2e=provider-proof-fresh]").textContent).toContain("Google")
    await submit("[data-e2e=account-delete-submit]")
    expect(asked).toEqual(["delete"])
  })

  it("sends the person to Google before the deletion when the sign-in is not recent", async () => {
    await mount(
      <ProfileScreen
        {...profile}
        section="danger-zone"
        methods={methodsProps([], { methods: [onlyGoogle] })}
        accountDeletion={deletion}
      />,
    )

    await click("[data-e2e=account-delete-open]")

    expect(find("[data-e2e=provider-proof-google]").getAttribute("href"))
      .toBe("/api/auth/google/start?next=%2Fprofile%2Fdanger-zone")
    expect(document.querySelectorAll("[data-e2e=account-delete-password]").length).toBe(0)
    expect(document.querySelectorAll("[data-e2e=account-delete-submit]").length).toBe(0)
  })

  it("keeps the delete action for an account that has a password", async () => {
    await mount(
      <ProfileScreen
        {...profile}
        section="danger-zone"
        methods={methodsProps([], { methods: [password, google] })}
        accountDeletion={deletion}
      />,
    )

    expect(find("[data-e2e=account-delete-open]").textContent).toBe("Delete my account")
    await click("[data-e2e=account-delete-open]")
    expect(find("[data-e2e=account-delete-password]").getAttribute("name")).toBe("password")
    expect(document.querySelectorAll("[data-e2e^=provider-proof]").length).toBe(0)
  })

  it("names every provider of an account that has two and no password", () => {
    const github = { ...google, id: 9, kind: "github" as const }
    expect(providerOnlyNames(EN, [onlyGoogle, github])).toBe("Google and GitHub")
    expect(providerOnlyNames(EN, null)).toBe(null)
    expect(providerOnlyNames(EN, [])).toBe(null)
  })
})
