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
import { hasPaid, joinReceipts } from "../billing/payment-evidence.ts"

const ONE_WEEK = 7 * ONE_DAY_IN_MILLISECONDS

/** The Monday (UTC midnight) of the week that holds `now`. */
function mondayOf(now: Date): Date {
  const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  return new Date(day.getTime() - ((day.getUTCDay() + 6) % 7) * ONE_DAY_IN_MILLISECONDS)
}

/**
 * The rows of `audit_events` (`e`) matching `events` that make a group active: a person's act (an
 * actor, not an operator's act from the admin area, not an operator's read of a file) in a group
 * whose owner is not a guest. `events` filters by time, group or actor.
 */
function groupActivity(sql: postgres.Sql | postgres.TransactionSql, events: postgres.Fragment) {
  return sql`
    SELECT e.group_id, e.actor_user_id, e.created_at
    FROM audit_events e
    JOIN groups g ON g.id = e.group_id
    JOIN users o ON o.id = g.owner_user_id
    WHERE ${events}
      AND e.actor_user_id IS NOT NULL
      AND NOT (e.details ? ${OPERATOR_DETAIL}::text)
      AND e.event_kind <> ALL(${ADMIN_FILE_AUDIT_KINDS as string[]})
      AND o.guest_since IS NULL
  `
}

/**
 * Before the actor is cleared, save the ends of windows [end - 168 hours, end) that contain
 * one of their acts. Merge their acts first, so only overlap with a different deleted actor
 * counts as two. The deletion already holds the surviving groups' locks.
 */
export function deletedActorActivity(tx: postgres.TransactionSql, userId: number) {
  return tx`
    SELECT group_id, range_agg(tstzrange(created_at, created_at + interval '168 hours', '(]'))
      AS windows
    FROM (${groupActivity(tx, tx`e.actor_user_id = ${userId}`)}) activity
    GROUP BY group_id
  `
}

/**
 * One row per group (`g`) matching `groups` and week it counts in: its sign-up week `week_of` with
 * `week` 0, and with each of {@link ADMIN_COHORT_WEEKS} it was active in, by the audit rows matching
 * `events`. A guest's group gives none.
 */
function cohortWeeks(
  sql: postgres.Sql | postgres.TransactionSql,
  groups: postgres.Fragment,
  events: postgres.Fragment,
) {
  return sql`
    WITH cohort AS (
      SELECT g.id, g.deleted_actor_active,
        date_trunc('week', g.created_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS start
      FROM groups g JOIN users o ON o.id = g.owner_user_id
      WHERE ${groups} AND o.guest_since IS NULL
    )
    SELECT id, (start AT TIME ZONE 'UTC')::date AS week_of, 0 AS week FROM cohort
    UNION
    SELECT c.id, (c.start AT TIME ZONE 'UTC')::date, n.week
    FROM cohort c
    CROSS JOIN unnest(${ADMIN_COHORT_WEEKS as unknown as number[]}::int[]) AS n(week)
    JOIN (${groupActivity(sql, events)}) a ON a.group_id = c.id
      AND a.created_at >= c.start + n.week * interval '168 hours'
      AND a.created_at < c.start + (n.week + 1) * interval '168 hours'
    UNION
    SELECT c.id, (c.start AT TIME ZONE 'UTC')::date, n.week
    FROM cohort c
    CROSS JOIN unnest(${ADMIN_COHORT_WEEKS as unknown as number[]}::int[]) AS n(week)
    WHERE c.deleted_actor_active @> (c.start + (n.week + 1) * interval '168 hours')
  `
}

/** A group about to be removed for good, and one week it counts in; `week` 0 is its sign-up. */
export interface DepartingGroupWeek {
  id: string
  /** The Monday (UTC) of its sign-up week, `YYYY-MM-DD`. */
  weekOf: string
  week: number
}

/**
 * The weeks the groups `ids` count in, for {@link keepDepartedGroupWeeks}. Call it before their
 * delete, which empties the group of their audit rows.
 */
export async function departingGroupWeeks(
  tx: postgres.TransactionSql,
  ids: string[],
): Promise<DepartingGroupWeek[]> {
  const weeks = cohortWeeks(
    tx,
    tx`g.id = ANY(${ids}::uuid[])`,
    tx`e.group_id = ANY(${ids}::uuid[])`,
  )
  return await tx<DepartingGroupWeek[]>`
    SELECT id, to_char(week_of, 'YYYY-MM-DD') AS "weekOf", week
    FROM (${weeks}) departing
  `
}

/**
 * Adds groups removed for good to the counts {@link groupStats} keeps of them: counts only, no id.
 * The last statement of the transaction that removed them: a delete can wait for other people's
 * rows, and waiting with a week's count locked could deadlock with another removal.
 */
