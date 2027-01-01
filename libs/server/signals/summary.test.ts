/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type { BillingSignals } from "@server/billing/billing-signals.ts"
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

/** The Billing part of `signals.md`; the period is 1 December and the one before 30 November. */
function billingSummary(changes: Partial<BillingSignals>): string {
  const none = { current: 0, previous: 0 }
  const nothing = { current: [], previous: [] }
  const began = `2026-10-10T00:00:00.000Z`
  const billing: BillingSignals = {
    coverage: { invoices: began, sales: began, refunds: began },
    firstPayers: none,
    payersWithUnknownHistory: none,
    unlinkedPayments: none,
    subscriptionCash: nothing,
    otherInvoiceCash: nothing,
    oneTimeSales: nothing,
    refundedSales: nothing,
    refundsWithoutAmount: none,
    recurringNow: { monthly: [], annualized: [], unpriced: 0 },
    ...changes,
  }
  return summarize({
    project: `acme`,
    period: { from: `2026-12-01T00:00:00.000Z`, to: `2026-12-02T00:00:00.000Z`, days: 1 },
    previous: { from: `2026-11-30T00:00:00.000Z`, to: `2026-12-01T00:00:00.000Z`, days: 1 },
    collectors: [`product`],
    failed: [],
    product: { billing },
  })
}

Deno.test(`cash is written per currency with its own decimals, and a known zero as 0`, () => {
  const euros = { amount: 735, currency: `EUR`, decimals: 2 }
  const yen = { amount: 1500, currency: `JPY`, decimals: 0 }
  const text = billingSummary({
    subscriptionCash: { current: [euros, yen], previous: [] },
    recurringNow: { monthly: [euros], annualized: [{ ...euros, amount: 8820 }], unpriced: 2 },
  })
  expect(text).toContain(`| Subscription cash, before refunds | 7.35 EUR, 1500 JPY | 0 |`)
  expect(text).toContain(
    `7.35 EUR a month, 88.20 EUR a year. Left out: 2 paying subscription(s) whose price no plan names.`,
  )
})

Deno.test(`a billing period before the record is unknown and one it began in is partial`, () => {
  const began = `2026-12-01T06:00:00.000Z`
  const text = billingSummary({
    coverage: { invoices: began, sales: `2026-10-10T00:00:00.000Z`, refunds: null },
    firstPayers: { current: 3, previous: null },
    refundsWithoutAmount: { current: null, previous: null },
  })
  expect(text).toContain(`| First payers | 3 (partial) | unknown |`)
  expect(text).toContain(`| One-time sales, before refunds | 0 | 0 |`)
  expect(text).toContain(`| Full refunds of unknown amount | unknown | unknown |`)
  expect(text).toContain(
    `invoices 2026-12-01, one-time sales 2026-10-10, full refunds an unknown day.`,
  )
})
