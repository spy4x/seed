import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { renderToString } from "preact-render-to-string"
import { formatMoney, type MoneyOptions } from "@spy4x/platform/universal/money-core"
import { figureCatalog, SITE_LANGUAGES, siteTranslator } from "./languages.ts"
import CostCalculator, {
  fallback as costFallback,
  monthlyCost,
  PRO_PRICE,
} from "@ui/blog/islands/CostCalculator.tsx"
import HostingCost, {
  fallback as hostingFallback,
  HETZNER,
  MANAGED,
  managedMonthly,
  savings,
  seedMonthly,
  toEuro,
} from "@ui/blog/islands/HostingCost.tsx"
import { sitePrice } from "@ui/blog/site-price.ts"

const signed: MoneyOptions = { signDisplay: `exceptZero` }

/** The direction class of a character in the Unicode Bidirectional Algorithm (UAX #9). */
function bidiClass(char: string): string {
  if (char === `\u200e`) return `L`
  if (char === `\u200f`) return `R`
  if (/\p{M}/u.test(char)) return `NSM`
  if (/[0-9]/.test(char)) return `EN`
  if (/[+-]/.test(char)) return `ES`
  if (/[,.:/\u00a0]/.test(char)) return `CS`
  if (/[%\p{Sc}]/u.test(char)) return `ET`
  if (/\p{Script=Arabic}/u.test(char) && /\p{L}/u.test(char)) return `AL`
  return /\p{L}/u.test(char) ? `L` : `ON`
}

/**
 * `text` in the order a reader sees it, left to right, on one line of a right-to-left page. The
 * rules of UAX #9 that a price in a sentence meets: W1 to W7, N1, N2 and L2. It knows no isolates,
 * brackets or Arabic-Indic digits, and leaves out the invisible marks.
 */
function visibleOrder(text: string): string {
  const chars = [...text]
  const types = chars.map(bidiClass)
  const strongBefore = (at: number) =>
    types.slice(0, at).findLast((one) => /^(L|R|AL)$/.test(one)) ?? `R`
  types.forEach((one, i) => {
    if (one === `NSM`) types[i] = types[i - 1] ?? `R`
  })
  const afterArabic = types.map((one, i) => one === `EN` && strongBefore(i) === `AL`)
  types.forEach((one, i) => {
    if (afterArabic[i]) types[i] = `AN`
    else if (one === `AL`) types[i] = `R`
  })
  types.forEach((one, i) => {
    const [before, after] = [types[i - 1], types[i + 1]]
    if (before !== after) return
    if (before === `EN` && (one === `ES` || one === `CS`)) types[i] = `EN`
    if (before === `AN` && one === `CS`) types[i] = `AN`
  })
  const spread = (from: number, step: number) => {
    for (let i = from + step; types[i] === `ET`; i += step) types[i] = `EN`
  }
  types.forEach((one, i) => {
    if (one === `EN`) [1, -1].forEach((step) => spread(i, step))
  })
  types.forEach((one, i) => {
    if (one === `EN` && strongBefore(i) === `L`) types[i] = `L`
  })
  const neutral = (one: string) => !/^(L|R|EN|AN)$/.test(one)
  const leftToRight = types.map((one, i) =>
    neutral(one)
      ? types.slice(0, i).findLast((x) => !neutral(x)) === `L` &&
        types.slice(i).find((x) => !neutral(x)) === `L`
      : one !== `R`
  )
  const runs: string[][] = []
  chars.forEach((char, i) => {
    if (i > 0 && leftToRight[i] && leftToRight[i - 1]) runs.at(-1)!.push(char)
    else runs.push([char])
  })
  return runs.reverse().flat().join(``).replace(/[\u200e\u200f]/g, ``).replaceAll(`\u00a0`, ` `)
}

/** The text of each `<dd>`, the figures' prices, in the order of the markup. */
function prices(html: string): string[] {
  return [...html.matchAll(/<dd[^>]*>(.*?)<\/dd>/g)].map(([, inside]) =>
    inside.replace(/<[^>]*>/g, ``)
  )
}

