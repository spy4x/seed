/**
 * The website's links that make an account carry a translated page's language, so the app opens in
 * it (https://github.com/spy4x/seed/issues/3194).
 */
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { App, registerIslands } from "@spy4x/preact-server"
import { PLANS } from "@domain/billing"
import { SITE_LANGUAGES } from "@domain/identity"
import SiteSearchIsland from "./islands/site-search.tsx"
import { languageMiddleware, pageMiddleware } from "./middleware.ts"
import AppWrapper from "./routes/_app.tsx"
import Layout from "./routes/_layout.tsx"
import { handler as featurePage } from "./routes/[[lang]]/features/[slug].tsx"
import Pricing, { handler as pricing } from "./routes/[[lang]]/pricing.tsx"
import Home from "./routes/index.tsx"
import type { MpaConfig } from "./config.ts"
import type { State } from "./utils.ts"

// Registered as the build does, so a page carries the search palette's commands.
registerIslands({ "./islands/site-search.tsx": { default: SiteSearchIsland } })

const site = `https://www.example.com`
const spa = `https://app.example.com`
const demo = `https://demo.example.com`
const config = { apiUrl: `http://api:8000`, webAppOrigin: site, apiOrigin: spa }
const info = {
  remoteAddr: { transport: `tcp`, hostname: `192.0.2.7`, port: 4000 },
  completed: Promise.resolve(),
} as Deno.ServeHandlerInfo<Deno.NetAddr>

const view = (component: unknown) => component as Parameters<App<State>[`appWrapper`]>[0]

function siteWith(siteConfig: MpaConfig) {
  const ticket = () => Promise.resolve(Response.json({ ticket: `page-ticket` }))
  const localized = { middlewares: [languageMiddleware] }
  return new App<State>()
    .use(pageMiddleware(siteConfig, ticket, () => true))
    .appWrapper(view(AppWrapper))
    .layout(`*`, view(Layout))
    .route(`/`, { component: view(Home) })
    .route(`{/:lang}?/features/:slug`, { handler: featurePage }, localized)
    .route(`{/:lang}?/pricing`, { component: view(Pricing), handler: pricing }, localized)
    .route(`/:lang`, { component: view(Home) }, localized)
    .handler()
}

/**
 * Every address of the app's sign-in, sign-up and `/try` on the page at `path`, in an `<a>` or in
 * the search palette's commands, sorted and without repeats.
 */
async function accountLinks(app: ReturnType<typeof siteWith>, path: string): Promise<string[]> {
  const response = await app(new Request(`${site}${path}`), info)
  expect(response.status, path).toBe(200)
  const html = (await response.text()).replaceAll(`&amp;`, `&`).replaceAll(`\\u0026`, `&`)
  const links = html.matchAll(
    /https:\/\/(?:app|demo)\.example\.com\/(?:sign-in|sign-up|try)\b[\w?=&%.-]*/g,
  )
  return [...new Set([...links].map(([link]) => link))].sort()
}

function planRequest(path: string) {
  return new Request(`${site}${path}`, {
    method: `POST`,
    headers: { origin: site, "sec-fetch-site": "same-origin" },
    body: new URLSearchParams({ planId: PLANS[0].id }),
  })
}

/** Where a plan chosen without JavaScript on the pricing page at `path` sends the visitor. */
async function chosenPlan(app: ReturnType<typeof siteWith>, path: string): Promise<string | null> {
  const response = await app(planRequest(path), info)
  expect(response.status).toBe(303)
  return response.headers.get(`location`)
}

describe(`the language of the website's links into the app`, () => {
  const next = `next=%2Fprofile%2Fsecurity`
  const cases = [
    {
      name: `guests on`,
      app: siteWith(config),
      english: [`${spa}/sign-in`, `${spa}/sign-up`, `${spa}/try`, `${spa}/try?${next}`],
      german: [
        `${spa}/sign-in`,
        `${spa}/sign-up?lang=de`,
        `${spa}/try?lang=de`,
        `${spa}/try?${next}&lang=de`,
      ],
      plan: `${spa}/try`,
    },
    {
      name: `guests off`,
      app: siteWith({ ...config, guestMode: false }),
      english: [`${spa}/sign-in`, `${spa}/sign-up`],
      german: [`${spa}/sign-in`, `${spa}/sign-up?lang=de`],
      plan: `${spa}/sign-up`,
    },
    {
      name: `a demo on its own host`,
      app: siteWith({ ...config, demoOrigin: demo }),
      english: [`${spa}/sign-in`, `${spa}/sign-up`, `${demo}/try`, `${demo}/try?${next}`],
      german: [
        `${spa}/sign-in`,
        `${spa}/sign-up?lang=de`,
        `${demo}/try?lang=de`,
        `${demo}/try?${next}&lang=de`,
      ],
      plan: `${demo}/try`,
    },
  ]

  for (const { name, app, english, german, plan } of cases) {
    const linksOf = async (paths: string[]) =>
      [...new Set((await Promise.all(paths.map((path) => accountLinks(app, path)))).flat())].sort()

    const germanPages = [`/de`, `/de/features/sign-in`]
    if (SITE_LANGUAGES.includes(`de`)) {
      it(`carries German from a German page's links and pricing form, ${name}`, async () => {
        expect(await linksOf(germanPages)).toEqual([...german].sort())
        expect(await chosenPlan(app, `/de/pricing`)).toBe(`${plan}?lang=de`)
      })
    } else {
      it(`returns 404 for unavailable German pages and the pricing form, ${name}`, async () => {
        for (const path of germanPages) {
          expect((await app(new Request(`${site}${path}`), info)).status, path).toBe(404)
        }
        expect((await app(planRequest(`/de/pricing`), info)).status, `/de/pricing`).toBe(404)
      })
    }

    it(`carries no language from an English page, ${name}`, async () => {
      expect(await linksOf([`/`, `/features/sign-in`])).toEqual([...english].sort())
      expect(await chosenPlan(app, `/pricing`)).toBe(plan)
    })
  }
})
