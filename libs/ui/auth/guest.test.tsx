// deno-lint-ignore-file ui-text/no-literal
/**
 * The guest-account screens driven in a browser DOM (happy-dom): `/try`, `/keep`,
 * `/keep/taken`, the sign-out question, the refusal of a limited action, the Profile's delete and
 * the first steps for a guest. What each shows, what the app receives and where focus goes.
 */
import { createTranslator } from "@spy4x/platform/universal/i18n"
import appEn from "@i18n/app/en.ts"
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { useState } from "preact/hooks"
import { act } from "preact/test-utils"
import type { GuestSwitchState, OnboardingSteps } from "@domain/identity"
import { FormatContext } from "@spy4x/preact-ui/format"
import { createFormatters } from "@spy4x/time/format"
import {
  demoWipeLine,
  GuestBanner,
  GuestSignOutDialog,
  GuestTakenScreen,
  type GuestTakenScreenProps,
  KeepScreen,
  type KeepScreenProps,
  TryItNow,
  TryScreen,
} from "./guest-screens.tsx"
import { GuestAccountDelete, GuestRefusalDialog } from "../profile/+lib.ts"
import { onboardingSteps } from "../overview/+lib.ts"
import { ENGLISH } from "../shell/i18n-testing.ts"

/** The product's English, as a screen without a provider reads it. */
const EN = createTranslator({ language: "en", catalogs: [{ source: appEn }] })

const window = new Window({ url: "http://app.localhost/" })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  getComputedStyle: globalThis.getComputedStyle,
  location: globalThis.location,
}

beforeAll(() => {
  // Preact draws into `document`; EnhancedForm reads a form with the DOM's own `FormData`.
  Object.assign(globalThis, {
    document: window.document,
    FormData: window.FormData,
    getComputedStyle: window.getComputedStyle.bind(window),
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
      new window.MouseEvent("click", { bubbles: true, cancelable: true }) as unknown as Event,
    )
  })
}

async function type(selector: string, value: string): Promise<void> {
  const field = find<HTMLInputElement>(selector)
  field.value = value
  await act(() => {
    field.dispatchEvent(new window.Event("input", { bubbles: true }) as unknown as Event)
  })
}

/** Picks the radio whose value is `value`, as a click on it does. */
async function pick(value: string): Promise<void> {
  const radio = find<HTMLInputElement>(`input[type=radio][value="${value}"]`)
  radio.checked = true
  await act(() => {
    radio.dispatchEvent(new window.Event("change", { bubbles: true }) as unknown as Event)
  })
}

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

function focused(): string {
  const element = document.activeElement
  return element?.getAttribute("data-e2e") ?? element?.tagName ?? "nothing"
}

describe("TryScreen", () => {
  it("describes the start button with daily deletion and public demo visibility", async () => {
    await mount(<TryScreen state={{ kind: "notice" }} onStart={() => {}} />)
    const button = find("[data-e2e=try-start]")
    expect(button.textContent).toBe("Try it now")
    const notice = document.getElementById(button.getAttribute("aria-describedby")!)
    expect(notice?.textContent).toContain("We delete all demo data every day.")
    expect(notice?.textContent).toContain(
      "other visitors can see your email address and IP address until the next wipe.",
    )
  })

  it("gives the server's wait when one network made too many guests, with sign-up as the way on", async () => {
    await mount(
      <TryScreen
        state={{ kind: "rate-limited", message: "Try again in 12 minutes." }}
        onStart={() => {}}
      />,
    )
    expect(find("[data-e2e=try-rate-limited]").textContent).toContain("Try again in 12 minutes.")
    expect(find("[data-e2e=try-sign-up]").getAttribute("href")).toBe("/sign-up")
  })

  it("retries a failed start from Try again", async () => {
    let retried = 0
    await mount(<TryScreen state={{ kind: "failed" }} onStart={() => retried++} />)
    await click("[data-e2e=try-again]")
    expect(retried).toBe(1)
  })
})

