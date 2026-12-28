import type postgres from "postgres"
import { OVERVIEW_RANGE_MAX_DAYS } from "@domain/groups"

/**
 * How many UTC days of call counts the nightly cleanup keeps: the overview's longest range and the
 * period before it, which the overview compares that range with.
 */
export const API_CALL_RETENTION_DAYS = 2 * OVERVIEW_RANGE_MAX_DAYS

/**
 * Adds one to `groupId`'s count of token API requests for today, a UTC day by the database clock.
 * One upsert on the row's key: no read first, and two requests at the same moment both count.
 * Counts only: the table holds no path, body or token.
 */
export async function countApiCall(sql: postgres.Sql, groupId: string): Promise<void> {
  await sql`
    INSERT INTO api_calls_daily (group_id, day, calls)
    VALUES (${groupId}, (now() AT TIME ZONE 'UTC')::date, 1)
    ON CONFLICT (group_id, day) DO UPDATE SET calls = api_calls_daily.calls + 1
  `
}

/**
 * Deletes the call counts of every UTC day more than `days` before today, by the database clock,
 * and returns how many rows went. It runs in the worker's nightly cleanup. The day exactly `days`
 * back stays until the next run.
 */
export async function purgeOldApiCallCounts(
  sql: postgres.Sql,
  days: number = API_CALL_RETENTION_DAYS,
): Promise<number> {
  const [{ count }] = await sql<{ count: number }[]>`
    WITH removed AS (
      DELETE FROM api_calls_daily
      WHERE day < (now() AT TIME ZONE 'UTC')::date - ${days}::int
      RETURNING 1
    )
    SELECT count(*)::int AS count FROM removed
  `
  return count
}
