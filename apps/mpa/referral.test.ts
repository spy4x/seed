import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { App } from "@spy4x/preact-server"
import { loadIndex } from "@spy4x/search"
import type { Language } from "@domain/identity"
import AppWrapper from "./routes/_app.tsx"
import Layout from "./routes/_layout.tsx"
import Features from "./routes/[[lang]]/features.tsx"
import { handler as featurePage } from "./routes/[[lang]]/features/[slug].tsx"
import Pricing, { handler as pricing } from "./routes/[[lang]]/pricing.tsx"
import { handler as searchPage } from "./routes/[[lang]]/search.tsx"
import { handler as searchJson } from "./routes/[[lang]]/search.json.ts"
import { localePath, SITE_LANGUAGES, siteTranslator } from "./languages.ts"
import { pageMiddleware } from "./middleware.ts"
import { markupText, siteSearchEntries, siteSearchIndex } from "./search.ts"
import type { State } from "./utils.ts"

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

/** The pages that name the reward and the site's search, behind the middleware, as served. */
function siteWith(referrals: boolean | undefined) {
  return new App<State>()
    .use(
      pageMiddleware(
        { ...config, referrals },
        () => Promise.reject(new Error("api")),
        () => false,
      ),
    )
    .appWrapper(view(AppWrapper))
    .layout("*", view(Layout))
    .route("{/:lang}?/features", { component: view(Features) })
    .get("{/:lang}?/features/:slug", featurePage.GET!)
    .route("{/:lang}?/pricing", { component: view(Pricing), handler: pricing })
    .get("{/:lang}?/search", searchPage.GET!)
    .get("{/:lang}?/search.json", searchJson.GET!)
    .handler()
}
const on = siteWith(true)
const off = siteWith(false)

async function get(app: ReturnType<typeof siteWith>, path: string): Promise<string> {
  const response = await app(new Request(`${config.webAppOrigin}${path}`), info)
  return await response.text()
}

/** `text` as `markupText` reads it off a page: French's non-breaking spaces become spaces. */
const plain = (text: string) => text.replace(/\s+/g, ` `)

/** The words only the referral reward adds to a page, in `language`. */
function words(language: Language) {
  const t = siteTranslator(language)
  return {
    fact: t.t(`FeatureBilling.referralCredit`),
    question: t.t(`PricingFaq.referralQuestion`),
    answer: t.t(`PricingFaq.referralCreditAnswer`),
  }
}

function faqQuestions(html: string): { name: string; acceptedAnswer: { text: string } }[] {
  return [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)]
    .flatMap((match) => JSON.parse(match[1])["@graph"])
    .filter((node) => node["@type"] === `FAQPage`)
    .flatMap((node) => node.mainEntity)
}

const ALIASES = [`referral`, `refer a friend`, `invite a friend`]
const ALIASED = [`/pricing`, `/features#billing-title`]

/** The entries of `language` that hold the reward's words or aliases, by address. */
function referralEntries(language: Language, referrals: boolean) {
  const { fact, question, answer } = words(language)
  return siteSearchEntries({ language, newsletter: false, notes: true, referrals })
    .filter((entry) =>
      entry.aliases?.some((alias) => ALIASES.includes(alias)) ||
      [fact, question, answer].some((text) => entry.text?.includes(plain(text)))
    )
    .map((entry) => entry.href)
}

// First in the file: the two orders need languages whose index nothing has built yet.
describe("the search index with referrals on and off in one process", () => {
  const found = (language: Language, referrals: boolean) => {
    const json = siteSearchIndex({ language, newsletter: false, notes: true, referrals }).json
    const { fact, answer } = words(language)
    return {
      hits: loadIndex(json).search(`referral`).hits.map((hit) => hit.entry.href),
      text: json.includes(JSON.stringify(plain(fact)).slice(1, -1)) ||
        json.includes(JSON.stringify(plain(answer)).slice(1, -1)),
    }
  }

  for (const [language, first] of [[`de`, true], [`fr`, false]] as const) {
    it(`keeps them apart when the ${first ? `on` : `off`} one is built first`, () => {
      const results = new Map([first, !first].map((value) => [value, found(language, value)]))

      expect(results.get(true)!.text).toBe(true)
      expect(results.get(true)!.hits).toEqual(
        expect.arrayContaining(ALIASED.map((path) => localePath(language, path))),
      )
      expect(results.get(false)).toEqual({ hits: [], text: false })
    })
  }
})

describe("the referral reward on the site", () => {
  it("is one FAQ question on /pricing, in the page and its structured data, only when on", async () => {
    for (const language of SITE_LANGUAGES) {
      const { question, answer } = words(language)
      const path = localePath(language, `/pricing`)
      const html = await get(on, path)

      expect(markupText(html.match(/<main\b[\s\S]*<\/main>/)![0]), language).toContain(
        plain(question),
      )
      expect(markupText(html), language).toContain(plain(answer))
      expect(faqQuestions(html), language).toContainEqual(
        expect.objectContaining({
          name: question,
          acceptedAnswer: expect.objectContaining({ text: answer }),
        }),
      )

      const without = await get(off, path)
      expect(markupText(without), language).not.toContain(plain(question))
      expect(without, language).not.toContain(question)
      expect(without, language).not.toContain(answer)
      expect(faqQuestions(without), language).toHaveLength(faqQuestions(html).length - 1)
    }
  })

  for (const page of [`/features`, `/features/billing`]) {
    it(`is a fact of billing on ${page}, only when on`, async () => {
      for (const language of SITE_LANGUAGES) {
        const { fact } = words(language)
        const path = localePath(language, page)

        expect(markupText(await get(on, path)), language).toContain(plain(fact))
        const without = await get(off, path)
        expect(markupText(without), language).not.toContain(plain(fact))
        expect(without, language).not.toContain(fact)
      }
    })
  }

  it("counts as off when the configuration says nothing", async () => {
    expect(markupText(await get(siteWith(undefined), `/pricing`))).not.toContain(
      words(`en`).question,
    )
  })
})

describe("searching for the referral reward", () => {
  it("answers with pricing and billing in every language when on, and with nothing when off", async () => {
    for (const language of SITE_LANGUAGES) {
      expect(referralEntries(language, true), language).toEqual(
        expect.arrayContaining(ALIASED.map((path) => localePath(language, path))),
      )
      expect(referralEntries(language, false), language).toEqual([])

      const path = localePath(language, `/search.json`)
      expect(
        loadIndex(await get(on, path)).search(`referral`).hits.map((hit) => hit.entry.href),
        language,
      ).toEqual(expect.arrayContaining(ALIASED.map((to) => localePath(language, to))))
      expect(loadIndex(await get(off, path)).search(`referral`).hits, language).toEqual([])
    }
  })

  it("finds it on the search page only when on", async () => {
    const path = `/search?q=refer+a+friend`

    expect(await get(on, path)).toContain(`href="/features#billing-title"`)
    const results = await get(off, `/search?q=referral`)
    expect(results).toContain(`data-e2e="search-page-none"`)
  })

  it("suggests pricing on the 404 page of /refer-a-friend only when on", async () => {
    const suggestions = async (app: ReturnType<typeof siteWith>) => {
      const html = await get(app, `/refer-a-friend`)
      return html.match(/<ul[^>]*data-e2e="not-found-suggestions"[\s\S]*?<\/ul>/)?.[0] ?? ``
    }

    expect(await suggestions(on)).toContain(`href="/pricing"`)
    expect(await suggestions(off)).not.toContain(`href="/pricing"`)
  })
})
