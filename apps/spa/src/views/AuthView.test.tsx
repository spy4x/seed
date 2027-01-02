/**
 * Recovery retries and the sign-up page's links to the public website in a browser DOM (happy-dom).
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import { memoryStorage } from "@spy4x/platform/browser/storage"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import { type Language, SITE_LANGUAGES } from "@domain/identity"
import appEn from "@i18n/app/en.ts"
import { sessionState } from "../state/session.ts"
import { languages } from "../i18n.ts"
import { configureSelling } from "../native-app.ts"
import { readSentCode } from "../state/sign-in-code.ts"
import { billingMode, securityPage, siteOrigin } from "../state/demo.ts"
import { AuthView } from "./AuthView.tsx"

const window = new Window({ url: "http://app.localhost/sign-up" })
const own = {
  document: globalThis.document,
  HTMLElement: globalThis.HTMLElement,
  location: globalThis.location,
  fetch: globalThis.fetch,
  localStorage: Object.getOwnPropertyDescriptor(globalThis, "localStorage"),
  sessionStorage: Object.getOwnPropertyDescriptor(globalThis, "sessionStorage"),
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    HTMLElement: window.HTMLElement,
    location: window.location,
    fetch: () => Promise.resolve(Response.json({ providers: [] })),
  })
  const kept = memoryStorage()
  for (const name of ["localStorage", "sessionStorage"]) {
    Object.defineProperty(globalThis, name, { configurable: true, get: () => kept })
  }
})

afterAll(async () => {
  const { localStorage, sessionStorage, ...rest } = own
  Object.assign(globalThis, rest)
  if (localStorage) Object.defineProperty(globalThis, "localStorage", localStorage)
  if (sessionStorage) Object.defineProperty(globalThis, "sessionStorage", sessionStorage)
  await window.happyDOM.close()
})

let root: HTMLElement | null = null

async function close(): Promise<void> {
  if (root) await act(() => render(null, root!))
  root?.remove()
  root = null
}

afterEach(async () => {
  await close()
  siteOrigin.value = null
  securityPage.value = null
  billingMode.value = false
  configureSelling()
  await languages.use("en")
})

/** Opens sign-up in `language`. */
async function openSignUp(language: Language) {
  await close()
  expect(await languages.use(language)).toBe(true)
  root = document.createElement("div")
  document.body.append(root)
  const { hook } = memoryLocation({ path: "/sign-up" })
  await act(async () => {
    render(
      <I18nContext.Provider value={languages.translator.value}>
        <Router hook={hook}>
          <AuthView screen="sign-up" />
        </Router>
      </I18nContext.Provider>,
      root!,
    )
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
  return root
}

async function siteLinks(language: Language = "en"): Promise<(string | null)[]> {
  const page = await openSignUp(language)
  return [...page.querySelectorAll("a[target=_blank]")].map((link) => link.getAttribute("href"))
}

it("keeps the recovery challenge and marks only missing or rejected codes invalid", async () => {
  const session = sessionState.value
  const { fetch, location, FormData } = globalThis
  const page = { href: "" }
  const code = "ABCD-EFGH-IJKL-MNOP"
  let answer = () => Promise.reject<Response>(new TypeError("offline"))
  try {
    sessionState.value = { ...session, isReady: true, isMfaRequired: true }
    Object.assign(globalThis, { location: page, FormData: window.FormData })
    globalThis.fetch = (path) => String(path) === "/api/auth/totp/recover" ? answer() : fetch(path)
    root = document.body.appendChild(document.createElement("div"))
    const { hook } = memoryLocation({ path: "/totp" })
    await act(() =>
      render(
        <Router hook={hook}>
          <AuthView screen="one-time-code" />
        </Router>,
        root!,
      )
    )
    await act(() => root!.querySelector<HTMLElement>("[data-e2e=use-recovery]")!.click())
    const field = root.querySelector<HTMLInputElement>("#recovery-code")!
    const submit = () =>
      act(async () => {
        field.form!.querySelector("button")!.focus()
        const event = new window.SubmitEvent("submit", { bubbles: true, cancelable: true })
        field.form!.dispatchEvent(event as unknown as Event)
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
    const retry = async () => {
      await submit()
      expect(document.activeElement === field).toBe(true)
      expect(field.value).toBe(code)
      expect(sessionState.value.isMfaRequired).toBe(true)
      expect(page.href).toBe("")
    }
    await submit()
    expect(field.getAttribute("aria-invalid")).toBe("true")
    field.value = code
    await retry()
    expect(field.hasAttribute("aria-invalid")).toBe(false)
    expect(root.querySelector("[role=alert]")?.textContent).toContain(
      appEn["SignUpCodeScreen.offline"],
    )
    answer = () =>
      Promise.resolve(Response.json({
        error: { code: "rate_limited", message: "Wait" },
      }, { status: 429 }))
    await retry()
    expect(field.hasAttribute("aria-invalid")).toBe(false)
    expect(root.querySelector("[role=alert]")?.textContent).toContain("Wait")
    answer = () =>
      Promise.resolve(Response.json({
        error: { code: "unauthorized", reason: "CODE_INCORRECT", message: "Invalid" },
      }, { status: 401 }))
    await retry()
    expect(field.getAttribute("aria-invalid")).toBe("true")
    expect(document.getElementById(field.getAttribute("aria-describedby")!)?.textContent)
      .toContain(appEn["AuthScreen.recoveryRejected"])
    answer = () => Promise.resolve(Response.json({ id: 1, email: "ada@example.com" }))
    await submit()
    expect(sessionState.value.isMfaRequired).toBe(false)
    expect(page.href).not.toBe("")
  } finally {
    await close()
    Object.assign(globalThis, { fetch, location, FormData })
    sessionState.value = session
  }
})

it(`links a translated sign-up error to email until retry and respects a move to password`, async () => {
  const { fetch, FormData } = globalThis
  try {
    Object.assign(globalThis, { FormData: window.FormData })
    const page = await openSignUp(`de`)
    const email = page.querySelector<HTMLInputElement>(`input[name=email]`)!
    const password = page.querySelector<HTMLInputElement>(`input[type=password]`)!
    const submit = page.querySelector<HTMLButtonElement>(`[data-e2e=auth-form-submit]`)!
    email.value = `a`.repeat(321)
    password.value = `correct-horse`
    const refuse = async (move: boolean) => {
      const pending = Promise.withResolvers<Response>()
      globalThis.fetch = (path, init) =>
        init?.method === `POST` ? pending.promise : fetch(path, init)
      await act(() => {
        submit.focus()
        submit.click()
      })
      expect(submit.disabled).toBe(true)
      expect(email.hasAttribute(`aria-invalid`)).toBe(false)
      if (move) password.focus()
      await act(async () => {
        pending.resolve(Response.json({
          error: {
            code: `bad_request`,
            message: `Too long`,
            fields: { email: { code: `maxLength`, values: { rule: 320 } } },
          },
        }, { status: 400 }))
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
    }
    await refuse(false)
    expect(email.getAttribute(`aria-invalid`)).toBe(`true`)
    const error = document.getElementById(email.getAttribute(`aria-describedby`)!)!
    expect(error.textContent).toBe(`Höchstens 320 Zeichen.`)
    expect(email.compareDocumentPosition(error) & 4).toBe(4)
    expect(error.compareDocumentPosition(password) & 4).toBe(4)
    expect(document.activeElement === email).toBe(true)
    expect(password.hasAttribute(`aria-invalid`)).toBe(false)
    expect(password.value).toBe(`correct-horse`)
    expect(email.value).toBe(`a`.repeat(321))
    await refuse(true)
    expect(document.activeElement === password).toBe(true)
  } finally {
    Object.assign(globalThis, { fetch, FormData })
  }
})

it(`keeps offline, rate limit and other sign-up errors above the fields`, async () => {
  const { fetch, FormData } = globalThis
  try {
    Object.assign(globalThis, { FormData: window.FormData })
    const page = await openSignUp(`de`)
    const email = page.querySelector<HTMLInputElement>(`input[name=email]`)!
    email.value = `ada@example.com`
    page.querySelector<HTMLInputElement>(`input[type=password]`)!.value = `correct-horse`
    const rate = { code: `rate_limited`, message: `Wait` }
    const other = { code: `bad_request`, message: `Bad`, fields: { other: { code: `pattern` } } }
    const both = { ...other, fields: { email: { code: `pattern` }, ...other.fields } }
    for (
      const [error, status, text] of [
        [null, 0, `Der Server ist nicht erreichbar.`],
        [rate, 429, `Zu viele Versuche.`],
        [other, 400, `Das Format stimmt nicht.`],
        [both, 400, `Das Format stimmt nicht.`],
      ] as const
    ) {
      globalThis.fetch = () =>
        error
          ? Promise.resolve(Response.json({ error }, { status }))
          : Promise.reject(new TypeError())
      await act(async () => {
        page.querySelector<HTMLButtonElement>(`[data-e2e=auth-form-submit]`)!.click()
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
      const alert = page.querySelector(`[role=alert]`)!
      expect(alert.textContent).toContain(text)
      expect(alert.compareDocumentPosition(email) & 4).toBe(4)
      expect(page.querySelectorAll(`[aria-invalid=true]`).length).toBe(0)
    }
  } finally {
    Object.assign(globalThis, { fetch, FormData })
  }
})

it("says in the reader's language that no sign-up code can be sent, and stays on the form", async () => {
  const { fetch, FormData } = globalThis
  const asked: string[] = []
  try {
    Object.assign(globalThis, { FormData: window.FormData })
    globalThis.fetch = (path, init) => {
      if (init?.method !== "POST") return fetch(path, init)
      asked.push(String(path))
      return Promise.resolve(Response.json({
        error: {
          code: "internal",
          reason: "SIGN_UP_CODES_UNAVAILABLE",
          message: "We can't email sign-up codes right now. Try again later.",
        },
      }, { status: 503 }))
    }
    expect(await languages.use("de")).toBe(true)
    root = document.body.appendChild(document.createElement("div"))
    const { hook, history } = memoryLocation({ path: "/sign-up", record: true })
    await act(() =>
      render(
        <I18nContext.Provider value={languages.translator.value}>
          <Router hook={hook}>
            <AuthView screen="sign-up" />
          </Router>
        </I18nContext.Provider>,
        root!,
      )
    )
    const password = root.querySelector<HTMLInputElement>("input[type=password]")!
    root.querySelector<HTMLInputElement>("input[autocomplete=username]")!.value = "ada@example.com"
    password.value = "correct-horse"
    await act(async () => {
      const event = new window.SubmitEvent("submit", { bubbles: true, cancelable: true })
      password.form!.dispatchEvent(event as unknown as Event)
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(asked).toEqual(["/api/auth/password/sign-up"])
    expect(root.querySelector("[role=alert]")?.textContent).toContain(
      "Wir können gerade keine Registrierungscodes per E-Mail senden.",
    )
    expect(history).toEqual(["/sign-up"])
    expect(readSentCode("sign-up")).toBe(null)
  } finally {
    await close()
    Object.assign(globalThis, { fetch, FormData })
  }
})

const SITE = "https://www.example.com"
const GERMAN_SITE = SITE_LANGUAGES.includes(`de`) ? `${SITE}/de` : SITE

describe("the sign-up page's links to the website", () => {
  it(`lead to pages in the reader's language when available, otherwise the default`, async () => {
    siteOrigin.value = SITE
    billingMode.value = true

    expect(await siteLinks()).toEqual([`${SITE}/terms`, `${SITE}/privacy`, `${SITE}/pricing`])
    expect(await siteLinks("de")).toEqual([
      `${GERMAN_SITE}/terms`,
      `${GERMAN_SITE}/privacy`,
      `${GERMAN_SITE}/pricing`,
    ])
  })

  it("leave the price out with billing off, and in the iOS and Android apps, which sell nothing", async () => {
    siteOrigin.value = SITE
    expect(await siteLinks()).toEqual([`${SITE}/terms`, `${SITE}/privacy`])
    expect(root!.querySelectorAll("[data-e2e=price-line]").length).toBe(0)

    billingMode.value = true
    configureSelling(false)
    expect(await siteLinks()).toEqual([`${SITE}/terms`, `${SITE}/privacy`])
    expect(root!.querySelectorAll("[data-e2e=price-line]").length).toBe(0)
  })

  it("are gone without a website, and the price is still said", async () => {
    billingMode.value = true
    expect(await siteLinks()).toEqual([])
    expect(root!.querySelectorAll("[data-e2e=price-line]").length).toBe(1)
  })

  it(`lead to the data protection page only with a website and a good page path`, async () => {
    const line = () =>
      [...root!.querySelectorAll("[data-e2e=data-protection-line] a")]
        .map((link) => link.getAttribute("href"))
    siteOrigin.value = SITE
    securityPage.value = `/security`
    await siteLinks()
    expect(line()).toEqual([`${SITE}/security`])
    await siteLinks("de")
    expect(line()).toEqual([`${GERMAN_SITE}/security`])

    for (
      const [site, page] of [[null, `/security`], [SITE, null], [SITE, `//evil.example`]] as const
    ) {
      siteOrigin.value = site
      securityPage.value = page
      await siteLinks()
      expect(line(), `${site} ${page}`).toEqual([])
    }
  })
})
