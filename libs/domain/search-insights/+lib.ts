import { type } from "arktype"
import { fold } from "@spy4x/platform/universal/text"

/** How many days a day's search counts are kept (docs/search-insights.md). */
export const SEARCH_COUNT_RETENTION_DAYS = 90

/** The longest stored query, in characters; a longer one is cut. */
export const SEARCH_QUERY_MAX_LENGTH = 64

/** The shortest stored query, in characters, after folding. */
const SEARCH_QUERY_MIN_LENGTH = 3

/** The period choices on the admin Search insights screen, in days. */
export const SEARCH_INSIGHTS_PERIODS = [7, 30, 90] as const

/** One of the supported Search insights periods, in days. */
export type SearchInsightsPeriod = (typeof SEARCH_INSIGHTS_PERIODS)[number]

/** The default Search insights period when the URL omits or mangles `?days=`. */
export const SEARCH_INSIGHTS_DEFAULT_PERIOD: SearchInsightsPeriod = 30

/** How many rows each table on Search insights shows at most. */
export const SEARCH_INSIGHTS_ROW_LIMIT = 25

/**
 * Parses a raw `?days=` query parameter into a supported period, falling back to
 * {@link SEARCH_INSIGHTS_DEFAULT_PERIOD} for missing or invalid values.
 */
export function searchInsightsPeriod(raw: string | undefined | null): SearchInsightsPeriod {
  if (!raw) return SEARCH_INSIGHTS_DEFAULT_PERIOD
  const parsed = Number(raw)
  return (SEARCH_INSIGHTS_PERIODS as readonly number[]).includes(parsed)
    ? (parsed as SearchInsightsPeriod)
    : SEARCH_INSIGHTS_DEFAULT_PERIOD
}

/** One row in the "Found nothing" list on admin Search insights. */
export interface SearchFoundNothingRow {
  query: string
  count: number
  /** Latest UTC day (`YYYY-MM-DD`) this query found nothing in the period. */
  lastDay: string
}

/** One row in the "Top searches" list on admin Search insights. */
export interface SearchTopRow {
  query: string
  count: number
  picked: number
}

/** Counts of picked results grouped by their 1-based position in the palette list. */
export interface SearchPickedPositions {
  first: number
  second: number
  third: number
  fourthPlus: number
}

/** Aggregated search palette metrics for one period, with no user or group identifiers. */
export interface AdminSearchInsightsReport {
  days: SearchInsightsPeriod
  totalSessions: number
  totalEmpty: number
  totalPicked: number
  foundNothing: SearchFoundNothingRow[]
  /** Distinct queries with at least one empty search in the period (before the 25-row cap). */
  foundNothingTotal: number
  topSearches: SearchTopRow[]
  /** Distinct queries with at least one search in the period (before the 25-row cap). */
  topSearchesTotal: number
  pickedPositions: SearchPickedPositions
}

/** Response of `GET /api/admin/search-insights`. */
export type AdminSearchInsightsResponse =
  | { state: `off` }
  | ({ state: `ready` } & AdminSearchInsightsReport)

/**
 * One palette session, as `SiteSearchEvent` of `@spy4x/preact-ui` reports it. The query is capped
 * at 256 characters here, before folding, so a huge one is refused rather than folded.
 */
export const searchEventSchema = type({
  query: "string <= 256",
  results: "number.integer >= 0",
  "chosenPosition?": "number.integer >= 1",
  "chosenKind?": "string <= 40",
  "correction?": "'layout' | 'typo'",
  "+": "delete",
})
export type SearchEvent = typeof searchEventSchema.infer

/**
 * The query as it is counted, or `null` when it must not be stored: folded (case and accents),
 * with whitespace collapsed and cut to {@link SEARCH_QUERY_MAX_LENGTH} characters. It is dropped
 * when it has fewer than 3 characters, looks like an e-mail address (an `@` with text on both
 * sides) or a phone number (only digits and `+ - ( ) .` and spaces, 7 digits or more), or holds six
 * digits in a row (full-width forms and other scripts' digits included), or holds a null
 * character, which Postgres refuses in text. The checks run on the whole query, before the cut.
 */
export function foldSearchQuery(query: string): string | null {
  // NFKC turns full-width and small forms (`＠`, `﹫`, `０`) into `@` and ASCII digits; `\p{Nd}`
  // counts the digits of every script.
  const folded = fold(query.normalize(`NFKC`)).replace(/\s+/g, ` `).trim()
  if (
    folded.length < SEARCH_QUERY_MIN_LENGTH || /\S@\S/.test(folded) ||
    /\p{Nd}{6}/u.test(folded) || folded.includes(`\u0000`) ||
    (/^[\p{Nd}+\s\-().]+$/u.test(folded) && folded.replace(/\P{Nd}/gu, ``).length >= 7)
  ) return null
  return Array.from(folded).slice(0, SEARCH_QUERY_MAX_LENGTH).join(``).trimEnd()
}
