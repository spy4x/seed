/**
 * What the real sign-up view hands its screen about the public website, in a browser DOM
 * (happy-dom): the links in the reader's language, and when it speaks of a price.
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
import type { Language } from "@domain/identity"
import { languages } from "../i18n.ts"
import { configureSelling } from "../native-app.ts"
import { billingMode, securityPage, siteOrigin } from "../state/demo.ts"
import { AuthView } from "./AuthView.tsx"

const window = new Window({ url: "http://app.localhost/sign-up" })
const own = {
  document: globalThis.document,
  location: globalThis.location,
  fetch: globalThis.fetch,
  localStorage: Object.getOwnPropertyDescriptor(globalThis, "localStorage"),
  sessionStorage: Object.getOwnPropertyDescriptor(globalThis, "sessionStorage"),
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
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

/** Opens sign-up in `language`, and returns where its links to the website go. */
async function siteLinks(language: Language = "en"): Promise<(string | null)[]> {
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
  return [...root.querySelectorAll("a[target=_blank]")].map((link) => link.getAttribute("href"))
}

const SITE = "https://www.example.com"

describe("the sign-up page's links to the website", () => {
  it("lead to the pages in the reader's language", async () => {
    siteOrigin.value = SITE
    billingMode.value = true

    expect(await siteLinks()).toEqual([`${SITE}/terms`, `${SITE}/privacy`, `${SITE}/pricing`])
    expect(await siteLinks("de"))
      .toEqual([`${SITE}/de/terms`, `${SITE}/de/privacy`, `${SITE}/de/pricing`])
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
    expect(line()).toEqual([`${SITE}/de/security`])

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
