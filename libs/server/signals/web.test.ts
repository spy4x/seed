/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { rate, readWebSetup, readWebSignals, type WebSetup } from "./web.ts"

const BASE = `https://umami.example.com`
const TOKEN = `umami-test-token`
const WEBSITE = `0193a5b0-0000-7000-8000-000000000001`
const NOW = new Date(`2026-12-02T00:00:00.000Z`)
const DAY = 86_400_000

/** Umami's answers as recorded from a real instance on 2026-12-02, trimmed to a few rows. */
const RECORDED = {
  stats: {
    pageviews: 607,
    visitors: 584,
    visits: 586,
    bounces: 575,
    totaltime: 2020,
    comparison: { pageviews: 29, visitors: 27, visits: 27, bounces: 21, totaltime: 250 },
  },
  path: [{ x: `/`, y: 7 }, { x: `/de/blog`, y: 7 }, { x: `/pt-BR/blog`, y: 7 }],
  event: [{ x: `internal-link`, y: 10 }, { x: `github`, y: 2 }, { x: `not-found`, y: 2 }],
  goal: [{ x: `try-demo`, y: 8 }],
  missing: [{ value: `/contact`, total: 1 }, { value: `/submit`, total: 1 }],
  empty: [],
}

/** One request the fake Umami saw. */
interface Seen {
  url: URL
  auth: string | null
}

/**
 * A fake Umami that answers the recorded bodies, routed by path and `type`; `fail` names the
 * metric types (or `stats`, or `missing` for the event values) it answers with a 500 instead, and
 * `missing` replaces the recorded event values.
 */
function umami(
  goal: string | null,
  fail: string[] = [],
  missing: { value: string; total: number }[] = RECORDED.missing,
): { setup: WebSetup; seen: Seen[] } {
  const seen: Seen[] = []
  const fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input))
    seen.push({ url, auth: new Headers(init?.headers).get(`Authorization`) })
    const kind = url.pathname.endsWith(`/stats`)
      ? `stats`
      : url.pathname.endsWith(`/event-data/values`)
      ? `missing`
      : url.searchParams.has(`event`)
      ? `goal`
      : url.searchParams.get(`type`) ?? ``
    if (fail.includes(kind)) {
      return Promise.resolve(Response.json({ error: `boom` }, { status: 500 }))
    }
    const body = kind === `missing`
      ? missing
      : RECORDED[kind as keyof typeof RECORDED] ?? RECORDED.empty
    return Promise.resolve(Response.json(body))
  }
  return { setup: { baseUrl: BASE, token: TOKEN, websiteId: WEBSITE, goal, fetch }, seen }
}

/** Collects what a read passed to `fail`. */
function failures(): { fail: (reason: string) => void; failed: string[] } {
  const failed: string[] = []
  return { fail: (reason) => failed.push(reason), failed }
}

const env = (values: Record<string, string>) => ({ get: (name: string) => values[name] })

Deno.test(`is off until the Umami address, token and website id are all set`, () => {
  const all = {
    UMAMI_API_URL: BASE,
    UMAMI_API_TOKEN: TOKEN,
    MPA_UMAMI_WEBSITE_ID: WEBSITE,
  }
  expect(readWebSetup(env(all))).toEqual({
    baseUrl: BASE,
    token: TOKEN,
    websiteId: WEBSITE,
    goal: null,
  })
  expect(readWebSetup(env({ ...all, SIGNALS_GOAL_EVENT: `try-demo` }))?.goal).toBe(`try-demo`)
  for (const name of Object.keys(all)) {
    expect(readWebSetup(env({ ...all, [name]: ` ` })), name).toBeNull()
  }
})

Deno.test(`reads totals and the period before for the period, 7 and 28 days, and breakdowns from 7 days`, async () => {
  const { setup } = umami(null)
  const { fail, failed } = failures()
  const web = await readWebSignals(setup, 1, NOW, fail)
  expect(failed).toEqual([])
  expect(web.windows.map((window) => window.days)).toEqual([1, 7, 28])
  const [day, week, month] = web.windows
  expect(day.totals).toEqual({
    pageviews: 607,
    visitors: 584,
    visits: 586,
    bounces: 575,
    totaltime: 2020,
  })
  expect(day.previous).toEqual(RECORDED.stats.comparison)
  expect(day.breakdowns).toBeUndefined()
  expect(Object.keys(week.breakdowns!)).toEqual([
    `pages`,
    `referrers`,
    `entryPages`,
    `exitPages`,
    `events`,
    `missingPages`,
  ])
  expect(week.breakdowns!.pages).toEqual([
    { value: `/`, count: 7 },
    { value: `/de/blog`, count: 7 },
    { value: `/pt-BR/blog`, count: 7 },
  ])
  expect(month.breakdowns!.events![2]).toEqual({ value: `not-found`, count: 2 })
})

Deno.test(`a period of 7 days is read once, not twice`, async () => {
  const { setup } = umami(null)
  const web = await readWebSignals(setup, 7, NOW, failures().fail)
  expect(web.windows.map((window) => window.days)).toEqual([7, 28])
})

