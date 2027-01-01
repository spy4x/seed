import type postgres from "postgres"
import {
  type AdminSearchInsightsReport,
  SEARCH_INSIGHTS_ROW_LIMIT,
  type SearchFoundNothingRow,
  type SearchInsightsPeriod,
  type SearchTopRow,
} from "@domain/search-insights"

interface TotalsRow {
  totalSessions: number
  totalEmpty: number
  totalPicked: number
  first: number
  second: number
  third: number
  fourthPlus: number
}

interface FoundNothingDbRow {
  query: string
  count: number
  lastDay: string
  totalRows: number
}

interface TopSearchDbRow {
  query: string
  count: number
  picked: number
  totalRows: number
}

/**
 * Reads aggregated search insights for the inclusive `days`-day UTC window ending today
 * (`current_date`). Uses `current_date` to match `recordSearch` and `purgeSearchCounts`.
 */
export async function readSearchInsights(
  sql: postgres.Sql,
  days: SearchInsightsPeriod,
): Promise<AdminSearchInsightsReport> {
  const offset = days - 1
  const [totalsRows, foundRows, topRows] = await Promise.all([
    sql<TotalsRow[]>`
      SELECT
        COALESCE(SUM(sessions), 0)::int AS total_sessions,
        COALESCE(SUM(empty), 0)::int AS total_empty,
        COALESCE(SUM(picked), 0)::int AS total_picked,
        COALESCE(SUM(picked_1), 0)::int AS first,
        COALESCE(SUM(picked_2), 0)::int AS second,
        COALESCE(SUM(picked_3), 0)::int AS third,
        COALESCE(SUM(picked_4_plus), 0)::int AS fourth_plus
      FROM search_counts
      WHERE day >= current_date - ${offset}::int
    `,
    sql<FoundNothingDbRow[]>`
      SELECT
        query,
        SUM(empty)::int AS count,
        to_char(MAX(day), 'YYYY-MM-DD') AS last_day,
        COUNT(*) OVER ()::int AS total_rows
      FROM search_counts
      WHERE day >= current_date - ${offset}::int
      GROUP BY query
      HAVING SUM(empty) > 0
      ORDER BY SUM(empty) DESC, MAX(day) DESC, query ASC
      LIMIT ${SEARCH_INSIGHTS_ROW_LIMIT}
    `,
    sql<TopSearchDbRow[]>`
      SELECT
        query,
        SUM(sessions)::int AS count,
        SUM(picked)::int AS picked,
        COUNT(*) OVER ()::int AS total_rows
      FROM search_counts
      WHERE day >= current_date - ${offset}::int
      GROUP BY query
      HAVING SUM(sessions) > 0
      ORDER BY SUM(sessions) DESC, query ASC
      LIMIT ${SEARCH_INSIGHTS_ROW_LIMIT}
    `,
  ])

  const totals = totalsRows[0]
  const foundNothing: SearchFoundNothingRow[] = foundRows.map((row) => ({
    query: row.query,
    count: Number(row.count),
    lastDay: row.lastDay,
  }))
  const topSearches: SearchTopRow[] = topRows.map((row) => ({
    query: row.query,
    count: Number(row.count),
    picked: Number(row.picked),
  }))

  return {
    days,
    totalSessions: Number(totals?.totalSessions ?? 0),
    totalEmpty: Number(totals?.totalEmpty ?? 0),
    totalPicked: Number(totals?.totalPicked ?? 0),
    foundNothing,
    foundNothingTotal: Number(foundRows[0]?.totalRows ?? 0),
    topSearches,
    topSearchesTotal: Number(topRows[0]?.totalRows ?? 0),
    pickedPositions: {
      first: Number(totals?.first ?? 0),
      second: Number(totals?.second ?? 0),
      third: Number(totals?.third ?? 0),
      fourthPlus: Number(totals?.fourthPlus ?? 0),
    },
  }
}
