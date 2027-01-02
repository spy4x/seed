import { describe, expect, it } from "vitest"
import { HONEYPOT_FIELD_NAME } from "@spy4x/platform/universal/honeypot"
import { App, asset, registerIslands, type ServeInfo } from "@spy4x/preact-server"
import { h } from "preact"
import { renderToString } from "preact-render-to-string"
import { formatMoney } from "@spy4x/platform/universal/money"
import { PLANS } from "@domain/billing"
import { demoPlans, demoSavings } from "./components/pricing-demo-plans.tsx"
import AppWrapper from "./routes/_app.tsx"
import Layout from "./routes/_layout.tsx"
import Admin, { ADMIN_HEAD } from "./routes/[[lang]]/admin.tsx"
import { PUBLIC_DEMO_ADMIN } from "@server/auth/demo-accounts.ts"
import Compare from "./routes/[[lang]]/compare.tsx"
import { handler as comparePageHandler } from "./routes/[[lang]]/compare/[slug].tsx"
import Checklist from "./routes/[[lang]]/saas-launch-checklist.tsx"
import Features from "./routes/[[lang]]/features.tsx"
import { handler as featurePage } from "./routes/[[lang]]/features/[slug].tsx"
import Home, { HOME_HEAD, HOME_VIDEO, QUICK_START } from "./routes/index.tsx"
import Pricing, { handler as pricing, PRICING_HEAD } from "./routes/[[lang]]/pricing.tsx"
import Privacy, { PRIVACY_HEAD } from "./routes/[[lang]]/privacy.tsx"
import Terms, { TERMS_HEAD } from "./routes/[[lang]]/terms.tsx"
import { handler as mvp } from "./routes/mvp.ts"
import ApiDocs, { handler as apiDocs } from "./routes/[[lang]]/docs/api.tsx"
import { API_DOCS_HEAD } from "./api-docs.ts"
import DocsIndex from "./routes/[[lang]]/docs/index.tsx"
import { handler as doc } from "./routes/[[lang]]/docs/[slug].tsx"
import { SVG_POLICY } from "./seed-post-files.ts"
import { handler as changelog } from "./routes/[[lang]]/changelog.tsx"
import { handler as changelogFeed } from "./routes/changelog.xml.ts"
import { handler as robots } from "./routes/robots.txt.ts"
import { handler as subscribe } from "./routes/[[lang]]/subscribe/index.ts"
import { handler as theme } from "./routes/theme.js.ts"
import { handler as sitemap } from "./routes/sitemap.xml.ts"
import { handler as videoSitemap } from "./routes/video-sitemap.xml.ts"
import { handler as llms } from "./routes/llms.txt.ts"
import { handler as llmsFull } from "./routes/llms-full.txt.ts"
import { handler as unsubscribe } from "./routes/[[lang]]/unsubscribe.ts"
import { handler as searchPage } from "./routes/[[lang]]/search.tsx"
import { languageMiddleware, pageMiddleware } from "./middleware.ts"
// Seed's own site: see docs/start-a-product.md
import { BOOK_CALL_URL, HIRE_PAGE_URL, HIRE_PRICES, hirePrice } from "./hire.ts"
import ForFounders, { FOR_FOUNDERS_HEAD } from "./routes/[[lang]]/for-founders.tsx"
import GetApp, { handler as getApp } from "./routes/[[lang]]/app.tsx"
import BuiltWith from "./routes/[[lang]]/built-with.tsx"
import { OG_IMAGES, ogImageAlt, type OgImageKey, REPOSITORY_URL } from "./site.tsx"
import { OG_CARDS } from "./screenshots/og-cards.ts"
import { NotYetList } from "./components/features-section.tsx"
import { SiteLanguage } from "./use-site.tsx"
import { SITE_PAGES, type SitePage } from "./pages.ts"
import { CHECKLIST_PATH } from "./launch-checklist.ts"
import {
  DOC_SLUGS,
  DOCS_INDEX,
  DOCS_PATH,
  isPublishedDoc,
  PUBLISHED_DOCS,
  PUBLISHED_GUIDES,
  PUBLISHED_IMAGES,
  readDoc,
} from "./docs-site.ts"
import { AUTHOR_URL, SITE_NAME } from "./brand.ts"
import { COMPARE_PAGES, comparePath } from "./compare-data.tsx"
import { ADMIN_VIDEO } from "./admin-video.ts"
import {
  isSiteLanguage,
  localePath,
  pathLanguage,
  SITE_LANGUAGES,
  siteTranslator,
} from "./languages.ts"
import { DEFAULT_LANGUAGE } from "@domain/identity"

import { type MpaConfig, readMpaConfig } from "./config.ts"
import siteDe from "@i18n/site/de.ts"
import type { State } from "./utils.ts"
import SiteSearchIsland from "./islands/site-search.tsx"

const prefixes = SITE_LANGUAGES.map((language) =>
  language === DEFAULT_LANGUAGE ? `` : `/${language}`
)
const languageNames = new Intl.ListFormat("en").format(SITE_LANGUAGES.map((tag) =>
  ({
    en: "English",
    ru: "Russian",
    es: "Spanish",
    de: "German",
    "pt-BR": "Brazilian Portuguese",
    ar: "Arabic",
    fr: "French",
    ja: "Japanese",
    "zh-CN": "Simplified Chinese",
  })[tag]
))

// Registered as the build does, so a page carries the search palette's props, its links included.
registerIslands({ "./islands/site-search.tsx": { default: SiteSearchIsland } })

/** Every address of `pages` the sitemap lists, in its order: each language of a translated page. */
const everyLanguage = (pages: readonly SitePage[]) =>
  pages.flatMap(({ path, oneLanguage }) =>
    oneLanguage ? [path] : SITE_LANGUAGES.map((language) => localePath(language, path))
  )

/** The website on its own domain, so a link to the website and a link to the SPA differ. */
const config = {
  apiUrl: "http://api:8000",
  webAppOrigin: "https://www.example.com",
  apiOrigin: "https://app.example.com",
}
const site = config.webAppOrigin
const spa = config.apiOrigin
const info = {
  remoteAddr: { transport: "tcp", hostname: "192.0.2.7", port: 4000 },
  completed: Promise.resolve(),
} as ServeInfo

/** The demo plans' entries and saving sentences, in English, from the catalog /features renders. */
const DEMO_PLANS = demoPlans(siteTranslator(`en`))
const DEMO_SAVINGS = demoSavings(siteTranslator(`en`))

const ticketApi = () => Promise.resolve(Response.json({ ticket: "page-ticket" }))

/** A page component, typed for `App.route`: `define.page` types its props for one handler. */
const view = (component: unknown) => component as Parameters<App<State>["appWrapper"]>[0]

/** The website's pages behind its middleware and its `_app` document, as in production. */
function siteWith(newsletter: () => boolean, siteConfig: MpaConfig = config) {
  return new App<State>()
    .use(pageMiddleware(siteConfig, ticketApi, newsletter))
    .appWrapper(view(AppWrapper))
    .layout("*", view(Layout))
    .route("/", { component: view(Home) })
    .route("{/:lang}?/features", { component: view(Features) })
    .get("{/:lang}?/features/:slug", featurePage.GET!)
    .route("{/:lang}?/admin", { component: view(Admin) })
    .route("{/:lang}?/compare", { component: view(Compare) })
    .get("{/:lang}?/compare/:slug", comparePageHandler.GET!)
    .route("{/:lang}?/saas-launch-checklist", { component: view(Checklist) })
    .route("{/:lang}?/pricing", { component: view(Pricing), handler: pricing })
    .route("{/:lang}?/for-founders", { component: view(ForFounders) })
    .route("{/:lang}?/app", { component: view(GetApp), handler: getApp })
    .route("{/:lang}?/built-with", { component: view(BuiltWith) })
    .get("/mvp", mvp.GET!)
    .route("{/:lang}?/privacy", { component: view(Privacy) })
    .route("{/:lang}?/docs/api", { component: view(ApiDocs), handler: apiDocs })
    .route("{/:lang}?/docs", { component: view(DocsIndex) })
    .get("/docs/:slug", doc.GET!)
    .get("/:lang/docs/:slug", doc.GET!)
    .get("{/:lang}?/changelog", changelog.GET!)
    .get("/changelog.xml", changelogFeed.GET!)
    .route("{/:lang}?/terms", { component: view(Terms) })
    .get("{/:lang}?/subscribe", subscribe.GET!)
    .get("{/:lang}?/search", searchPage.GET!)
    .get("/robots.txt", robots.GET!)
    .get("/theme.js", theme.GET!)
    .get("/sitemap.xml", sitemap.GET!)
    .get("/video-sitemap.xml", videoSitemap.GET!)
    .get("/llms.txt", llms.GET!)
    .get("/llms-full.txt", llmsFull.GET!)
    .get("/unsubscribe", unsubscribe.GET!)
    // Last, so every page above matches first and an unknown first segment reaches the guard.
    .route("/:lang", { component: view(Home) }, { middlewares: [languageMiddleware] })
    .handler()
}
const handler = siteWith(() => true)
/** The same website while the API takes no subscriptions. */
const withoutNewsletter = siteWith(() => false)
/** The same website of a product that turns the notes example off (`NOTES=false`). */
const withoutNotes = siteWith(() => true, { ...config, notes: false })
/** The same website counting visits in a Umami. */
const UMAMI = {
  origin: "https://stats.example.com",
  websiteId: "0199f1a2-0000-7000-8000-000000000001",
}
const withAnalytics = siteWith(() => true, { ...config, analytics: UMAMI })

async function page(path: string, app = handler): Promise<{ status: number; html: string }> {
  const response = await app(
    new Request(`${site}${path}`, { headers: { accept: "text/html" } }),
    info,
  )
  return { status: response.status, html: await response.text() }
}

/**
 * The width in CSS pixels a `sizes` attribute gives an image at `viewport`, for the forms the
 * website writes: `(min-width: Npx)` conditions, and `Npx`, `100vw` or `calc(100vw - Npx)`.
 */
function slotWidth(sizes: string, viewport: number): number {
  for (const entry of sizes.split(/,(?![^(]*\))/).map((part) => part.trim())) {
    const media = entry.match(/^\(min-width: (\d+)px\)\s+(.+)$/)
    if (media && viewport < Number(media[1])) continue
    const length = media ? media[2] : entry
    if (/^\d+px$/.test(length)) return parseInt(length)
    if (length === `100vw`) return viewport
    const calc = length.match(/^calc\(100vw - (\d+)px\)$/)
    if (calc) return viewport - Number(calc[1])
    throw new Error(`unknown length in sizes: ${length}`)
  }
  throw new Error(`no entry of "${sizes}" fits ${viewport}px`)
}

/** The file of `srcset` a browser fetches for `pixels` device pixels: the narrowest that covers them. */
function chosenFile(srcset: string, pixels: number): string {
  const files = srcset.split(`,`).map((entry) => {
    const [url, width] = entry.trim().split(/\s+/)
    return { url, width: parseInt(width) }
  }).sort((a, b) => a.width - b.width)
  return (files.find((file) => file.width >= pixels) ?? files.at(-1)!).url
}

/**
 * The first published guide that links to another one in its own folder, the guide it links to
 * and the link as written, or `undefined` when none does: the guide tests read them from the list,
 * never a guide by name.
 */
const LINKING = (() => {
  const folder = (file: string) => file.slice(0, file.lastIndexOf(`/`) + 1)
  for (const from of PUBLISHED_GUIDES) {
    for (const to of PUBLISHED_GUIDES) {
      const link = to.file.slice(folder(to.file).length)
      if (to !== from && folder(to.file) === folder(from.file) && from.text.includes(`](${link}`)) {
        return { from, to, link }
      }
    }
  }
  return undefined
})()

/** The `<a>` whose text is `text`, or `undefined`: its whole opening tag, to read `href` from. */
function linkNamed(html: string, text: string): string | undefined {
  return [...html.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)]
    .find((match) => linkText(match[1]) === text)?.[0]
}

/** A link's text as a reader hears it: its tags dropped and its whitespace collapsed. */
function linkText(inner: string): string {
  return inner.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()
}

function hrefOf(tag: string | undefined): string | undefined {
  return tag?.match(/href="([^"]*)"/)?.[1]
}

function headingOne(html: string): string | undefined {
  return html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/)?.[1].replace(/<[^>]+>/g, "").trim()
}

/** The `content` of the `<meta>` whose `property` or `name` is `key`. */
function metaContent(html: string, key: string): string | undefined {
  // The text a reader sees, so a quote in a description counts as one character, not as `&quot;`.
  return html.match(new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`))?.[1]
    .replaceAll("&quot;", `"`).replaceAll("&#39;", "'").replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">").replaceAll("&amp;", "&")
}

/** The entities of the page's JSON-LD `@graph`, or none when the page has no structured data. */
function jsonLdGraph(html: string): Record<string, unknown>[] {
  const scripts = [
    ...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g),
  ]
  return scripts.flatMap((match) => JSON.parse(match[1])["@graph"])
}

/** Whether a JSON-LD entity has the type `type`, alone or among several. */
function isType(entity: Record<string, unknown>, type: string): boolean {
  return [entity["@type"]].flat().includes(type)
}

/**
 * Every `@id` a graph defines (an object with more than its id) and every one it only points at
 * (an object that holds nothing but `@id`), at any depth.
 */
function graphIds(graph: unknown): { defined: Set<string>; referenced: Set<string> } {
  const defined = new Set<string>()
  const referenced = new Set<string>()
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) return value.forEach(walk)
    if (!value || typeof value !== "object") return
    const record = value as Record<string, unknown>
    if (typeof record["@id"] === "string") {
      ;(Object.keys(record).length === 1 ? referenced : defined).add(record["@id"])
    }
    Object.values(record).forEach(walk)
  }
  walk(graph)
  return { defined, referenced }
}

/** The markup between the first opening `<tag` and its matching close, for a tag never nested. */
function element(html: string, tag: string): string | undefined {
  return html.match(new RegExp(`<${tag}\\b[\\s\\S]*?</${tag}>`))?.[0]
}

/** One product's band on `/built-with`: the section its `h2` (`#<id>`) names. */
function builtWithEntry(html: string, id: string): string {
  const entry = html.match(new RegExp(`<section [^>]*aria-labelledby="${id}"[\\s\\S]*?</section>`))
  expect(entry, id).not.toBeNull()
  return entry![0]
}

/** The status lists of `/features` (`#status`): from their section to the questions after it. */
function statusOf(html: string): string {
  const start = html.indexOf(`<section id="status"`)
  expect(start).toBeGreaterThan(-1)
  return html.slice(start, html.indexOf(`<section id="faq"`, start))
}

/** Text of a piece of markup, its tags dropped. */
function textOf(html: string): string {
  return html.replace(/<[^>]+>/g, "").trim()
}

/**
 * The comparison table of `html`: the product of each column, then each row's capability, its
 * note and the value it shows each product, as a reader sees them.
 */
