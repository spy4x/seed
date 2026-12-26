import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { CATALOG_DEFAULT_SETTINGS } from "@domain/catalog"
import type { AdminStatsResponse } from "@domain/identity"
import type { WebsiteStatsQuery } from "../../services/website-stats.ts"
import type { AdminModuleContext } from "./module.ts"
import {
  createAdminWebsiteStatsRoutes,
  STATS_ITEM_NOT_FOUND,
  statsAdminModule,
  type WebsiteStatsContext,
} from "./stats.ts"

const ITEM_ID = `019a3b1c-7d2e-7f00-8a00-00000000abcd`

const OFF = { state: `off` as const, missing: [] }

function app() {
  const queries: WebsiteStatsQuery[] = []
  const items: string[] = []
  const routes = createAdminWebsiteStatsRoutes({
    limit: (_c, next) => next(),
    read: (
      query,
    ) => (queries.push(query), Promise.resolve({ state: `off`, missing: [], activation: OFF })),
    readItem: (id) => (
      items.push(id),
        Promise.resolve(
          id === ITEM_ID ? { state: `ready`, views: 3, orderClicks: 1, sources: [] } : null,
        )
    ),
  })
  return { routes, queries, items }
}

const APP_ID = `019a3b1c-7d2e-7f00-8a00-00000000000a`
const WEBSITE_ID = `019a3b1c-7d2e-7f00-8a00-00000000000b`
const setup = (websiteId: string) => ({
  url: `https://stats.example.com`,
  token: `secret-token`,
  websiteId,
})

/**
 * The Stats module's answer over a context whose website and app halves are set up as given, with
 * an Umami that answers `events` for the website `up` names and 500 for any other.
 */
async function moduleAnswer(
  websiteStats: Partial<WebsiteStatsContext>,
  { demo = false, up = `` } = {},
) {
  const asked: string[] = []
  const own = globalThis.fetch
  globalThis.fetch = (input) => {
    const url = new URL(input instanceof Request ? input.url : input)
    asked.push(url.pathname)
    if (!url.pathname.includes(up)) return Promise.resolve(new Response(`no`, { status: 500 }))
    if (url.pathname.endsWith(`/metrics`)) {
      return Promise.resolve(Response.json([{ x: `signed-up`, y: 4 }]))
    }
    const totals = { pageviews: 0, visitors: 0, visits: 0, bounces: 0, totaltime: 0 }
    if (url.pathname.endsWith(`/stats`)) {
      return Promise.resolve(Response.json({ ...totals, comparison: totals }))
    }
    return Promise.resolve(Response.json({ pageviews: [], sessions: [] }))
  }
  try {
    const routes = statsAdminModule.routes({
      sql: () => Promise.resolve([]),
      limit: (_c: unknown, next: () => Promise<void>) => next(),
      catalog: { on: false, settings: CATALOG_DEFAULT_SETTINGS },
      demo,
      websiteStats: {
        setup: null,
        missing: [`MPA_UMAMI_WEBSITE_ID`],
        app: { setup: null, missing: [`SPA_UMAMI_WEBSITE_ID`] },
        itemPath: `/{slug}`,
        ...websiteStats,
      },
    } as unknown as AdminModuleContext)
    const answer: AdminStatsResponse = await (await routes.request(`/website-stats`)).json()
    return { answer, asked }
  } finally {
    globalThis.fetch = own
  }
}

describe(`the Stats module`, () => {
  it(`answers the app's steps while the website's half is off`, async () => {
    const { answer, asked } = await moduleAnswer(
      { app: { setup: setup(APP_ID), missing: [] } },
      { up: APP_ID },
    )
    expect(answer).toMatchObject({ state: `off`, activation: { state: `ready`, sample: false } })
    expect(asked).toEqual([`/api/websites/${APP_ID}/metrics`])
  })

  it(`keeps a failing website's state apart from the app's, each on its own website id`, async () => {
    const { answer, asked } = await moduleAnswer(
      { setup: setup(WEBSITE_ID), missing: [], app: { setup: setup(APP_ID), missing: [] } },
      { up: APP_ID },
    )
    expect(answer).toMatchObject({ state: `unreachable`, activation: { state: `ready` } })
    expect(asked.some((path) => path.includes(WEBSITE_ID))).toBe(true)
    expect(asked.filter((path) => path.includes(APP_ID)).length).toBe(1)
  })

  it(`keeps a ready website while the app's half fails`, async () => {
    const { answer } = await moduleAnswer(
      { setup: setup(WEBSITE_ID), missing: [], app: { setup: setup(APP_ID), missing: [] } },
      { up: WEBSITE_ID },
    )
    expect(answer).toMatchObject({ state: `ready`, activation: { state: `unreachable` } })
  })

  it(`shows sample steps in a demo`, async () => {
    const { answer, asked } = await moduleAnswer({}, { demo: true })
    expect(answer).toMatchObject({ state: `off`, activation: { state: `ready`, sample: true } })
    expect(asked).toEqual([])
  })
})

describe(`GET /website-stats`, () => {
  it(`passes the period, the chart's source and a refresh to Stats`, async () => {
    const { routes, queries } = app()
    const response = await routes.request(`/website-stats?days=7&source=zalo-a&fresh=1`)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ state: `off`, missing: [], activation: OFF })
    expect(queries).toEqual([{ days: 7, source: `zalo-a`, fresh: true }])
  })

  it(`reads 30 days, every source and the shared copy for anything else`, async () => {
    const { routes, queries } = app()
    await routes.request(`/website-stats?days=365&source=&fresh=yes`)
    await routes.request(`/website-stats`)
    expect(queries).toEqual([
      { days: 30, source: null, fresh: false },
      { days: 30, source: null, fresh: false },
    ])
  })
})

describe(`GET /website-stats/items/:id`, () => {
  it(`answers the item's numbers, reading it by its id in lower case`, async () => {
    const { routes, items } = app()
    const response = await routes.request(`/website-stats/items/${ITEM_ID.toUpperCase()}`)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ state: `ready`, views: 3, orderClicks: 1, sources: [] })
    expect(items).toEqual([ITEM_ID])
  })

  it(`answers 404 for an unknown item, and for an id that is no UUID without reading it`, async () => {
    const { routes, items } = app()
    const unknown = await routes.request(
      `/website-stats/items/019a3b1c-7d2e-7f00-8a00-000000000000`,
    )
    expect(unknown.status).toBe(404)
    expect(JSON.stringify(await unknown.json())).toContain(STATS_ITEM_NOT_FOUND)
    const malformed = await routes.request(`/website-stats/items/..%2Fsecrets`)
    expect(malformed.status).toBe(404)
    expect(items).toEqual([`019a3b1c-7d2e-7f00-8a00-000000000000`])
  })
})
