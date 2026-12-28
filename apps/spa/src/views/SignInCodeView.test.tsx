/**
 * `SignInCodeView` in a browser DOM (happy-dom): address handoff on plain navigation back to
 * sign-in, and never leaving a handoff behind on a modified click or any other navigation away
 * (spy4x/seed#1606).
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import { Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import { memoryStorage } from "@spy4x/platform/browser/storage"
import { handOffAddress, takeHandedOffAddress } from "../state/address-handoff.ts"
import { forgetSentCode, rememberSentCode } from "../state/sign-in-code.ts"
import { sessionState } from "../state/session.ts"
import { SignInCodeView } from "./SignInCodeView.tsx"
import { AuthView } from "./AuthView.tsx"
import { startBotCheck } from "../state/bot-check.ts"

const window = new Window({ url: "http://app.localhost/" })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  getComputedStyle: globalThis.getComputedStyle,
  HTMLElement: globalThis.HTMLElement,
  location: globalThis.location,
  fetch: globalThis.fetch,
  sessionStorage: Object.getOwnPropertyDescriptor(globalThis, "sessionStorage"),
}
let tabKept = memoryStorage()
const signedOut = sessionState.value

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    FormData: window.FormData,
    getComputedStyle: window.getComputedStyle.bind(window),
    HTMLElement: window.HTMLElement,
    location: window.location,
  })
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, get: () => tabKept })
})

afterAll(async () => {
  const { sessionStorage, ...rest } = own
  Object.assign(globalThis, rest)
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
  tabKept = memoryStorage()
  forgetSentCode()
  startBotCheck(undefined)
  takeHandedOffAddress()
})

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

async function open(view: VNode, path = "/sign-in/code", email: string | null = null) {
  globalThis.fetch = (() => Promise.resolve(Response.json({ email }))) as typeof fetch
  const { hook, history } = memoryLocation({ path, record: true })
  root = document.createElement("div")
  document.body.append(root)
  await act(() => render(<Router hook={hook}>{view}</Router>, root!))
  await act(settle)
  return history
}

async function typeEmail(value: string): Promise<void> {
  const field = root!.querySelector<HTMLInputElement>("[data-e2e=sign-in-code-email]")!
  field.value = value
  await act(() => {
    field.dispatchEvent(new window.Event("input", { bubbles: true }) as unknown as Event)
  })
}

describe(`requesting a code from password sign-in`, () => {
  for (
    const [name, key, login, sent] of [
      [`sends an email directly without a site key`, undefined, `ada@example.com`, true],
      [`opens the address form without handing over a username`, `test-key`, `ada`, false],
    ] as const
  ) {
    it(name, async () => {
      startBotCheck(key)
      const history = await open(<AuthView screen="sign-in" />, `/sign-in`)
      const posted: unknown[] = []
      globalThis.fetch = ((input: string, init?: RequestInit) => {
        if (init?.method === `POST` && input.endsWith(`/api/auth/code`)) {
          posted.push(JSON.parse(String(init.body)).email)
        }
        return Promise.resolve(Response.json({ ok: true }))
      }) as typeof fetch
      const field = root!.querySelector<HTMLInputElement>(`input[name=login]`)!
      field.value = login
      await act(async () => {
        field.dispatchEvent(new window.Event(`input`, { bubbles: true }) as unknown as Event)
        root!.querySelector<HTMLElement>(`[data-e2e=link-sign-in]`)!.click()
        await settle()
      })
      expect(posted).toEqual(sent ? [login] : [])
      expect(takeHandedOffAddress()).toBeNull()
      expect(history.at(-1)).toBe(`/sign-in/code`)
    })
  }
})

describe("SignInCodeView address handoff (#1606)", () => {
  it(`keeps a newly entered address editable even when another code waits`, async () => {
    rememberSentCode({ email: `old@example.com`, sentAt: Date.now() })
    handOffAddress(`ada@example.com`)
    await open(<SignInCodeView />, `/sign-in/code`, `old@example.com`)
    const field = root!.querySelector<HTMLInputElement>(`[data-e2e=sign-in-code-email]`)
    expect(field?.value).toBe(`ada@example.com`)
    await typeEmail(`new@example.com`)
    expect(field?.value).toBe(`new@example.com`)
  })

  it("leaves no handoff behind when Back to sign in is ctrl-clicked into a new tab", async () => {
    const history = await open(<SignInCodeView />)
    await typeEmail("ada@example.com")
    const back = root!.querySelector<HTMLElement>("[data-e2e=sign-in-code-back]")!

    for (
      const mod of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }]
    ) {
      await act(() => {
        back.dispatchEvent(
          new window.MouseEvent("click", {
            bubbles: true,
            cancelable: true,
            ...mod,
          }) as unknown as Event,
        )
      })
    }

    expect(history).toEqual(["/sign-in/code"])
    expect(takeHandedOffAddress()).toBe(null)
  })

  it("hands the typed address over on a plain click on Back to sign in", async () => {
    const history = await open(<SignInCodeView />)
    await typeEmail("  ada@example.com  ")
    const back = root!.querySelector<HTMLElement>("[data-e2e=sign-in-code-back]")!

    await act(() => {
      back.dispatchEvent(
        new window.MouseEvent("click", { bubbles: true, cancelable: true }) as unknown as Event,
      )
    })

    expect(history).toEqual(["/sign-in/code", "/sign-in"])
    expect(takeHandedOffAddress()).toBe("ada@example.com")
  })

  it("clears any leftover handoff when leaving the screen by any other means", async () => {
    await open(<SignInCodeView />)
    handOffAddress("stale@example.com")

    await act(() => render(null, root!))

    expect(takeHandedOffAddress()).toBe(null)
  })

  it("clears a prior handoff when Back to sign in is clicked with an empty field", async () => {
    await open(<SignInCodeView />)
    handOffAddress("stale@example.com")
    const back = root!.querySelector<HTMLElement>("[data-e2e=sign-in-code-back]")!

    await act(() => {
      back.dispatchEvent(
        new window.MouseEvent("click", { bubbles: true, cancelable: true }) as unknown as Event,
      )
    })

    expect(takeHandedOffAddress()).toBe(null)
  })
})

describe("SignInCodeView on an invitation's sign-in", () => {
  it("sends the invitation's token with the code it checks", async () => {
    await open(<SignInCodeView />, "/sign-in/code?next=%2Finvite%2Fabc")
    const bodies: Record<string, unknown> = {}
    let mailed = false
    globalThis.fetch = ((input: string, init?: RequestInit) => {
      const path = new URL(input, "http://app.localhost").pathname
      if (init?.method === "POST") bodies[path] = JSON.parse(String(init.body))
      if (path === "/api/auth/code" && init?.method === "POST") mailed = true
      if (path === "/api/auth/code/verify") {
        return Promise.resolve(Response.json({}, { status: 410 }))
      }
      return Promise.resolve(Response.json({ email: mailed ? "ada@example.com" : null }))
    }) as typeof fetch
    await typeEmail("ada@example.com")
    const form = root!.querySelector("[data-e2e=sign-in-code-email]")!.closest("form")!
    await act(async () => {
      form.dispatchEvent(
        new window.SubmitEvent("submit", { bubbles: true, cancelable: true }) as unknown as Event,
      )
      await settle()
    })
    await act(settle)
    const code = root!.querySelector<HTMLInputElement>("[data-e2e=mailed-code-step-code]")!
    code.value = "Ab3_-x9Z"
    await act(async () => {
      code.dispatchEvent(new window.Event("input", { bubbles: true }) as unknown as Event)
      await settle()
    })

    expect(bodies["/api/auth/code/verify"]).toEqual({ code: "Ab3_-x9Z", invitation: "abc" })
  })
})