Deno.test(`asks each window from its own start to now, with the token only to the configured Umami`, async () => {
  const { setup, seen } = umami(`try-demo`)
  await readWebSignals(setup, 1, NOW, failures().fail)
  // 3 totals, 3 goals, and 5 breakdowns and the missing pages for each of 2 windows.
  expect(seen.length).toBe(18)
  for (const request of seen) {
    expect(request.url.origin).toBe(BASE)
    expect(request.url.pathname.startsWith(`/api/websites/${WEBSITE}/`)).toBe(true)
    expect(request.auth).toBe(`Bearer ${TOKEN}`)
    expect(request.url.searchParams.get(`endAt`)).toBe(String(NOW.getTime()))
  }
  const starts = new Set(seen.map((request) => Number(request.url.searchParams.get(`startAt`))))
  expect([...starts].sort()).toEqual(
    [NOW.getTime() - 28 * DAY, NOW.getTime() - 7 * DAY, NOW.getTime() - DAY].sort(),
  )
})

Deno.test(`counts the goal event and its rate per visitor, and 0 when Umami has no row for it`, async () => {
  const web = await readWebSignals(umami(`try-demo`).setup, 1, NOW, failures().fail)
  expect(web.goal).toBe(`try-demo`)
  expect(web.windows[0].goal).toBe(8)
  expect(web.windows[0].goalRate).toBe(0.0137)
  const other = await readWebSignals(umami(`sign-up`).setup, 1, NOW, failures().fail)
  expect(other.windows[0].goal).toBe(0)
  expect(other.windows[0].goalRate).toBe(0)
})

Deno.test(`without a goal it asks no goal and shows none`, async () => {
  const { setup, seen } = umami(null)
  const web = await readWebSignals(setup, 1, NOW, failures().fail)
  expect(seen.some((request) => request.url.searchParams.has(`event`))).toBe(false)
  expect(web.windows.every((window) => window.goal === null && window.goalRate === null))
    .toBe(true)
})

Deno.test(`a read Umami refuses leaves its numbers out, is passed to fail, and never throws`, async () => {
  const { setup } = umami(`try-demo`, [`stats`, `referrer`])
  const { fail, failed } = failures()
  const web = await readWebSignals(setup, 1, NOW, fail)
  expect(web.windows[0].totals).toBeNull()
  expect(web.windows[0].previous).toBeNull()
  expect(web.windows[0].goal).toBe(8)
  expect(web.windows[0].goalRate).toBeNull()
  expect(web.windows[1].breakdowns!.referrers).toBeUndefined()
  expect(web.windows[1].breakdowns!.pages!.length).toBe(3)
  expect(failed.length).toBe(5)
  expect(failed[0]).toMatch(/^1d totals: /)
  expect(failed.some((line) => line.startsWith(`7d referrers: `))).toBe(true)
  for (const line of failed) expect(line).not.toContain(TOKEN)
})

Deno.test(`reads the missing pages from the not-found event's paths for 7 and 28 days, not 1`, async () => {
  const { setup, seen } = umami(null)
  const web = await readWebSignals(setup, 1, NOW, failures().fail)
  const asked = seen.filter((request) => request.url.pathname.endsWith(`/event-data/values`))
  expect(
    asked.map((request) => (NOW.getTime() - Number(request.url.searchParams.get(`startAt`))) / DAY)
      .sort((a, b) => a - b),
  ).toEqual([7, 28])
  for (const request of asked) {
    const params = Object.fromEntries(request.url.searchParams)
    expect(Object.keys(params).sort()).toEqual([`endAt`, `eventName`, `propertyName`, `startAt`])
    expect(params.eventName).toBe(`not-found`)
    expect(params.propertyName).toBe(`path`)
  }
  for (const window of web.windows.slice(1)) {
    expect(window.breakdowns!.missingPages).toEqual([
      { value: `/contact`, count: 1 },
      { value: `/submit`, count: 1 },
    ])
  }
})

Deno.test(`no not-found event gives an empty list of missing pages`, async () => {
  const { fail, failed } = failures()
  const web = await readWebSignals(umami(null, [], []).setup, 1, NOW, fail)
  expect(web.windows[1].breakdowns!.missingPages).toEqual([])
  expect(failed).toEqual([])
})

Deno.test(`a refused missing pages read leaves that list out alone and is passed to fail`, async () => {
  const { fail, failed } = failures()
  const web = await readWebSignals(umami(null, [`missing`]).setup, 1, NOW, fail)
  expect(failed.map((line) => line.slice(0, line.indexOf(`:`))).sort()).toEqual([
    `28d missingPages`,
    `7d missingPages`,
  ])
  expect(web.windows[1].totals!.visits).toBe(586)
  expect(Object.keys(web.windows[1].breakdowns!)).toEqual([
    `pages`,
    `referrers`,
    `entryPages`,
    `exitPages`,
    `events`,
  ])
})

Deno.test(`keeps the first 10 missing pages and names an empty path (none)`, async () => {
  const values = Array.from(
    { length: 12 },
    (_, i) => ({ value: i ? `/gone-${i}` : ``, total: 12 - i }),
  )
  const web = await readWebSignals(umami(null, [], values).setup, 1, NOW, failures().fail)
  const rows = web.windows[1].breakdowns!.missingPages ?? []
  expect(rows.length).toBe(10)
  expect(rows[0]).toEqual({ value: `(none)`, count: 12 })
  expect(rows[9]).toEqual({ value: `/gone-9`, count: 3 })
})

Deno.test(`rate is null without both numbers or with no visitors, else rounded to 4 places`, () => {
  expect(rate(null, 10)).toBeNull()
  expect(rate(1, null)).toBeNull()
  expect(rate(1, 0)).toBeNull()
  expect(rate(1, 3)).toBe(0.3333)
})
