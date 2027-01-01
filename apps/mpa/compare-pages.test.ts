import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { App } from "@spy4x/preact-server"
import { isSiteLanguage } from "@domain/identity"
import AppWrapper from "./routes/_app.tsx"
import Layout from "./routes/_layout.tsx"
import Compare from "./routes/[[lang]]/compare.tsx"
import { handler as comparePageHandler } from "./routes/[[lang]]/compare/[slug].tsx"
import { handler as sitemap } from "./routes/sitemap.xml.ts"
import {
  ALTERNATIVES_POSTS,
  CHECKED_ON,
  COMPARE_PAGES,
  comparePageHead,
  GUIDE_POSTS,
  PRODUCTS,
} from "./compare-data.tsx"
import { localePath, SITE_LANGUAGES, siteTranslator } from "./languages.ts"
import { pageMiddleware } from "./middleware.ts"
import type { State } from "./utils.ts"

const config = {
  apiUrl: "http://api:8000",
  webAppOrigin: "https://www.example.com",
  apiOrigin: "https://app.example.com",
}
const site = config.webAppOrigin
const info = {
  remoteAddr: { transport: "tcp", hostname: "192.0.2.7", port: 4000 },
  completed: Promise.resolve(),
} as Deno.ServeHandlerInfo<Deno.NetAddr>

/** The starters with a page and no column on /compare: slug and name. */
const MORE_STARTERS = [
  [`create-t3-app`, `create-t3-app`],
  [`bullet-train`, `Bullet Train`],
  [`ixartz-saas-boilerplate`, `ixartz SaaS Boilerplate`],
] as const

const view = (component: unknown) => component as Parameters<App<State>["appWrapper"]>[0]

const handler = new App<State>()
  .use(
    pageMiddleware(config, () => Promise.reject(new Error("the page called the API")), () => true),
  )
  .appWrapper(view(AppWrapper))
  .layout("*", view(Layout))
  .route("{/:lang}?/compare", { component: view(Compare) })
  .get("{/:lang}?/compare/:slug", comparePageHandler.GET!)
  .get("/sitemap.xml", sitemap.GET!)
  .handler()

async function get(path: string) {
  const response = await handler(new Request(`${site}${path}`), info)
  return { status: response.status, html: await response.text() }
}

function textOf(html: string): string {
  return html.replace(/<[^>]+>/g, "").replaceAll(`&#39;`, `'`).trim()
}

/** The comparison table of `html`: its product columns, then each row's capability, note and values. */
function comparisonTable(html: string) {
  const table = html.match(/<table\b[\s\S]*?<\/table>/)?.[0] ?? ""
  const head = table.match(/<thead\b[\s\S]*?<\/thead>/)?.[0] ?? ""
  const body = table.match(/<tbody\b[\s\S]*?<\/tbody>/)?.[0] ?? ""
  const headers = [...head.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)]
    .slice(1)
    // Drops the "Ours" note; a dense table wraps each name in a span of its own.
    .map((match) => textOf(match[1].replace(/<span\b[^>]*\btext-xs\b[\s\S]*?<\/span>/g, "")))
  const rows = [...body.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(([, row]) => {
    const th = row.match(/<th\b[^>]*>([\s\S]*?)<\/th>/)?.[1] ?? ""
    return {
      capability: textOf(th.replace(/<span\b[\s\S]*?<\/span>/g, "")),
      note: textOf(th.match(/<span\b[^>]*>([\s\S]*?)<\/span>/)?.[1] ?? ""),
      values: [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map((cell) => textOf(cell[1])),
    }
  })
  return { headers, rows }
}

function jsonLdGraph(html: string): Record<string, unknown>[] {
  return [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)]
    .flatMap((match) => JSON.parse(match[1])["@graph"])
}

/** The note under the row `capability` of the page at `path`. */
async function noteOf(path: string, capability: string): Promise<string | undefined> {
  const { rows } = comparisonTable((await get(path)).html)
  return rows.find((row) => row.capability === capability)?.note
}

