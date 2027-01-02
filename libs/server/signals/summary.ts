/**
 * `signals.md`: a bundle as a page a person reads in a minute. It is written from the scrubbed
 * bundle only, so it holds nothing `signals.json` does not.
 *
 * @module
 */
import type { SignalsBundle } from "./bundle.ts"
import type { ProductCounts } from "./product.ts"
import type {
  BillingAmount,
  BillingRecord,
  BillingSignals,
  KnownOrNot,
} from "@server/billing/billing-signals.ts"
import { rate, type WebBreakdown, type WebWindow } from "./web.ts"

/** How each product count reads in the summary. */
const PRODUCT_LABELS: Record<keyof ProductCounts, string> = {
  signUps: `Sign-ups`,
  signIns: `Sign-ins`,
  subscriptionsCreated: `Subscriptions created`,
  subscriptionsCanceled: `Subscriptions ended`,
  paymentsSucceeded: `Paid invoice events, zero invoices included`,
  paymentsFailed: `Failed payments`,
  failedJobs: `Failed jobs`,
}

/** How each breakdown reads in the summary. */
const BREAKDOWN_LABELS: Record<WebBreakdown, string> = {
  pages: `Pages`,
  referrers: `Referrers`,
  entryPages: `Entry pages`,
  exitPages: `Exit pages`,
  events: `Events`,
  missingPages: `Missing pages`,
}

/** Each billing measure but the recurring value: how it reads and the record it comes from. */
const BILLING_ROWS: [
  Exclude<keyof BillingSignals, "coverage" | "recurringNow">,
  string,
  BillingRecord,
][] = [
  [`firstPayers`, `First payers`, `invoices`],
  [`payersWithUnknownHistory`, `Payers who may have paid before`, `invoices`],
  [`unlinkedPayments`, `Payments of no known account`, `invoices`],
  [`subscriptionCash`, `Subscription cash, before refunds`, `invoices`],
  [`otherInvoiceCash`, `Cash on other invoices, before refunds`, `invoices`],
  [`oneTimeSales`, `One-time sales, before refunds`, `sales`],
  [`refundedSales`, `One-time sales refunded in full`, `refunds`],
  [`refundsWithoutAmount`, `Full refunds of unknown amount`, `refunds`],
]

/** Breakdown rows the summary shows; `signals.json` has them all. */
const SUMMARY_ROWS = 5

/** A table cell: a pipe would end it early. */
const cell = (value: string | number | null) =>
  value === null ? `–` : String(value).replaceAll(`|`, `/`)

/** `now (before)` with the change in percent, or `–` for a missing number. */
function versus(now: number | null | undefined, before: number | null | undefined): string {
  if (now === null || now === undefined) return `–`
  if (before === null || before === undefined) return String(now)
  if (before === 0) return `${now} (was 0)`
  const change = Math.round((now - before) / before * 100)
  return `${now} (${change >= 0 ? `+` : ``}${change}%)`
}

/** Visits that did not bounce, or `undefined` without totals. */
const pastOnePage = (totals: WebWindow[`totals`]) =>
  totals ? totals.visits - totals.bounces : undefined

/** {@link pastOnePage} as a percent of visits, with at most one decimal. */
function shareOfVisits(totals: WebWindow[`totals`]): string {
  if (!totals) return `–`
  const share = rate(pastOnePage(totals)!, totals.visits)
  return share === null ? `no visits` : `${Math.round(share * 1000) / 10}%`
}

/** One sum per currency, such as `9.00 EUR, 1200 JPY`; `0` for none. */
const money = (amounts: BillingAmount[]) =>
  amounts.map(({ amount, currency, decimals }) =>
    `${(amount / 10 ** decimals).toFixed(decimals)} ${currency}`
  ).join(`, `) || `0`

/** The billing measures as Markdown lines. An unknown number is never written as 0. */
function billingLines(billing: BillingSignals, bundle: SignalsBundle): string[] {
  const { coverage, recurringNow } = billing
  const lines = [
    ``,
    `### Billing`,
    ``,
    `| Measure | This period | Before |`,
    `| --- | --- | --- |`,
  ]
  for (const [name, label, record] of BILLING_ROWS) {
    const measure: KnownOrNot<number | BillingAmount[]> = billing[name]
    const shown = (value: number | BillingAmount[] | null, from: string) => {
      if (value === null) return `unknown`
      const partly = coverage[record] !== null && coverage[record] > from
      return `${typeof value === `number` ? value : money(value)}${partly ? ` (partial)` : ``}`
    }
    lines.push(
      `| ${label} | ${shown(measure.current, bundle.period.from)} | ${
        shown(measure.previous, bundle.previous.from)
      } |`,
    )
  }
  const day = (record: BillingRecord) => coverage[record]?.slice(0, 10) ?? `an unknown day`
  lines.push(
    ``,
    `Recorded since: invoices ${day(`invoices`)}, one-time sales ${day(`sales`)}, full refunds ${
      day(`refunds`)
    }. Anything earlier is unknown, and partial refunds are never recorded.`,
    ``,
    `Recurring now, at list price: ${money(recurringNow.monthly)} a month, ${
      money(recurringNow.annualized)
    } a year.${
      recurringNow.unpriced > 0
        ? ` Left out: ${recurringNow.unpriced} paying subscription(s) whose price no plan names.`
        : ``
    }`,
  )
  return lines
}

