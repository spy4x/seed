/**
 * The dashboard's group numbers: active groups, groups active together, paying groups, and weekly
 * sign-up cohorts (`AdminGroupStats`). Counts only: no group name, id, member or content leaves
 * here.
 *
 * @module
 */

import type postgres from "postgres"
import { ONE_DAY_IN_MILLISECONDS } from "@spy4x/platform/universal/time-constants"
import { BillingStatus } from "@domain/billing"
import { OPERATOR_DETAIL } from "@domain/groups"
import {
  ADMIN_COHORT_COUNT,
  ADMIN_COHORT_WEEKS,
  ADMIN_FILE_AUDIT_KINDS,
  type AdminGroupStats,
} from "@domain/identity"

const ONE_WEEK = 7 * ONE_DAY_IN_MILLISECONDS

/** The Monday (UTC midnight) of the week that holds `now`. */
function mondayOf(now: Date): Date {
  const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  return new Date(day.getTime() - ((day.getUTCDay() + 6) % 7) * ONE_DAY_IN_MILLISECONDS)
}

/**
 * The rows of `audit_events` since `since` that make a group active: a person's act (an actor,
 * not an operator's act from the admin area, not an operator's read of a file) in a group whose
 * owner is not a guest. Reads `audit_events` through `idx_audit_events_created`.
 */
function groupActivity(sql: postgres.Sql, since: Date) {
  return sql`
    SELECT e.group_id, e.actor_user_id, e.created_at
    FROM audit_events e
    JOIN groups g ON g.id = e.group_id
    JOIN users o ON o.id = g.owner_user_id
    WHERE e.created_at >= ${since}
      AND e.actor_user_id IS NOT NULL
      AND NOT (e.details ? ${OPERATOR_DETAIL}::text)
      AND e.event_kind <> ALL(${ADMIN_FILE_AUDIT_KINDS as string[]})
      AND o.guest_since IS NULL
  `
}

/**
 * Reads the group numbers as of `now`. `active` and `activeTogether` cover the last 7 days and the
 * 7 days before, as `activeThisWeek` does. The cohorts are the {@link ADMIN_COHORT_COUNT} UTC
 * weeks that end with `now`'s; week `n` of a cohort that starts on Monday `S` is
 * `[S + 7n days, S + 7(n + 1) days)`, and `null` until it has ended. The oldest window starts
 * about eleven weeks back, so the audit rows read are those of that span only.
 */
export async function groupStats(sql: postgres.Sql, now: Date): Promise<AdminGroupStats> {
  const weekAgo = new Date(now.getTime() - ONE_WEEK)
  const twoWeeksAgo = new Date(now.getTime() - 2 * ONE_WEEK)
  const thisMonday = mondayOf(now)
  const mondays = Array.from(
    { length: ADMIN_COHORT_COUNT },
    (_, index) => new Date(thisMonday.getTime() - (ADMIN_COHORT_COUNT - 1 - index) * ONE_WEEK),
  )
  const first = mondays[0]
  const end = new Date(thisMonday.getTime() + ONE_WEEK)
  const firstWeekOne = new Date(first.getTime() + ONE_WEEK)
  const since = firstWeekOne < twoWeeksAgo ? firstWeekOne : twoWeeksAgo

  const [windows] = await sql<
    { active: number; activeBefore: number; together: number; togetherBefore: number }[]
  >`
    WITH per_group AS (
      SELECT
        COUNT(DISTINCT actor_user_id) FILTER (WHERE created_at >= ${weekAgo}) AS now_people,
        COUNT(DISTINCT actor_user_id)
          FILTER (WHERE created_at >= ${twoWeeksAgo} AND created_at < ${weekAgo}) AS before_people
      FROM (${groupActivity(sql, twoWeeksAgo)}) activity
      GROUP BY group_id
    )
    SELECT
      COUNT(*) FILTER (WHERE now_people >= 1)::int AS active,
      COUNT(*) FILTER (WHERE before_people >= 1)::int AS active_before,
      COUNT(*) FILTER (WHERE now_people >= 2)::int AS together,
      COUNT(*) FILTER (WHERE before_people >= 2)::int AS together_before
    FROM per_group
  `

  // Paying is a subscription that has paid and still bills; a gift lives in `billing_gifts` and is
  // never read here. A cancelled trial never paid, so it is no cancelled paying group.
  const [paid] = await sql<
    {
      paying: number
      newPaying: number
      newPayingBefore: number
      cancelled: number
      cancelledBefore: number
    }[]
  >`
    SELECT
      COUNT(*) FILTER (
        WHERE s.ever_active AND s.status IN (${BillingStatus.Active}, ${BillingStatus.PastDue})
      )::int AS paying,
      COUNT(*) FILTER (WHERE s.active_since >= ${weekAgo})::int AS new_paying,
      COUNT(*) FILTER (
        WHERE s.active_since >= ${twoWeeksAgo} AND s.active_since < ${weekAgo}
      )::int AS new_paying_before,
      COUNT(*) FILTER (WHERE s.ever_active AND s.canceled_at >= ${weekAgo})::int AS cancelled,
      COUNT(*) FILTER (
        WHERE s.ever_active AND s.canceled_at >= ${twoWeeksAgo} AND s.canceled_at < ${weekAgo}
      )::int AS cancelled_before
    FROM subscriptions s
    JOIN groups g ON g.id = s.group_id
    JOIN users o ON o.id = g.owner_user_id
    WHERE o.guest_since IS NULL
  `

  const cohortRows = await sql<{ weekOf: string; groups: number }[]>`
    SELECT to_char(date_trunc('week', g.created_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS week_of,
      COUNT(*)::int AS groups
    FROM groups g JOIN users o ON o.id = g.owner_user_id
    WHERE g.created_at >= ${first} AND g.created_at < ${end} AND o.guest_since IS NULL
    GROUP BY 1
  `

  const activeRows = await sql<{ weekOf: string; week: number; active: number }[]>`
    WITH cohort AS (
      SELECT g.id, date_trunc('week', g.created_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS start
      FROM groups g
      WHERE g.created_at >= ${first} AND g.created_at < ${end}
    )
    SELECT to_char(c.start AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS week_of, n.week,
      COUNT(DISTINCT a.group_id)::int AS active
    FROM cohort c
    CROSS JOIN unnest(${ADMIN_COHORT_WEEKS as unknown as number[]}::int[]) AS n(week)
    JOIN (${groupActivity(sql, since)}) a ON a.group_id = c.id
      AND a.created_at >= c.start + n.week * interval '1 week'
      AND a.created_at < c.start + (n.week + 1) * interval '1 week'
    GROUP BY 1, 2
  `

  const groupsOf = new Map(cohortRows.map((row) => [row.weekOf, row.groups]))
  const activeOf = new Map(activeRows.map((row) => [`${row.weekOf}/${row.week}`, row.active]))
  return {
    active: { current: windows.active, previous: windows.activeBefore },
    activeTogether: { current: windows.together, previous: windows.togetherBefore },
    paying: paid.paying,
    newPaying: { current: paid.newPaying, previous: paid.newPayingBefore },
    cancelled: { current: paid.cancelled, previous: paid.cancelledBefore },
    cohorts: mondays.map((monday) => {
      const weekOf = monday.toISOString().slice(0, 10)
      return {
        weekOf,
        groups: groupsOf.get(weekOf) ?? 0,
        active: ADMIN_COHORT_WEEKS.map((week) =>
          monday.getTime() + (week + 1) * ONE_WEEK > now.getTime()
            ? null
            : activeOf.get(`${weekOf}/${week}`) ?? 0
        ),
      }
    }),
  }
}
