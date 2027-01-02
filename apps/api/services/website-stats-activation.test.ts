import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { UmamiMetric, UmamiWebsiteRead } from "@spy4x/integrations/umami"
import { APP_STATS_SETTINGS, WEBSITE_STATS_SETTINGS } from "@domain/identity"
import {
  createWebsiteStats,
  readWebsiteStatsSetup,
  STATS_CACHE_MS,
  type UmamiReads,
  type WebsiteStatsDependencies,
} from "./website-stats.ts"

const WEBSITE = {
  url: `https://stats.example.com`,
  token: `secret-token`,
  websiteId: `019a3b1c-7d2e-7f00-8a00-00000000000b`,
}
const APP = { ...WEBSITE, websiteId: `019a3b1c-7d2e-7f00-8a00-00000000000a` }
const NOW = Date.parse(`2026-10-28T12:00:00Z`)

/** Umami's order, not the screen's, with an event Stats does not know. */
const EVENTS: UmamiMetric[] = [
  { x: `upgraded`, y: 6 },
  { x: `first-note`, y: 54 },
  { x: `trial-started`, y: 12 },
  { x: `something-else`, y: 99 },
  { x: `signed-up`, y: 120 },
  { x: `invited-member`, y: 18 },
]

/** A fake Umami that answers `world.events`, fails with `world.status`, and records each read. */
function service(overrides: Partial<WebsiteStatsDependencies> = {}) {
  const world = {
    events: EVENTS,
    /** `200` answers; `null` is an outage; anything else is a refusal. */
    status: 200 as number | null,
    check: `token` as `token` | `website`,
  }
  const calls: UmamiWebsiteRead[] = []
  const unused = () => Promise.reject(new Error(`the funnel reads events only`))
  const umami: UmamiReads = {
    check: () => Promise.resolve({ success: false, output: null, error: ``, problem: world.check }),
    metrics: (options) => {
      calls.push(options)
      return Promise.resolve(
        world.status === 200
          ? { success: true, output: world.events, error: `` }
          : { success: false, output: null, error: `failed`, status: world.status },
      )
    },
    stats: unused,
    pageviews: unused,
    eventValues: unused,
  }
  let now = NOW
  const stats = createWebsiteStats({
    setup: WEBSITE,
    missing: [],
    app: { setup: APP, missing: [], demo: false },
    sources: () => Promise.resolve([]),
    items: null,
    umami,
    now: () => now,
    log: () => {},
    ...overrides,
  })
  return { stats, world, calls, later: (ms: number) => (now += ms) }
}

const QUERY = { days: 30, fresh: false } as const

async function ready(answer: ReturnType<ReturnType<typeof createWebsiteStats>[`activation`]>) {
  const value = await answer
  if (value.state !== `ready`) throw new Error(value.state)
  return value
}

const rows = (steps: { step: string; count: number; share: number | null }[]) =>
  steps.map(({ step, count, share }) => [step, count, share])

describe(`the app's Stats settings`, () => {
  it(`names the app's website setting, not the public website's`, () => {
    const env = { get: (name: string) => name === `UMAMI_API_URL` ? WEBSITE.url : undefined }
    expect(readWebsiteStatsSetup(env, APP_STATS_SETTINGS)).toEqual({
      setup: null,
      missing: [`UMAMI_API_TOKEN`, `SPA_UMAMI_WEBSITE_ID`],
    })
    expect(readWebsiteStatsSetup(env, WEBSITE_STATS_SETTINGS).missing).toEqual([
      `UMAMI_API_TOKEN`,
      `MPA_UMAMI_WEBSITE_ID`,
    ])
  })
})

