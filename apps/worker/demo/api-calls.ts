import type postgres from "postgres"
import { randomTools } from "./fake-types.ts"

/** How many of the themed groups get token API calls in the demo. */
export const FAKE_API_CALL_GROUPS = 3
/** Over how many UTC days, today included. */
export const FAKE_API_CALL_DAYS = 30
/** A draw of its own, so the rest of the fake data stays the same for a seed. */
const API_CALL_SEED_OFFSET = 333

/** One group's token API calls on one UTC day, `daysAgo` before today. */
export interface FakeApiCallDay {
  /** The index of the group among the themed groups. */
  group: number
  daysAgo: number
  calls: number
}

/**
 * The token API calls of {@link FAKE_API_CALL_GROUPS} of the `groupCount` themed groups over the
 * last {@link FAKE_API_CALL_DAYS} days, the same for the same seed. The first group hammers the
 * API, as a runaway script would, every day; the others call it on about six days in ten.
 */
export function fakeApiCalls(seed: number, groupCount: number): FakeApiCallDay[] {
  const tools = randomTools(seed + API_CALL_SEED_OFFSET)
  const groups = tools.sample(
    Array.from({ length: groupCount }, (_, index) => index),
    FAKE_API_CALL_GROUPS,
  )
  return groups.flatMap((group, rank) =>
    Array.from({ length: FAKE_API_CALL_DAYS }, (_, daysAgo) => ({
      group,
      daysAgo,
      calls: rank === 0 ? tools.int(800, 3000) : tools.chance(0.6) ? tools.int(5, 120) : 0,
    })).filter((day) => day.calls > 0)
  )
}

/** An `api_calls_daily` row. */
interface ApiCallRow {
  groupId: string
  /** A UTC day, `YYYY-MM-DD`. */
  day: string
  calls: number
}

/** The rows of `days` for the seeded groups' ids, by index; a group that was not made is skipped. */
export function apiCallRows(
  days: readonly FakeApiCallDay[],
  groupIds: readonly (string | null)[],
  now: Date,
): ApiCallRow[] {
  return days.flatMap(({ group, daysAgo, calls }) => {
    const groupId = groupIds[group]
    if (!groupId) return []
    const day = new Date(now.getTime() - daysAgo * 86_400_000).toISOString().slice(0, 10)
    return [{ groupId, day, calls }]
  })
}

/** Writes the token API calls of `days` (docs/token-api.md), for the admin's chart of a group. */
export async function writeApiCalls(
  sql: postgres.Sql,
  days: readonly FakeApiCallDay[],
  groupIds: readonly (string | null)[],
  now: Date,
): Promise<void> {
  const rows = apiCallRows(days, groupIds, now)
  if (rows.length > 0) await sql`INSERT INTO api_calls_daily ${sql(rows)}`
}