describe(`sitePrice in Arabic`, () => {
  const cases: [string, number, string, MoneyOptions | undefined, string][] = [
    [`an amount with grouping and decimals`, 123456789, `USD`, undefined, `US$ 1,234,567.89`],
    [`a negative amount`, -123456, `USD`, undefined, `US$ -1,234.56`],
    [`a positive amount with its sign`, 10000, `USD`, signed, `US$ +100.00`],
    [`a negative amount with its sign`, -10000, `USD`, signed, `US$ -100.00`],
    [`zero`, 0, `USD`, undefined, `US$ 0.00`],
    [`zero, which gets no sign`, 0, `USD`, signed, `US$ 0.00`],
    [`a currency written as a letter code`, 10000, `CHF`, undefined, `CHF 100.00`],
    [`a signed letter code`, 10000, `CHF`, signed, `CHF +100.00`],
    [`a lone currency sign`, -10000, `EUR`, undefined, `€ -100.00`],
    [`a symbol with a digit in it`, -100, `X1`, { decimals: 0, symbol: `P2P` }, `P2P -100`],
    [`a whole price without its zeros`, 400, `USD`, {
      trailingZeroDisplay: `stripIfInteger`,
    }, `US$ 4`],
  ]
  for (const [name, amount, currency, options, seen] of cases) {
    it(`draws ${name} as ${seen}`, () => {
      expect(visibleOrder(sitePrice(amount, currency, `ar`, options))).toBe(seen)
    })
  }

  it(`repairs what the plain formatter draws with the sign apart`, () => {
    expect(visibleOrder(formatMoney(620000, `USD`, `ar`))).toBe(`$US 6,200.00`)
    expect(visibleOrder(formatMoney(10000, `USD`, `ar`, signed))).toBe(`$+100.00 US`)
  })
})

describe(`sitePrice in a left-to-right language`, () => {
  for (const language of SITE_LANGUAGES.filter((one) => one !== `ar`)) {
    it(`returns exactly what formatMoney does in ${language}`, () => {
      for (const currency of [`USD`, `EUR`, `CHF`, `JPY`, `AED`]) {
        for (const amount of [123456789, -10000, 0]) {
          for (const options of [undefined, signed]) {
            expect(sitePrice(amount, currency, language, options))
              .toBe(formatMoney(amount, currency, language, options))
          }
        }
      }
    })
  }
})

describe(`the prices of an Arabic figure`, () => {
  const figure = { id: `f`, language: `ar`, messages: figureCatalog(`ar`) }
  const t = siteTranslator(`ar`)

  it(`HostingCost keeps US$ together, and every price is written by sitePrice`, () => {
    const props = { server: `cx23`, developers: 3 } as const
    const [seed, managed, inEuro, month, year] = prices(
      renderToString(<HostingCost {...props} figure={figure} />),
    )
    const euro = (amount: number) => sitePrice(amount, HETZNER.currency, `ar`)
    const dollars = managedMonthly(3)
    const { monthly } = savings(`cx23`, 3)

    expect(visibleOrder(managed)).toBe(`US$ 85.00`)
    expect(managed).toBe(sitePrice(dollars, MANAGED.currency, `ar`))
    expect(seed).toBe(euro(seedMonthly(`cx23`)))
    expect(inEuro).toContain(euro(toEuro(dollars)))
    expect(month).toContain(euro(monthly))
    expect(year).toContain(euro(12 * monthly))

    const sentence = hostingFallback(props, t)
    expect(visibleOrder(sentence)).toContain(`US$ 85.00`)
    for (const amount of [seedMonthly(`cx23`), toEuro(dollars), monthly, 12 * monthly]) {
      expect(sentence).toContain(euro(amount))
    }
  })

  // The plan is sold in euros, whose one-character sign lands on the same side either way, so
  // only the closing mark tells the two formatters apart here.
  it(`CostCalculator writes every price with sitePrice`, () => {
    const price = (amount: number) => sitePrice(amount, PRO_PRICE.currency, `ar`)
    const [total, perMember] = prices(
      renderToString(<CostCalculator members={5} figure={figure} />),
    )

    expect(total).toBe(price(monthlyCost(5)))
    expect(perMember).toBe(price(PRO_PRICE.amount))
    expect(visibleOrder(total)).toBe(`€ 45.00`)

    const sentence = costFallback({ members: 5 }, t)
    expect(sentence).toContain(price(monthlyCost(5)))
    expect(sentence).toContain(price(PRO_PRICE.amount))
  })
})