function keepProps(over: Partial<KeepScreenProps> = {}) {
  const calls: unknown[][] = []
  const props: KeepScreenProps = {
    isGuest: true,
    providers: ["google", "github"],
    passkeys: true,
    busy: null,
    error: null,
    kept: null,
    onProvider: (provider) => calls.push(["provider", provider]),
    onPasskey: () => calls.push(["passkey"]),
    onEmail: (email, password) => calls.push(["email", email, password]),
    onDone: () => calls.push(["done"]),
    ...over,
  }
  return { props, calls }
}

describe("KeepScreen", () => {
  it("offers Google, GitHub and a passkey before the e-mail form, and hands each to the app", async () => {
    const { props, calls } = keepProps()
    await mount(<KeepScreen {...props} />)
    const order = [...document.querySelectorAll("[data-e2e^=keep-]")]
      .map((element) => element.getAttribute("data-e2e"))
      .filter((name) => name !== "keep-title")
    expect(order).toEqual([
      "keep-google",
      "keep-github",
      "keep-passkey",
      "keep-email",
      "keep-password",
      "keep-password-toggle",
      "keep-email-submit",
    ])
    await click("[data-e2e=keep-github]")
    await click("[data-e2e=keep-passkey]")
    await type("[data-e2e=keep-email]", "ada@example.com")
    await type("[data-e2e=keep-password]", "long enough")
    await submit("[data-e2e=keep-email-submit]")
    expect(calls).toEqual([
      ["provider", "github"],
      ["passkey"],
      ["email", "ada@example.com", "long enough"],
    ])
  })

  it("shows and hides the new password with its eye button, and still sends what was typed", async () => {
    const { props, calls } = keepProps()
    await mount(<KeepScreen {...props} />)
    const input = find<HTMLInputElement>("[data-e2e=keep-password]")
    const toggle = find("[data-e2e=keep-password-toggle]")
    expect(input.type).toBe("password")
    expect(document.querySelector(`label[for="${input.id}"]`)?.textContent).toContain("Password")
    expect(toggle.getAttribute("type")).toBe("button")
    expect(toggle.getAttribute("aria-label")).toBe("Show password")

    await type("[data-e2e=keep-password]", "long enough")
    await click("[data-e2e=keep-password-toggle]")
    expect(find<HTMLInputElement>("[data-e2e=keep-password]").type).toBe("text")
    // The name alone says the state: "pressed" beside "Hide password" would read backwards.
    expect(toggle.getAttribute("aria-pressed")).toBe(null)
    expect(toggle.getAttribute("aria-label")).toBe("Hide password")

    await click("[data-e2e=keep-password-toggle]")
    expect(find<HTMLInputElement>("[data-e2e=keep-password]").type).toBe("password")
    await type("[data-e2e=keep-email]", "ada@example.com")
    await submit("[data-e2e=keep-email-submit]")
    expect(calls).toEqual([["email", "ada@example.com", "long enough"]])
  })

  it("says which method kept the account and moves focus to that line", async () => {
    const { props } = keepProps({ kept: "google" })
    await mount(<KeepScreen {...props} />)
    expect(find("[data-e2e=keep-done]").textContent).toContain("sign in with Google")
    expect(focused()).toBe("keep-done")
  })
})

const TAKEN: GuestSwitchState = {
  method: "password",
  maskedEmail: "a***@example.com",
  needsPassword: true,
  needsCode: false,
  groups: [{ id: "g1", name: "Personal" }],
  notes: 3,
}

function takenProps(over: Partial<GuestTakenScreenProps> = {}) {
  const calls: unknown[][] = []
  const props: GuestTakenScreenProps = {
    state: TAKEN,
    busy: false,
    error: null,
    confirming: null,
    onSwitch: (choice, password, otp) => calls.push([choice, password, otp]),
    onConfirm: () => calls.push(["confirm"]),
    onCancel: () => calls.push(["cancel"]),
    onKeep: () => calls.push(["keep"]),
    ...over,
  }
  return { props, calls }
}

