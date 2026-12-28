import type postgres from "postgres"
import {
  daysOf,
  OVERVIEW_RANGE_MAX_DAYS,
  type OverviewPeriods,
  type SeriesWidgetResult,
} from "@domain/groups"

/**
 * How many UTC days of call counts the nightly cleanup keeps: the overview's longest range and the
 * period before it, which the overview compares that range with.
 */
export const API_CALL_RETENTION_DAYS = 2 * OVERVIEW_RANGE_MAX_DAYS

/**
 * Daily UTC counts for the operator's group chart. A group pending deletion still has a chart.
 * Return null only when the group is gone, and compare only complete periods of its lifetime.
 */
export async function readApiCallSeries(
  sql: postgres.Sql,
  groupId: string,
  { current, previous }: OverviewPeriods,
): Promise<SeriesWidgetResult | null> {
  const rows = await sql<{ comparable: boolean; day: string | null; calls: number | null }[]>`
    SELECT (g.created_at AT TIME ZONE 'UTC')::date <= ${previous.from}::date AS comparable,
      to_char(c.day, 'YYYY-MM-DD') AS day, c.calls
    FROM groups g
    LEFT JOIN api_calls_daily c ON c.group_id = g.id
      AND c.day BETWEEN ${previous.from} AND ${current.to}
    WHERE g.id = ${groupId}
  `
  if (!rows.length) return null
  const counts = new Map(rows.map((row) => [row.day, row.calls]))
  const calls = (day: string) => counts.get(day) ?? 0
  const days = daysOf(current)
  return {
    days,
    current: days.map(calls),
    previous: rows[0].comparable ? daysOf(previous).map(calls) : null,
  }
}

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
