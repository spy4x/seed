import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { App } from "@spy4x/preact-server"
import { options } from "preact"
import type { Catalog } from "@spy4x/platform/universal/i18n"
import AppWrapper from "./routes/_app.tsx"
import Home from "./routes/index.tsx"
import { handler as subscribe } from "./routes/[[lang]]/subscribe/index.ts"
import { pageMiddleware } from "./middleware.ts"
import { SITE_ICON, SITE_NAME } from "./brand.ts"
import { localePath, SITE_LANGUAGES, siteTranslator } from "./languages.ts"
import type { State } from "./utils.ts"
import siteEn from "@i18n/site/en.ts"
import siteRu from "@i18n/site/ru.ts"
import siteEs from "@i18n/site/es.ts"
import siteDe from "@i18n/site/de.ts"
import sitePtBr from "@i18n/site/pt-BR.ts"
import siteAr from "@i18n/site/ar.ts"
import siteFr from "@i18n/site/fr.ts"
import siteJa from "@i18n/site/ja.ts"
import siteZhCn from "@i18n/site/zh-CN.ts"

/**
 * A product built on Seed sets `PRODUCT_NAME` in `libs/domain/brand.ts`, which `SITE_NAME` equals, to
 * rename its newsletter.
 * The name is a module constant that equals "Seed" here, so a rendered page cannot tell it
 * from a literal "Seed". The catalog test makes sure no newsletter message spells a name; the
 * render tests make sure the pages fill the name into the neutral wording.
 */

const CATALOGS: Record<string, Catalog> = {
  en: siteEn,
  ru: siteRu,
  es: siteEs,
  de: siteDe,
  "pt-BR": sitePtBr,
  ar: siteAr,
  fr: siteFr,
  ja: siteJa,
  "zh-CN": siteZhCn,
}

/** The components whose words the newsletter's pages and the footer form show. */
const NEWSLETTER_KEYS =
  /^(NewsletterPage|NewsletterOff|NewsletterForm|FooterNewsletter|SubscribeForm|SubscribeFailure|SubscriptionConfirm|Unsubscribe)\./

const config = {
  apiUrl: "http://api:8000",
  webAppOrigin: "https://www.example.com",
  apiOrigin: "https://app.example.com",
}
const info = {
  remoteAddr: { transport: "tcp", hostname: "192.0.2.7", port: 4000 },
  completed: Promise.resolve(),
} as Deno.ServeHandlerInfo<Deno.NetAddr>
const ticketApi = () => Promise.resolve(Response.json({ ticket: "page-ticket" }))
const view = (component: unknown) => component as Parameters<App<State>["appWrapper"]>[0]

function siteWith(newsletter: () => boolean) {
  return new App<State>()
    .use(pageMiddleware(config, ticketApi, newsletter))
    .appWrapper(view(AppWrapper))
    .route("/", { component: view(Home) })
    .get("{/:lang}?/subscribe", subscribe.GET!)
    .handler()
}

async function html(path: string, newsletter = true): Promise<string> {
  const response = await siteWith(() => newsletter)(
    new Request(`${config.webAppOrigin}${path}`, { headers: { accept: "text/html" } }),
    info,
  )
  return await response.text()
}

/** What a reader sees of `markup`: its tags dropped and its whitespace collapsed. */
function text(markup: string): string {
  return markup.replace(/<[^>]+>/g, " ").replace(/&#x27;|&#39;/g, "'").replace(/\s+/g, " ").trim()
}

it("shows the product icon in the header, newsletter and footer", async () => {
  const previous = options.vnode
  options.vnode = (node) => {
    if (node.type === SITE_ICON) node.type = () => "Alternate product icon"
    previous?.(node)
  }
  try {
    const page = await html("/subscribe")
    for (const tag of ["header", "main", "footer"]) {
      const region = page.match(new RegExp(`<${tag}\\b[^>]*>(.*?)</${tag}>`, "s"))?.[1]
      expect(region?.includes("Alternate product icon"), tag).toBe(true)
    }
  } finally {
    options.vnode = previous
  }
})

it("keeps the test file count dynamic in every translation and plural form", () => {
  for (const language of SITE_LANGUAGES) {
    const message = CATALOGS[language]["TwoPaths.tests"]
    if (typeof message === "string") throw new Error(`${language} needs plural forms`)
    for (const form of new Intl.PluralRules(language).resolvedOptions().pluralCategories) {
      const label = `${language} ${form}`
      expect(message[form], label).not.toMatch(/\p{Nd}/u)
      // Arabic expresses one and two in words.
      if (language === "ar" && (form === "one" || form === "two")) continue
      expect(message[form], label).toContain("{count}")
    }
  }
})

describe("the newsletter under another product's name", () => {
  for (const [language, catalog] of Object.entries(CATALOGS)) {
    it(`spells no product name in a newsletter message, so SITE_NAME fills it (${language})`, () => {
      const named = Object.entries(catalog)
        .filter(([key]) => NEWSLETTER_KEYS.test(key))
        .filter(([, message]) => /\bSeed\b/.test(JSON.stringify(message)))
        .map(([key]) => key)

      expect(named).toEqual([])
    })
  }

  for (const language of SITE_LANGUAGES) {
    it(`shows the product's name in the subscribe page's title, brand mark and heading (${language})`, async () => {
      const t = siteTranslator(language)
      const page = await html(localePath(language, "/subscribe"))

      expect(page).toContain(
        `<title>${t.t(`NewsletterPage.subscribeTitle`, { site: SITE_NAME })}</title>`,
      )
      const about = page.match(/<section\b[^>]*aria-label="[^"]*"[^>]*>[\s\S]*?<\/section>/)?.[0]
      expect(text(about ?? "")).toMatch(
        new RegExp(`^${SITE_NAME} ${t.t(`NewsletterPage.heading`, { site: SITE_NAME })} `),
      )
    })
  }

  it("shows the product's name on the page shown while the newsletter is off", async () => {
    const page = await html("/subscribe", false)

    expect(page).toMatch(new RegExp(`<h1\\b[^>]*>The ${SITE_NAME} newsletter</h1>`))
  })

  it("fills the product's name into the footer's newsletter line on the home page", async () => {
    const page = await html("/")

    const news = page.match(/<section\b[^>]*aria-labelledby="footer-news"[^>]*>[\s\S]*?<\/p>/)?.[0]
    expect(text(news ?? "")).toContain(
      siteTranslator(`en`).t(`FooterNewsletter.lead`, { site: SITE_NAME }),
    )
  })
})