describe("GuestTakenScreen", () => {
  it("selects no choice, and a submit without one asks for it at the choice and changes nothing", async () => {
    const { props, calls } = takenProps()
    await mount(<GuestTakenScreen {...props} />)
    const radios = [...document.querySelectorAll<HTMLInputElement>("input[type=radio]")]
    expect(radios.map((radio) => radio.checked)).toEqual([false, false, false])
    expect(find("[data-e2e=taken-submit]").textContent).toBe("Continue")
    await submit("[data-e2e=taken-submit]")
    expect(find("[role=alert]").textContent).toContain("Choose what to do")
    expect((document.activeElement as HTMLInputElement | null)?.value).toBe("move")
    expect(calls).toEqual([])
  })

  it("names the other account in the line under a short title, which never truncates it", async () => {
    const { props } = takenProps()
    await mount(<GuestTakenScreen {...props} />)
    expect(find("[data-e2e=taken-title]").textContent).toBe("Already linked to another account")
    expect(find("[data-e2e=taken-who]").textContent).toContain(
      "a***@example.com already has an account.",
    )
    await act(() =>
      render(<GuestTakenScreen {...props} state={{ ...TAKEN, method: "github" }} />, root!)
    )
    expect(find("[data-e2e=taken-who]").textContent).toContain(
      "GitHub is already linked to another account.",
    )
  })

  it("moves the groups only with the other account's password", async () => {
    const { props, calls } = takenProps()
    await mount(<GuestTakenScreen {...props} />)
    await pick("move")
    await type("[data-e2e=taken-password]", "their password")
    await submit("[data-e2e=taken-submit]")
    expect(calls).toEqual([["move", "their password", undefined]])
  })

  it("asks once more before deleting the guest's data, with what goes", async () => {
    const { props, calls } = takenProps()
    await mount(<GuestTakenScreen {...props} />)
    await pick("delete")
    await type("[data-e2e=taken-password]", "their password")
    await submit("[data-e2e=taken-submit]")
    expect(calls).toEqual([["delete", "their password", undefined]])
    await act(() =>
      render(
        <GuestTakenScreen {...props} confirming={{ choice: "delete", queue: "empty" }} />,
        root!,
      )
    )
    expect(find("[data-e2e=taken-confirm]").textContent).toContain("3 notes and 1 group")
    expect(document.querySelector("[data-e2e=taken-unsent]")).toBeNull()
    await click("[data-e2e=taken-confirm] [data-e2e=confirm-dialog-confirm]")
    expect(calls.slice(1)).toEqual([["confirm"]])
  })

  it("keeps the guest account without asking for a password", async () => {
    const { props, calls } = takenProps()
    await mount(<GuestTakenScreen {...props} />)
    await pick("keep")
    expect(document.querySelector("[data-e2e=taken-password]")).toBeNull()
    await submit("[data-e2e=taken-submit]")
    expect(calls).toEqual([["keep"]])
  })
})

describe("TryItNow", () => {
  it("links the terms and the privacy notice to the website's pages, and names them plainly without one", async () => {
    await mount(
      <TryItNow
        legal={{
          terms: "https://www.example.com/terms",
          privacy: "https://www.example.com/privacy",
        }}
      />,
    )
    const links = [...find("[data-e2e=terms-line]").querySelectorAll("a")]
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["terms, opens in a new tab", "https://www.example.com/terms"],
      ["privacy notice, opens in a new tab", "https://www.example.com/privacy"],
    ])

    await act(() => render(<TryItNow />, root!))
    expect(find("[data-e2e=try-it-now]").querySelectorAll("a[href*=terms]").length).toBe(0)
    expect(find("[data-e2e=try-it-now]").textContent).toContain("terms and privacy notice")
  })

  it("names and links only the privacy notice when the website has no terms page", async () => {
    await mount(<TryItNow legal={{ terms: null, privacy: "https://www.example.com/privacy" }} />)
    const line = find("[data-e2e=terms-line]")
    expect(line.textContent).not.toMatch(/terms/i)
    expect(
      [...line.querySelectorAll("a")].map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([["privacy notice, opens in a new tab", "https://www.example.com/privacy"]])
  })
})

