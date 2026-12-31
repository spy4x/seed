/**
 * The lines sign-up shows around its form: the price, terms and data protection lines, drawn in a
 * browser DOM (happy-dom). Which line shows in each case, where its links go, and the order Tab
 * meets them in.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { HONEYPOT_FIELD_NAME } from "@spy4x/platform/universal/honeypot"
import { type Catalog, createTranslator } from "@spy4x/platform/universal/i18n"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import appAr from "@i18n/app/ar.ts"
import appDe from "@i18n/app/de.ts"
import appEn from "@i18n/app/en.ts"
import appEs from "@i18n/app/es.ts"
import appFr from "@i18n/app/fr.ts"
import appJa from "@i18n/app/ja.ts"
import appPtBr from "@i18n/app/pt-BR.ts"
import appRu from "@i18n/app/ru.ts"
import appZhCn from "@i18n/app/zh-CN.ts"
import { type Language, LANGUAGES } from "@domain/identity"
import { AuthScreen, type AuthScreenProps } from "./auth-screen.tsx"

const window = new Window({ url: "http://app.localhost/" })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  location: globalThis.location,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    FormData: window.FormData,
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

const SITE = "https://www.example.com"
const LEGAL = { terms: `${SITE}/terms`, privacy: `${SITE}/privacy` }
const PRICE = { href: `${SITE}/pricing` }

const PRICE_LINE = "You start on the free plan. See pricing, opens in a new tab"
const FORM_TERMS = "By continuing you agree to the terms, opens in a new tab and " +
  "privacy notice, opens in a new tab."
const GUEST_TERMS = "By trying the app or creating an account, you agree to the " +
  "terms, opens in a new tab and privacy notice, opens in a new tab."
const PRIVACY_ONLY = "Read the privacy notice, opens in a new tab to see how your data is used."

async function signUp(
  props: Partial<AuthScreenProps>,
  translator = createTranslator({ language: `en`, catalogs: [{ source: appEn as Catalog }] }),
): Promise<HTMLElement> {
  if (root) await act(() => render(null, root!))
  root?.remove()
  root = document.createElement("div")
  document.body.append(root)
  await act(() =>
    render(
      <I18nContext.Provider value={translator}>
        <AuthScreen
          screen="sign-up"
          isSignedIn={false}
          isMfaRequired={false}
          busy={false}
          error={null}
          {...props}
        />
      </I18nContext.Provider>,
      root!,
    )
  )
  return root
}

/** The text of every line `selector` matches, so a second copy of a line fails the check too. */
function lines(selector: string): string[] {
  return [...root!.querySelectorAll(selector)].map((line) => line.textContent ?? "")
}

const terms = () => lines("[data-e2e=terms-line]")
const price = () => lines("[data-e2e=price-line]")

/** Each link of the two lines: its address, and how it opens. */
function links(): (string | null)[][] {
  return [...root!.querySelectorAll("[data-e2e=price-line] a, [data-e2e=terms-line] a")]
    .map((a) => [a.getAttribute(`href`), a.getAttribute(`target`), a.getAttribute(`rel`)])
}

/** What Tab stops at in the card up to the submit button, in the page's order. */
function tabStops(): string[] {
  const stops = [...root!.querySelectorAll("a[href], button, input")]
    .filter((stop) => stop.getAttribute("name") !== HONEYPOT_FIELD_NAME)
  // A positive tabindex would take a stop out of the page's order.
  expect(stops.filter((stop) => Number(stop.getAttribute("tabindex") ?? 0) !== 0)).toHaveLength(0)
  const names = stops.map((stop) =>
    stop.getAttribute("name") ?? stop.getAttribute("href") ?? stop.getAttribute("type") ?? ""
  )
  return names.slice(0, names.indexOf("submit") + 1)
}

