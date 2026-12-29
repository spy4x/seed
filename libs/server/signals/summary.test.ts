/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type { SignalsBundle } from "./bundle.ts"
import { summarize } from "./summary.ts"
import type { WebWindow } from "./web.ts"

/** `signals.md` for a bundle holding one 7-day web window. */
function summaryOf(window: Partial<WebWindow>): string {
  const period = { from: `2026-12-01T00:00:00.000Z`, to: `2026-12-02T00:00:00.000Z`, days: 1 }
  const bundle: SignalsBundle = {
    project: `acme`,
    period,
    previous: period,
    collectors: [`web`],
    failed: [],
    web: {
      goal: null,
      windows: [{ days: 7, totals: null, previous: null, goal: null, goalRate: null, ...window }],
    },
  }
  return summarize(bundle)
}

const totals = (visits: number, bounces: number) => ({
  pageviews: visits,
  visitors: visits,
  visits,
  bounces,
  totaltime: 0,
})

/** The `Past one page` and `Share of visits` cells of the 7-day row, found under their headers. */
function pastOnePage(window: Partial<WebWindow>): string[] {
  const rows = summaryOf(window).split(`\n`).filter((line) => line.startsWith(`| `))
  const [header, , row] = rows.map((line) => line.split(`|`).map((part) => part.trim()))
  return [`Past one page`, `Share of visits`].map((name) => row[header.indexOf(name)])
}

Deno.test(`visits past one page and their share are unknown without totals`, () => {
  expect(pastOnePage({})).toEqual([`–`, `–`])
})

Deno.test(`with no visits the count is 0 and there is no share`, () => {
  expect(pastOnePage({ totals: totals(0, 0), previous: totals(26, 23) }))
    .toEqual([`0 (-100%)`, `no visits`])
})

Deno.test(`without the period before, visits past one page are shown alone with their share`, () => {
  expect(pastOnePage({ totals: totals(260, 239) })).toEqual([`21`, `8.1%`])
})

Deno.test(`a period before with every visit bounced is named as 0`, () => {
  expect(pastOnePage({ totals: totals(260, 239), previous: totals(26, 26) }))
    .toEqual([`21 (was 0)`, `8.1%`])
})

Deno.test(`when every visit bounced, the count and share are 0`, () => {
  expect(pastOnePage({ totals: totals(260, 260), previous: totals(26, 23) }))
    .toEqual([`0 (-100%)`, `0%`])
})

Deno.test(`visits past one page are visits minus bounces, with the change and share of visits`, () => {
  expect(pastOnePage({ totals: totals(260, 239), previous: totals(26, 23) }))
    .toEqual([`21 (+600%)`, `8.1%`])
})

Deno.test(`lists the first 5 missing pages of the 7 days`, () => {
  const missingPages = [1, 2, 3, 4, 5, 6].map((i) => ({ value: `/gone-${i}`, count: 7 - i }))
  expect(summaryOf({ breakdowns: { missingPages } })).toContain(
    `\nMissing pages, 7 days: /gone-1 (6), /gone-2 (5), /gone-3 (4), /gone-4 (3), /gone-5 (2)\n`,
  )
})

Deno.test(`has no missing pages line when there are none or the read failed`, () => {
  expect(summaryOf({ breakdowns: { missingPages: [] } })).not.toContain(`Missing pages`)
  expect(summaryOf({ breakdowns: {} })).not.toContain(`Missing pages`)
})