describe("GuestBanner", () => {
  it("shows the demo's wipe in the person's own zone and clock, through the app's formatter", async () => {
    // Midnight in Los Angeles on 16 January is 08:00 UTC, 09:00 in Berlin.
    await mount(
      <FormatContext.Provider
        value={createFormatters({ locale: "en-GB", timeZone: "Europe/Berlin" })}
      >
        <GuestBanner
          wipeAt={new Date("2026-01-16T08:00:00Z")}
          signUpUrl={null}
          onDismiss={() => {}}
        />
      </FormatContext.Provider>,
    )
    expect(find("[data-e2e=guest-banner]").textContent).toContain("every day at 09:00.")
  })
  const signUpUrl = "https://app.example.com/sign-up"
  const banner = async (wipeAt: Date | null, address: string | null) => {
    await mount(<GuestBanner wipeAt={wipeAt} signUpUrl={address} onDismiss={() => {}} />)
    const box = find("[data-e2e=guest-banner]")
    return {
      links: [...box.querySelectorAll("a")].map((a) => [a.textContent, a.getAttribute("href")]),
      target: box.querySelector("a[target]"),
    }
  }

  it("ends the demo's line with a same-tab link to the real sign-up page, and no Keep", async () => {
    const { links, target } = await banner(new Date("2026-01-16T08:00:00Z"), signUpUrl)
    expect(links).toEqual([["Create your real account", signUpUrl]])
    expect(target === null).toBe(true)
  })

  it("draws no link in the demo without the real product's address", async () => {
    expect((await banner(new Date("2026-01-16T08:00:00Z"), null)).links).toEqual([])
  })

  it("keeps Keep your account and no demo link outside the demo, address or not", async () => {
    expect((await banner(null, signUpUrl)).links).toEqual([["Keep your account", "/keep"]])
  })

  it("moves focus to the page's heading after Hide this message", async () => {
    let hidden = false
    await mount(
      <>
        {!hidden && (
          <GuestBanner
            wipeAt={null}
            signUpUrl={null}
            onDismiss={() => (hidden = true)}
          />
        )}
        <main>
          <h1>Notes</h1>
        </main>
      </>,
    )
    await click("[aria-label='Hide this message']")
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
    expect(hidden).toBe(true)
    expect(document.activeElement?.tagName).toBe("H1")
  })

  const task = { href: "/notes/1", message: "GuestScreens.demoTask" }
  const demoWipe = new Date("2026-01-16T08:00:00Z")
  const withTask = async (wipeAt: Date | null, address: string | null) => {
    await mount(
      <GuestBanner wipeAt={wipeAt} signUpUrl={address} task={task} onDismiss={() => {}} />,
    )
    return [...find("[data-e2e=guest-banner]").querySelectorAll("a, button")].map((control) => [
      control.textContent || control.getAttribute("aria-label"),
      control.getAttribute("href"),
    ])
  }

  it("offers the demo's task after the real sign-up link and before Hide", async () => {
    expect(await withTask(demoWipe, signUpUrl)).toEqual([
      ["Create your real account", signUpUrl],
      ["Open a sample note", "/notes/1"],
      ["Hide this message", null],
    ])
    expect(find("[data-e2e=guest-banner]").textContent).toContain(
      "Create your real account Try it: Open a sample note",
    )
  })

  it("offers the demo's task alone without the real product's address", async () => {
    expect(await withTask(demoWipe, null)).toEqual([
      ["Open a sample note", "/notes/1"],
      ["Hide this message", null],
    ])
  })

  it("offers no task outside the demo", async () => {
    expect((await withTask(null, signUpUrl)).map(([label]) => label)).toEqual([
      "Keep your account",
      "Hide this message",
    ])
  })

  /** The banner over a page whose heading `navigate` replaces, as a route change does. */
  const overPages = async () => {
    const visited: string[] = []
    function Pages() {
      const [path, setPath] = useState("/notes")
      const navigate = (href: string) => {
        visited.push(href)
        setPath(href)
      }
      return (
        <>
          <GuestBanner
            wipeAt={demoWipe}
            signUpUrl={null}
            task={task}
            navigate={navigate}
            onDismiss={() => {}}
          />
          <main>
            <h1 key={path}>{path}</h1>
          </main>
        </>
      )
    }
    await mount(<Pages />)
    return visited
  }
  const clickTask = async (modifiers: { ctrlKey?: boolean } = {}) => {
    const event = new window.MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      ...modifiers,
    }) as unknown as MouseEvent
    await act(() => {
      find("a[href='/notes/1']").dispatchEvent(event)
    })
    return event.defaultPrevented
  }

  it("follows the task in the app and focuses the new page's heading", async () => {
    const visited = await overPages()
    expect(await clickTask()).toBe(true)
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
    expect(visited).toEqual(["/notes/1"])
    expect(document.activeElement?.textContent).toBe("/notes/1")
  })

  it("leaves a modified click on the task to the browser", async () => {
    const visited = await overPages()
    const before = document.activeElement
    expect(await clickTask({ ctrlKey: true })).toBe(false)
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
    expect(visited).toEqual([])
    expect(document.activeElement === before).toBe(true)
  })
})

