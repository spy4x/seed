import { type } from "arktype"
import { fold } from "@spy4x/platform/universal/text"

/** How many days a day's search counts are kept (docs/search-insights.md). */
export const SEARCH_COUNT_RETENTION_DAYS = 90

/** The longest stored query, in characters; a longer one is cut. */
export const SEARCH_QUERY_MAX_LENGTH = 64

/** The shortest stored query, in characters, after folding. */
const SEARCH_QUERY_MIN_LENGTH = 3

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
