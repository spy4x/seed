import { describe, expect, it } from "vitest"
import { App, type ServeInfo } from "@spy4x/preact-server"
import { renderToString } from "preact-render-to-string"
import * as icons from "@spy4x/preact-icons"
import AppWrapper from "./routes/_app.tsx"
import Layout from "./routes/_layout.tsx"
import Admin from "./routes/[[lang]]/admin.tsx"
import Features from "./routes/[[lang]]/features.tsx"
import ForFounders from "./routes/[[lang]]/for-founders.tsx"
import BuiltWith from "./routes/[[lang]]/built-with.tsx"
import { handler as featurePage } from "./routes/[[lang]]/features/[slug].tsx"
import { handler as comparePage } from "./routes/[[lang]]/compare/[slug].tsx"
import Home from "./routes/index.tsx"
import { DEFAULT_LANGUAGE, localePath, siteTranslator } from "./languages.ts"
import { pageMiddleware } from "./middleware.ts"
import type { State } from "./utils.ts"
import { isSiteLanguage, type Language, LANGUAGES, SITE_LANGUAGES } from "@domain/identity"
import appAr from "@i18n/app/ar.ts"
import appDe from "@i18n/app/de.ts"
import appEn from "@i18n/app/en.ts"
import appEs from "@i18n/app/es.ts"
import appFr from "@i18n/app/fr.ts"
import appJa from "@i18n/app/ja.ts"
import appPtBr from "@i18n/app/pt-BR.ts"
import appRu from "@i18n/app/ru.ts"
import appZhCn from "@i18n/app/zh-CN.ts"

const config = {
  apiUrl: "http://api:8000",
  webAppOrigin: "https://www.example.com",
  apiOrigin: "https://app.example.com",
}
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
  // Before `/:lang`, which would take `admin` for a language.
  .route("/admin", { component: view(Admin) })
  .route("/:lang", { component: view(Home) })
  .route("/:lang/features", { component: view(Features) })
  .route("/:lang/for-founders", { component: view(ForFounders) })
  .route("/:lang/built-with", { component: view(BuiltWith) })
  .route("/:lang/admin", { component: view(Admin) })
  .get("/:lang/features/:slug", featurePage.GET!)
  .get("/:lang/compare/:slug", comparePage.GET!)
  .handler()

/** The page at `path`, as the website answers it. */
async function page(path: string): Promise<string> {
  const response = await handler(new Request(`${config.webAppOrigin}${path}`), info)
  expect(response.status, path).toBe(200)
  return await response.text()
}

/** The app's catalog of each language, where the conflict buttons' labels live. */
const APP_CATALOGS: Record<Language, Record<string, unknown>> = {
  ar: appAr,
  de: appDe,
  en: appEn,
  es: appEs,
  fr: appFr,
  ja: appJa,
  "pt-BR": appPtBr,
  ru: appRu,
  "zh-CN": appZhCn,
}

/** The website's texts that name the app's "Use the server's" conflict button. */
const CONFLICT_TEXTS = [
  `FeatureOffline.fact2`,
  `FeaturePageOffline.how1`,
  `FeaturePageOffline.conflictAnswer`,
] as const

/** The Arabic pages that draw arrows in their own content. */
const ARABIC_PAGES = [
  `/ar`,
  `/ar/features`,
  `/ar/admin`,
  `/ar/for-founders`,
  `/ar/built-with`,
  `/ar/compare/shipfast`,
]

/**
 * The class preact-icons gives a glyph that points along the reading direction; the built
 * stylesheet turns it into `transform: scaleX(-1)` under `dir="rtl"` (`vite.config.ts`).
 */
const MIRROR = `[&:dir(rtl)]:[transform:scaleX(-1)]`

/** Every sideways icon of preact-icons: its name ends in `Left` or `Right`. */
const SIDEWAYS_ICONS = Object.entries(icons).filter(([name]) => /^Icon\w*(Left|Right)$/.test(name))
  .map(([name, icon]) => [name, renderToString((icon as (props: object) => never)({}))] as const)

/** The drawing inside each sideways icon, as preact-icons renders it. */
const SIDEWAYS = SIDEWAYS_ICONS.map(([, svg]) => svg.replace(/^<svg[^>]*>|<\/svg>$/g, ``))