describe("demoWipeLine", () => {
  it("keeps the wipe time on one line", () => {
    expect(demoWipeLine(EN, "2:00 PM")).toContain("at 2:00\u00a0PM.")
  })
})

describe("GuestSignOutDialog", () => {
  for (const signUpUrl of [null, "https://app.example.com/sign-up"]) {
    it(`warns about daily wipes and offers only the configured demo exit (${signUpUrl})`, async () => {
      const calls: string[] = []
      await mount(
        <GuestSignOutDialog
          demo
          signUpUrl={signUpUrl}
          onKeep={() => calls.push("keep")}
          onSignOut={() => calls.push("sign-out")}
          onCancel={() => calls.push("cancel")}
        />,
      )
      const dialog = find("[data-e2e=guest-sign-out]")
      expect(dialog.textContent).toContain("won't be able to sign back in")
      expect(dialog.textContent).toContain("every day")
      expect(dialog.textContent).not.toContain("Keep your account")
      expect(dialog.textContent?.includes("doesn't transfer")).toBe(Boolean(signUpUrl))
      const link = dialog.querySelector("a")
      if (signUpUrl) {
        expect(link?.getAttribute("href")).toBe(signUpUrl)
        expect(link?.textContent).toBe("Create your real account")
        expect(link?.target).toBe("")
      } else expect(Boolean(link)).toBe(false)
      await click("[data-e2e=guest-sign-out-cancel]")
      await click("[data-e2e=guest-sign-out-anyway]")
      expect(calls).toEqual(["cancel", "sign-out"])
    })
  }

  it("offers keeping the account first, and signs out only from Sign out anyway", async () => {
    const calls: string[] = []
    await mount(
      <GuestSignOutDialog
        signUpUrl="https://app.example.com/sign-up"
        onKeep={() => calls.push("keep")}
        onSignOut={() => calls.push("sign-out")}
        onCancel={() => calls.push("cancel")}
      />,
    )
    expect(Boolean(find("[data-e2e=guest-sign-out]").querySelector("a"))).toBe(false)
    await click("[data-e2e=guest-sign-out-cancel]")
    await click("[data-e2e=guest-sign-out-keep]")
    await click("[data-e2e=guest-sign-out-anyway]")
    expect(calls).toEqual(["cancel", "keep", "sign-out"])
  })
})

