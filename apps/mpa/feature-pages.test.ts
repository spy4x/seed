import { describe, expect, it } from "vitest"
import { App, type ServeInfo } from "@spy4x/preact-server"
import AppWrapper from "./routes/_app.tsx"
import Layout from "./routes/_layout.tsx"
import Features from "./routes/[[lang]]/features.tsx"
import { FEATURE_NOT_FOUND, handler as feature } from "./routes/[[lang]]/features/[slug].tsx"
import {
  FEATURE_PAGES as KEYED_PAGES,
  type FeaturePage,
  featurePageIn,
  featurePageSections,
} from "./features-data.tsx"
import { type Feature, tiers } from "./feature-tiers.tsx"
import { type ComponentChildren, h } from "preact"
import { renderToString } from "preact-render-to-string"
import { type Site, SiteLanguage, useSite } from "./use-site.tsx"
import { localePath, SITE_LANGUAGES, siteTranslator } from "./languages.ts"
import { isSiteLanguage, type Language, LANGUAGES } from "@domain/identity"
import { pageMiddleware } from "./middleware.ts"
import type { State } from "./utils.ts"
import { siteEnglishText } from "@ui/newsletter/site-text.ts"

/** Per language, the words that point up or down the page ("see below"). */
const POINTS_UP_OR_DOWN: Record<Language, RegExp> = {
  en: /\b(above|below)\b/i,
  de: /(?<!\p{L})(oben|unten)(?!\p{L})/iu,
  es: /(?<!\p{L})(arriba|abajo)(?!\p{L})/iu,
  fr: /ci-dessus|ci-dessous|plus haut|plus bas/i,
  "pt-BR": /(?<!\p{L})(acima|abaixo)(?!\p{L})/iu,
  ru: /(?<!\p{L})(выше|ниже)(?!\p{L})/iu,
  ar: /أعلاه|أدناه/,
  ja: /上記|下記/,
  "zh-CN": /上文|下文|上述|如下/,
}

const english = siteEnglishText()
/** The feature pages in English. */
const FEATURE_PAGES = KEYED_PAGES.map((page) => featurePageIn(english, page))

const config = {
  apiUrl: "http://api:8000",
  webAppOrigin: "https://www.example.com",
  apiOrigin: "https://app.example.com",
}
const site = config.webAppOrigin
const info = {
  remoteAddr: { transport: "tcp", hostname: "192.0.2.7", port: 4000 },
  completed: Promise.resolve(),
} as ServeInfo

const view = (component: unknown) => component as Parameters<App<State>["appWrapper"]>[0]

const handler = new App<State>()
  .use(
    pageMiddleware(config, () => Promise.reject(new Error("the page called the API")), () => true),
  )
  .appWrapper(view(AppWrapper))
  .layout("*", view(Layout))
  .route("{/:lang}?/features", { component: view(Features) })
  .get("{/:lang}?/features/:slug", feature.GET!)
  .handler()

async function get(path: string) {
  const response = await handler(new Request(`${site}${path}`), info)
  return {
    status: response.status,
    location: response.headers.get("location"),
    html: await response.text(),
  }
}

function jsonLdGraph(html: string): Record<string, unknown>[] {
  return [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)]
    .flatMap((match) => JSON.parse(match[1])["@graph"])
}

/** The sections a page draws: the ids of its `<section>`s, in order. */
function sectionIds(html: string): string[] {
  return [...html.matchAll(/<section id="([^"]+)"/g)].map((match) => match[1])
}

