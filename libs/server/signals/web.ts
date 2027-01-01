/**
 * The web collector: the public website's numbers from a self-hosted Umami, through
 * `@spy4x/integrations/umami`. For the period asked for, 7 days and 28 days: the totals against the
 * period before and the goal event's count and rate per visitor; for 7 and 28 days, the top pages,
 * referrers, entry and exit pages, events and the paths that `not-found` events named as missing.
 * Off until `UMAMI_API_URL`, `UMAMI_API_TOKEN` and `MPA_UMAMI_WEBSITE_ID` are all set. The token
 * is used for the requests only.
 *
 * @module
 */
import {
  readUmamiEventValues,
  readUmamiMetrics,
  readUmamiStats,
  type UmamiMetricType,
  type UmamiReadResult,
  type UmamiTotals,
  type UmamiWebsiteRead,
} from "@spy4x/integrations/umami"
import { WEBSITE_STATS_SETTINGS } from "@domain/identity"
import type { EnvReader } from "@spy4x/platform/server/process"
import { ONE_DAY_IN_MILLISECONDS } from "@spy4x/platform/universal/time-constants"

/** The windows always read besides the period asked for, in days. */
export const WEB_WINDOWS = [7, 28] as const

/**
 * The breakdowns read from Umami metrics for windows of 7 days or more, under the names the bundle
 * shows; `missingPages` is read separately.
 */
export const WEB_BREAKDOWNS = {
  pages: `path`,
  referrers: `referrer`,
  entryPages: `entry`,
  exitPages: `exit`,
  events: `event`,
} as const satisfies Record<string, UmamiMetricType>

/** The shortest window that reads breakdowns, in days. */
const BREAKDOWN_FROM_DAYS = 7

/** Rows kept per breakdown. */
export const BREAKDOWN_ROWS = 10

/** The optional setting naming the event that counts as the main action, such as `try-demo`. */
export const GOAL_SETTING = `SIGNALS_GOAL_EVENT`

/** One row of a breakdown: a value and its count. */
export interface WebRow {
  value: string
  count: number
}

/** A breakdown's name, such as `pages`. */
export type WebBreakdown = keyof typeof WEB_BREAKDOWNS | `missingPages`

/** One window's numbers. */
export interface WebWindow {
  days: number
  /** The window's totals, or `null` when Umami did not answer. */
  totals: UmamiTotals | null
  /** The same totals over the window of the same length just before. */
  previous: UmamiTotals | null
  /** How many times the goal event happened; `null` without a goal or an answer. */
  goal: number | null
  /** {@link WebWindow.goal} per visitor, rounded to 4 places; `null` when either is missing or 0 visitors. */
  goalRate: number | null
  /** The breakdowns, for windows of 7 days or more. */
  breakdowns?: Partial<Record<WebBreakdown, WebRow[]>>
}

/** The web collector's section of a bundle. */
export interface WebSignals {
  goal: string | null
  windows: WebWindow[]
}

/** Where Umami is, how to reach it, which website and which goal. */
export interface WebSetup {
  baseUrl: string
  token: string
  websiteId: string
  goal: string | null
  fetch?: typeof fetch
}

/** The web collector's setup from `env`, or `null` when any of its three settings is not set. */
export function readWebSetup(env: EnvReader): WebSetup | null {
  const [baseUrl, token, websiteId] = WEBSITE_STATS_SETTINGS.map((name) =>
    env.get(name)?.trim() ?? ``
  )
  if (!baseUrl || !token || !websiteId) return null
  return { baseUrl, token, websiteId, goal: env.get(GOAL_SETTING)?.trim() || null }
}

/** `count / of`, rounded to 4 places, or `null` when either is missing or `of` is 0. */
export function rate(count: number | null, of: number | null): number | null {
  if (count === null || of === null || of === 0) return null
  return Math.round(count / of * 10_000) / 10_000
}

/**
 * Reads the website for `days` and every window in {@link WEB_WINDOWS}, ending at `now`. Never
 * throws: a read that fails leaves its number `null` (or its breakdown out) and is passed to
 * `fail` as `<days>d <what>: <error>`, so the bundle says which numbers are missing.
 */
export async function readWebSignals(
  setup: WebSetup,
  days: number,
  now: Date,
  fail: (reason: string) => void,
): Promise<WebSignals> {
  const endAt = now.getTime()
  const got = <T>(window: number, what: string, result: UmamiReadResult<T>): T | null => {
    if (result.success) return result.output
    fail(`${window}d ${what}: ${result.error}`)
    return null
  }
  const spans = [...new Set([days, ...WEB_WINDOWS])].sort((a, b) => a - b)
  const windows = await Promise.all(spans.map(async (span) => {
    const read: UmamiWebsiteRead = {
      baseUrl: setup.baseUrl,
      token: setup.token,
      fetch: setup.fetch,
      websiteId: setup.websiteId,
      startAt: endAt - span * ONE_DAY_IN_MILLISECONDS,
      endAt,
    }
    const withBreakdowns = span >= BREAKDOWN_FROM_DAYS
    const [stats, goal, missing, ...rows] = await Promise.all([
      readUmamiStats(read),
      setup.goal === null ? null : readUmamiMetrics({
        ...read,
        type: `event`,
        filters: { event: setup.goal },
        limit: 1,
      }),
      // `path` metrics count page views only, so the paths come from the event's own property.
      withBreakdowns
        ? readUmamiEventValues({ ...read, eventName: `not-found`, propertyName: `path` })
        : null,
      ...(withBreakdowns
        ? Object.values(WEB_BREAKDOWNS).map((type) =>
          readUmamiMetrics({ ...read, type, limit: BREAKDOWN_ROWS })
        )
        : []),
    ])
    const totals = got(span, `totals`, stats)
    const goalRows = goal === null ? null : got(span, `goal`, goal)
    const goalCount = goalRows === null
      ? null
      : goalRows.find((row) => row.x === setup.goal)?.y ?? 0
    const window: WebWindow = {
      days: span,
      totals: totals && pick(totals),
      previous: totals && pick(totals.comparison),
      goal: goalCount,
      goalRate: rate(goalCount, totals?.visitors ?? null),
    }
    if (withBreakdowns) {
      window.breakdowns = {}
      Object.keys(WEB_BREAKDOWNS).forEach((name, i) => {
        const metrics = got(span, name, rows[i])
        if (metrics === null) return
        window.breakdowns![name as WebBreakdown] = metrics.map((row) => ({
          value: row.x || `(none)`,
          count: row.y,
        }))
      })
      const paths = got(span, `missingPages`, missing!)
      if (paths !== null) {
        window.breakdowns.missingPages = paths.slice(0, BREAKDOWN_ROWS).map((row) => ({
          value: row.value || `(none)`,
          count: row.total,
        }))
      }
    }
    return window
  }))
  return { goal: setup.goal, windows }
}

/** The totals' five numbers alone, without Umami's extra keys. */
const pick = (totals: UmamiTotals): UmamiTotals => ({
  pageviews: totals.pageviews,
  visitors: totals.visitors,
  visits: totals.visits,
  bounces: totals.bounces,
  totaltime: totals.totaltime,
})