/** The bundle as Markdown: the period, what ran and failed, then each collector's numbers. */
export function summarize(bundle: SignalsBundle): string {
  const day = (iso: string) => iso.slice(0, 10)
  const lines = [
    `# Signals: ${bundle.project}`,
    ``,
    `${bundle.period.days} day(s) from ${bundle.period.from} to ${bundle.period.to}, against the ` +
    `${bundle.previous.days} day(s) before (from ${day(bundle.previous.from)}).`,
    ``,
    `Collected: ${bundle.collectors.join(`, `) || `nothing`}.`,
  ]
  if (bundle.failed.length > 0) {
    lines.push(``, `Failed:`, ``)
    for (const failure of bundle.failed) lines.push(`- ${failure.collector}: ${failure.reason}`)
  }
  if (bundle.web) {
    lines.push(
      ``,
      `## Web`,
      ``,
      `| Days | Visitors | Visits | Page views | Bounces | Past one page | Share of visits | Goal${
        bundle.web.goal ? ` (${cell(bundle.web.goal)})` : ``
      } | Goal per visitor |`,
      `| --- | --- | --- | --- | --- | --- | --- | --- | --- |`,
    )
    for (const window of bundle.web.windows) {
      const { totals, previous } = window
      lines.push(
        `| ${window.days} | ${versus(totals?.visitors, previous?.visitors)} | ${
          versus(totals?.visits, previous?.visits)
        } | ${versus(totals?.pageviews, previous?.pageviews)} | ${
          versus(totals?.bounces, previous?.bounces)
        } | ${versus(pastOnePage(totals), pastOnePage(previous))} | ${shareOfVisits(totals)} | ${
          cell(window.goal)
        } | ${cell(window.goalRate)} |`,
      )
    }
    const week = bundle.web.windows.find((window) => window.days === 7)
    for (const name of Object.keys(BREAKDOWN_LABELS) as WebBreakdown[]) {
      const rows = week?.breakdowns?.[name]
      if (!rows?.length) continue
      const top = rows.slice(0, SUMMARY_ROWS).map((row) => `${row.value} (${row.count})`)
      lines.push(``, `${BREAKDOWN_LABELS[name]}, 7 days: ${top.join(`, `)}`)
    }
  }
  if (bundle.product) {
    lines.push(``, `## Product`, ``, `| Count | This period | Before |`, `| --- | --- | --- |`)
    for (const [name, label] of Object.entries(PRODUCT_LABELS)) {
      const count = bundle.product[name as keyof ProductCounts]
      if (count) lines.push(`| ${label} | ${count.current} | ${count.previous} |`)
    }
    const main = bundle.product.mainTable
    if (main) {
      lines.push(
        `| New rows in ${cell(main.name)} | ${main.created.current} | ${main.created.previous} |`,
      )
    }
    if (bundle.product.billing) lines.push(...billingLines(bundle.product.billing, bundle))
  }
  for (const report of bundle.product?.strategy ?? []) {
    const { previous, started, ended, issues } = report
    const action = {
      lost: "More subscriptions ended than started. Review recent cancellations.",
      drop: "Sign-ups fell. Check for errors during registration.",
      stalled: "Sign-ups in both periods but no new subscriptions. Check the upgrade flow.",
      none: "No action suggested.",
    }[report.action]
    lines.push(
      "",
      `## Strategy, ${report.cadence} · ${report.start} – ${report.end} UTC`,
      "",
      `Sign-ups: ${report.signUps}` +
        (previous ? ` (was ${previous.signUps}) · ${previous.start} – ${previous.end}` : ""),
      `Subscriptions started (including trials): ${started ?? "unavailable"}. Ended: ${
        ended ?? "unavailable"
      }.`,
      action,
    )
    if (issues.length) {
      lines.push(`Related issues: ${issues.map((issue) => `#${issue}`).join(", ")}`)
    }
  }
  if (bundle.ops) {
    const {
      errors,
      slowRequests,
      failedPipelines,
      firingAlertsNow,
      unresolvedNow,
      failingChecksNow,
    } = bundle.ops
    lines.push(``, `## Operations`, ``)
    if (errors || slowRequests || failedPipelines) {
      lines.push(`| Count | This period | Before |`, `| --- | --- | --- |`)
      if (errors) lines.push(`| Error logs | ${errors.current.total} | ${errors.previous.total} |`)
      if (slowRequests) {
        lines.push(`| Requests over 1 s | ${slowRequests.current} | ${slowRequests.previous} |`)
      }
      if (failedPipelines) {
        lines.push(
          `| Failed pipelines (recent runs) | ${failedPipelines.current} | ${failedPipelines.previous} |`,
        )
      }
      lines.push(``)
    }
    if (firingAlertsNow !== undefined) lines.push(`- Firing alerts now: ${firingAlertsNow}`)
    if (unresolvedNow !== undefined) {
      lines.push(`- Unresolved issues now (first page): ${unresolvedNow}`)
    }
    if (failingChecksNow !== undefined) lines.push(`- Failing checks now: ${failingChecksNow}`)
  }
  return `${lines.join(`\n`)}\n`
}