describe("GuestRefusalDialog", () => {
  for (const signUpUrl of [null, "", "https://app.example.com/sign-up"]) {
    it(`explains the demo reset instead of keeping the account (${signUpUrl})`, async () => {
      await mount(
        <GuestRefusalDialog action="invite" onClose={() => {}} demo signUpUrl={signUpUrl} />,
      )
      const dialog = find("[data-e2e=guest-refusal]")
      expect(dialog.textContent).toContain("Inviting needs a sign-in method")
      expect(dialog.textContent).toContain("every day")
      expect(dialog.textContent).not.toContain("Add a sign-in method first")
      expect(dialog.textContent?.includes("doesn't transfer")).toBe(Boolean(signUpUrl))
      expect(Array.from(dialog.querySelectorAll("a"), (a) => a.getAttribute("href")))
        .toEqual(signUpUrl ? [signUpUrl] : [])
    })
  }

  it("says why inviting needs a sign-in method and leads to /keep", async () => {
    await mount(
      <GuestRefusalDialog
        action="invite"
        onClose={() => {}}
        signUpUrl="https://app.example.com/sign-up"
      />,
    )
    expect(document.body.textContent).toContain("Inviting needs a sign-in method")
    expect(find("[data-e2e=guest-refusal-keep]").getAttribute("href")).toBe("/keep")
  })

  it("says why profile pictures need a sign-in method", async () => {
    await mount(
      <GuestRefusalDialog
        action="picture"
        onClose={() => {}}
        signUpUrl="https://app.example.com/sign-up"
      />,
    )
    const dialog = find("[data-e2e=guest-refusal]")
    expect(dialog.textContent).toContain("Profile pictures need a sign-in method")
    expect(dialog.textContent).toContain("Add one to your account first, then upload a picture.")
  })
})

describe("GuestAccountDelete", () => {
  it("warns guests to save attachments separately before permanent deletion", async () => {
    await mount(<GuestAccountDelete pending={false} error={null} onDelete={() => {}} />)
    await click("[data-e2e=guest-delete-open]")
    const warning = find("[data-e2e=guest-delete-dialog] form p")
    expect(warning.textContent).toContain(
      "To keep a copy, export each group first. Exports don’t include attachments. Save those separately.",
    )
    expect(warning.textContent).toContain("permanently deletes your notes and groups right away")
    expect(warning.compareDocumentPosition(find("[data-e2e=guest-delete-word]"))).toBe(
      window.Node.DOCUMENT_POSITION_FOLLOWING,
    )
  })

  it("deletes only once the word is typed", async () => {
    const deleted: string[] = []
    await mount(
      <GuestAccountDelete pending={false} error={null} onDelete={(word) => deleted.push(word)} />,
    )
    await click("[data-e2e=guest-delete-open]")
    expect(find<HTMLButtonElement>("[data-e2e=guest-delete-confirm]").disabled).toBe(true)
    await submit("[data-e2e=guest-delete-confirm]")
    expect(deleted).toEqual([])
    await type("[data-e2e=guest-delete-word]", "Delete ")
    expect(find<HTMLButtonElement>("[data-e2e=guest-delete-confirm]").disabled).toBe(false)
    await submit("[data-e2e=guest-delete-confirm]")
    expect(deleted).toEqual(["Delete"])
  })
})

describe("onboardingSteps for a guest", () => {
  const steps: OnboardingSteps = {
    emailVerified: false,
    noteCreated: false,
    memberInvited: false,
    notificationsOn: false,
    twoFactorOn: false,
  }

  it("puts Keep your account first and leaves out the steps a guest is refused", () => {
    expect(onboardingSteps(ENGLISH, steps, null, undefined, true).map((step) => step.id)).toEqual([
      "keep",
      "note",
    ])
    expect(onboardingSteps(ENGLISH, steps, null).map((step) => step.id)).toEqual([
      "email",
      "note",
      "invite",
      "notifications",
      "two-factor",
    ])
  })
})