describe("the price and terms lines on sign-up", () => {
  it(`puts the pricing link immediately after the Japanese full stop`, async () => {
    const ja = createTranslator({
      language: `ja`,
      catalogs: [{ source: appEn as Catalog, translation: appJa }],
    })
    await signUp({ price: PRICE }, ja)
    expect(price()).toEqual([`無料プランから始まります。料金を見る（新しいタブで開きます）`])
  })

  it("says the price and the terms once each, with the guest option off", async () => {
    await signUp({ legal: LEGAL, price: PRICE })
    expect(price()).toEqual([PRICE_LINE])
    expect(terms()).toEqual([FORM_TERMS])
  })

  it("says one set of terms for both choices with the guest option on", async () => {
    await signUp({ legal: LEGAL, price: PRICE, guest: true })
    expect(price()).toEqual([PRICE_LINE])
    expect(terms()).toEqual([GUEST_TERMS])
  })

  it("names the privacy notice alone when the product has no terms page", async () => {
    for (const guest of [false, true]) {
      await signUp({ legal: { ...LEGAL, terms: null }, guest })
      expect(terms()).toEqual([PRIVACY_ONLY])
    }
  })

  it("says no price with billing off, in the demo or to an invited person, and keeps the terms", async () => {
    for (
      const props of [
        { price: null },
        { price: PRICE, demo: true },
        { price: PRICE, next: "/invite/AbC_9" },
      ]
    ) {
      await signUp({ legal: LEGAL, ...props })
      expect(price()).toEqual([])
      expect(terms()).toEqual([FORM_TERMS])
    }
  })

  it("keeps an invited person's terms by the form with the guest option on", async () => {
    await signUp({ legal: LEGAL, guest: true, next: "/invite/AbC_9" })
    expect(terms()).toEqual([FORM_TERMS])
  })

  it("draws no terms and no link without a website, and leaves the slot before the button empty", async () => {
    await signUp({ legal: null, price: { href: null } })
    expect(price()).toEqual(["You start on the free plan."])
    expect(terms()).toEqual([])
    expect(links()).toEqual([])
    expect(root!.querySelectorAll("[data-e2e=auth-form-before-submit]").length).toBe(0)
  })

  it("says the terms of both choices without links on a guest server without a website", async () => {
    await signUp({ legal: null, guest: true })
    expect(terms()).toEqual([
      "By trying the app or creating an account, you agree to the terms and privacy notice.",
    ])
    expect(links()).toEqual([])
  })

  it("omits the guest agreement on the demo without a website", async () => {
    await signUp({ demo: true, legal: null, guest: true })
    expect(terms()).toEqual([])
  })

  it("says neither while sign-up is closed, nor on the other screens", async () => {
    for (
      const props of [
        { inviteOnly: true },
        { screen: "sign-in" },
        { screen: "one-time-code", isMfaRequired: true },
      ] as const
    ) {
      await signUp({ legal: LEGAL, price: PRICE, ...props })
      expect([...price(), ...terms()]).toEqual([])
    }
  })

  it("opens every link in a new tab, so what was typed stays", async () => {
    const all = [PRICE.href, LEGAL.terms, LEGAL.privacy].map((href) => [
      href,
      `_blank`,
      `noopener noreferrer`,
    ])
    await signUp({ legal: LEGAL, price: PRICE })
    expect(links()).toEqual(all)
    await signUp({ legal: LEGAL, price: PRICE, guest: true })
    expect(links()).toEqual([all[1], all[2], all[0]])
  })

  it("meets the price before the email and the terms before the button on the way through with Tab", async () => {
    await signUp({ legal: LEGAL, price: PRICE })
    expect(tabStops()).toEqual([
      PRICE.href,
      "email",
      "password",
      "button",
      LEGAL.terms,
      LEGAL.privacy,
      "submit",
    ])
  })

  it("meets the guest's choice and its terms before the price with the guest option on", async () => {
    await signUp({ legal: LEGAL, price: PRICE, guest: true })
    expect(tabStops()).toEqual([
      "/try",
      LEGAL.terms,
      LEGAL.privacy,
      PRICE.href,
      "email",
      "password",
      "button",
      "submit",
    ])
  })

  it("puts the terms after the bot check", async () => {
    await signUp({ legal: LEGAL, botCheck: { siteKey: "1x00000000000000000000AA" } })
    const slot = root!.querySelector("[data-e2e=auth-form-before-submit]")!
    const order = [...slot.querySelectorAll("[role=group], [data-e2e=terms-line]")]
    expect(order.map((part) => part.getAttribute("data-e2e") ?? "bot check"))
      .toEqual(["bot check", "terms-line"])
  })
})

const HREF = `${SITE}/security`
const DATA_LINE = `How your data is protected, opens in a new tab`

describe(`the data protection line on sign-up`, () => {
  const line = () => lines(`[data-e2e=data-protection-line]`)

  it(`links to the page once, in a new tab, with the guest option on and off`, async () => {
    for (const guest of [false, true]) {
      await signUp({ dataProtectionHref: HREF, guest })
      expect(line()).toEqual([DATA_LINE])
      const link = root!.querySelector(`[data-e2e=data-protection-line] a`)!
      expect([link.getAttribute(`href`), link.getAttribute(`target`)]).toEqual([HREF, `_blank`])
      expect(link.getAttribute(`rel`)).toBe(`noopener noreferrer`)
    }
  })

  it(`is drawn only on a sign-up with a form and a page to link to`, async () => {
    for (
      const props of [
        { dataProtectionHref: undefined },
        { dataProtectionHref: HREF, screen: `sign-in` },
        { dataProtectionHref: HREF, screen: `one-time-code`, isMfaRequired: true },
        { dataProtectionHref: HREF, inviteOnly: true },
      ] as const
    ) {
      await signUp(props)
      expect(line(), JSON.stringify(props)).toEqual([])
    }
  })

  it(`is met with Tab right after the submit button`, async () => {
    await signUp({ dataProtectionHref: HREF, providers: [`google`] })
    const stops = [...root!.querySelectorAll(`a[href], button, input`)]
      .filter((stop) => stop.getAttribute(`name`) !== HONEYPOT_FIELD_NAME)
    const submit = stops.findIndex((stop) => stop.getAttribute(`type`) === `submit`)
    expect(stops[submit + 1]?.getAttribute(`href`)).toBe(HREF)
  })

  it(`is translated in every language`, async () => {
    const catalogs: Record<Language, Catalog> = {
      en: appEn,
      ru: appRu,
      es: appEs,
      de: appDe,
      "pt-BR": appPtBr,
      ar: appAr,
      fr: appFr,
      ja: appJa,
      "zh-CN": appZhCn,
    }
    const texts: string[] = []
    for (const language of LANGUAGES) {
      const translator = createTranslator({
        language,
        catalogs: [{ source: appEn as Catalog, translation: catalogs[language] }],
      })
      await signUp({ dataProtectionHref: HREF }, translator)
      texts.push(
        root!.querySelector(`[data-e2e=data-protection-line] a`)!.firstChild!.textContent!,
      )
    }
    expect(texts[0]).toBe(`How your data is protected`)
    expect(new Set(texts).size).toBe(LANGUAGES.length)
  })
})