function comparisonTable(html: string) {
  const table = element(html, "table") ?? ""
  const headers = [...(element(table, "thead") ?? "").matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)]
    .slice(1)
    // Drops the "Ours" note; a dense table wraps each name in a span of its own.
    .map((match) => textOf(match[1].replace(/<span\b[^>]*\btext-xs\b[\s\S]*?<\/span>/g, "")))
  const rows = [...(element(table, "tbody") ?? "").matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(
    ([, row]) => {
      const head = row.match(/<th\b[^>]*>([\s\S]*?)<\/th>/)?.[1] ?? ""
      return {
        capability: textOf(head.replace(/<span\b[\s\S]*?<\/span>/g, "")),
        note: textOf(head.match(/<span\b[^>]*>([\s\S]*?)<\/span>/)?.[1] ?? ""),
        values: [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map((cell) => textOf(cell[1])),
      }
    },
  )
  return { headers, rows }
}

describe("the public website", () => {
  it("answers the home page in a served language, and 404 or 301 for any other first segment", async () => {
    for (const language of SITE_LANGUAGES) {
      const { status, html } = await page(localePath(language, "/"))
      expect(status).toBe(200)
      expect(html).toContain(`<html lang="${language}"`)
    }

    expect((await page("/xx")).status).toBe(404)
    const english = await handler(new Request(`${site}/en`), info)
    expect(english.status).toBe(301)
    expect(english.headers.get("location")).toBe("/")
  })

  it.skipIf(!isSiteLanguage("fr"))(
    "names the demo button in the French FAQ as the French header shows it",
    async () => {
      const { html } = await page("/fr")

      const button = html.match(/<a[^>]*data-e2e="site-try-demo"[^>]*>([\s\S]*?)<\/a>/)?.[1] ?? ""
      const labels = [...button.matchAll(/<span\b[^>]*>([^<]*)<\/span>/g)].map((match) => match[1])
      const quoted = html.match(/«\s([^»<]+?)\s» ouvre/)?.[1]

      expect(labels).toEqual([quoted, quoted])
    },
  )

  it("answers the home page with its heading, the demo and GitHub links and its head tags", async () => {
    const { status, html } = await page("/")

    expect(status).toBe(200)
    expect(headingOne(html)).toBe("Everything your app needs before its first feature")
    expect(hrefOf(linkNamed(html, "Try the live demo"))).toBe(`${spa}/try`)
    expect(hrefOf(linkNamed(html, "View on GitHub"))).toBe(REPOSITORY_URL)
    expect(html).toContain(`<title>Seed: the free SaaS starter built on web standards</title>`)
    expect(html).toContain(`<link rel="canonical" href="${site}/"`)
    expect(metaContent(html, "og:url")).toBe(`${site}/`)
    expect(metaContent(html, "description")).toBe(HOME_HEAD.description)
    expect(html.match(/<title>/g)).toHaveLength(1)
  })

  it("plays the README's demo in the hero and keeps the quick-start commands in their section", async () => {
    const { html } = await page("/")

    const hero = html.slice(html.indexOf(`id="hero-title"`), html.indexOf(`id="status"`))
    const quickStart = html.slice(html.indexOf(`id="quick-start"`))
    const play = hero.match(/<a [^>]*data-e2e="hero-demo"[^>]*>/)?.[0]
    expect(play).toContain(`href="/video/demo.webm"`)
    expect(hero).toContain(
      `aria-label="Play video: Seed in one minute, from git clone to the admin panel"`,
    )
    expect(hero).not.toContain(`<video`)
    for (const line of QUICK_START) {
      expect(textOf(hero), line).not.toContain(`$ ${line}`)
      expect(textOf(quickStart), line).toContain(`$ ${line}`)
    }
  })

  it("wraps a long quick-start command under its own start, past the $, and only between words, so --private stays whole (#1367)", async () => {
    const { html } = await page("/")
    // Each command's markup: its words end in `</span>`, a space apart; the line's own close
    // follows the last word's.
    const lines = html.split(`class="block whitespace-pre-wrap ps-4 -indent-4">`).slice(1)
      .map((part) => part.slice(0, part.indexOf(`</span></span>`) + `</span>`.length))

    expect(lines.map(textOf)).toEqual(QUICK_START.map((line) => `$ ${line}`))
    for (const line of lines) {
      for (const word of textOf(line).split(` `)) {
        expect(line).toContain(`<span class="whitespace-nowrap">${word}</span>`)
      }
    }
  })

  it("draws the realtime, offline and shortcuts loops on /features, each with its dark poster and its caption", async () => {
    const { html } = await page("/features")

    for (
      const [loop, caption] of [
        [`realtime`, `Two windows, one account. Save in one, and the other updates by itself.`],
        [`offline`, `Offline edits wait in an outbox.`],
        [`shortcuts`, `Press Ctrl+K (⌘K on a Mac).`],
      ]
    ) {
      const start = html.indexOf(`data-e2e="loop-${loop}"`)
      expect(start, loop).toBeGreaterThan(-1)
      const box = html.slice(start, html.indexOf(`</figure>`, start))
      expect(box, loop).toMatch(
        new RegExp(`/video/${loop}-loop-dark-1440\\.webp(\\?[^ ]*)? 1440w`),
      )
      // The caption as a reader sees it: a shortcut's <kbd> is markup, not words.
      expect(box.replace(/<\/?kbd\b[^>]*>/g, ``), loop).toMatch(
        new RegExp(`<figcaption[^>]*>${caption.replace(/[.+()]/g, `\\$&`)}`),
      )
    }
  })

  it("titles the Teams picture's frame with the address of the group activity page it shows", async () => {
    const { html } = await page("/features")
    const teams = html.slice(html.indexOf(`id="teams"`))

    expect(teams.slice(0, teams.indexOf(`/shots/activity-`))).toContain(
      `app.seedsaas.com/groups/…/activity`,
    )
  })

  it("keeps every quick-start line a bare command, since interactive zsh passes a comment's words on", () => {
    for (const line of QUICK_START) expect(line, line).not.toContain("#")
  })

  it("draws the hero's demo and every feature loop from one dark poster and clip in both themes", async () => {
    for (
      const path of [
        `/`,
        `/features`,
        `/features/realtime`,
        `/features/offline`,
        `/features/shortcuts`,
      ]
    ) {
      const { html } = await page(path)
      const hero = path === `/`
        ? html.slice(html.indexOf(`id="hero"`), html.indexOf(`id="features"`))
        : ``
      const loops = [...html.matchAll(/data-e2e="loop-[a-z]+"[\s\S]*?<img [^>]*>/g)].map(([m]) => m)
      // The home page shows the hero's demo and no loop; every other page here has one.
      if (!hero) expect(loops.length, path).toBeGreaterThan(0)
      for (const media of [hero, ...loops]) {
        expect(media, path).not.toMatch(/-light-\d+\.webp|-loop-light\./)
        // A dark `<source media>` would swap the poster by theme.
        expect(media, path).not.toContain(`<source`)
      }
      if (hero) expect(hero, path).toContain(`/shots/notes-dark-1280.webp`)
      for (const loop of loops) expect(loop, path).toMatch(/\/video\/[a-z]+-loop-dark-720\.webp/)
    }
  })

  it("preloads only the hero demo's dark poster, and only where it is on the first screen", async () => {
    const { html } = await page("/")
    const preloads = html.match(/<link [^>]*rel="preload"[^>]*as="image"[^>]*>/g) ?? []

    expect(preloads).toHaveLength(1)
    expect(preloads[0]).toContain(`/shots/notes-dark-1280.webp`)
    expect(preloads[0]).toContain(`media="(min-width: 1024px)"`)
  })

  it("preloads the very files the hero poster asks for, so a desktop fetches it once", async () => {
    const { html } = await page("/")
    const preload = html.match(/<link [^>]*rel="preload"[^>]*as="image"[^>]*>/)?.[0] ?? ``
    const hero = html.slice(html.indexOf(`id="hero"`), html.indexOf(`id="features"`))
    const poster = hero.match(/<img\b[^>]*\bsrcset="[^"]*"[^>]*>/)?.[0] ?? ``
    const urls = (srcset: string | undefined) =>
      (srcset ?? ``).split(`,`).map((entry) => entry.trim().split(/\s+/)[0]).filter(Boolean)
    const preloaded = urls(preload.match(/\bimagesrcset="([^"]*)"/)?.[1])
    const fetched = urls(poster.match(/\bsrcset="([^"]*)"/)?.[1])

    expect(fetched[0]).toMatch(/^\/shots\/notes-dark-1280\.webp\b/)
    // The same URLs, query and all: `?a` and `?b` of one file are two fetches to a browser.
    expect(preloaded).toEqual(fetched)
    // At 1024 px and up the poster is drawn at the width the preload names.
    expect(preload).toContain(`imagesizes="960px"`)
    expect(poster).toContain(`sizes="(min-width: 1024px) 960px,`)
  })

  it("fetches no 1280 px picture on the home page on a phone", async () => {
    const { html } = await page("/")
    const pictures = [...html.matchAll(/<(?:img|source)\b[^>]*\bsrcset="[^"]*"[^>]*>/g)]
      .map(([tag]) => ({
        srcset: tag.match(/\bsrcset="([^"]*)"/)![1],
        sizes: tag.match(/\bsizes="([^"]*)"/)?.[1] ?? `100vw`,
      }))
    // The hero's poster: the feature cards have no pictures since #1367.
    expect(pictures.length).toBeGreaterThan(0)
    // A 390 px phone at device scale 2, and a 412 px one at 1.75 (Lighthouse) and 2.
    for (const [viewport, scale] of [[390, 2], [412, 1.75], [412, 2]]) {
      for (const { srcset, sizes } of pictures) {
        const file = chosenFile(srcset, slotWidth(sizes, viewport) * scale)
        expect(file, `${viewport} px at ${scale}: ${sizes}`).not.toMatch(/-1280\.webp(\?|$)/)
      }
    }
  })

  it("says under the hero's demo how long it is and what it shows", async () => {
    const { html } = await page("/")

    const caption = html.match(/<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/)?.[1]
    expect(caption).toBe(
      `1-minute demo with captions and music: clone, run, write a note, open the admin panel.`,
    )
  })

  it("links each home feature card to its feature page, or to /features where it has none, in the page's language (#675)", async () => {
    for (const prefix of prefixes) {
      const { html } = await page(prefix || "/")
      for (
        const [id, path] of [
          ["feature-sign-in", "/features/sign-in"],
          ["feature-billing", "/features/billing"],
          ["feature-realtime", "/features/realtime"],
          ["feature-teams", "/features/groups"],
          ["feature-website", "/features#website"],
        ]
      ) {
        const start = html.indexOf(`aria-labelledby="${id}"`)
        const card = html.slice(start, html.indexOf(`role="article"`, start + 1))
        expect(hrefOf(card.match(/<a\b[^>]*>/)?.[0]), `${prefix} ${id}`).toBe(`${prefix}${path}`)
      }
      // The hero's runtime line keeps its anchor: runtimes have no page of their own.
      expect(html).toContain(`href="${prefix}/features#runtime"`)
    }
  })

  it("names a page after its own title, then the site, when the title does not name Seed", async () => {
    const { html } = await page("/admin")

    expect(html).toContain(`<title>${ADMIN_HEAD.title} · Seed</title>`)
  })

  it("shows the demo's admin account on /admin only while the demo is on", async () => {
    const origin = `https://admin.example.com`
    const demo = siteWith(() => true, { ...config, demoAdminOrigin: origin })
    const on = (await page("/admin", demo)).html
    const off = (await page("/admin")).html

    expect(on).toContain(`data-e2e="admin-demo-account"`)
    expect(on).toContain(PUBLIC_DEMO_ADMIN.email)
    expect(on).toContain(PUBLIC_DEMO_ADMIN.password)
    expect(on.match(/<a [^>]*data-e2e="admin-demo-open"[^>]*>/)?.[0]).toContain(`href="${origin}"`)
    expect(off).not.toContain(`admin-demo-account`)
    expect(off).not.toContain(PUBLIC_DEMO_ADMIN.password)
  })

  it("draws the /admin band's button differently from the header's primary demo button", async () => {
    const demo = siteWith(() => true, { ...config, demoAdminOrigin: `https://admin.example.com` })
    const { html } = await page("/admin", demo)
    const classOf = (e2e: string) =>
      html.match(new RegExp(`<a[^>]*class="([^"]*)"[^>]*data-e2e="${e2e}"`))?.[1] ??
        html.match(new RegExp(`<a[^>]*data-e2e="${e2e}"[^>]*class="([^"]*)"`))?.[1]

    const header = classOf("site-try-demo")
    const band = classOf("admin-demo-open")
    expect(header).toContain("bg-primary")
    expect(band).toBeDefined()
    expect(band).not.toContain("bg-primary")
  })

  it("lists the read-only support view as built on /features and /admin in every language", async () => {
    for (const language of SITE_LANGUAGES) {
      const t = siteTranslator(language)
      const features = (await page(localePath(language, "/features"))).html
      // Only the admin panel's section: billing keeps a box of its own.
      const section = features.match(/<section id="admin"[\s\S]*?<\/section>/)?.[0] ?? ``
      const admin = (await page(localePath(language, "/admin"))).html

      expect(section, language).toContain(t.t(`FeatureAdmin.fact5`))
      expect(section, language).not.toContain(t.t(`HomeStatus.notBuilt`))
      expect(admin, language).toContain(t.t(`AdminTour.guaranteeView`))
      expect(admin, language).not.toContain(t.t(`HomeStatus.notBuilt`))
    }
  })

  it("draws one primary demo button: the hero's on every home, the header's elsewhere", async () => {
    const classOf = (html: string, e2e: string) =>
      html.match(new RegExp(`<a[^>]*class="([^"]*)"[^>]*data-e2e="${e2e}"`))?.[1] ??
        html.match(new RegExp(`<a[^>]*data-e2e="${e2e}"[^>]*class="([^"]*)"`))?.[1]

    for (const prefix of prefixes) {
      const { html } = await page(prefix || "/")
      expect(classOf(html, "site-try-demo")).toBeDefined()
      expect(classOf(html, "site-try-demo")).not.toContain("bg-primary")
      expect(classOf(html, "home-try-demo")).toContain("bg-primary")
    }
    const { html } = await page("/pricing")
    expect(classOf(html, "site-try-demo")).toContain("bg-primary")
    expect(classOf(html, "home-try-demo")).toBeUndefined()
  })

  it("sets the home hero heading in weight 700", async () => {
    const { html } = await page("/")
    const heading = html.match(/<h1[^>]*id="hero-title"[^>]*>/)?.[0] ?? ""
    expect(heading).toContain("font-bold")
    expect(heading).not.toContain("font-semibold")
  })

  it("keeps every title within 60 characters and naming Seed once, and every description within 155", async () => {
    for (const { path } of SITE_PAGES) {
      const { html } = await page(path)
      const title = html.match(/<title>([^<]*)<\/title>/)![1].replaceAll("&#39;", "'")
      const description = metaContent(html, "description")!

      expect(title.length, `${path}: ${title}`).toBeLessThanOrEqual(60)
      expect(title.match(/Seed/g), `${path}: ${title}`).toHaveLength(1)
      expect(description.length, `${path}: ${description}`).toBeLessThanOrEqual(155)
    }
  })

  it("escapes an apostrophe the same way in <title>, og:title and twitter:title", async () => {
    const raw = (html: string, pattern: RegExp) => html.match(pattern)![1]
    let withApostrophe = 0
    for (const path of everyLanguage(SITE_PAGES)) {
      const { html } = await page(path)
      const title = raw(html, /<title>([^<]*)<\/title>/)
      if (/'|&#39;/.test(title)) withApostrophe++

      expect(raw(html, /<meta property="og:title" content="([^"]*)"/), path).toBe(title)
      expect(raw(html, /<meta name="twitter:title" content="([^"]*)"/), path).toBe(title)
    }
    expect(withApostrophe).toBeGreaterThan(0)
  })

  it("keeps the checklist's title within 60 characters in every language", async () => {
    const titles = await Promise.all(SITE_LANGUAGES.map(async (language) => {
      const path = localePath(language, `/saas-launch-checklist`)
      const { status, html } = await page(path)
      expect(status, path).toBe(200)
      return html.match(/<title>([^<]*)<\/title>/)![1].replaceAll("&#39;", "'")
    }))

    expect(titles).toHaveLength(SITE_LANGUAGES.length)
    expect(titles.filter((title) => title.length > 60)).toEqual([])
  })

  it("addresses the German checklist's reader as du, like the rest of the German site", () => {
    // Capitalised forms only: lower-case "sie" and "ihre" mean "they" and "their".
    const formal = /\b(Sie|Ihr|Ihre|Ihren|Ihrem|Ihrer|Ihres|Ihnen)\b/
    const messages = Object.entries(siteDe)
      .filter(([key]) => key.startsWith(`LaunchChecklist`))
      .flatMap(([key, value]) =>
        (typeof value === `string` ? [value] : Object.values(value)).map((text) => ({ key, text }))
      )

    expect(messages.length).toBeGreaterThan(100)
    expect(messages.filter(({ text }) => formal.test(text))).toEqual([])
  })

  it("prints the checklist's address in the page's language", async () => {
    const printLine = async (path: string) =>
      (await page(path)).html.match(/data-e2e="checklist-print-line"[^>]*>([^<]*)/)![1]

    for (const prefix of prefixes) {
      const path = `${prefix}/saas-launch-checklist`
      expect(await printLine(path)).toContain(`www.example.com${path}`)
    }
  })

  it("gives every page the Seed mark as its tab icon and the canvas of the page's palette as its theme colour", async () => {
    for (const path of ["/", "/pricing", "/subscribe"]) {
      const { html } = await page(path)

      expect(html, path).toContain(`<link rel="icon" type="image/svg+xml" href="/favicon.svg"`)
      // Dark only with JavaScript on, since only /theme.js darkens the page.
      expect(html, path).toContain(
        `<meta name="theme-color" content="#f3f4f6" media="not all and (prefers-color-scheme: dark) and (scripting: enabled)"`,
      )
      expect(html, path).toContain(
        `<meta name="theme-color" content="#080b10" media="(prefers-color-scheme: dark) and (scripting: enabled)"`,
      )
    }
  })

  it("shows a picture's dark theme only with JavaScript on, as the page itself turns dark only then", async () => {
    // The home page has no screenshot since #1367: its hero's poster is dark in both themes.
    for (const path of ["/features", "/for-founders"]) {
      const { html } = await page(path)
      const sources = [...html.matchAll(/<source\b[^>]*>/g)].map((match) => match[0])

      expect(sources.length, path).toBeGreaterThan(0)
      for (const tag of sources) {
        expect(tag, path).toContain(`media="(prefers-color-scheme: dark) and (scripting: enabled)"`)
      }
    }
  })

  it("opens the deploy guide itself from Read the deploy guide on /pricing", async () => {
    const { html } = await page("/pricing")

    expect(hrefOf(linkNamed(html, "Read the deploy guide"))).toBe(
      `${REPOSITORY_URL}/blob/main/docs/deploy.md`,
    )
  })

  it("starts every page with a link that skips to the main content, then one header, main and footer", async () => {
    for (const path of ["/", "/privacy", "/subscribe"]) {
      const { html } = await page(path)
      const body = html.slice(html.indexOf("<body"))

      expect(body.match(/<a\b[^>]*>/)?.[0], path).toContain(`href="#main"`)
      expect(linkNamed(body, "Skip to content"), path).toContain(`href="#main"`)
      expect(body.match(/<main\b[^>]*>/g), path).toEqual([
        `<main id="main" tabindex="-1" class="outline-none">`,
      ])
      // The site's own header and footer; a page may add a header of its own inside `<main>`.
      expect(body.slice(0, body.indexOf("<main")).match(/<header\b/g), path).toHaveLength(1)
      expect(body.slice(body.indexOf("</main>")).match(/<footer\b/g), path).toHaveLength(1)
    }
  })

  it("leads the header to every section of the site and the demo, and keeps sign-in in the footer", async () => {
    const { html } = await page("/")
    const header = element(html, "header")!
    const footer = element(html, "footer")!

    // The language links are recognised by `hreflang`, not by a two-letter path, so a section
    // such as `/ai` cannot hide behind a language-shaped filter.
    const nav = [...header.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)]
      .filter((match) => !/\bhreflang=/.test(match[0]))
      .map((match) => [linkText(match[1]), hrefOf(match[0])])
    // The logo and the search link are not sections: the order of the rest is exact, first in the
    // bar, then repeated in the narrow-screen menu.
    const sections = nav.filter(([, href]) => !/^\/$|^\/search/.test(href!))
    const links = [
      ["Features", "/features"],
      ["Docs", "/docs"],
      ["Compare", "/compare"],
      ["Pricing", "/pricing"],
      ["For founders", "/for-founders"],
      ["GitHub", REPOSITORY_URL],
    ]
    // The demo link holds a short label for phones and the full one; only one is ever displayed.
    expect(sections).toEqual([...links, ["Try demo Try the live demo", `${spa}/try`], ...links])
    const hrefs = [
      ...new Set(nav.map(([, href]) => href).filter((href): href is string => href !== undefined)),
    ].sort()
    expect(hrefs).toEqual([
      `/`,
      `/features`,
      `/docs`,
      `/compare`,
      `/pricing`,
      `/for-founders`,
      `/search?q=`,
      REPOSITORY_URL,
      `${spa}/try`,
    ].sort())
    expect(linkNamed(header, "Sign in")).toBeUndefined()
    expect(hrefOf(linkNamed(footer, "Sign in"))).toBe(`${spa}/sign-in`)
    expect(hrefOf(linkNamed(footer, "Get the app"))).toBe(`/app`)
    expect(header).not.toContain(`href="${site}/sign-`)
  })

  it("marks the header's Docs as the current page on the docs index, and as its section on every guide", async () => {
    const pages = [["/docs", "Docs", "page"], [`/docs/${DOC_SLUGS[0]}`, "Docs", "true"]]
    if (isSiteLanguage("de")) pages.push([`/de/docs/${DOC_SLUGS[0]}`, "Doku", "true"])
    for (const [path, docs, current] of pages) {
      const header = element((await page(path)).html, "header")!
      expect(linkNamed(header, docs), path).toContain(`aria-current="${current}"`)
    }
    const header = element((await page("/features")).html, "header")!
    expect(linkNamed(header, "Docs")).not.toContain(`aria-current`)
  })

  it("links the home page's quick start to the Get started guide, when the list has one", async () => {
    const { html } = await page("/")
    const link = /<a [^>]*data-e2e="home-get-started"[^>]*>/.exec(html)?.[0]
    const expected = isPublishedDoc("get-started") ? "/docs/get-started" : undefined
    expect(hrefOf(link)).toBe(expected)
  })

  it("links the checklist's closing button to the Get started guide, else to the docs, in the page's language", async () => {
    const path = isPublishedDoc("get-started") ? "/docs/get-started" : "/docs"
    for (const prefix of prefixes) {
      const { html } = await page(`${prefix}${CHECKLIST_PATH}`)
      const link = /<a [^>]*data-e2e="cta-code"[^>]*>/.exec(html)?.[0]
      expect(hrefOf(link), prefix).toBe(`${prefix}${path}`)
    }
  })

  it("links /docs/get-started from a page only while the list publishes it", async () => {
    const linking: string[] = []
    for (const { path } of SITE_PAGES) {
      const { html } = await page(path)
      if (/href="(?:\/[a-zA-Z-]{2,5})?\/docs\/get-started[#"]/.test(html)) linking.push(path)
    }
    expect(linking.length > 0, linking.join()).toBe(isPublishedDoc("get-started"))
  })

  it("keeps the header's For founders inside the site, in the page's language, with no leaving-the-site icon", async () => {
    const inner = (header: string, href: string) =>
      [...header.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)]
        .filter((match) => hrefOf(match[0]) === href).map((match) => match[1])

    // Once in the desktop row and once in the mobile panel.
    const founders = inner(element((await page("/")).html, "header")!, "/for-founders")
    expect(founders).toHaveLength(2)
    for (const link of founders) {
      expect(link.trim()).toBe("For founders")
    }
    for (const prefix of prefixes) {
      const header = element((await page(`${prefix}/features`)).html, "header")!
      expect(inner(header, `${prefix}/for-founders`)).toHaveLength(2)
    }
  })

  it("draws a card for every Open Graph image the site describes (#1366)", () => {
    const drawn = OG_CARDS.map((card) => card.file).filter((file) => file in OG_IMAGES)

    expect(drawn.toSorted()).toEqual(Object.keys(OG_IMAGES).toSorted())
  })

  for (const card of OG_CARDS.filter((card) => card.file in OG_IMAGES)) {
    it(`describes the ${card.file} card with the words drawn on it (#1366)`, () => {
      const key = card.file as OgImageKey
      // A title that ends a sentence keeps its own stop; any other gets one.
      const stop = /[.!?]$/.test(card.title) ? `` : `.`

      expect(OG_IMAGES[key]).toEqual({ headline: card.title, line: card.sub })
      expect(ogImageAlt(key)).toBe(`Seed card: ${card.title}${stop} ${card.sub}.`)
    })
  }

  const ogCards: [string, OgImageKey][] = [
    ["/", "home"],
    ["/admin", "admin"],
    ["/subscribe", "subscribe"],
    ["/pricing", "pricing"],
    ["/for-founders", "founders"],
    ["/privacy", "home"],
    ["/terms", "home"],
  ]
  for (const [path, key] of ogCards) {
    it(`shares ${path} with the ${key} card, its size and its alt text`, async () => {
      const { html } = await page(path)

      expect(metaContent(html, "og:image")).toBe(`${site}${asset(`/og/${key}.png`)}`)
      expect(metaContent(html, "og:image:width")).toBe("1200")
      expect(metaContent(html, "og:image:height")).toBe("630")
      expect(metaContent(html, "og:image:alt")).toBe(ogImageAlt(key))
      expect(metaContent(html, "og:site_name")).toBe("Seed")
    })
  }

  it("preloads each font at an address that carries the build id", async () => {
    const { html } = await page("/")

    for (const name of ["geist-sans", "geist-mono"]) {
      const href = asset(`/fonts/${name}-latin-cyrillic.var.woff2`)
      expect(href).toContain("?__v=")
      expect(html).toContain(`<link rel="preload" href="${href}"`)
    }
  })

  it("preloads the mono font on each language's home page only, the sans font everywhere", async () => {
    const preloads = async (path: string) => {
      const { html } = await page(path)
      return ["geist-sans", "geist-mono"].map((name) =>
        html.includes(
          `<link rel="preload" href="${asset(`/fonts/${name}-latin-cyrillic.var.woff2`)}"`,
        )
      )
    }

    for (const prefix of prefixes) {
      expect(await preloads(prefix || "/")).toEqual([true, true])
      expect(await preloads(`${prefix}/pricing`)).toEqual([true, false])
    }
  })

  it("names Seed among boilerplates in the comparison's description", async () => {
    const compare = (await page("/compare")).html

    expect(metaContent(compare, "description")).toContain("boilerplates")
  })

  it("shows on /compare what each starter includes, Seed's gaps among them", async () => {
    const { headers, rows } = comparisonTable((await page("/compare")).html)
    const row = (capability: string) =>
      rows.find((candidate) => candidate.capability === capability)

    expect(headers).toEqual([
      "Seed",
      "ShipFast",
      "Supastarter",
      "Makerkit",
      "Next.js SaaS Starter",
      "Open SaaS",
    ])
    expect(row("App-based 2FA")?.values).toEqual(["Yes", "No", "Yes", "Yes", "No", "No"])
    expect(row("Passkeys")?.values).toEqual(["Yes", "No", "Yes", "Yes", "No", "No"])
    expect(row("Groups with roles")).toEqual({
      capability: "Groups with roles",
      note: "Next.js SaaS Starter: Owner and Member only",
      values: ["Yes", "No", "Yes", "Yes", "Partial", "No"],
    })
    // Every row names a value for every product.
    for (const { capability, values } of rows) {
      expect(values.length, capability).toBe(headers.length)
    }
  })

  it("opens the lead of each main page with one sentence that says what Seed is", async () => {
    for (const path of ["/", "/features", "/compare", "/pricing"]) {
      const { html } = await page(path)
      const lead = html.slice(html.indexOf("</h1>")).match(/<p\b[^>]*>([\s\S]*?)<\/p>/)![1]
        .replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim()

      expect(lead, path).toMatch(/^Seed is (?:a free, MIT-licensed|the free) SaaS starter[^.]*\./)
    }
  })

  it("calls 2FA, groups and per-member billing by one name, the app's, on every page", async () => {
    // The guides are the repository's docs, written for developers and shown as they are: Stripe's
    // "seats" and the "second factor" of the code are their words.
    for (const { path } of SITE_PAGES.filter(({ path }) => !path.startsWith("/docs/"))) {
      const { html } = await page(path)
      // What a reader hears or a crawler reads: the text, and the alt, title, label and meta words.
      const words = [...html.matchAll(/\b(?:alt|title|aria-label|content)="([^"]*)"/g)]
        .map((match) => match[1])
      // "Product team" is the name of a sample group the admin panel video shows.
      const text = [html.replace(/<[^>]+>/g, " "), ...words].join(" ")
        .replaceAll("Product team", " ").replace(/\s+/g, " ")

      expect(text, path).not.toMatch(/second factor/i)
      expect(text, path).not.toMatch(/\b(?:teams?|seats?)\b/i)
      expect(text, path).not.toMatch(/server you own/i)
    }
  })

  it('names every link for where it goes, never a bare "Learn more"', async () => {
    // The generic texts Lighthouse's "Links do not have descriptive text" audit flags.
    const generic =
      /^(?:click here|click this|go|here|information|learn more|more|more info|more information|read more|right here|see more|start|this)$/i
    for (const { path } of SITE_PAGES) {
      const { html } = await page(path)
      const names = [...html.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)].map((match) =>
        linkText(match[1])
      )

      expect(names.filter((name) => generic.test(name)), path).toEqual([])
    }
  })

  it("sends the footer's For founders to the page inside the site, and says where About Anton goes", async () => {
    const footer = element((await page("/")).html, "footer")!

    expect(hrefOf(linkNamed(footer, "For founders"))).toBe("/for-founders")
    expect(hrefOf(linkNamed(footer, "About Anton (opens antonshubin.com)"))).toBe(
      "https://antonshubin.com",
    )
    expect(linkNamed(footer, "Hire me")).toBeUndefined()
  })

  it("lists Built with Seed in the footer's Product group, right after Features", async () => {
    const footer = element((await page("/pricing")).html, "footer")!
    const product = [...footer.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)].map((match) =>
      linkText(match[1])
    )

    expect(hrefOf(linkNamed(footer, "Built with Seed"))).toBe("/built-with")
    expect(product.indexOf("Built with Seed")).toBe(product.indexOf("Features") + 1)
  })

  it("says /compare's check day one way, as its hero's Checked line does", async () => {
    const { html } = await page("/compare")
    const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")
    const format = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" })
    const day = format.format(new Date(`2026-10-16T00:00:00Z`))
    // The cards of the starters that only have a page of their own say the day that page was read.
    const laterDay = format.format(new Date(`2026-12-16T00:00:00Z`))

    const days = text.match(
      /\b\d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{4}\b/g,
    )
    expect(days?.length).toBeGreaterThan(2)
    expect(new Set(days)).toEqual(new Set([day, laterDay]))
  })

  it("sends founders from the hero, the two paths, who builds it and the questions to /for-founders, each counted by where it sits", async () => {
    const { html } = await page("/")

    const founders = [...html.matchAll(/<a\b[^>]*data-umami-event="founders-page"[^>]*>/g)]
      .map(([tag]) => tag)
      .filter((tag) => !/data-umami-event-from="(?:nav|footer)"/.test(tag))
    expect(founders.map((tag) => tag.match(/data-umami-event-from="([^"]+)"/)?.[1])).toEqual([
      `hero`,
      `paths`,
      `who`,
      `faq`,
    ])
    for (const tag of founders) expect(hrefOf(tag), tag).toBe(`/for-founders`)
    // The founder's card takes its price from hire.ts, never a figure typed into the page.
    const hireCard = html.slice(html.indexOf(`id="paths-hire-title"`))
    expect(hireCard.slice(0, hireCard.indexOf(`</article>`))).toContain(
      `from ${hirePrice(HIRE_PRICES.mvpFrom, "en")}.`,
    )
    // The home page sends no one straight to the offer on antonshubin.com: /for-founders does.
    expect(html).not.toContain(HIRE_PAGE_URL.replaceAll("&", "&amp;"))
    // The link beside it says what it opens, not a bare "antonshubin.com".
    expect(hrefOf(linkNamed(html, "About me"))).toBe("https://antonshubin.com/about")
    expect(linkNamed(html, "antonshubin.com")).toBeUndefined()
  })

  it("links a Not built yet item that has an open issue to that issue, by its number", () => {
    // No item on /features has an issue today, so the list is drawn with one of its own.
    const tracked = { label: `Right-to-left`, issue: `${REPOSITORY_URL}/issues/215` }
    const html = renderToString(
      h(SiteLanguage, { language: `en`, children: h(NotYetList, { items: [tracked] }) }),
    )

    const links = [...html.matchAll(/<a href="([^"]*)"[^>]*>issue #(\d+)<\/a>/g)]
      .map(([, href, number]) => ({ href, number }))
    expect(links).toEqual([{ href: tracked.issue, number: `215` }])
  })

  it("says on /features that Seed is translated, and names every language (#276)", async () => {
    const { html } = await page("/features")

    if (SITE_LANGUAGES.length === 9) expect(html).toContain(`In nine languages from the start`)
    expect(html).toContain(`speak ${languageNames}.`)
  })

  it("lists Download my data as built on /features, its status list included, /compare and /privacy (#229)", async () => {
    const features = (await page("/features")).html
    const compare = (await page("/compare")).html
    const privacy = (await page("/privacy")).html

    expect(statusOf(features)).toContain(`a download of your own data`)
    expect(features).toContain(`Download my data: a ZIP of JSON and CSV files`)
    expect(privacy).toContain(`choose Download my data in your profile`)
    for (const html of [features, compare, privacy]) {
      expect(html).not.toContain(`issues/229`)
      expect(html).not.toContain(`Downloading an account&#39;s data`)
      expect(html).not.toContain(`downloading an account&#39;s data`)
      expect(html).not.toContain(`Downloading an account's data`)
      expect(html).not.toContain(`downloading an account's data`)
    }
  })

  it("lists passkeys on /features as built, not under Not built yet", async () => {
    const { html } = await page("/features")

    expect(html).toContain(`continue with Google or GitHub, sign in with a passkey`)
    expect(html).toContain(`Passkeys: only the public key is stored`)
    expect(html).toContain(
      `Google and GitHub sign-in, passkeys, email sign-in codes, guest accounts, 2FA`,
    )
    expect(html).not.toContain(`issues/222`)
  })

  it("names the catalog on /features as off until CATALOG=true, linking its guide in the page's language (#899)", async () => {
    const pages = [[`/features`, `Off until you set CATALOG=true`, `/docs/catalog`]]
    if (isSiteLanguage("de")) {
      pages.push([`/de/features`, `Aus, bis du CATALOG=true setzt`, `/de/docs/catalog`])
    }
    for (const [path, off, guide] of pages) {
      const { html } = await page(path)
      const start = html.indexOf(`id="catalog"`)
      expect(start, path).toBeGreaterThan(-1)
      const section = html.slice(start, html.indexOf(`</section>`, start))

      expect(section, path).toContain(off)
      expect(section, path).toContain(`href="${guide}"`)
    }
  })

  it("lists email sign-in codes as built on /features, its status list included, and /compare (#391, #752)", async () => {
    const home = (await page("/")).html
    const features = (await page("/features")).html
    const { rows } = comparisonTable((await page("/compare")).html)

    expect(statusOf(features)).toContain(`passkeys, email sign-in codes, 2FA`)
    expect(features).toContain(
      `Email sign-in codes: an 8-character code signs in or signs up, works once, for 10 minutes, only in the browser that asked`,
    )
    expect(rows.find((row) => row.capability === "Passwordless email sign-in")?.values[0])
      .toBe("Yes")
    // No "Not built yet" list, and no "gaps" line, names them any more.
    for (const html of [home, features]) {
      expect(html).not.toMatch(/>\s*Email sign-in codes\s*</)
      expect(html).not.toMatch(/magic link/i)
    }
  })

  it("lists note attachments as built on /features, its status list and demo plans included, and /compare (#225)", async () => {
    const home = (await page("/")).html
    const features = (await page("/features")).html
    const { rows } = comparisonTable((await page("/compare")).html)

    expect(statusOf(features)).toContain(`Images and PDFs attached to notes`)
    expect(features).toContain(`for images and PDFs on notes`)
    expect(rows.find((row) => row.capability === "File uploads")?.values[0]).toBe("Yes")
    // The demo's plans list the catalog's own lines, so a catalog that sells files names them.
    for (const feature of PLANS.flatMap((plan) => plan.features)) {
      expect(features).toContain(feature)
    }
    for (const html of [home, features]) {
      expect(html).not.toContain(`no screen uses`)
      expect(html).not.toContain(`issues/225`)
    }
  })

  it("leaves the speed, one-server, status-list and newsletter bands off the home page, and keeps its #status and #quick-start anchors (#1341, #1343)", async () => {
    const { html } = await page("/")

    expect(html).toContain(`<section id="features"`)
    for (const id of [`speed`, `one-server`, `newsletter`]) {
      expect(html, id).not.toContain(`id="${id}"`)
    }
    // Old links to `/#status` and `/#quick-start` still land on a section: the products built on
    // Seed and the developer's card. The status lists themselves live on /features.
    expect(html).toContain(`<section id="status"`)
    expect(html).toContain(`<article id="quick-start"`)
    expect(html).not.toContain(`>Works today</h3>`)
    expect(html).not.toContain(`>Not built yet</h3>`)
    expect(html).not.toContain(`data-e2e="loop-speed"`)
    expect(html).not.toContain(`id="arch-wide-head"`)
  })

  it("shows the speed loop in /features#fast as a poster without JavaScript, its two halves named above it and its caption under it (#989, #1341)", async () => {
    const { html } = await page("/features")
    const start = html.indexOf(`<section id="fast"`)
    const section = html.slice(start, html.indexOf(`</section>`, start))
    const loop = section.slice(section.indexOf(`data-e2e="loop-speed"`))

    expect(section).toContain(`data-e2e="loop-speed"`)
    expect(loop).toMatch(/<img [^>]*src="\/video\/speed-loop-dark-720\.webp/)
    expect(loop).toMatch(/\/video\/speed-loop-dark-1440\.webp(\?[^ ]*)? 1440w/)
    expect(loop).not.toContain(`<video`)
    const labels = loop.slice(0, loop.indexOf(`<img`))
    expect(labels.indexOf(`>A usual app</span>`)).toBeGreaterThan(-1)
    expect(labels.indexOf(`>Seed</span>`)).toBeGreaterThan(labels.indexOf(`>A usual app</span>`))
    expect(loop).toMatch(/<figcaption[^>]*>The same clicks in both windows\./)
  })

  it.skipIf(!isSiteLanguage("de"))(
    "names the speed loop's two halves in the page's language on /de/features#fast",
    async () => {
      const { html } = await page("/de/features")
      const start = html.indexOf(`<section id="fast"`)
      const section = html.slice(start, html.indexOf(`</section>`, start))

      expect(section).toContain(`data-e2e="loop-speed"`)
      expect(section).toContain(`>Eine typische App</span>`)
    },
  )

  it("shows the one-server text, the serverless line and the architecture diagram under /features#deploy's terminal (#1341)", async () => {
    const { html } = await page("/features")
    const start = html.indexOf(`<section id="deploy"`)
    const section = html.slice(start, html.indexOf(`</section>`, start))
    const t = siteTranslator(`en`)

    const terminal = section.indexOf(t.t(`FeatureVisuals.deployCaption`))
    const below = section.indexOf(`data-e2e="one-server"`)
    expect(terminal).toBeGreaterThan(-1)
    expect(below).toBeGreaterThan(terminal)
    const oneServer = section.slice(below)
    expect(oneServer).toContain(t.t(`HomeServer.text`))
    expect(oneServer).toContain(
      `Skip Seed if you want serverless functions or Vercel: it is built for a server you control.`,
    )
    expect(oneServer).toContain(`id="arch-wide-head"`)
    expect(oneServer).toContain(`id="arch-tall-head"`)
  })

  it("explains on /features why the app is fast with all four facts, right before the offline section, linking the offline reads doc", async () => {
    const { html } = await page("/features")
    const start = html.indexOf(`<section id="fast"`)
    const section = html.slice(start, html.indexOf(`</section>`, start))

    expect(start).toBeGreaterThan(html.indexOf(`<section id="realtime"`))
    expect(start).toBeLessThan(html.indexOf(`<section id="offline"`))
    expect(html.slice(start + 1, html.indexOf(`<section id="offline"`))).not.toContain(
      `<section id=`,
    )
    expect(section).toContain(`>Screens open from the device, then catch up</h3>`)
    const facts = [
      `FeatureFast.fact1`,
      `FeatureFast.fact2`,
      `FeatureFast.fact3`,
      `FeatureFast.fact4`,
    ] as const
    for (const fact of facts) {
      expect(section).toContain(`<span class="text-pretty">${siteTranslator(`en`).t(fact)}</span>`)
    }
    expect(section).toContain(`Still waits on the server: the sign-in check when the app opens`)
    expect(section).toContain(`href="${REPOSITORY_URL}/blob/main/docs/offline-data.md"`)
    expect(html).toContain(`href="#fast"`)
  })

  it("names the MCP endpoint and links its setup guide on /features and the sign-in page, in every language (seed#1393)", async () => {
    for (const path of ["/features", "/features/sign-in"]) {
      for (const language of SITE_LANGUAGES) {
        const { html } = await page(localePath(language, path))
        const fact = html.split(`<li `).find((item) => item.includes(`<code>/api/v1/mcp</code>`))

        expect(fact, `${language} ${path} has no item naming /api/v1/mcp`).toBeDefined()
        expect(fact).toContain(`href="${REPOSITORY_URL}/blob/main/docs/mcp.md"`)
      }
    }
  })

  it("asks why a Seed app feels fast among the /features questions and their structured data, and no longer on the home page (#1341)", async () => {
    const features = (await page("/features")).html
    const home = (await page("/")).html
    const names = (html: string) =>
      ((jsonLdGraph(html).find((entity) => entity["@type"] === "FAQPage")!.mainEntity) as {
        name: string
      }[]).map((question) => question.name)

    expect(names(features)).toContain(`Why does a Seed app feel fast?`)
    expect(features.indexOf(`id="faq-fast"`)).toBeGreaterThan(features.indexOf(`<section id="faq"`))
    expect(names(home)).not.toContain(`Why does a Seed app feel fast?`)
    expect(home).not.toContain(`id="faq-fast"`)
  })

  it("shows the runtime section on /features with its docs link in the page's language", async () => {
    for (const prefix of prefixes) {
      const { html } = await page(`${prefix}/features`)
      const start = html.indexOf(`<section id="runtime"`)
      expect(start, prefix).toBeGreaterThan(-1)
      const section = html.slice(start, html.indexOf(`</section>`, start))
      const link = section.match(/<a\b[^>]*data-e2e="runtime-doc"[^>]*>/)?.[0]
      expect(hrefOf(link), prefix).toBe(`${prefix}${DOCS_PATH}/apps#runtime`)
    }
  })

  it("lists what works today and what is not built yet on /features#status, after the runtimes and before the questions, under On this page (#1341)", async () => {
    const { html } = await page("/features")
    const start = html.indexOf(`<section id="status"`)
    const section = html.slice(start, html.indexOf(`<section id="faq"`))
    const t = siteTranslator(`en`)

    expect(start).toBeGreaterThan(html.indexOf(`<section id="runtime"`))
    expect(start).toBeLessThan(html.indexOf(`<section id="faq"`))
    expect(section).toContain(`>Works today</h3>`)
    expect(section).toContain(`>Not built yet</h3>`)
    expect(section).toContain(t.t(`HomeStatus.groups`))
    expect(section).toContain(t.t(`HomeStatus.notBuiltDesktop`))
    expect(hrefOf(linkNamed(section, "Follow progress on GitHub"))).toBe(`${REPOSITORY_URL}/issues`)
    // "On this page" names the section by its own title.
    const onThisPage = [
      ...html.matchAll(
        /<a\b[^>]*data-umami-event="on-this-page"[^>]*href="#status"[^>]*>([\s\S]*?)<\/a>/g,
      ),
    ].map((match) => linkText(match[1]))
    expect(onThisPage.length).toBeGreaterThan(0)
    for (const label of onThisPage) expect(label).toBe(t.t(`HomeStatus.title`))
  })

  it("sends every link to the status lists to /features#status in the page's language (#1341)", async () => {
    const home = (await page("/")).html
    const compare = (await page("/compare")).html
    const pages = [home, compare]

    expect(hrefOf(linkNamed(home, "see the list"))).toBe(`/features#status`)
    expect(hrefOf(linkNamed(element(home, `footer`)!, "Where it stands today"))).toBe(
      `/features#status`,
    )
    expect(compare).toContain(`href="/features#status"`)
    for (const prefix of prefixes.slice(1)) {
      const translated = (await page(prefix)).html
      expect(element(translated, `footer`)).toContain(`href="${prefix}/features#status"`)
      pages.push(translated)
    }
    // No link to the home page's old anchor: `#status`, `/#status` or `/de#status`.
    for (const html of pages) {
      expect(html).not.toMatch(/href="(\/[a-zA-Z-]{2,5})?\/?#status"/)
    }
  })

  it("adds On-device data to /compare, right before Offline app and with its values", async () => {
    const { rows } = comparisonTable((await page("/compare")).html)
    const at = rows.findIndex((row) => row.capability === "On-device data")

    expect(at).toBeGreaterThan(-1)
    expect(rows[at + 1].capability).toBe("Offline app")
    expect(rows[at]).toEqual({
      capability: "On-device data",
      note: "A copy of each list kept on the device",
      values: rows[at + 1].values,
    })
  })

  it("names the offline app in the home page's description and in llms.txt", async () => {
    const { html } = await page("/")
    const text = await (await handler(new Request(`${site}/llms.txt`), info)).text()

    expect(metaContent(html, "description")).toContain(`an offline app`)
    expect(text).toContain(`an offline app`)
  })

  it("ends /features with its questions, listed under On this page and in its structured data", async () => {
    const { html } = await page("/features")
    const graph = jsonLdGraph(html)

    const faqAt = html.indexOf(`<section id="faq"`)
    expect(faqAt).toBeGreaterThan(html.indexOf(`id="quality"`))
    expect(faqAt).toBeLessThan(html.indexOf(`aria-labelledby="cta-title"`))
    expect(html).toContain(`href="#faq"`)
    const faq = graph.find((entity) => entity["@type"] === "FAQPage")!
    const questions = (faq.mainEntity as { name: string }[]).map((question) => question.name)
    expect(questions.length).toBeGreaterThanOrEqual(3)
    for (const question of questions) {
      expect(question).toMatch(/^(Can|Why does) (Seed|a Seed app) /)
      expect(html).toContain(`>${question}<`)
    }
  })

  it("describes the home page as the site, the source code, its author and its questions", async () => {
    const { html } = await page("/")
    const graph = jsonLdGraph(html)

    expect(graph.flatMap((entity) => entity["@type"])).toEqual(
      expect.arrayContaining(["WebSite", "SoftwareSourceCode", "Person", "FAQPage"]),
    )
    const source = graph.find((entity) => isType(entity, "SoftwareSourceCode"))!
    expect(source.codeRepository).toBe(REPOSITORY_URL)
    const faq = graph.find((entity) => entity["@type"] === "FAQPage")!
    const questions = (faq.mainEntity as { name: string }[]).map((question) => question.name)
    expect(questions.length).toBeGreaterThan(0)
    for (const question of questions) expect(html).toContain(`>${question}<`)
  })

  it("describes Seed as one product, with one id that the pages about it point at", async () => {
    const home = graphIds(jsonLdGraph((await page("/")).html))

    for (const { path } of SITE_PAGES) {
      const graph = jsonLdGraph((await page(path)).html)
      const { defined, referenced } = graphIds(graph)

      for (const id of referenced) {
        expect(defined.has(id) || home.defined.has(id), `${path} points at ${id}`).toBe(true)
      }
      for (const entity of graph) {
        if (isType(entity, "SoftwareApplication") || isType(entity, "SoftwareSourceCode")) {
          expect(entity["@id"], path).toBe(`${site}/#software`)
        }
      }
    }
    for (const path of ["/", "/features", "/admin", "/compare", "/pricing"]) {
      const { defined, referenced } = graphIds(jsonLdGraph((await page(path)).html))
      expect(defined.has(`${site}/#software`) || referenced.has(`${site}/#software`), path)
        .toBe(true)
    }
  })

  it("names the author's profiles and company, as antonshubin.com does", async () => {
    const graph = jsonLdGraph((await page("/")).html)

    const person = graph.find((entity) => isType(entity, "Person"))!
    expect(person.sameAs).toEqual([
      "https://www.upwork.com/freelancers/ashubin",
      "https://github.com/spy4x",
      "https://www.linkedin.com/in/anton-shubin",
      "https://www.youtube.com/@anton-shubin",
      "https://www.youtube.com/@anton-shubin-live",
      "https://x.com/spy4x",
    ])
    // No organization has contact links here, so the site is run by the author.
    expect(graph.find((entity) => isType(entity, "WebSite"))!.publisher)
      .toEqual({ "@id": person["@id"] })
    expect(person.jobTitle).toBe("Senior Full-Stack Engineer & Tech Lead")
    expect(person.worksFor).toEqual({
      "@type": "Role",
      roleName: "Co-Founder and CEO",
      worksFor: {
        "@type": "Organization",
        "@id": "https://neatsoft.dev/#org",
        name: "NeatSoft PTE LTD",
        url: "https://neatsoft.dev",
      },
    })
  })

  it("describes Seed with the hero's lead and lists the one-minute video in the structured data and the video sitemap (#1343)", async () => {
    const graph = jsonLdGraph((await page("/")).html)
    const xml = await (await handler(new Request(`${site}/video-sitemap.xml`), info)).text()

    const software = graph.find((entity) => entity["@id"] === `${site}/#software`)!
    expect(software.description).toBe(siteTranslator(`en`).t(`HomeHero.lead`))
    const video = graph.find((entity) => isType(entity, "VideoObject"))!
    expect(video).toMatchObject({
      "@id": `${site}/#video`,
      contentUrl: `${site}/video/demo.mp4`,
      about: { "@id": `${site}/#software` },
    })
    const entry = xml.slice(xml.indexOf(`<loc>${site}/</loc>`))
    expect(entry.slice(0, entry.indexOf(`</url>`))).toContain(`${site}/video/demo.mp4`)
  })

  it("roots every page's breadcrumb trail at the home page's full address", async () => {
    // The home page is the root itself, and the newsletter page has no structured data.
    for (const { path } of SITE_PAGES.filter(({ path }) => path !== "/" && path !== "/subscribe")) {
      const graph = jsonLdGraph((await page(path)).html)
      const crumbs = graph.find((entity) => isType(entity, "BreadcrumbList"))

      expect(crumbs, path).toBeDefined()
      const trail = crumbs!.itemListElement as Record<string, unknown>[]
      expect(trail[0], path).toEqual({
        "@type": "ListItem",
        position: 1,
        name: "Seed",
        item: `${site}/`,
      })
      // A page one level down (`/features/<slug>`) has its section's page between home and itself.
      // The API reference is the one exception: it hangs straight off the home page.
      const [section] = path.split("/").filter(Boolean)
      const parents = path === "/docs/api" ? 0 : path.split("/").filter(Boolean).length - 1
      expect(trail.length, path).toBe(2 + parents)
      if (parents > 0) {
        expect(trail[1], path).toEqual({
          "@type": "ListItem",
          position: 2,
          name: expect.stringMatching(/\S/),
          item: `${site}/${section}`,
        })
      }
      expect(trail.at(-1), path).toEqual({
        "@type": "ListItem",
        position: trail.length,
        name: expect.stringMatching(/\S/),
        item: `${site}${path}`,
      })
    }
  })

  it("draws the same #software entity on every page that defines it, extra fields aside", async () => {
    const copies: [string, Record<string, unknown>][] = []
    for (const { path } of SITE_PAGES) {
      const copy = jsonLdGraph((await page(path)).html)
        .find((entity) => entity["@id"] === `${site}/#software` && Object.keys(entity).length > 1)
      if (copy) copies.push([path, copy])
    }
    const home = copies.find(([path]) => path === "/")![1]

    expect(copies.map(([path]) => path)).toEqual(
      expect.arrayContaining(["/", "/features", "/pricing"]),
    )
    expect(copies.some(([path]) => path.startsWith("/features/"))).toBe(true)
    for (const [path, copy] of copies) {
      for (const [key, value] of Object.entries(home)) {
        expect(copy[key], `${path}: ${key}`).toEqual(value)
      }
    }
  })

  it("describes a legal page as a page of the site, one step below the home page", async () => {
    for (const [path, name] of [["/privacy", "Privacy"], ["/terms", "Terms"]]) {
      const graph = jsonLdGraph((await page(path)).html)

      const webPage = graph.find((entity) => entity["@type"] === "WebPage")
      expect(webPage, path).toMatchObject({
        url: `${site}${path}`,
        isPartOf: { "@id": `${site}/#website` },
      })
      const crumbs = graph.find((entity) => entity["@type"] === "BreadcrumbList")
      expect(crumbs?.itemListElement, path).toEqual([
        { "@type": "ListItem", position: 1, name: "Seed", item: `${site}/` },
        { "@type": "ListItem", position: 2, name, item: `${site}${path}` },
      ])
    }
  })

  it("serves the theme script from its own origin, as the content security policy requires", async () => {
    const { html } = await page("/")
    const response = await handler(new Request(`${site}/theme.js`), info)

    expect(html).toMatch(/<head>[\s\S]*<script src="\/theme.js"[^>]*><\/script>[\s\S]*<\/head>/)
    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe("text/javascript; charset=utf-8")
    expect(await response.text()).toContain("prefers-color-scheme")
  })

  it("says Seed is free, prices running it and having it built, and sends the founder to /for-founders", async () => {
    const { status, html } = await page("/pricing")

    expect(status).toBe(200)
    expect(headingOne(html)).toBe("Seed is free. Here is what it costs to run.")
    expect(html).toContain(`<title>${PRICING_HEAD.title}</title>`)
    for (const card of ["way-use", "way-run", "way-hire"]) expect(html).toContain(`id="${card}"`)
    expect(html).toContain(">US$0</span>")
    expect(html).toContain(">From US$8,000</span>")
    expect(html).toContain(">Have me build your product on it</h3>")
    const card = /<a\b[^>]*data-e2e="pricing-mvp"[^>]*>/.exec(html)?.[0]
    expect(hrefOf(card)).toBe("/for-founders")
    expect(card).toContain(`data-umami-event="founders-page"`)
    expect(hrefOf(linkNamed(html, "How an MVP build works"))).toBe("/for-founders")
    // Under the three cards, so no visitor reads the build price as Seed's own.
    const free = html.indexOf("Seed stays free and MIT-licensed whether or not you hire me.")
    expect(free).toBeGreaterThan(html.indexOf(`id="way-hire"`))
    expect(html).toContain(`<link rel="canonical" href="${site}/pricing"`)
  })

  it("names no price above $0 in the pricing page's description", async () => {
    const { html } = await page("/pricing")

    for (const key of ["description", "og:description"]) {
      const description = metaContent(html, key)!
      expect(description, key).toContain("free")
      expect(description.match(/\$\s?[\d,.]+/g) ?? [], key).toEqual(
        description.match(/\$0\b/g) ?? [],
      )
    }
  })

  it("shows no plans table and no demo price on the pricing page, in any language (#1344)", async () => {
    for (const language of SITE_LANGUAGES) {
      const path = localePath(language, `/pricing`)
      const { status, html } = await page(path)

      expect(status, path).toBe(200)
      expect(html, path).not.toContain(`id="demo-plans"`)
      expect(html, path).not.toContain(`name="planId"`)
      expect(html, path).not.toMatch(/<form [^>]*action="[^"]*\/pricing"[^>]*method="post"/)
      for (const plan of PLANS.filter((plan) => plan.amount > 0)) {
        expect(html, path).not.toContain(formatMoney(plan.amount, plan.currency, language))
      }
    }
  })

  it("prices every plan of the demo's catalog under billing on /features, as an example", async () => {
    const { html } = await page("/features")

    expect(html).toContain("These are not Seed's prices")
    const billing = html.indexOf(`id="billing"`)
    expect(billing).toBeGreaterThan(-1)
    expect(html.indexOf(`id="demo-plans"`)).toBeGreaterThan(billing)
    // Inside the billing section, before the next feature's.
    expect(html.indexOf(`id="demo-plans"`)).toBeLessThan(html.indexOf(`id="privacy"`))
    for (const plan of PLANS) {
      // Under the feature's h3 and the plans' own h4.
      expect(html).toContain(`>${plan.name}</h5>`)
      // A whole price is drawn without cents.
      const price = formatMoney(plan.amount, plan.currency, undefined, {
        trailingZeroDisplay: `stripIfInteger`,
      })
      expect(html).toContain(`>${price}</span>`)
      expect(html).toContain(`name="planId" value="${plan.id}"`)
    }
    expect(html.match(/<form [^>]*action="\/pricing"[^>]*method="post"/g)).toHaveLength(
      DEMO_PLANS.length,
    )
    // A catalog that sells no yearly price shows no toggle and no saving sentence.
    const yearly = PLANS.some((plan) => plan.yearlyAmount !== null)
    expect(html.includes(`data-pricing-interval`)).toBe(yearly)
    expect(html.includes(`data-e2e="pricing-saving"`)).toBe(DEMO_SAVINGS.length > 0)
  })

  it("points every in-page link of /features at an id on the same page, in each language", async () => {
    for (const prefix of prefixes) {
      const path = `${prefix}/features`
      const { html } = await page(path)

      const targets = [...html.matchAll(/href="([^"]*)#([^"]+)"/g)]
        .filter(([, base]) => base === "" || base === path)
        .map(([, , id]) => id)
      // The billing fact's link to the demo's plans is among them; a bare `#` (the skip link names
      // `#main`) has no id to check and is not matched.
      expect(targets, path).toContain("demo-plans")
      for (const id of targets) expect(html, `${path}#${id}`).toContain(`id="${id}"`)
    }
  })

  it("offers only Seed itself, at no cost, in the pricing page's structured data", async () => {
    const graph = jsonLdGraph((await page("/pricing")).html)

    const software = graph.find((entity) => isType(entity, "SoftwareApplication"))!
    expect(software.offers).toEqual({ "@type": "Offer", price: 0, priceCurrency: "USD" })
    const offers = JSON.stringify(graph).match(/"@type":"Offer"/g)
    expect(offers).toHaveLength(1)
    expect(graph.map((entity) => entity["@type"])).toEqual(
      expect.arrayContaining(["Person", "FAQPage", "BreadcrumbList"]),
    )
  })

  it("answers /mvp with a permanent redirect to the hire page on antonshubin.com", async () => {
    const response = await handler(new Request(`${site}/mvp`), info)

    expect(response.status).toBe(301)
    expect(response.headers.get("location")).toBe(HIRE_PAGE_URL)
    expect(HIRE_PAGE_URL).toMatch(
      /^https:\/\/antonshubin\.com\/catalog\/zero-to-production-saas-mvp\?utm_source=seedsaas&/,
    )
  })

  it("shows /for-founders with the price and weeks from hire.ts, the four promises and two booking buttons", async () => {
    const { status, html } = await page("/for-founders")

    expect(status).toBe(200)
    expect(headingOne(html)).toBe("Your product, built on parts that already work")
    expect(html).toContain(`<title>${FOR_FOUNDERS_HEAD.title}</title>`)
    expect(html).toContain(`<link rel="canonical" href="${site}/for-founders"`)
    const price = hirePrice(HIRE_PRICES.mvpFrom, "en")
    expect(price).toBe("US$8,000")
    expect(html).toContain(`From ${price} · a first version from ${HIRE_PRICES.mvpWeeks} weeks`)
    expect(metaContent(html, "description")).toContain(`From ${price}`)
    for (
      const promise of [
        "A refund in the first five days:",
        "A small first milestone:",
        "Yours from day one:",
        "Free bug fixes for 30 days:",
      ]
    ) expect(html).toContain(`<strong class="font-semibold">${promise}</strong>`)
    // The page's one filled button, at the top and at the end, both to the booking page.
    const book = [...html.matchAll(/<a\b[^>]*data-umami-event="book-call"[^>]*>/g)].map((m) => m[0])
    expect(book.map((link) => /data-umami-event-from="(\w+)"/.exec(link)?.[1])).toEqual([
      "top",
      "end",
    ])
    for (const link of book) expect(hrefOf(link)).toBe(BOOK_CALL_URL.replaceAll("&", "&amp;"))
    expect(BOOK_CALL_URL).toBe(
      "https://antonshubin.com/book?utm_source=seedsaas&utm_medium=referral&utm_campaign=founders",
    )
    expect(hrefOf(linkNamed(html, "The full offer, on antonshubin.com"))).toBe(
      HIRE_PAGE_URL.replaceAll("&", "&amp;"),
    )
    // Static: links only, so it works without JavaScript and collects nothing.
    expect(element(html, "main")).not.toContain("<form")
  })

  it("names every served language on /for-founders, from the language list in code", async () => {
    const { html } = await page("/for-founders")

    const lead = SITE_LANGUAGES.length === 9 ? "nine languages are ready: " : ": "
    expect(html).toContain(`${lead}${languageNames}.`)
  })

  it("offers the build as a Service by the author, from its starting price, in /for-founders' structured data", async () => {
    const graph = jsonLdGraph((await page("/for-founders")).html)

    const service = graph.find((entity) => isType(entity, "Service"))!
    expect(service.provider).toEqual({ "@id": "https://antonshubin.com/#person" })
    expect(service.offers).toEqual({
      "@type": "Offer",
      priceSpecification: {
        "@type": "PriceSpecification",
        minPrice: HIRE_PRICES.mvpFrom / 100,
        priceCurrency: "USD",
      },
    })
    expect(graph.map((entity) => entity["@type"])).toEqual(
      expect.arrayContaining(["Person", "FAQPage", "BreadcrumbList"]),
    )
  })

  it("shows the Built with Seed band with Pursekin's demo, Issuemill's site, every product and the status list", async () => {
    for (const path of ["/", "/for-founders"]) {
      const band =
        (await page(path)).html.match(/<ul [^>]*data-e2e="built-on-seed"[\s\S]*?<\/section>/)
          ?.[0] ?? ``

      expect(hrefOf(linkNamed(band, "Pursekin")), path).toBe("https://pursekin.com")
      expect(hrefOf(linkNamed(band, "Open Pursekin's demo")), path).toBe(
        "https://demo.pursekin.com",
      )
      expect(hrefOf(linkNamed(band, "About Issuemill")), path).toBe("https://issuemill.com")
      expect(hrefOf(linkNamed(band, "Every product built with Seed")), path).toBe("/built-with")
      expect(hrefOf(linkNamed(band, "What works today and what is not built yet")), path).toBe(
        "/features#status",
      )
    }
    for (const prefix of prefixes) {
      expect((await page(`${prefix}/for-founders`)).html).toContain(`href="${prefix}/built-with"`)
    }
  })

  it("names no product by its old name, Ringmaster, on any page", async () => {
    for (const { path } of SITE_PAGES) {
      expect((await page(path)).html, path).not.toMatch(/ringmaster/i)
    }
  })

  it("shows Pursekin on /built-with with its site, demo, code, what Seed gave it and a light and dark shot", async () => {
    const { status, html } = await page("/built-with")
    const entry = builtWithEntry(html, "pursekin")

    expect(status).toBe(200)
    expect(headingOne(html)).toBe("Products built with Seed")
    // A translation tool leaves the name and the domain as they are.
    expect(entry).toMatch(/<h2 id="pursekin"[^>]* translate="no"[^>]*>Pursekin<\/h2>/)
    expect(entry).toContain(`<bdi translate="no">pursekin.com</bdi>`)
    expect(hrefOf(linkNamed(entry, "Visit pursekin.com"))).toBe("https://pursekin.com")
    expect(hrefOf(linkNamed(entry, "Open the demo"))).toBe("https://demo.pursekin.com")
    expect(hrefOf(linkNamed(entry, "Source on GitHub"))).toBe("https://github.com/spy4x/pursekin")
    expect(entry).toContain(">What Seed gave it</dt>")
    expect(entry).toContain(">What it added</dt>")
    expect(entry).toContain(`/shots/pursekin-overview-light-1280.webp`)
    expect(entry).toMatch(
      /<source [^>]*srcset="\/shots\/pursekin-overview-dark-1280\.webp\S* 1280w/,
    )
    expect(entry).toContain(`loading="lazy"`)
  })

  it("shows Issuemill on /built-with with its site only: no code link, no demo and no shot", async () => {
    const entry = builtWithEntry((await page("/built-with")).html, "issuemill")

    expect(entry).toMatch(/<h2 id="issuemill"[^>]* translate="no"[^>]*>Issuemill<\/h2>/)
    expect(hrefOf(linkNamed(entry, "Visit issuemill.com"))).toBe("https://issuemill.com")
    expect(entry).toContain("its code is private")
    expect(linkNamed(entry, "Source on GitHub")).toBeUndefined()
    expect(linkNamed(entry, "Open the demo")).toBeUndefined()
    expect(entry).not.toContain("<img")
    expect(entry).not.toContain("<figure")
  })

  it("ends /built-with with one quiet link to starting a product, in the page's language", async () => {
    const { html } = await page("/built-with")
    expect(hrefOf(linkNamed(html, "Start a product from Seed"))).toBe("/docs/products")
    for (const prefix of prefixes.slice(1)) {
      expect((await page(`${prefix}/built-with`)).html).toContain(`href="${prefix}/docs/products"`)
    }
    expect(element(html, "main")).not.toContain("<form")
    expect(element(html, "main")).not.toContain("<button")
  })

  it("describes each product of /built-with as software based on Seed, in a list", async () => {
    const graph = jsonLdGraph((await page("/built-with")).html)
    const list = graph.find((entity) => isType(entity, "ItemList"))!
    const items = list.itemListElement as { position: number; item: Record<string, unknown> }[]

    expect(items.map(({ position, item }) => [position, item.name, item.url])).toEqual([
      [1, "Pursekin", "https://pursekin.com"],
      [2, "Issuemill", "https://issuemill.com"],
    ])
    for (const { item } of items) {
      expect(isType(item, "SoftwareApplication"), `${item.name}`).toBe(true)
      expect(item.isBasedOn, `${item.name}`).toEqual({ "@id": `${site}/#software` })
      expect(item.author, `${item.name}`).toEqual({ "@id": "https://antonshubin.com/#person" })
    }
    expect(items[0].item.codeRepository).toBe("https://github.com/spy4x/pursekin")
    expect(items[0].item.license).toBe("https://www.gnu.org/licenses/agpl-3.0.html")
    expect(items[1].item.codeRepository).toBeUndefined()
    expect(graph.some((entity) => isType(entity, "BreadcrumbList"))).toBe(true)
  })

  it("links every Built with Seed title to its product's site, Issuemill's as Pursekin's (#1367)", async () => {
    const { html } = await page("/for-founders")
    const band = element(html.slice(html.lastIndexOf(`<ul`, html.indexOf(`"built-on-seed"`))), `ul`)
    expect(band).toBeDefined()
    const titles = [...band!.matchAll(/<h3\b[^>]*>([\s\S]*?)<\/h3>/g)]
      .map(([, inner]) => ({ name: linkText(inner), href: hrefOf(inner) }))

    expect(titles).toEqual([
      { name: "Pursekin", href: "https://pursekin.com" },
      { name: "Issuemill", href: "https://issuemill.com" },
    ])
  })

  it("draws the founder's 160 px portrait from the 320 px file first, so a phone at scale 2 fetches no more (#1367)", async () => {
    const { html } = await page("/for-founders")
    const photo = html.match(/<img\b[^>]*\balt="Anton Shubin"[^>]*>/)?.[0] ?? ``
    // A file's address as written, without the build's cache-busting `?__v=`.
    const srcset = (photo.match(/\bsrcset="([^"]*)"/)?.[1] ?? ``).replace(/\?__v=[^\s,]*/g, ``)

    expect(photo.match(/\bsrc="([^"?]*)/)?.[1]).toBe(`/anton/photo-320.webp`)
    expect(srcset.split(`,`)[0].trim()).toBe(`/anton/photo-320.webp 320w`)
    expect(chosenFile(srcset, 160 * 2)).toBe(`/anton/photo-320.webp`)
  })

  it("shows the API reference from docs/token-api.md, with its sections and no second docs link in the footer", async () => {
    const { status, html } = await page("/docs/api")

    expect(status).toBe(200)
    expect(headingOne(html)).toBe("API reference")
    expect(html).toContain(`<h2 id="quick-start">Quick start</h2>`)
    expect(hrefOf(linkNamed(html, "Quick start"))).toBe("#quick-start")
    expect(linkNamed(html, "API docs")).toBeUndefined()
    expect(hrefOf(linkNamed(html, "docs/token-api.md"))).toBe(
      `${REPOSITORY_URL}/blob/main/docs/token-api.md`,
    )
    expect(hrefOf(linkNamed(html, "Connect an AI assistant ↗ (on GitHub)"))).toBe(
      `${REPOSITORY_URL}/blob/main/docs/mcp.md`,
    )
  })

  it("leads /docs with the list's first guide and words, then every published guide and the API reference under its group", async () => {
    const { status, html } = await page("/docs")

    expect(status).toBe(200)
    expect(headingOne(html)).toBe(`${SITE_NAME} docs`)
    expect(html).toContain(`<title>${DOCS_INDEX.title}`)
    const intro = /<header[\s\S]*?<p class="text-lg[^>]*>([\s\S]*?)<\/p>/.exec(html)![1]
    const parts = DOCS_INDEX.intro.split("`")
    expect(intro.replace(/<[^>]+>/g, "")).toBe(parts.join(""))
    for (const code of parts.filter((_, index) => index % 2)) {
      expect(intro).toMatch(new RegExp(`<code\\s+dir="ltr">${code}</code>`))
    }
    const groups = [...html.matchAll(/<h2 id="docs-[^"]*"[^>]*>([\s\S]*?)<\/h2>/g)]
      .map((m) => linkText(m[1]))
    expect(groups).toEqual([`New to ${SITE_NAME}?`, ...PUBLISHED_DOCS.map(({ title }) => title)])
    const [firstSlug, secondSlug] = DOC_SLUGS
    const first = /<section[^>]*data-e2e="docs-first"[\s\S]*?<\/section>/.exec(html)![0]
    expect(hrefOf(linkNamed(first, readDoc(firstSlug, (path) => path)!.title)))
      .toBe(`/docs/${firstSlug}`)
    if (secondSlug !== undefined) {
      expect(html.indexOf(`href="/docs/${firstSlug}"`)).toBeLessThan(
        html.indexOf(`href="/docs/${secondSlug}"`),
      )
    }
    for (const slug of DOC_SLUGS) expect(html, slug).toContain(`href="/docs/${slug}"`)
    expect(html).toMatch(/<a href="\/docs\/api"[^>]*><span[^>]*>API reference<\/span>/)
  })

  it("answers the API reference with the site's 404 in every language while the notes are off", async () => {
    for (const prefix of prefixes) {
      const path = `${prefix}/docs/api`
      expect((await page(path)).status).toBe(200)
      const { status, html } = await page(path, withoutNotes)

      expect(status, path).toBe(404)
      expect(html, path).not.toContain(`<h2 id="quick-start">`)
      expect(html, path).toContain(`<footer`)
    }
  })

  it("links the API reference from no footer and no docs card while the notes are off", async () => {
    for (
      const path of [
        "/",
        "/pricing",
        "/docs",
        ...prefixes.map((prefix) => `${prefix}/docs/${DOC_SLUGS[0]}`),
      ]
    ) {
      const { status, html } = await page(path, withoutNotes)

      expect(status, path).toBe(200)
      expect(html, path).toContain(`href="${localePath(pathLanguage(path).language, "/docs")}"`)
      expect(html, path).not.toMatch(/href="(?:\/[a-zA-Z-]{2,5})?\/docs\/api[#"]/)
    }
    const { html } = await page("/docs", withoutNotes)
    expect(html).not.toContain(`API reference`)
  })

  it("draws a guide with its trail, its TechArticle and its links pointed at the website", async () => {
    const from = LINKING?.from ?? PUBLISHED_GUIDES[0]
    const { status, html } = await page(`/docs/${from.slug}`)

    expect(status).toBe(200)
    const title = readDoc(from.slug, (path) => path)!.title
    expect(headingOne(html)).toBe(title)
    expect(html).toContain(`<link rel="canonical" href="${site}/docs/${from.slug}"`)
    const article = jsonLdGraph(html).find((entity) => isType(entity, "TechArticle"))
    expect(article?.headline).toBe(title)
    // The guide's own words, not the docs sidebar, which links every guide.
    if (LINKING) {
      expect(element(html, "article")).toMatch(new RegExp(`href="/docs/${LINKING.to.slug}[#"]`))
      expect(html).not.toContain(`href="${LINKING.link}`)
    }
    expect(html).not.toContain("Also on the website")
  })

  it.skipIf(SITE_LANGUAGES.length === 1)(
    "draws a guide in English at a translated address, with its canonical in English",
    async () => {
      const from = LINKING?.from ?? PUBLISHED_GUIDES[0]
      for (const prefix of prefixes.slice(1)) {
        const { status, html } = await page(`${prefix}/docs/${from.slug}`)

        expect(status).toBe(200)
        expect(html).toContain(`data-e2e="english-only"`)
        expect(html).toMatch(/<div lang="en" dir="ltr"/)
        expect(html).toContain(`<link rel="canonical" href="${site}/docs/${from.slug}"`)
        if (LINKING) {
          const link = new RegExp(`href="${prefix}/docs/${LINKING.to.slug}[#"]`)
          expect(element(html, "article")).toMatch(link)
        }
      }
    },
  )

  it("serves every picture a published guide draws, as an SVG, at an address with no language", async () => {
    const sources = new Set<string>()
    for (const slug of DOC_SLUGS) {
      const html = readDoc(slug, (path) => `/de${path}`)!.html
      for (const [, src] of html.matchAll(/<img src="([^"]*)"/g)) sources.add(src)
    }
    expect([...sources].sort()).toEqual(
      [...PUBLISHED_IMAGES.keys()].map((name) => `/docs/${name}`).sort(),
    )
    for (const src of sources) {
      expect(src, src).toMatch(/^\/docs\/[^/]+\.svg$/)
      const response = await handler(new Request(`${site}${src}`), info)
      expect(response.status, src).toBe(200)
      expect(response.headers.get("content-type"), src).toBe("image/svg+xml")
      expect(response.headers.get("content-security-policy"), src).toBe(SVG_POLICY)
      expect(await response.text(), src).toMatch(/^<svg\b/)
    }
  })

  it.skipIf(!PUBLISHED_IMAGES.has("architecture.svg"))(
    "links the Architecture diagram to its full-size file",
    () => {
      expect(readDoc("architecture", (path) => `/de${path}`)!.html).toMatch(
        /<img src="\/docs\/architecture\.svg" alt="[^"]+"[^>]*>[\s\S]*<a href="\/docs\/architecture\.svg">Open the diagram at full size<\/a>/,
      )
    },
  )

  it("answers 404 for a picture no published guide draws", async () => {
    const response = await handler(new Request(`${site}/docs/no-such-picture.svg`), info)
    expect(response.status).toBe(404)
    expect(response.headers.get("content-type")).not.toBe("image/svg+xml")
    await response.body?.cancel()
  })

  it("answers 404 for an internal doc, as for an unknown one, with the way to the docs", async () => {
    for (const path of ["/docs/handoff", "/docs/no-such-doc"]) {
      const { status, html } = await page(path)

      expect(status, path).toBe(404)
      expect(headingOne(html), path).toBe("This doc isn't here")
      expect(html, path).toContain(`href="/docs"`)
      expect(html, path).toContain(`name="robots" content="noindex`)
    }
  })

  it("links a guide's Markdown twin from its head, with no other page doing so", async () => {
    const slug = PUBLISHED_GUIDES[0].slug
    const link = `<link rel="alternate" type="text/markdown" href="${site}/docs/${slug}.md"`
    for (const prefix of prefixes) {
      expect((await page(`${prefix}/docs/${slug}`)).html).toContain(link)
    }
    expect((await page(`/docs`)).html).not.toContain(`text/markdown`)
  })

  describe("the Markdown twin of a guide", () => {
    const guide = PUBLISHED_GUIDES[0]

    for (const prefix of prefixes) {
      const path = `${prefix}/docs/${guide.slug}.md`
      it(`answers ${path} with the guide's file text as text/markdown`, async () => {
        const response = await handler(new Request(`${site}${path}`), info)

        expect(response.status).toBe(200)
        expect(response.headers.get(`content-type`)).toBe(`text/markdown; charset=utf-8`)
        expect(await response.text()).toBe(guide.text)
      })
    }

    it(`still draws the page at /docs/${guide.slug}`, async () => {
      const response = await handler(new Request(`${site}/docs/${guide.slug}`), info)

      expect(response.status).toBe(200)
      expect(response.headers.get(`content-type`)).toContain(`text/html`)
    })

    for (const path of [`/docs/handoff.md`, `/docs/nope.md`, `/docs/${guide.slug}.md.md`]) {
      it(`answers 404 for ${path}, with the guide's 404 page`, async () => {
        const { status, html } = await page(path)

        expect(status).toBe(404)
        expect(headingOne(html)).toBe("This doc isn't here")
      })
    }
  })

  it("holds every published guide's text in /llms-full.txt, in reading order", async () => {
    const response = await handler(new Request(`${site}/llms-full.txt`), info)
    const text = await response.text()

    expect(response.status).toBe(200)
    expect(response.headers.get(`content-type`)).toBe(`text/plain; charset=utf-8`)
    let from = 0
    for (const { slug, text: guide } of PUBLISHED_GUIDES) {
      const at = text.indexOf(guide, from)
      expect(at, slug).toBeGreaterThanOrEqual(from)
      from = at + guide.length
    }
  })

  for (const prefix of prefixes) {
    it(`names one language prefix in the canonical address and language links of a missing doc at ${prefix}/docs (#1475)`, async () => {
      const { status, html } = await page(`${prefix}/docs/no-such-xyz`)

      expect(status).toBe(404)
      expect(html).toContain(`<link rel="canonical" href="${site}${prefix}/docs/no-such-xyz"`)
      const languageLinks = [...html.matchAll(/<a [^>]*hreflang="([^"]+)"[^>]*>/g)]
      expect(languageLinks.length).toBeGreaterThan(0)
      for (const [link, language] of languageLinks) {
        const own = language === `en` ? `` : `/${language}`
        expect(link).toContain(`href="${own}/docs/no-such-xyz"`)
      }
    })
  }

  it("shows the changelog's empty state when the build read no history", async () => {
    const { status, html } = await page("/changelog")

    expect(status).toBe(200)
    expect(html).toContain(`data-e2e="changelog-empty"`)
    expect(html).toMatch(
      /<link rel="alternate" type="application\/rss\+xml"[^>]*href="https:\/\/www\.example\.com\/changelog\.xml"/,
    )
  })

  it("serves the changelog feed as RSS, and names it in robots.txt", async () => {
    const response = await handler(new Request(`${site}/changelog.xml`), info)
    const xml = await response.text()

    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe("application/rss+xml; charset=utf-8")
    expect(xml).toMatch(/^<\?xml[^>]*\?>\s*<rss version="2.0"/)
    expect(xml).toContain(`<link>${site}/changelog</link>`)
    const robots = await (await handler(new Request(`${site}/robots.txt`), info)).text()
    expect(robots).toContain(`# Changelog feed: ${site}/changelog.xml`)
  })

  it("links the docs and the changelog from every page's footer", async () => {
    const footer = element((await page("/")).html, "footer")!

    expect(hrefOf(linkNamed(footer, "Docs"))).toBe("/docs")
    expect(hrefOf(linkNamed(footer, "Changelog"))).toBe("/changelog")
  })

  it("never announces a footer link to a part of a page as the current page", async () => {
    for (const language of SITE_LANGUAGES) {
      const home = localePath(language, "/")
      const features = localePath(language, "/features")
      for (
        const [path, prefix, status] of [
          [home, "#", `${features}#status`],
          [features, `${home}#`, "#status"],
        ]
      ) {
        const { html } = await page(path)
        if (prefix === `#`) expect(html, path).toContain(`id="quick-start"`)
        const footer = element(html, `footer`)!
        const anchors = [...footer.matchAll(/<a\b[^>]*href="[^"]*#[^"]*"[^>]*>/g)].map((m) => m[0])
        expect(anchors.map(hrefOf), path).toEqual([`${prefix}quick-start`, status])
        for (const anchor of anchors) expect(anchor, path).not.toContain(`aria-current="page"`)
      }
    }
  })

  it("sends no link to /mvp, the 404's link to /for-founders and the founders page's hire-me links to the hire page", async () => {
    // The listed pages, and the not-found page every unknown address gets.
    for (const path of [...SITE_PAGES.map((entry) => entry.path), "/no-such-page"]) {
      const { html } = await page(path)

      expect(html, path).not.toMatch(/href="(https:\/\/www\.example\.com)?\/mvp"/)
    }
    const hire = HIRE_PAGE_URL.replaceAll("&", "&amp;")
    const notFound = await page("/no-such-page")
    expect(notFound.status).toBe(404)
    const founders = linkNamed(notFound.html, "Have me build your product")
    expect(hrefOf(founders)).toBe("/for-founders")
    expect(founders).toContain(`data-umami-event-from="error"`)
    const offer = (await page("/for-founders")).html
    expect(offer.match(/<a\b[^>]*data-umami-event="hire-me"[^>]*>/g)?.length).toBeGreaterThan(0)
    for (const link of offer.match(/<a\b[^>]*data-umami-event="hire-me"[^>]*>/g)!) {
      expect(link).toContain(`href="${hire}"`)
    }
  })

  it("names the trial of every plan that has one, with its length from the catalog", async () => {
    const { html } = await page("/features")

    // A plan sold yearly too has two entries, each with its trial line.
    const withTrial = DEMO_PLANS.filter((entry) =>
      PLANS.some((plan) => plan.trialDays > 0 && entry.id.replace(/-yearly$/, ``) === plan.id)
    )
    for (const plan of PLANS.filter((plan) => plan.trialDays > 0)) {
      expect(html).toContain(`The first ${plan.trialDays} days free`)
    }
    expect(html.match(/days free/g) ?? []).toHaveLength(withTrial.length)
  })

  it("names every demo plan's button with its visible text, then the plan", async () => {
    const { html } = await page("/features")

    const buttons = [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)]
      .filter((match) => match[1].includes(`type="submit"`) && match[2].includes("demo"))
    expect(buttons).toHaveLength(DEMO_PLANS.length)
    for (const [index, plan] of DEMO_PLANS.entries()) {
      const [, attributes, content] = buttons[index]
      const visible = content.replace(/<[^>]+>/g, "").trim()
      const name = attributes.match(/aria-label="([^"]*)"/)?.[1]
      expect(name, plan.name).toBe(`${visible}: ${plan.name}`)
    }
  })

  it("sends a plan chosen without JavaScript to the app's /try, which opens the demo as a guest", async () => {
    const response = await handler(
      new Request(`${site}/pricing`, {
        method: "POST",
        headers: { origin: site, "sec-fetch-site": "same-origin" },
        body: new URLSearchParams({ planId: PLANS[0].id }),
      }),
      info,
    )

    expect(response.status).toBe(303)
    expect(response.headers.get("location")).toBe(`${spa}/try`)
  })

  for (const [path, title] of [["/privacy", "Privacy"], ["/terms", "Terms"]]) {
    it(`answers ${path} with its heading, a notice to adapt it and its canonical address`, async () => {
      const { status, html } = await page(path)

      expect(status).toBe(200)
      expect(headingOne(html)).toBe(title)
      expect(html).toContain("A starting point, not legal advice")
      expect(html).toContain(`<link rel="canonical" href="${site}${path}"`)
    })
  }

  it("links both legal pages and posts the footer's newsletter form to /subscribe", async () => {
    const { html } = await page("/pricing")

    expect(hrefOf(linkNamed(html, "Privacy"))).toBe("/privacy")
    expect(hrefOf(linkNamed(html, "Terms"))).toBe("/terms")
    const form = html.match(/<form method="post" action="\/subscribe"[\s\S]*?<\/form>/)?.[0]
    expect(form).toContain(`name="list" value="news"`)
    expect(form).toContain(`name="email"`)
  })

  it("puts the honeypot field in the footer's newsletter form, on the home page as elsewhere", async () => {
    for (const path of ["/", "/pricing"]) {
      const { html } = await page(path)
      const form = html.match(/<form method="post" action="\/subscribe"[\s\S]*?<\/form>/)?.[0]
      expect(form).toContain(`name="${HONEYPOT_FIELD_NAME}"`)
    }
  })

  it("offers the newsletter form once on the home page, in the footer, as on every other page (#1341)", async () => {
    for (const path of ["/", "/pricing"]) {
      const { html } = await page(path)

      expect(html.match(/<form method="post" action="\/subscribe"/g), path).toHaveLength(1)
      expect(html, path).toContain(`id="footer-news"`)
      expect(html, path).not.toContain(`id="newsletter-title"`)
    }
  })

  it("offers no newsletter form on any page while subscriptions are off, and keeps the rest of the footer", async () => {
    for (const path of ["/", "/pricing", "/privacy", "/terms"]) {
      const { status, html } = await page(path, withoutNewsletter)

      expect(status, path).toBe(200)
      expect(html, path).not.toContain(`action="/subscribe"`)
      expect(html, path).not.toContain(`id="footer-news"`)
      expect(hrefOf(linkNamed(html, "Privacy")), path).toBe("/privacy")
    }
  })

  it("leaves the newsletter page out of the sitemap while subscriptions are off", async () => {
    const response = await withoutNewsletter(new Request(`${site}/sitemap.xml`), info)

    const locs = [...(await response.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
    expect(locs).toEqual(
      everyLanguage(SITE_PAGES.filter(({ path }) => path !== "/subscribe")).map((path) =>
        `${site}${path}`
      ),
    )
  })

  it("leaves the API reference out of the sitemap while the notes are off", async () => {
    const response = await withoutNotes(new Request(`${site}/sitemap.xml`), info)

    const locs = [...(await response.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
    expect(locs).toEqual(
      everyLanguage(SITE_PAGES.filter(({ path }) => path !== "/docs/api")).map((path) =>
        `${site}${path}`
      ),
    )
  })

  it("keeps a page a mailed link opens out of search results", async () => {
    const { html } = await page("/unsubscribe")

    expect(html).toContain(`<meta name="robots" content="noindex, nofollow"`)
  })

  it("points robots.txt at the sitemap on the website's own origin", async () => {
    const response = await handler(new Request(`${site}/robots.txt`), info)

    expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8")
    expect(await response.text()).toContain(`Sitemap: ${site}/sitemap.xml`)
  })

  it("lists every public page in the sitemap at the website's own origin", async () => {
    const response = await handler(new Request(`${site}/sitemap.xml`), info)
    const xml = await response.text()

    expect(response.headers.get("content-type")).toBe("application/xml; charset=utf-8")
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1])
    // A translated page is listed in every language; an English-only one once.
    const translated = [
      "/",
      "/features",
      "/features/sign-in",
      "/features/groups",
      "/features/billing",
      "/features/realtime",
      "/features/offline",
      "/features/shortcuts",
      "/features/deploy",
      "/admin",
      "/compare",
      "/compare/shipfast",
      "/compare/supastarter",
      "/compare/makerkit",
      "/compare/nextjs-saas-starter",
      "/compare/open-saas",
      "/compare/create-t3-app",
      "/compare/bullet-train",
      "/compare/ixartz-saas-boilerplate",
      "/pricing",
      "/for-founders",
      "/app",
      "/built-with",
      "/saas-launch-checklist",
    ]
    expect(locs).toEqual([
      ...translated.flatMap((path) => SITE_LANGUAGES.map((language) => localePath(language, path))),
      "/docs/api",
      "/docs",
      ...DOC_SLUGS.map((slug) => `/docs/${slug}`),
      "/changelog",
      ...prefixes.map((prefix) => `${prefix}/subscribe`),
      "/privacy",
      "/terms",
    ].map((path) => `${site}${path}`))
  })

  it("dates every sitemap entry with the day its page last changed", async () => {
    const xml = await (await handler(new Request(`${site}/sitemap.xml`), info)).text()
    const lastmods = Object.fromEntries(
      [...xml.matchAll(/<loc>([^<]+)<\/loc>\n(?:\s*<lastmod>([^<]+)<\/lastmod>)?/g)]
        .map((match) => [match[1].slice(site.length), match[2]]),
    )

    // Every language of a page carries the English page's date: the translation says the same.
    for (const prefix of prefixes) {
      expect(lastmods[`${prefix}/pricing`]).toBe("2027-01-01T00:00:00.000Z")
      expect(lastmods[prefix || "/"]).toBe("2026-12-30T00:00:00.000Z")
    }
    expect(Object.values(lastmods)).not.toContain(undefined)
    const english = Object.fromEntries(
      Object.entries(lastmods).filter(([path]) => pathLanguage(path).language === "en"),
    )
    expect(english).toEqual({
      "/": "2026-12-30T00:00:00.000Z",
      "/features": "2026-12-31T00:00:00.000Z",
      "/features/sign-in": "2026-12-25T00:00:00.000Z",
      "/features/groups": "2026-11-01T00:00:00.000Z",
      "/features/billing": "2026-12-31T00:00:00.000Z",
      "/features/realtime": "2026-11-02T00:00:00.000Z",
      "/features/offline": "2026-11-01T00:00:00.000Z",
      "/features/shortcuts": "2026-11-02T00:00:00.000Z",
      "/features/deploy": "2026-11-02T00:00:00.000Z",
      "/admin": "2026-12-31T00:00:00.000Z",
      "/compare/shipfast": "2026-10-16T00:00:00.000Z",
      "/compare/supastarter": "2026-10-16T00:00:00.000Z",
      "/compare/makerkit": "2026-10-16T00:00:00.000Z",
      "/compare/nextjs-saas-starter": "2026-10-16T00:00:00.000Z",
      "/compare/open-saas": "2026-10-16T00:00:00.000Z",
      "/compare/create-t3-app": "2026-12-16T00:00:00.000Z",
      "/compare/bullet-train": "2026-12-16T00:00:00.000Z",
      "/compare/ixartz-saas-boilerplate": "2026-12-16T00:00:00.000Z",
      "/docs/api": "2026-12-25T00:00:00.000Z",
      // With no history to read, as under `deno test`, the guides and the changelog carry the day
      // they were first published.
      "/docs": "2026-11-01T00:00:00.000Z",
      ...Object.fromEntries(DOC_SLUGS.map((slug) => [`/docs/${slug}`, "2026-11-01T00:00:00.000Z"])),
      "/changelog": "2026-11-01T00:00:00.000Z",
      "/compare": "2026-10-16T00:00:00.000Z",
      "/pricing": "2027-01-01T00:00:00.000Z",
      "/for-founders": "2026-12-02T00:00:00.000Z",
      "/app": "2026-12-07T00:00:00.000Z",
      "/built-with": "2026-12-07T00:00:00.000Z",
      "/saas-launch-checklist": "2026-12-08T00:00:00.000Z",
      "/subscribe": "2026-10-30T00:00:00.000Z",
      "/privacy": "2027-01-01T00:00:00.000Z",
      "/terms": "2026-10-21T00:00:00.000Z",
    })
  })

  it("marks every link to the app's /try outside the footer nofollow", async () => {
    for (const path of ["/", "/features", "/pricing", "/compare"]) {
      const { html } = await page(path)
      const outsideFooter = html.slice(0, html.indexOf("<footer"))
      const links = [...outsideFooter.matchAll(/<a\b[^>]*>/g)].map((match) => match[0])
        .filter((tag) => hrefOf(tag) === `${spa}/try`)
      expect(links.length, path).toBeGreaterThan(0)
      for (const tag of links) expect(tag, path).toMatch(/\brel="nofollow"/)
    }
  })

  it("answers on the home page whether Seed can be tried without an account, answer first, and lists guest accounts on /features#status", async () => {
    const { html } = await page("/")
    const faq = jsonLdGraph(html).find((entity) => entity["@type"] === "FAQPage")!
    const question = (faq.mainEntity as { name: string; acceptedAnswer: { text: string } }[])
      .find((entry) => entry.name === "Can I try it without an account?")!

    expect(question.acceptedAnswer.text).toMatch(
      /^Yes\. “Try the live demo” opens the app in a guest account/,
    )
    expect(statusOf((await page("/features")).html)).toContain(
      `Guest accounts: try the app with one click`,
    )
  })

  it("warns about public admin access and daily deletion before every privacy page’s demo list", async () => {
    for (const language of SITE_LANGUAGES) {
      const path = localePath(language, "/privacy")
      const { html } = await page(path)
      const warning = html.split('id="stores"')[1]?.split("<ul>")[0]
      expect(warning, path).toContain(
        "Anyone can open the demo’s admin panel and see your name, email address, IP address, " +
          "devices, sessions and group names",
      )
      expect(warning, path).toContain(
        "Uploaded profile pictures and files attached to notes stay hidden from the public demo " +
          "admin",
      )
      expect(warning, path).toContain("Use made-up details")
      expect(warning, path).toContain("We delete demo accounts and their data every day")
    }
  })

  it("explains who can restore a group in the bin after account deletion on every privacy page", async () => {
    for (const language of SITE_LANGUAGES) {
      const path = localePath(language, "/privacy")
      const { html } = await page(path)
      expect(html, path).toContain("still in the bin when your account is deleted for good")
      expect(html, path).toContain(
        "ownership passes to the group’s longest-standing admin with an active account",
      )
      expect(html, path).toContain(
        "The new owner can restore the group within 30 days of the group’s deletion",
      )
      expect(html, path).toContain(
        "If no admin has an active account, the group is deleted with your account",
      )
    }
  })

  it("says on every privacy page that an operator can open a read-only view that shows notes", async () => {
    for (const language of SITE_LANGUAGES) {
      const path = localePath(language, "/privacy")
      const { html } = await page(path)
      expect(html, path).toContain("a read-only view of the app as you see it, your notes included")
      expect(html, path).toContain("A view lasts at most 30 minutes")
      expect(html, path).toContain("audit log records when it starts and ends")
    }
  })

  it("says on every privacy page that a Telegram user ID is kept only if linked", async () => {
    for (const language of SITE_LANGUAGES) {
      const path = localePath(language, "/privacy")
      const { html } = await page(path)
      expect(html, path).toContain(
        "Your Telegram user ID (a number, not your phone number), only if you link Telegram. " +
          "Unlinking removes it.",
      )
    }
  })

  it("says on the privacy page that a guest account's cookie lasts a year from its last use", async () => {
    const { html } = await page("/privacy")

    expect(html).toContain(`two months, or for a guest account one year`)
    expect(html).toContain(`A guest account that stays empty is deleted after 7 days`)
  })

  it("says on the privacy page that ended sessions are deleted 90 days after last use", async () => {
    const { html } = await page("/privacy")

    expect(html).toContain(
      `Ended sessions (signed out or expired) are deleted 90 days after their last use.`,
    )
  })

  it("shows on each legal page the same day its sitemap entry carries", async () => {
    const day = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" })
    for (
      const [path, updated] of [
        ["/privacy", PRIVACY_HEAD.updated],
        ["/terms", TERMS_HEAD.updated],
        ["/docs/api", API_DOCS_HEAD.updated],
      ]
    ) {
      const { html } = await page(path)

      expect(html, path).toContain(`Last updated ${day.format(new Date(`${updated}T00:00:00Z`))}`)
    }
  })

  it("names the author and the sitemap's day under the hero of /compare, /pricing, /features and /admin", async () => {
    // /compare's day is when its rows were checked against the other products, so it says so.
    const word: Record<string, string> = { "/compare": "Checked" }
    const updated = Object.fromEntries(SITE_PAGES.map((entry) => [entry.path, entry.updated]))
    const day = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" })
    for (const path of ["/compare", "/pricing", "/features", "/admin"]) {
      const { html } = await page(path)
      const meta = html.match(/<p [^>]*data-e2e="page-hero-meta"[^>]*>([\s\S]*?)<\/p>/)?.[1]

      expect(meta, path).toContain(`By <a`)
      expect(hrefOf(linkNamed(meta ?? "", "Anton Shubin")), path).toBe("https://antonshubin.com")
      expect(meta, path).toContain(
        `${word[path] ?? "Updated"} <time datetime="${updated[path]}">` +
          `${day.format(new Date(`${updated[path]}T00:00:00Z`))}</time>`,
      )
      expect(html.indexOf("page-hero-meta"), path).toBeGreaterThan(
        html.indexOf("Try the live demo"),
      )
    }
  })

  it("dates each page's WebPage in its structured data with the day its sitemap entry carries", async () => {
    for (
      const { path, updated } of SITE_PAGES.filter(({ path }) =>
        ["/pricing", "/features", "/admin", "/privacy", "/terms", "/docs/api"].includes(path)
      )
    ) {
      const webPage = jsonLdGraph((await page(path)).html).find((entity) =>
        isType(entity, "WebPage")
      )

      expect(webPage, path).toMatchObject({
        "@id": `${site}${path}#webpage`,
        url: `${site}${path}`,
        dateModified: updated,
      })
    }
    const { html } = await page("/pricing")
    expect(jsonLdGraph(html).find((entity) => isType(entity, "WebPage"))).toMatchObject({
      author: { "@id": `${AUTHOR_URL}/#person` },
      about: { "@id": `${site}/#software` },
    })
  })

  it("points every page's canonical address at the path pages.ts lists, in its own language unless it has one", async () => {
    for (const { path, oneLanguage } of SITE_PAGES) {
      for (const language of SITE_LANGUAGES) {
        const address = localePath(language, path)
        const { html } = await page(address)
        expect(html, address).toContain(
          `<link rel="canonical" href="${site}${oneLanguage ? path : address}"`,
        )
      }
    }
  })

  it("draws no dated line on the home page, keeps the date out of /compare's lead and puts its disclosure under the byline", async () => {
    const { html: home } = await page("/")
    const { html: compare } = await page("/compare")

    expect(home).not.toContain("page-hero-meta")
    const hero = compare.slice(
      compare.indexOf(`data-e2e="page-hero"`),
      compare.indexOf(`data-e2e="page-hero-meta"`),
    )
    expect(hero).toContain("Here it is side by side with five other SaaS starters")
    expect(hero).not.toContain("<time")
    expect(hero).not.toContain("I am not neutral")
    const note = compare.slice(compare.indexOf(`data-e2e="page-hero-meta"`))
      .match(/<p [^>]*data-e2e="page-hero-note"[^>]*>([\s\S]*?)<\/p>/)?.[1]
    expect(note).toContain("I build Seed, so I am not neutral.")
    expect(note).toContain("A row out of date?")
  })

  it("takes each page's title and description in the page list from the page's own head", async () => {
    for (const { path, title, description } of SITE_PAGES) {
      const { html } = await page(path)

      expect(metaContent(html, "description"), path).toBe(description)
      const shown = html.match(/<title>([^<]*)<\/title>/)![1].replaceAll("&#39;", "'")
      expect(shown.startsWith(title), `${path}: ${shown}`).toBe(true)
    }
  })

  it("lists every public page in llms.txt with its title, address and description", async () => {
    const response = await handler(new Request(`${site}/llms.txt`), info)
    const text = await response.text()

    expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8")
    expect(text).toMatch(/^# Seed\n\n> Seed is a free, MIT-licensed SaaS starter/)
    for (const { path, title, description } of SITE_PAGES) {
      expect(text, path).toContain(`- [${title}](${site}${path}): ${description}\n`)
    }
    expect(text).toContain(`(${REPOSITORY_URL})`)
  })

  it("leaves the newsletter page out of llms.txt while subscriptions are off", async () => {
    const text = await (await withoutNewsletter(new Request(`${site}/llms.txt`), info)).text()

    expect(text).not.toContain(`${site}/subscribe)`)
    expect(text).toContain(`${site}/terms)`)
  })

  it("leaves the API reference out of llms.txt while the notes are off", async () => {
    const text = await (await withoutNotes(new Request(`${site}/llms.txt`), info)).text()

    expect(text).not.toContain(`${site}/docs/api)`)
    expect(text).toContain(`${site}/docs/${DOC_SLUGS[0]})`)
    expect(text).toContain(`${site}/terms)`)
  })

  it("names each AI search bot in robots.txt with the same rules as every other crawler", async () => {
    const text = await (await handler(new Request(`${site}/robots.txt`), info)).text()
    const rules = "Disallow: /subscribe/confirm\nDisallow: /unsubscribe\nAllow: /\n"

    for (const agent of ["*", "OAI-SearchBot", "PerplexityBot", "Claude-SearchBot", "Bingbot"]) {
      expect(text, agent).toContain(`User-agent: ${agent}\n${rules}`)
    }
    expect(text).not.toContain("Google-Extended")
    expect(text).not.toMatch(/Disallow: \/\n/)
    expect(text).toContain(`Sitemap: ${site}/video-sitemap.xml`)
  })

  it("lists the admin panel video on its page in the video sitemap", async () => {
    const response = await handler(new Request(`${site}/video-sitemap.xml`), info)
    const xml = await response.text()

    expect(response.headers.get("content-type")).toBe("application/xml; charset=utf-8")
    expect(xml).toMatch(new RegExp(`<loc>${site}/admin</loc>\\s*<video:video>`))
    expect(xml).toContain(`<video:content_loc>${site}/`)
    expect(xml).toContain(
      `<video:publication_date>2026-12-23T10:57:00.000Z</video:publication_date>`,
    )
    const durations = [...xml.matchAll(/<video:duration>(\d+)<\/video:duration>/g)].map((m) =>
      +m[1]
    )
    expect(durations).toEqual([HOME_VIDEO.seconds, ADMIN_VIDEO.seconds])
  })

  it("loads no tracker and no script of its own while analytics is off", async () => {
    for (const path of ["/", "/pricing", "/privacy"]) {
      const { html } = await page(path)
      expect(html, path).not.toContain("script.js")
      expect(html, path).not.toContain("/analytics.js")
    }
  })

  it("loads only its own analytics script, which carries the Umami tracker's address, website and host", async () => {
    const { html } = await page("/", withAnalytics)

    const own = html.match(/<script[^>]*src="\/analytics\.js"[^>]*>/)?.[0]
    expect(own).toContain(`data-umami-src="https://stats.example.com/script.js"`)
    expect(own).toContain(`data-umami-website-id="${UMAMI.websiteId}"`)
    expect(own).toContain(`data-umami-domains="www.example.com"`)
    expect(own).toContain(`data-spa-origin="${spa}"`)
    expect(own).toContain(`data-repository="${REPOSITORY_URL}"`)
    expect(own).toContain("defer")
    // `/analytics.js` asks for the tracker after the page has loaded, so the page has no tag for it.
    expect(html).not.toMatch(/<script[^>]*\ssrc="https:\/\/stats\.example\.com/)
  })

  it("leaves the tracker out of a page whose address carries a newsletter token", async () => {
    const { html } = await page("/unsubscribe?list=news&token=secret-token", withAnalytics)

    expect(html).not.toContain("script.js")
    expect(html).not.toContain("/analytics.js")
  })

  it("names the demo links of the header and the hero, the hire link and the newsletter form for Umami", async () => {
    const { html } = await page("/", withAnalytics)

    const tryDemo = html.match(/<a[^>]*data-e2e="site-try-demo"[^>]*>/)?.[0]
    expect(tryDemo).toContain(`data-umami-event="try-demo"`)
    expect(tryDemo).toContain(`data-umami-event-from="header"`)
    expect(hrefOf(html.match(/<a[^>]*data-e2e="home-founders"[^>]*>/)?.[0])).toBe("/for-founders")
    const heroDemo = html.match(/<a[^>]*data-e2e="home-try-demo"[^>]*>/)?.[0]
    expect(heroDemo).toContain(`data-umami-event-from="hero"`)
    expect(html.match(/<a[^>]*data-e2e="home-founders"[^>]*>/)?.[0]).toContain(
      `data-umami-event="founders-page"`,
    )
    expect(html.match(/<form[^>]*action="\/subscribe"[^>]*>/)?.[0]).toContain(
      `data-analytics-submit="newsletter-subscribe"`,
    )
  })

  it("says on the privacy page that visits are counted in a self-hosted Umami without cookies, and what it records", async () => {
    const { html } = await page("/privacy", withAnalytics)

    expect(html).toContain(`<h2 id="statistics">Visitor statistics</h2>`)
    expect(html).toContain("counts visits with Umami, which I host myself")
    expect(html).toContain("It sets no cookies")
    expect(html).toContain("If your browser sends Do Not Track, nothing is counted.")
    expect(html).not.toContain("There are no advertising cookies, no analytics")
    expect(html).not.toContain("The demo counts nothing.")
    expect(html).toContain("Umami runs on this website only, not in the demo")
    expect(html).toContain("no advertising cookies, no visitor analytics and no tracking.")
  })

  it("says on the privacy page that site searches are counted with nothing that identifies the visitor", async () => {
    const { html } = await page("/privacy", withAnalytics)

    expect(html).toContain(
      "It counts the searches made on this website too: the words searched for and how many " +
        "results they found, with nothing that identifies you.",
    )
    const statistics = html.slice(
      html.indexOf(`<h2 id="statistics">`),
      html.indexOf(`<h2 id="stores">`),
    )
    const stores = html.slice(
      html.indexOf(`<h2 id="stores">`),
      html.indexOf(`<h2 id="cookies">`),
    )
    expect(statistics).toContain("Umami")
    expect(statistics).toContain("searches made on this website")
    expect(stores).toContain("Daily counts of searches in the app&#39;s search palette")
    expect(stores).toContain("SEARCH_INSIGHTS=false")
  })

  it("says on the privacy page that no visits are counted while analytics is off", async () => {
    const { html } = await page("/privacy")

    expect(html).toContain("Neither this website nor the demo keeps visitor statistics.")
    expect(html).toContain("no advertising cookies, no visitor analytics and no tracking.")
    expect(html).not.toContain("Umami")
  })

  it("explains daily app search counts on the privacy page in every language even when website analytics is off", async () => {
    for (const language of SITE_LANGUAGES) {
      const path = localePath(language, "/privacy")
      const { html } = await page(path)
      const stores = html.slice(
        html.indexOf(`<h2 id="stores">`),
        html.indexOf(`<h2 id="cookies">`),
      )
      expect(html, path).not.toContain("Umami")
      expect(stores, path).toContain("Daily counts of searches in the app&#39;s search palette")
      expect(stores, path).toContain("lower case, without accents, whitespace collapsed")
      expect(stores, path).toContain("64 characters")
      expect(stores, path).toContain("how many sessions searched it")
      expect(stores, path).toContain("how many found no results")
      expect(stores, path).toContain("position 1, 2, 3, or 4 and beyond")
      expect(stores, path).toContain("shorter than 3 characters")
      expect(stores, path).toContain("e-mail address")
      expect(stores, path).toContain("phone number")
      expect(stores, path).toContain("6 digits in a row")
      expect(stores, path).toContain("No user ID, group ID, IP address or other person identifier")
      expect(stores, path).toContain("not part of a data export or account deletion")
      expect(stores, path).toContain("90 days")
      expect(stores, path).toContain("wiped every day in the public demo")
      expect(stores, path).toContain("separate from website visitor statistics")
      expect(stores, path).toContain("SEARCH_INSIGHTS=false")
    }
  })
})

describe("a demo on its own host (DEMO_ORIGIN)", () => {
  const demo = "https://demo.example.com"
  const withDemo = siteWith(() => true, { ...config, demoOrigin: demo, guestMode: false })

  for (
    const [guest, origin, target] of [
      [undefined, undefined, spa],
      ["", "", spa],
      ["true", undefined, spa],
      ["false", undefined, undefined],
      ["false", "", undefined],
      ["false", demo, demo],
      ["true", demo, demo],
    ]
  ) {
    it(`routes try links with GUEST_MODE=${guest} and DEMO_ORIGIN=${origin}`, async () => {
      const env = new Map(Object.entries({
        ENV: "prod",
        DOMAIN: "app.example.com",
        MPA_DOMAIN: "www.example.com",
        API_URL: config.apiUrl,
        GUEST_MODE: guest,
        DEMO_ORIGIN: origin,
      }))
      const app = siteWith(() => true, readMpaConfig(env))
      const links = await tryLinks(app)
      if (target) {
        expect(links).toContain(`${target}/try`)
        expect(links).toContain(`${target}/try?next=%2Fprofile%2Fsecurity`)
      } else {
        expect(links).toEqual([])
      }
    })
  }

  const closed = siteWith(() => true, { ...config, guestMode: false })

  it("offers signup without trial links or promises when guests are off", async () => {
    for (
      const path of [
        "/",
        "/features",
        "/features/sign-in",
        "/features/billing",
        "/compare",
        comparePath(COMPARE_PAGES[0].slug),
        "/for-founders",
        "/pricing",
        ...(isSiteLanguage("ar") ? ["/ar"] : []),
      ]
    ) {
      const { html, status } = await page(path, closed)
      expect(status, path).toBe(200)
      expect(
        html.match(
          /href="[^"]*\/try\b|try-demo|Try the live demo|without signing up|faq-try|Try in the demo|#demo-plans/g,
        ),
        path,
      ).toBeNull()
      expect(html.split(`href="${spa}/sign-up${path === "/ar" ? "?lang=ar" : ""}"`).length, path)
        .toBeGreaterThanOrEqual(3)
      expect(html.includes(`href="${spa}/sign-in"`), path).toBe(true)
    }
  })

  it("omits the secondary trial action when subscriptions and guests are off", async () => {
    const app = siteWith(() => false, { ...config, guestMode: false })
    const { html } = await page("/subscribe", app)
    expect(html.includes("newsletter-off-releases")).toBe(true)
    expect(html.includes("Try the live demo")).toBe(false)
  })

  it("redirects a plan POST to signup without guests or a demo", async () => {
    const response = await closed(
      new Request(`${site}/pricing`, {
        method: "POST",
        headers: { origin: site, "sec-fetch-site": "same-origin" },
        body: new URLSearchParams({ planId: PLANS[0].id }),
      }),
      info,
    )
    expect(response.status).toBe(303)
    expect(response.headers.get("location")).toBe(`${spa}/sign-up`)
  })

  /** Every link to a `/try`, on any host, of the home page and a feature page that names a screen. */
  async function tryLinks(app: typeof handler): Promise<string[]> {
    const hrefs: string[] = []
    for (const path of ["/", "/features/sign-in"]) {
      const { html } = await page(path, app)
      for (const [tag] of html.matchAll(/<a\b[^>]*>/g)) {
        const href = hrefOf(tag)?.replaceAll("&amp;", "&")
        if (href && new URL(href, site).pathname === "/try") hrefs.push(href)
      }
    }
    return hrefs
  }

  it("sends the header's, the hero's, the footer's and the feature page's try links to the demo", async () => {
    const { html } = await page("/", withDemo)
    expect(hrefOf(html.match(/<a[^>]*data-e2e="site-try-demo"[^>]*>/)?.[0])).toBe(`${demo}/try`)
    expect(hrefOf(html.match(/<a[^>]*data-e2e="home-try-demo"[^>]*>/)?.[0])).toBe(`${demo}/try`)
    const footer = html.slice(html.indexOf("<footer"))
    expect(hrefOf(linkNamed(footer, "Try the live demo"))).toBe(`${demo}/try`)

    const links = await tryLinks(withDemo)
    expect(links).toContain(`${demo}/try?next=%2Fprofile%2Fsecurity`)
    for (const href of links) expect(href).toMatch(new RegExp(`^${demo}/try(\\?|$)`))
  })

  it("keeps sign-in and sign-up on the app, since accounts live there", async () => {
    const { html } = await page("/", withDemo)
    expect(html).toContain(`href="${spa}/sign-in"`)
    expect(html).not.toContain(`href="${demo}/sign-in"`)
  })

  it("keeps every try link on the app's own /try while DEMO_ORIGIN is empty", async () => {
    const links = await tryLinks(handler)
    expect(links).toContain(`${spa}/try`)
    expect(links).toContain(`${spa}/try?next=%2Fprofile%2Fsecurity`)
    for (const href of links) expect(href).toMatch(new RegExp(`^${spa}/try(\\?|$)`))
  })

  it("sends a plan chosen without JavaScript to the demo's /try", async () => {
    const response = await withDemo(
      new Request(`${site}/pricing`, {
        method: "POST",
        headers: { origin: site, "sec-fetch-site": "same-origin" },
        body: new URLSearchParams({ planId: PLANS[0].id }),
      }),
      info,
    )

    expect(response.headers.get("location")).toBe(`${demo}/try`)
  })

  it("tells the analytics script the demo's origin, so a click on a try link counts as try-demo", async () => {
    const app = siteWith(() => true, { ...config, demoOrigin: demo, analytics: UMAMI })
    const { html } = await page("/", app)
    expect(html.match(/<script[^>]*src="\/analytics\.js"[^>]*>/)?.[0]).toContain(
      `data-demo-origin="${demo}"`,
    )
  })
})

describe("sign-up by invitation (SIGN_UP=invite)", () => {
  const demo = "https://demo.example.com"
  const invited = (demoOrigin = "") => {
    const env = new Map(Object.entries({
      ENV: "prod",
      DOMAIN: "app.example.com",
      MPA_DOMAIN: "www.example.com",
      API_URL: config.apiUrl,
      SIGN_UP: "invite",
      DEMO_ORIGIN: demoOrigin,
    }))
    return readMpaConfig(env)
  }
  const paths = [
    ...SITE_PAGES.map((entry) => entry.path),
    ...(isSiteLanguage("ar") ? ["/ar"] : []),
    "/subscribe",
    "/search?q=zzqqxx",
    "/no-such-page",
  ]

  /** The paths every link of `html` goes to, on any host. */
  const linkedPaths = (html: string) =>
    [...html.matchAll(/<a\b[^>]*>/g)].flatMap(([tag]) => {
      const href = hrefOf(tag)?.replaceAll("&amp;", "&")
      return href ? [new URL(href, site).pathname] : []
    })

  /** The link of `html` that clicks from `from` are counted on. */
  const linkFrom = (html: string, from: string) =>
    hrefOf(
      html.match(new RegExp(`<a\\b[^>]*data-umami-event-from="${from}"[^>]*>`))?.[0],
    )

  for (const newsletter of [true, false]) {
    it(`links no public page to /sign-up or /try, newsletter ${newsletter ? "on" : "off"}`, async () => {
      const app = siteWith(() => newsletter, invited())
      for (const path of paths) {
        const { html, status } = await page(path, app)
        // The subscribe page answers 503 while the newsletter is off.
        const off = !newsletter && path === "/subscribe" ? 503 : 200
        expect(status, path).toBe(path === "/no-such-page" ? 404 : off)
        const linked = linkedPaths(html)
        expect(linked.filter((to) => to === "/sign-up" || to === "/try"), path).toEqual([])
        // The search island's props carry links too, outside any <a>.
        expect(html.includes(`${spa}/sign-up`), path).toBe(false)
      }
    })
  }

  const invitation = "You need an invitation to create an account."

  it("explains invitations before the home hero's sign-in button", async () => {
    const { html } = await page("/", siteWith(() => true, invited()))
    expect(linkFrom(html, "header")).toBe(`${spa}/sign-in`)
    expect(linkFrom(html, "hero")).toBe(`${spa}/sign-in`)
    expect(html.slice(html.indexOf('id="hero"'), html.indexOf('data-umami-event-from="hero"')))
      .toContain(invitation)
  })

  it("replaces the default and comparison demo promises with the invitation requirement", async () => {
    const app = siteWith(() => true, invited())
    for (const path of ["/", "/compare"]) {
      const { html } = await page(path, app)
      const band = html.slice(html.indexOf('id="cta-title"'), html.lastIndexOf("</section>"))
      expect(band, path).toContain("Already have an account?")
      expect(band, path).toContain(invitation)
    }
  })

  it("keeps sign-in in the founders header and out of the booking offer", async () => {
    const { html } = await page("/for-founders", siteWith(() => true, invited()))
    expect(linkFrom(html, "header")).toBe(`${spa}/sign-in`)
    expect(linkFrom(html, "hero")).toBeUndefined()
  })

  it("keeps public sign-up available without an invitation notice", async () => {
    const app = siteWith(() => true, { ...config, guestMode: false, demoOrigin: undefined })
    for (const path of ["/", "/for-founders"]) {
      const { html } = await page(path, app)
      expect(linkFrom(html, "hero"), path).toBe(`${spa}/sign-up`)
      expect(html, path).not.toContain(invitation)
    }
  })

  it("keeps the demo on its own host and still links no page to /sign-up", async () => {
    const app = siteWith(() => true, invited(demo))
    for (const path of paths) {
      const { html } = await page(path, app)
      expect(html.includes(`${spa}/sign-up`), path).toBe(false)
    }
    const { html } = await page("/", app)
    expect(linkFrom(html, "header")).toBe(`${demo}/try`)
    expect(linkFrom(html, "hero")).toBe(`${demo}/try`)
    expect(html).not.toContain(invitation)
    expect(linkFrom((await page("/for-founders", app)).html, "hero")).toBe(`${demo}/try`)
  })

  it("redirects a plan POST to sign-in", async () => {
    const response = await siteWith(() => true, invited())(
      new Request(`${site}/pricing`, {
        method: "POST",
        headers: { origin: site, "sec-fetch-site": "same-origin" },
        body: new URLSearchParams({ planId: PLANS[0].id }),
      }),
      info,
    )
    expect(response.status).toBe(303)
    expect(response.headers.get("location")).toBe(`${spa}/sign-in`)
  })
})