export async function keepDepartedGroupWeeks(
  tx: postgres.TransactionSql,
  rows: DepartingGroupWeek[],
): Promise<void> {
  if (rows.length === 0) return
  await tx`
    INSERT INTO departed_group_cohorts (week_of, week, groups)
    SELECT week_of, week, COUNT(*)
    FROM unnest(${rows.map((row) => row.weekOf)}::date[], ${rows.map((row) => row.week)}::int[])
      AS departed(week_of, week)
    GROUP BY week_of, week
    ORDER BY week_of, week
    ON CONFLICT (week_of, week)
      DO UPDATE SET groups = departed_group_cohorts.groups + EXCLUDED.groups
  `
}

/**
 * Reads the group numbers as of `now`. `active` and `activeTogether` cover the last 7 days and the
 * 7 days before, as `activeThisWeek` does. The cohorts are the {@link ADMIN_COHORT_COUNT} UTC
 * weeks that end with `now`'s; week `n` of a cohort that starts on Monday `S` is
 * `[S + 7n days, S + 7(n + 1) days)`, and `null` until it has ended. The oldest window starts
 * about eleven weeks back, so the audit rows read are those of that span only. The new paying and
 * cancelled groups include those whose subscription another one has replaced since.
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

  const recent = groupActivity(sql, sql`e.created_at >= ${twoWeeksAgo} AND e.created_at < ${now}`)
  const [windows] = await sql<
    { active: number; activeBefore: number; together: number; togetherBefore: number }[]
  >`
    WITH people AS (
      SELECT group_id,
        COUNT(DISTINCT actor_user_id) FILTER (WHERE created_at >= ${weekAgo}) AS now_people,
        COUNT(DISTINCT actor_user_id)
          FILTER (WHERE created_at >= ${twoWeeksAgo} AND created_at < ${weekAgo}) AS before_people
      FROM (${recent}) activity
      GROUP BY group_id
      UNION ALL
      SELECT g.id,
        (deleted_actor_active @> ${now}::timestamptz)::int
          + (deleted_actors_together @> ${now}::timestamptz)::int,
        (deleted_actor_active @> ${weekAgo}::timestamptz)::int
          + (deleted_actors_together @> ${weekAgo}::timestamptz)::int
      FROM groups g JOIN users o ON o.id = g.owner_user_id
      WHERE o.guest_since IS NULL AND g.deleted_actor_active <> '{}'
    ), per_group AS (
      SELECT SUM(now_people) AS now_people, SUM(before_people) AS before_people FROM people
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
  // never read here. One that never paid is neither new nor cancelled: a trial whose first charge
  // failed, or a full discount.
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
        WHERE s.status IN (${BillingStatus.Active}, ${BillingStatus.PastDue})
      )::int AS paying,
      COUNT(DISTINCT s.group_id) FILTER (WHERE s.active_since >= ${weekAgo})::int AS new_paying,
      COUNT(DISTINCT s.group_id) FILTER (
        WHERE s.active_since >= ${twoWeeksAgo} AND s.active_since < ${weekAgo}
      )::int AS new_paying_before,
      COUNT(DISTINCT s.group_id) FILTER (WHERE s.canceled_at >= ${weekAgo})::int AS cancelled,
      COUNT(DISTINCT s.group_id) FILTER (
        WHERE s.canceled_at >= ${twoWeeksAgo} AND s.canceled_at < ${weekAgo}
      )::int AS cancelled_before
    FROM (
      SELECT group_id, provider_subscription_id, status, ever_active, active_since, canceled_at
      FROM subscriptions
      UNION ALL
      SELECT group_id, provider_subscription_id, ${BillingStatus.Canceled}, ever_active,
        active_since, canceled_at
      FROM billing_replaced_subscriptions
      WHERE canceled_at >= ${twoWeeksAgo}
    ) s
    JOIN groups g ON g.id = s.group_id
    JOIN users o ON o.id = g.owner_user_id
    ${joinReceipts(sql)}
    WHERE o.guest_since IS NULL AND ${hasPaid(sql)}
  `

  const live = cohortWeeks(
    sql,
    sql`g.created_at >= ${first} AND g.created_at < ${end}`,
    sql`e.created_at >= ${since}`,
  )
  // One statement, so a purge that commits meanwhile moves a group from the live rows to the kept
  // counts without it being missed or counted twice.
  const cohortRows = await sql<{ weekOf: string; week: number; groups: number }[]>`
    SELECT to_char(week_of, 'YYYY-MM-DD') AS week_of, week, SUM(groups)::int AS groups
    FROM (
      SELECT week_of, week, COUNT(*) AS groups
      FROM (${live}) live
      GROUP BY week_of, week
      UNION ALL
      SELECT week_of, week, groups FROM departed_group_cohorts
      WHERE week_of >= ${first} AT TIME ZONE 'UTC'
    ) counted
    GROUP BY 1, 2
  `

  const groupsOf = new Map(cohortRows.map((row) => [`${row.weekOf}/${row.week}`, row.groups]))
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
        groups: groupsOf.get(`${weekOf}/0`) ?? 0,
        active: ADMIN_COHORT_WEEKS.map((week) =>
          monday.getTime() + (week + 1) * ONE_WEEK > now.getTime()
            ? null
            : groupsOf.get(`${weekOf}/${week}`) ?? 0
        ),
      }
    }),
  }
}