/** Every `<svg>` of `html` whose drawing is a sideways arrow, with its class. */
function sidewaysArrows(html: string): string[] {
  return [...html.matchAll(/<svg([^>]*)>([\s\S]*?)<\/svg>/g)]
    .filter(([, , inner]) => SIDEWAYS.includes(inner))
    .map(([, attributes]) =>
      (attributes.match(/class="([^"]*)"/)?.[1] ?? ``).replaceAll(`&amp;`, `&`)
    )
}

describe("the website in a right-to-left language", () => {
  it("gives every sideways icon of preact-icons the class that flips it in Arabic", () => {
    expect(SIDEWAYS_ICONS.length).toBeGreaterThan(0)
    for (const [name, svg] of SIDEWAYS_ICONS) {
      expect(svg.replaceAll(`&amp;`, `&`), name).toContain(MIRROR)
    }
  })

  it.skipIf(!isSiteLanguage(`ar`))(
    "draws every sideways arrow as an icon that flips in Arabic, and no text arrow",
    async () => {
      for (const path of ARABIC_PAGES) {
        const response = await handler(new Request(`${config.webAppOrigin}${path}`), info)
        const html = await response.text()

        expect(response.status, path).toBe(200)
        expect(html, path).toMatch(/<html lang="ar" dir="rtl"/)
        const arrows = sidewaysArrows(html)
        expect(arrows.length, path).toBeGreaterThan(0)
        for (const classes of arrows) {
          expect(classes.split(` `), path).toContain(MIRROR)
          // A second flip on top of the icon's own would point it back at the text.
          expect(classes, path).not.toMatch(/(^| )rtl:(-?scale-x|rotate)/)
        }
        // A text arrow never flips: the page draws its arrows as icons only.
        const textArrow = html.replace(/<script[\s\S]*?<\/script>/g, ``).match(/[^<>]{0,40}[←→]/)
        expect(textArrow?.[0], path).toBeUndefined()
      }
    },
  )

  it.skipIf(!isSiteLanguage(`ar`))(
    "keeps ⌘K in its order in Arabic, each Mac shortcut in a left-to-right <kbd>",
    async () => {
      for (const path of [`/ar/features`, `/ar/features/shortcuts`]) {
        const body = (await page(path)).replace(
          /<head>[\s\S]*?<\/head>|<script[\s\S]*?<\/script>/g,
          ``,
        )

        expect(body, path).toMatch(/<kbd\s+dir="ltr"[^>]*>⌘K<\/kbd>/)
        // A Command sign outside such a <kbd> would follow its key in a right-to-left sentence.
        expect(body.replace(/<kbd\s+dir="ltr"[^>]*>⌘\w+<\/kbd>/g, ``), path).not.toContain(`⌘`)
      }
    },
  )
})

describe("the website in every language", () => {
  const translations = SITE_LANGUAGES.filter((language) => language !== DEFAULT_LANGUAGE)

  it.skipIf(translations.length === 0)(
    "names the deploy's file store and backups in the page's language on /features/deploy",
    async () => {
      const english = siteTranslator(DEFAULT_LANGUAGE)
      for (const language of translations) {
        const html = await page(`/${language}/features/deploy`)
        const t = siteTranslator(language)

        for (
          const key of [`FeatureVisuals.serviceFiles`, `FeatureVisuals.serviceBackups`] as const
        ) {
          expect(html, language).toContain(`>${t.t(key)}</li>`)
          expect(html, language).not.toContain(english.t(key))
        }
      }
    },
  )

  it("names the conflict button the way the app labels it, in every language", () => {
    for (const language of LANGUAGES) {
      const label = APP_CATALOGS[language][`OfflineStatus.useServers`] as string
      const t = siteTranslator(language)

      for (const key of CONFLICT_TEXTS) expect(t.t(key), `${language} ${key}`).toContain(label)
    }
  })

  it("gives the /admin page's video the address of the page's own language", async () => {
    for (const language of SITE_LANGUAGES) {
      const path = localePath(language, `/admin`)
      const html = await page(path)
      const graph = [
        ...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g),
      ]
        .flatMap((match) => JSON.parse(match[1])[`@graph`] as Record<string, unknown>[])
      const video = graph.find((entity) => entity[`@type`] === `VideoObject`)

      expect(video?.[`@id`], language).toBe(`${config.webAppOrigin}${path}#video`)
    }
  })
})