describe(`the activation steps`, () => {
  it(`answers off, naming only the missing settings, without asking Umami`, async () => {
    const { stats, calls } = service({
      app: { setup: null, missing: [`SPA_UMAMI_WEBSITE_ID`], demo: false },
    })
    expect(await stats.activation(QUERY)).toEqual({
      state: `off`,
      missing: [`SPA_UMAMI_WEBSITE_ID`],
    })
    expect(calls).toEqual([])
  })

  it(`shows sample numbers in a demo with a setting missing, bigger for longer periods`, async () => {
    const { stats, calls } = service({
      app: { setup: null, missing: [`SPA_UMAMI_WEBSITE_ID`], demo: true },
    })
    const counts: number[][] = []
    for (const days of [7, 30, 90] as const) {
      const answer = await ready(stats.activation({ days, fresh: false }))
      expect(answer).toMatchObject({ sample: true, stale: false })
      counts.push(answer.steps.map((step) => step.count))
    }
    expect(counts).toEqual([
      [32, 15, 6, 3, 1],
      [120, 54, 23, 11, 4],
      [340, 158, 66, 31, 11],
    ])
    for (const period of counts) {
      expect(period).toEqual([...period].sort((a, b) => b - a))
      expect(period.at(-1)).toBeGreaterThan(0)
    }
    expect(counts[0][0]).toBeLessThan(counts[1][0])
    expect(counts[1][0]).toBeLessThan(counts[2][0])
    expect(calls).toEqual([])
  })

  it(`shows real numbers in a demo with every setting`, async () => {
    const { stats } = service({ app: { setup: APP, missing: [], demo: true } })
    const answer = await ready(stats.activation(QUERY))
    expect(answer.sample).toBe(false)
    expect(answer.steps[0].count).toBe(120)
  })

  it(`answers the five steps in their order with each share of sign-ups`, async () => {
    const { stats, calls } = service()
    const answer = await ready(stats.activation(QUERY))
    expect(rows(answer.steps)).toEqual([
      [`signed-up`, 120, 100],
      [`first-note`, 54, 45],
      [`invited-member`, 18, 15],
      [`trial-started`, 12, 10],
      [`upgraded`, 6, 5],
    ])
    expect(answer).toMatchObject({ updatedAt: new Date(NOW).toISOString(), stale: false })
    // The app's website, not the public one, over the period's UTC days.
    expect(calls).toEqual([{
      baseUrl: APP.url,
      token: APP.token,
      websiteId: APP.websiteId,
      startAt: Date.parse(`2026-09-29T00:00:00Z`),
      endAt: NOW,
      type: `event`,
    }])
    expect(JSON.stringify(answer)).not.toContain(APP.token)
  })

  it(`counts a missing event as 0`, async () => {
    const { stats, world } = service()
    world.events = [{ x: `signed-up`, y: 3 }, { x: `first-note`, y: 1 }]
    expect(rows((await ready(stats.activation(QUERY))).steps)).toEqual([
      [`signed-up`, 3, 100],
      [`first-note`, 1, 33.3],
      [`invited-member`, 0, 0],
      [`trial-started`, 0, 0],
      [`upgraded`, 0, 0],
    ])
  })

  it(`has no share without sign-ups and keeps the counts`, async () => {
    const { stats, world } = service()
    world.events = [{ x: `first-note`, y: 4 }]
    expect(rows((await ready(stats.activation(QUERY))).steps)).toEqual([
      [`signed-up`, 0, null],
      [`first-note`, 4, null],
      [`invited-member`, 0, null],
      [`trial-started`, 0, null],
      [`upgraded`, 0, null],
    ])
  })

  it(`lets a later step pass 100% of sign-ups`, async () => {
    const { stats, world } = service()
    world.events = [{ x: `signed-up`, y: 2 }, { x: `first-note`, y: 5 }]
    expect((await ready(stats.activation(QUERY))).steps[1].share).toBe(250)
  })

  it(`keeps the last numbers, marked stale, while Umami is down`, async () => {
    const { stats, world, later } = service()
    const first = await ready(stats.activation(QUERY))
    world.status = null
    later(STATS_CACHE_MS)
    expect(await stats.activation(QUERY)).toEqual({ ...first, stale: true })
  })

  it(`answers unreachable for a period with no kept copy`, async () => {
    const { stats, world } = service()
    await stats.activation(QUERY)
    world.status = null
    expect(await stats.activation({ days: 7, fresh: false })).toEqual({ state: `unreachable` })
  })

  for (
    const [name, status, check, state] of [
      [`a refused token`, 401, `token`, `token-refused`],
      [`an unknown website`, 404, `website`, `unknown-website`],
    ] as const
  ) {
    it(`names ${name}, even with a kept copy`, async () => {
      const { stats, world, later } = service()
      await stats.activation(QUERY)
      world.status = status
      world.check = check
      later(STATS_CACHE_MS)
      expect(await stats.activation(QUERY)).toEqual({ state })
    })
  }

  it(`asks Umami again only after five minutes or for a refresh`, async () => {
    const { stats, calls, later } = service()
    await stats.activation(QUERY)
    later(STATS_CACHE_MS - 1)
    await stats.activation(QUERY)
    expect(calls.length).toBe(1)
    await stats.activation({ ...QUERY, fresh: true })
    expect(calls.length).toBe(2)
  })
})
