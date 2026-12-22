import type postgres from "postgres"
import { SEARCH_COUNT_RETENTION_DAYS, type SearchEvent } from "@domain/search-insights"

/**
 * Adds one palette session to today's row of `query`, which the caller folded
 * (`foldSearchQuery`). One statement, so two sessions at once both count: `sessions` goes up by
 * one, `empty` when the session found nothing, `picked` and its position's bucket (`picked_1` to
 * `picked_3`, `picked_4_plus`) when a row was chosen. The day is the database's, as the purge's.
 */
export async function recordSearch(
  sql: postgres.Sql,
  query: string,
  event: Pick<SearchEvent, "results" | "chosenPosition">,
): Promise<void> {
  const position = event.chosenPosition ?? 0
  const empty = event.results === 0 ? 1 : 0
  const picked = position > 0 ? 1 : 0
  const at = (n: number) => position === n ? 1 : 0
  const atLeast4 = position >= 4 ? 1 : 0
  await sql`
    INSERT INTO search_counts
      (day, query, sessions, empty, picked, picked_1, picked_2, picked_3, picked_4_plus)
    VALUES
      (current_date, ${query}, 1, ${empty}, ${picked}, ${at(1)}, ${at(2)}, ${at(3)}, ${atLeast4})
    ON CONFLICT (day, query) DO UPDATE SET
      sessions = search_counts.sessions + 1,
      empty = search_counts.empty + EXCLUDED.empty,
      picked = search_counts.picked + EXCLUDED.picked,
      picked_1 = search_counts.picked_1 + EXCLUDED.picked_1,
      picked_2 = search_counts.picked_2 + EXCLUDED.picked_2,
      picked_3 = search_counts.picked_3 + EXCLUDED.picked_3,
      picked_4_plus = search_counts.picked_4_plus + EXCLUDED.picked_4_plus
  `
}

/**
 * Deletes the rows of days older than `days` (90 by default, {@link SEARCH_COUNT_RETENTION_DAYS})
 * and returns how many. It runs in the worker's nightly cleanup, by the database's clock.
 */
export async function purgeSearchCounts(
  sql: postgres.Sql,
  days: number = SEARCH_COUNT_RETENTION_DAYS,
): Promise<number> {
  const removed = await sql`DELETE FROM search_counts WHERE day < current_date - ${days}::int`
  return removed.count
}