describe("the page of Seed against one alternative", () => {
  it("answers /compare/shipfast with Seed and ShipFast in its heading and two columns, Seed first", async () => {
    const { status, html } = await get(`/compare/shipfast`)

    expect(status).toBe(200)
    const h1 = textOf(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/)?.[1] ?? ``)
    expect(h1).toContain(`Seed`)
    expect(h1).toContain(`ShipFast`)
    expect(comparisonTable(html).headers).toEqual([`Seed`, `ShipFast`])
  })

  it("shows on each page the values /compare shows for Seed and that product, row by row", async () => {
    const full = comparisonTable((await get(`/compare`)).html)
    for (const page of COMPARE_PAGES.filter(({ product }) => full.headers.includes(product))) {
      const { status, html } = await get(`/compare/${page.slug}`)
      const column = full.headers.indexOf(page.product)
      const own = comparisonTable(html)

      expect(status, page.slug).toBe(200)
      expect(own.headers, page.slug).toEqual([`Seed`, page.product])
      expect(own.rows.map(({ capability, values }) => [capability, values]), page.slug).toEqual(
        full.rows.map(({ capability, values }) => [capability, [values[0], values[column]]]),
      )
    }
  })

  it("answers each page of a starter with no column on /compare in every language, with Seed and the product as the two columns", async () => {
    const full = comparisonTable((await get(`/compare`)).html)
    for (const [slug, product] of MORE_STARTERS) {
      for (const language of SITE_LANGUAGES) {
        const { status, html } = await get(localePath(language, `/compare/${slug}`))
        const h1 = textOf(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/)?.[1] ?? ``)
        const own = comparisonTable(html)

        expect(status, `${language} ${slug}`).toBe(200)
        expect(h1, `${language} ${slug}`).toContain(product)
        expect(own.headers, `${language} ${slug}`).toEqual([`Seed`, product])
        expect(own.rows.length, `${language} ${slug}`).toBe(full.rows.length)
      }
    }
  })

  it("keeps the /compare table at Seed and the five starters it had, none of the new ones as a column", async () => {
    const { headers, rows } = comparisonTable((await get(`/compare`)).html)

    expect(headers).toEqual([
      `Seed`,
      `ShipFast`,
      `Supastarter`,
      `Makerkit`,
      `Next.js SaaS Starter`,
      `Open SaaS`,
    ])
    for (const { values } of rows) expect(values.length).toBe(headers.length)
  })

  it("shows the note that explains the page's product, and /compare the one for its own columns", async () => {
    const ops = `Monitoring and backups`

    expect(await noteOf(`/compare/ixartz-saas-boilerplate`, ops)).toBe(
      `ixartz SaaS Boilerplate: Sentry and Checkly, no backups listed`,
    )
    expect(await noteOf(`/compare/makerkit`, ops)).toBe(`Makerkit: Sentry, no backups listed`)
    expect(await noteOf(`/compare/supastarter`, ops)).toBe(
      `Supastarter: Sentry, no backups listed`,
    )
    expect(await noteOf(`/compare`, ops)).toBe(
      `Supastarter: Sentry, no backups listed. Makerkit: Sentry, no backups listed`,
    )
  })

  it("joins every note that explains a shown product: none, one or several", async () => {
    const uploads = `File uploads`
    const seed = `Seed: images and PDFs on notes, profile pictures`

    expect(await noteOf(`/compare`, uploads)).toBe(`${seed}. Makerkit: Supabase kit only`)
    expect(await noteOf(`/compare/makerkit`, uploads)).toBe(
      `${seed}. Makerkit: Supabase kit only`,
    )
    expect(await noteOf(`/compare/shipfast`, uploads)).toBe(seed)
    expect(await noteOf(`/compare/shipfast`, `Password sign-in`)).toBe(``)
    if (isSiteLanguage(`ja`)) {
      expect(await noteOf(`/ja/compare/shipfast`, `ファイルアップロード`)).toBe(
        `Seed：メモの画像とPDF、プロフィール写真`,
      )
    }
  })

  it("says yes for Seed to one-time purchases and a merchant of record on /compare in every language", async () => {
    const literals = {
      "CompareRow.oneTime": `One-time purchases`,
      "CompareRow.merchantOfRecord": `Merchant of record`,
    }
    for (const language of SITE_LANGUAGES) {
      const t = siteTranslator(language)
      const { rows } = comparisonTable((await get(localePath(language, `/compare`))).html)
      // Seed is free to use, so this cell is the language's word for yes.
      const yes = rows.find(({ capability }) => capability === t.t(`CompareRow.free`))?.values[0]
      for (const [key, literal] of Object.entries(literals)) {
        const capability = language === `en` ? literal : t.t(key)
        const row = rows.find((candidate) => candidate.capability === capability)

        expect(row?.values[0], `${language} ${key}`).toBe(yes)
        expect(capability, `${language} ${key}`).not.toBe(key)
      }
    }
  })

  it("shows both rows with Seed's note on a page of a starter with a column and one without", async () => {
    for (const slug of [`nextjs-saas-starter`, `bullet-train`]) {
      const { rows } = comparisonTable((await get(`/compare/${slug}`)).html)
      const row = (name: string) => rows.find(({ capability }) => capability === name)

      expect(row(`One-time purchases`)?.values, slug).toEqual([`Yes`, `No`])
      expect(row(`Merchant of record`), slug).toMatchObject({
        values: [`Yes`, `No`],
        note: `Seed: Stripe Managed Payments, once Stripe approves your account`,
      })
    }
  })

  it("names no starter but Seed and the page's own on its table, method, fit and notes", async () => {
    const starters = new Set([...PRODUCTS, ...COMPARE_PAGES.map(({ product }) => product)])
    for (const { slug, product } of COMPARE_PAGES) {
      const { html } = await get(`/compare/${slug}`)
      const section = textOf(
        html.slice(html.indexOf(`id="table"`), html.indexOf(`id="alternatives"`)),
      )

      for (const other of starters) {
        if (other === `Seed` || other === product) continue
        expect(section, `${slug} names ${other}`).not.toContain(other)
      }
    }
  })

  it("points each page's method note at a heading that page has", async () => {
    for (const { slug } of COMPARE_PAGES) {
      const { html } = await get(`/compare/${slug}`)
      const heading = html.match(/linked under &quot;(.+?)&quot;/)?.[1]
      const headings = [...html.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/g)].map((m) => textOf(m[1]))

      expect(heading, slug).toBeDefined()
      expect(headings, slug).toContain(heading!)
    }
  })

  it("caps a page's table at the notes' width and leaves /compare's table full width", async () => {
    const wrapper = (html: string) =>
      html.match(/<div class="([^"]*)"><p [^>]*data-e2e="comparison-title"/)?.[1]

    expect(wrapper((await get(`/compare/shipfast`)).html)).toContain(`max-w-3xl`)
    expect(wrapper((await get(`/compare`)).html)).not.toContain(`max-w-3xl`)
  })

  it("keeps the Next.js SaaS Starter and Open SaaS star counts on /compare, off a page's fit", async () => {
    expect((await get(`/compare`)).html).toContain(`16,000 GitHub stars`)
    expect((await get(`/compare/shipfast`)).html).not.toContain(`16,000`)
  })

  it("dates a new page by the day it was read, and the pages checked before and /compare by CHECKED_ON", async () => {
    const dateModified = async (path: string) =>
      jsonLdGraph((await get(path)).html).find((entity) => entity[`@type`] === `WebPage`)
        ?.dateModified

    expect(await dateModified(`/compare/create-t3-app`)).toBe(`2026-12-16`)
    expect(await dateModified(`/compare/shipfast`)).toBe(CHECKED_ON)
    expect(await dateModified(`/compare`)).toBe(CHECKED_ON)
    const page = (await get(`/compare/create-t3-app`)).html
    expect(page).toContain(`datetime="2026-12-16"`)
    expect(textOf(page.match(/<caption\b[\s\S]*?<\/caption>/)?.[0] ?? ``)).toContain(`16 Dec 2026`)
    expect((await get(`/compare/shipfast`)).html).toContain(`datetime="${CHECKED_ON}"`)
  })

  it("shows the day a new starter's pages were read on its card, and the old day on the older cards", async () => {
    const { html } = await get(`/compare`)
    const card = (id: string) =>
      textOf(html.match(new RegExp(`<article id="${id}"[\\s\\S]*?</article>`))?.[0] ?? ``)

    expect(card(`bullet-train`)).toContain(`Pages read on 16 Dec 2026`)
    expect(card(`shipfast`)).toContain(`Pages read on 16 Oct 2026`)
  })

  it("answers /compare/build-it-yourself with a 404, as it has no column to set beside Seed's", async () => {
    const { status, html } = await get(`/compare/build-it-yourself`)

    expect(status).toBe(404)
    expect(html).toMatch(/<meta name="robots" content="noindex/)
    expect(html).toMatch(/<a [^>]*href="\/compare"/)
  })

  it("answers an unknown slug, and one every object has, with a 404", async () => {
    for (const slug of [`unknown`, `constructor`, `__proto__`]) {
      expect((await get(`/compare/${slug}`)).status, slug).toBe(404)
    }
  })

  const prefixes = [``, `/ru`, `/de`]
  for (const prefix of prefixes.filter((p) => p === `` || isSiteLanguage(p.slice(1)))) {
    it(`names one language prefix in the canonical address and language links of a missing comparison at ${prefix}/compare (#1475)`, async () => {
      const { status, html } = await get(`${prefix}/compare/no-such-xyz`)

      expect(status).toBe(404)
      expect(html).toContain(`<link rel="canonical" href="${site}${prefix}/compare/no-such-xyz"`)
      const languageLinks = [...html.matchAll(/<a [^>]*hreflang="([^"]+)"[^>]*>/g)]
      expect(languageLinks.length).toBeGreaterThan(0)
      for (const [link, language] of languageLinks) {
        const own = language === `en` ? `` : `/${language}`
        expect(link).toContain(`href="${own}/compare/no-such-xyz"`)
      }
    })
  }

  const translated = ([
    [`ar`, `supastarter`, `Supastarter`, `rtl`],
    [`de`, `makerkit`, `Makerkit`, `ltr`],
  ] as const).filter(([language]) => isSiteLanguage(language))
  it("answers another language's address in that language, its title naming the product", {
    ignore: translated.length === 0,
  }, async () => {
    for (const [language, slug, product, dir] of translated) {
      const { status, html } = await get(`/${language}/compare/${slug}`)
      const title = textOf(html.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? ``)
      const page = COMPARE_PAGES.find((candidate) => candidate.slug === slug)!

      expect(status, language).toBe(200)
      expect(html, language).toMatch(new RegExp(`<html lang="${language}" dir="${dir}"`))
      expect(title, language).toContain(product)
      expect(title, language).toBe(comparePageHead(siteTranslator(language), page).title)
      expect(title, language).not.toBe(comparePageHead(siteTranslator(`en`), page).title)
    }
  })

  it("leaves out a row's note that explains only another product", async () => {
    expect(await noteOf(`/compare/shipfast`, `Free to use`)).toBe(``)
    expect(await noteOf(`/compare/shipfast`, `Monitoring and backups`)).toBe(``)
    expect(await noteOf(`/compare/open-saas`, `Groups with roles`)).toBe(``)
  })

  it("shows a row's note that explains the page's product, Seed or the capability itself", async () => {
    expect(await noteOf(`/compare/makerkit`, `Free to use`)).toBe(`Makerkit: the Lite kit only`)
    expect(await noteOf(`/compare/nextjs-saas-starter`, `Groups with roles`)).toBe(
      `Next.js SaaS Starter: Owner and Member only`,
    )
    expect(await noteOf(`/compare/shipfast`, `Social sign-in`)).toBe(`Seed: Google, GitHub`)
    expect(await noteOf(`/compare/shipfast`, `Offline app`)).toBe(`Queues writes made offline`)
  })

  it("describes the page with its check date and a trail of Home, Compare and the page", async () => {
    const graph = jsonLdGraph((await get(`/compare/shipfast`)).html)
    const webPage = graph.find((entity) => entity[`@type`] === `WebPage`)
    const trail = graph.find((entity) => entity[`@type`] === `BreadcrumbList`) as {
      itemListElement: { position: number; name: string; item?: string }[]
    }

    expect(webPage?.dateModified).toBe(CHECKED_ON)
    expect(trail.itemListElement.map(({ name }) => name)).toEqual([
      `Seed`,
      `Compare`,
      `Seed vs ShipFast`,
    ])
    expect(trail.itemListElement[1].item).toBe(`${site}/compare`)
  })

  const comparePages = ([[`/compare`, `en`], [`/de/compare`, `de`]] as const)
    .filter(([, language]) => isSiteLanguage(language))

  it("links each alternative's card on /compare to its page, and Build it yourself to none", async () => {
    for (const [path, language] of comparePages) {
      const { html } = await get(path)
      const cards = [...html.matchAll(/<article id="([^"]+)"[\s\S]*?<\/article>/g)]
      const links = Object.fromEntries(
        cards.map(([card, id]) => [id, card.match(/href="([^"]*\/compare\/[^"]+)"/)?.[1]]),
      )

      expect(links, path).toEqual({
        ...Object.fromEntries(
          COMPARE_PAGES.map(({ slug }) => [slug, localePath(language, `/compare/${slug}`)]),
        ),
        "build-it-yourself": undefined,
      })
    }
  })

  it("links /compare to each alternatives post at its address in the page's language", async () => {
    for (const [path, language] of comparePages) {
      const { html } = await get(path)
      const links = [
        ...html.matchAll(/<a href="([^"]+)"[^>]*data-e2e="compare-alternatives-post"/g),
      ]
        .map((match) => match[1])

      expect(links, path).toEqual(
        ALTERNATIVES_POSTS.map(({ slugs }) => localePath(language, `/blog/${slugs[language]}`)),
      )
    }
  })

  it("links /compare to each guide post at its address in the page's language", async () => {
    for (const language of SITE_LANGUAGES) {
      const path = localePath(language, `/compare`)
      const { html } = await get(path)
      const links = [...html.matchAll(/<a href="([^"]+)"[^>]*data-e2e="compare-guide-post"/g)]
        .map((match) => match[1])

      expect(links, path).toEqual(
        GUIDE_POSTS.map(({ slugs }) => localePath(language, `/blog/${slugs[language]}`)),
      )
    }
  })

  it("lists every page in the sitemap in every language", async () => {
    const xml = await (await handler(new Request(`${site}/sitemap.xml`), info)).text()
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1])

    for (const { slug } of COMPARE_PAGES) {
      for (const language of SITE_LANGUAGES) {
        expect(locs).toContain(`${site}${localePath(language, `/compare/${slug}`)}`)
      }
    }
  })

  it("dates a page in the sitemap by the day it was read", async () => {
    const xml = await (await handler(new Request(`${site}/sitemap.xml`), info)).text()
    const lastmod = (path: string) =>
      xml.match(new RegExp(`<loc>${site}${path}</loc>\\s*<lastmod>([^<]+)</lastmod>`))?.[1]

    expect(lastmod(`/compare/create-t3-app`)).toContain(`2026-12-16`)
    expect(lastmod(`/compare/shipfast`)).toContain(CHECKED_ON)
  })
})
