/** The website's founding price: what `/features` and `/pricing` show for each offer answer. */
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { formatMoney } from "@spy4x/platform/universal/money-core"
import { App } from "@spy4x/preact-server"
import { PLANS, PRO_PLAN_ID } from "@domain/billing"
import { isSiteLanguage } from "@domain/identity"
import { pageMiddleware } from "./middleware.ts"
import type { State } from "./utils.ts"
import AppWrapper from "./routes/_app.tsx"
import Layout from "./routes/_layout.tsx"
import Features, { handler as features } from "./routes/[[lang]]/features.tsx"
import Pricing, { handler as pricing } from "./routes/[[lang]]/pricing.tsx"

// Seed's own catalog sells no founding rate, so this file's copy of it is given one, as a
// product's catalog would have. Each test file runs in its own worker.
const PRO = PLANS.find((plan) => plan.id === PRO_PLAN_ID)!
const SEED_PRO = { ...PRO }
Object.assign(PRO, {
  currency: `USD`,
  amount: 400,
  yearlyAmount: 4000,
  perSeat: false,
  trialDays: 0,
  founding: { places: 100, amount: 300, yearlyAmount: 3000 },
})

const config = {
  apiUrl: "http://api:8000",
  webAppOrigin: "https://www.example.com",
  apiOrigin: "https://app.example.com",
}
const info = {
  remoteAddr: { transport: "tcp", hostname: "192.0.2.7", port: 4000 },
  completed: Promise.resolve(),
} as Deno.ServeHandlerInfo<Deno.NetAddr>

const view = (component: unknown) => component as Parameters<App<State>["appWrapper"]>[0]

/** The offers endpoint's answer to the next page, and how many times pages asked for it. */
let answer: (signal: AbortSignal) => Promise<Response>
let asked = 0

const site = new App<State>()
  .use(pageMiddleware(config, (input, init) => {
    if (!String(input).endsWith(`/api/billing/offers`)) {
      return Promise.resolve(Response.json({ ticket: `page-ticket` }))
    }
    asked++
    return answer(init!.signal!)
  }, () => true))
  .appWrapper(view(AppWrapper))
  .layout("*", view(Layout))
  .route("{/:lang}?/features", { component: view(Features), handler: features })
  .route("{/:lang}?/pricing", { component: view(Pricing), handler: pricing })
  .handler()

const offering = (remaining: number) => () =>
  Promise.resolve(Response.json({ offers: [{ planId: PRO_PLAN_ID, places: 100, remaining }] }))

/** The page's visible text and its structured data, apart. */
async function page(path: string): Promise<{ text: string; jsonLd: string }> {
  const response = await site(new Request(`https://www.example.com${path}`), info)
  expect(response.status).toBe(200)
  const html = await response.text()
  const jsonLd = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>(.*?)<\/script>/gs)]
    .map((match) => match[1]).join(``)
  const text = html.replace(/<(script|style)\b.*?<\/\1>/gs, ``).replace(/<[^>]+>/g, ``)
    .replaceAll(`&#39;`, `'`).replace(/\s+/g, ` `)
  return { text, jsonLd }
}

describe("the website's founding price", () => {
  it("shows both founding prices, the struck regular ones and the places left", async () => {
    answer = offering(63)
    const { text } = await page(`/features`)

    expect(text).toContain(`$3 a month, regular price $4`)
    expect(text).toContain(`or $30 a year, regular price $40`)
    expect(text).toContain(`Founding price: 63 of 100 places left.`)
    expect(text).toContain(`Keep this price while you stay subscribed on the same billing period`)
  })

  it("asks once a page, and only on pages that show a price", async () => {
    answer = offering(63)
    asked = 0
    await page(`/features`)
    await page(`/pricing`)

    expect(asked).toBe(2)
  })

  it("explains the founding price on /pricing and keeps it out of the structured data", async () => {
    answer = offering(63)
    const { text, jsonLd } = await page(`/pricing`)

    expect(text).toContain(`What is the founding price?`)
    expect(text).toContain(
      `The first 100 paying groups pay $3 a month or $30 a year, instead of $4 a month or $40 a year.`,
    )
    expect(text).toContain(`holds a place for 40 minutes`)
    expect(jsonLd).not.toContain(`founding`)
  })

  it("keeps the currency sign beside the letters of every price in Arabic", {
    ignore: !isSiteLanguage(`ar`),
  }, async () => {
    answer = offering(63)
    const price = (amount: number) =>
      formatMoney(amount, PRO.currency, `ar`, { trailingZeroDisplay: `stripIfInteger` })
        .replace(/\s+/g, ` `)

    for (const path of [`/ar/pricing`, `/ar/features`]) {
      const text = (await page(path)).text
      for (const amount of [300, 3000, 400, 4000]) {
        const [, ...after] = text.split(price(amount))
        expect(after.length, `${path} ${amount}`).toBeGreaterThan(0)
        for (const rest of after) expect(rest.startsWith(`\u200e`), `${path} ${amount}`).toBe(true)
      }
    }
  })

  const without: [string, typeof answer][] = [
    [`no place is left`, offering(0)],
    [`billing is off`, () => Promise.resolve(Response.json({ offers: [] }))],
    [`the API fails`, () => Promise.resolve(new Response(null, { status: 500 }))],
    [`the answer is unreadable`, () => Promise.resolve(Response.json({ offers: `?` }))],
    [
      `the API takes longer than 300 ms`,
      (signal) =>
        new Promise((resolve, reject) => {
          const timer = setTimeout(async () => resolve(await offering(63)()), 1_000)
          signal.addEventListener(`abort`, () => {
            clearTimeout(timer)
            reject(signal.reason)
          })
        }),
    ],
  ]
  for (const [name, reply] of without) {
    it(`shows the regular prices and no trace of the offer when ${name}`, async () => {
      answer = reply
      const { text } = await page(`/features`)
      const faq = await page(`/pricing`)

      expect(text).toContain(`$4`)
      expect(text).not.toContain(`$3 a month`)
      expect(text.toLowerCase()).not.toContain(`founding`)
      expect(faq.text.toLowerCase()).not.toContain(`founding`)
    })
  }

  it("asks nothing for a catalog with no founding rate", async () => {
    Object.assign(PRO, SEED_PRO, { founding: undefined })
    asked = 0
    await page(`/features`)
    await page(`/pricing`)

    expect(asked).toBe(0)
  })
})