/** The fragments the page's "On this page" list links to. */
function onThisPage(html: string): string[] {
  const nav = html.match(/<nav aria-label="On this page"[\s\S]*?<\/nav>/)?.[0] ?? ``
  return [...new Set([...nav.matchAll(/href="#([^"]+)"/g)].map((match) => match[1]))]
}

describe("the feature pages", () => {
  it("draws each feature page in its fixed order, with On this page listing exactly those sections", async () => {
    for (const page of FEATURE_PAGES) {
      const { status, html } = await get(`/features/${page.slug}`)

      expect(status, page.slug).toBe(200)
      const drawn = sectionIds(html).filter((id) =>
        [`what`, `how`, `limits`, `questions`].includes(id)
      )
      expect(onThisPage(html), page.slug).toEqual(drawn)
      expect(drawn[0], page.slug).toBe(`what`)
    }
  })

  it("leaves out Limits, and its On this page entry, when the feature has nothing not built yet", async () => {
    const signIn = await get(`/features/sign-in`)
    const billing = await get(`/features/billing`)

    expect(sectionIds(signIn.html)).not.toContain(`limits`)
    expect(onThisPage(signIn.html)).not.toContain(`limits`)
    expect(sectionIds(billing.html)).toContain(`limits`)
    expect(onThisPage(billing.html)).toContain(`limits`)
    expect(billing.html).toContain(`Payment providers other than Stripe`)
  })

  it("says billing takes one-time purchases and a merchant of record on /features and /features/billing in every language", async () => {
    const literals = {
      "FeatureBilling.fact5":
        `One-time purchases, such as a credit pack, through the same Stripe Checkout`,
      "FeatureBilling.fact6":
        `Optional Stripe Managed Payments: Stripe sells as the merchant of record and files the tax, once it approves your account`,
    }
    for (const language of SITE_LANGUAGES) {
      for (const path of [`/features`, `/features/billing`]) {
        const html = (await get(localePath(language, path))).html.replaceAll(`&#39;`, `'`)
        for (const [key, literal] of Object.entries(literals)) {
          const fact = language === `en` ? literal : siteTranslator(language).t(key)

          expect(html.includes(fact), `${language} ${path} ${key}`).toBe(true)
          expect(fact, `${language} ${key}`).not.toBe(key)
        }
      }
    }
  })

  it("lists only the sections that have something to say", () => {
    const page = FEATURE_PAGES[0]
    const feature: Feature = {
      id: page.slug,
      nav: page.name,
      title: ``,
      lead: ``,
      facts: [`One fact`],
      code: { label: ``, href: `` },
    }
    const empty: FeaturePage = { ...page, how: [], questions: [] }

    expect(featurePageSections(english, empty, feature).map(({ id }) => id)).toEqual([`what`])
    expect(
      featurePageSections(english, page, { ...feature, notYet: [{ label: `X` }] })
        .map(({ id }) => id),
    ).toEqual([`what`, `how`, `limits`, `questions`])
  })

  it("sets shots on a feature exactly when its visual draws a picture the lightbox opens", () => {
    const inEnglish = (children: ComponentChildren) =>
      renderToString(h(SiteLanguage, { language: `en`, children }))
    let site!: Site
    inEnglish(h(() => ((site = useSite()), null), null))
    for (const feature of tiers(site, false).flatMap((tier) => tier.features)) {
      const html = feature.visual ? inEnglish(feature.visual) : ``
      expect(Boolean(feature.shots), feature.id).toBe(/<picture[\s>][\s\S]*?<img[\s>]/.test(html))
    }
  })

  // `/features/admin` itself never reaches this handler on the built server: the router sends it to
  // `routes/features/admin.ts` (e2e/mpa/features.mpa.ts checks it there).
  it.skipIf(!isSiteLanguage(`de`))(
    "sends another language's /features/admin to the admin panel's page in that language",
    async () => {
      expect(await get(`/de/features/admin`)).toMatchObject({ status: 301, location: `/de/admin` })
    },
  )

  it("answers a slug that names a property every object has with a 404, not a crash", async () => {
    for (const slug of [`constructor`, `toString`, `__proto__`, `hasOwnProperty`]) {
      expect((await get(`/features/${slug}`)).status, slug).toBe(404)
    }
  })

  it("shows the day each page last changed, as its Last updated line", async () => {
    for (const page of FEATURE_PAGES) {
      const { html } = await get(`/features/${page.slug}`)
      const line = html.match(
        /data-e2e="feature-page-updated"[^>]*>\s*Last updated <time datetime="([^"]+)">([^<]+)<\/time>/,
      )

      expect(line?.[1], page.slug).toBe(page.updated)
      const shown = new Date(`${line?.[2]} UTC`)
      expect(shown.toISOString().slice(0, 10), `${page.slug}: ${line?.[2]}`).toBe(page.updated)
    }
  })

  it("keeps the code link's arrow on the line of the path's last part", async () => {
    for (const page of FEATURE_PAGES) {
      const { html } = await get(`/features/${page.slug}`)
      const link = html.match(/data-e2e="feature-page-code"[\s\S]*?<\/a>/)?.[0] ?? ``

      expect(link, page.slug).toMatch(/<span class="whitespace-nowrap">[^/<\s]+\/?<svg[^>]*>/)
    }
  })

  it.skipIf(!isSiteLanguage(`fr`))(
    "answers another language's address in that language, naming and offering every version",
    async () => {
      const { status, html } = await get(`/fr/features/sign-in`)

      expect(status).toBe(200)
      expect(html).toMatch(/<html [^>]*lang="fr"/)
      const alternates = [
        ...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g),
      ]
        .map((match) => [match[1], match[2].slice(site.length)])
      expect(alternates).toEqual([
        ...SITE_LANGUAGES.map((language) => [
          language,
          language === `en` ? `/features/sign-in` : `/${language}/features/sign-in`,
        ]),
        [`x-default`, `/features/sign-in`],
      ])
      // The language picker goes to the same page in German, not to /de/features.
      expect(html.includes(`<a href="/de/features/sign-in" hreflang="de"`)).toBe(
        isSiteLanguage(`de`),
      )
    },
  )

  it.skipIf(!isSiteLanguage(`fr`))(
    "keeps a French page's links to the other feature pages in French",
    async () => {
      const { html } = await get(`/fr/features/sign-in`)
      const band =
        html.match(/id="other-features-title"[\s\S]*?data-e2e="feature-page-all"/)?.[0] ??
          ``
      const others = [...band.matchAll(/<a [^>]*href="([^"]*\/features\/[^"#]+)"/g)]
        .map((match) => match[1])

      expect(others.length).toBeGreaterThanOrEqual(3)
      for (const href of others) expect(href).toMatch(/^\/fr\/features\//)
    },
  )

  it("opens a published guide on the site in the page's language, and any other on GitHub", async () => {
    const guide = (html: string) =>
      html.match(/<a\s+href="([^"]+)"[^>]*data-e2e="feature-page-guide"/)?.[1]

    const github = /^https:\/\/github\.com\/spy4x\/seed\/blob\/main\/docs\//

    expect(guide((await get(`/features/offline`)).html)).toBe(`/docs/offline`)
    expect(guide((await get(`/features/sign-in`)).html)).toMatch(github)
    if (isSiteLanguage(`fr`)) {
      expect(guide((await get(`/fr/features/billing`)).html)).toBe(`/fr/docs/billing`)
      expect(guide((await get(`/fr/features/sign-in`)).html)).toMatch(github)
    }
  })

  it("links the billing and offline cards on /features to their guides on the site", async () => {
    const cases = [[`en`, ``], [`de`, `/de`]] as const
    for (const [, prefix] of cases.filter(([language]) => isSiteLanguage(language))) {
      const { html } = await get(`${prefix}/features`)

      expect(html).toContain(`href="${prefix}/docs/billing"`)
      expect(html).toContain(`href="${prefix}/docs/offline"`)
      expect(html).not.toContain(`docs/billing.md`)
      expect(html).not.toContain(`docs/offline.md`)
    }
  })

  it("answers an unknown feature with a 404 that leads to every feature", async () => {
    const { status, html } = await get(`/features/not-a-feature`)

    expect(status).toBe(404)
    const text = html.replaceAll(`&#39;`, `'`)
    expect(text).toMatch(new RegExp(`<h1[^>]*>${english.t(FEATURE_NOT_FOUND.title)}</h1>`))
    expect(text).toContain(english.t(FEATURE_NOT_FOUND.description))
    expect(html).toMatch(/<a [^>]*href="\/features"[^>]*>[\s\S]*?See all features/)
    expect(html).toMatch(/<meta name="robots" content="noindex/)
  })

  const prefixes = [``, `/ru`, `/de`]
  for (const prefix of prefixes.filter((p) => p === `` || isSiteLanguage(p.slice(1)))) {
    it(`names one language prefix in the canonical address and language links of a missing feature at ${prefix}/features (#1475)`, async () => {
      const { status, html } = await get(`${prefix}/features/no-such-xyz`)

      expect(status).toBe(404)
      expect(html).toContain(`<link rel="canonical" href="${site}${prefix}/features/no-such-xyz"`)
      const languageLinks = [...html.matchAll(/<a [^>]*hreflang="([^"]+)"[^>]*>/g)]
      expect(languageLinks.length).toBeGreaterThan(0)
      for (const [link, language] of languageLinks) {
        const own = language === `en` ? `` : `/${language}`
        expect(link).toContain(`href="${own}/features/no-such-xyz"`)
      }
    })
  }

  it("describes each page as about Seed, with its trail and its visible questions", async () => {
    for (const page of FEATURE_PAGES) {
      const graph = jsonLdGraph((await get(`/features/${page.slug}`)).html)
      const types = graph.map((entity) => entity["@type"])

      expect(types, page.slug).toEqual(
        expect.arrayContaining([`WebPage`, `BreadcrumbList`, `FAQPage`]),
      )
      const webPage = graph.find((entity) => entity["@type"] === `WebPage`)!
      const software = graph.find((entity) =>
        [entity["@type"]].flat().includes(`SoftwareApplication`)
      )!
      expect(webPage.about, page.slug).toEqual({ "@id": software["@id"] })
      const faq = graph.find((entity) => entity["@type"] === `FAQPage`) as {
        mainEntity: { name: string }[]
      }
      expect(faq.mainEntity.map(({ name }) => name)).toEqual(page.questions.map((q) => q.question))
    }
  })

  it.skipIf(!isSiteLanguage(`de`))(
    "describes a translated page in its own language, with its trail in that language",
    async () => {
      const german = siteTranslator(`de`)
      const graph = jsonLdGraph((await get(`/de/features/sign-in`)).html)
      const webPage = graph.find((entity) => entity["@type"] === `WebPage`)!
      const trail = graph.find((entity) => entity["@type"] === `BreadcrumbList`) as {
        itemListElement: { name: string }[]
      }

      expect(webPage.inLanguage).toBe(`de`)
      expect(webPage.url).toBe(`${site}/de/features/sign-in`)
      const names = trail.itemListElement.map(({ name }) => name)
      expect(names[1]).toBe(german.t(`SiteNav.features`))
      expect(names.at(-1)).toBe(german.t(`FeaturePageSignIn.name`))
      expect(names[1]).not.toBe(english.t(`SiteNav.features`))
    },
  )

  it("keeps a page of catalog keys apart from a page of words", () => {
    // @ts-expect-error A page of catalog keys is not a page of words.
    const words: FeaturePage = KEYED_PAGES[0]
    expect(words).toBe(KEYED_PAGES[0])
  })

  it("starts every answer with Yes, No or Not yet", () => {
    for (const page of FEATURE_PAGES) {
      expect(page.questions.length, page.slug).toBeGreaterThanOrEqual(3)
      expect(page.questions.length, page.slug).toBeLessThanOrEqual(5)
      for (const { answer } of page.questions) {
        expect(answer, page.slug).toMatch(/^(Yes|No|Not yet)\. /)
      }
    }
  })

  it("answers each /features question in words that stand alone, with no pointer up or down the page, in every language", async () => {
    expect(Object.keys(POINTS_UP_OR_DOWN).sort(), `a language has no words in the table`)
      .toEqual([...LANGUAGES].sort())
    for (const language of SITE_LANGUAGES) {
      const faq = jsonLdGraph((await get(localePath(language, `/features`))).html)
        .find((entity) => entity["@type"] === `FAQPage`) as {
          mainEntity: { name: string; acceptedAnswer: { text: string } }[]
        }

      expect(faq.mainEntity.length, language).toBeGreaterThan(0)
      for (const { name, acceptedAnswer } of faq.mainEntity) {
        expect(acceptedAnswer.text, `${language}: ${name}`).not.toMatch(
          POINTS_UP_OR_DOWN[language],
        )
      }
    }
  })

  it("links each feature on /features that has a page of its own, in the page's language", async () => {
    const cases = [[`en`, ``], [`de`, `/de`]] as const
    for (const [, prefix] of cases.filter(([language]) => isSiteLanguage(language))) {
      const path = `${prefix}/features`
      const { html } = await get(path)
      for (const page of FEATURE_PAGES) {
        expect(html, path).toMatch(
          new RegExp(`<a href="${prefix}/features/${page.slug}"[^>]*data-e2e="feature-more-link"`),
        )
      }
      expect(html, path).toMatch(
        new RegExp(`<a href="${prefix}/admin"[^>]*data-e2e="feature-more-link"`),
      )
    }
  })
})
