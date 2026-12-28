import type postgres from "postgres"
import { BillingEventType } from "@spy4x/billing"
import { AuthAuditEventType, type StrategyReport } from "@domain/identity"

type Client = postgres.Sql | postgres.TransactionSql

/**
 * Freeze the last finished UTC day and Monday–Sunday week in one statement. A missed tick
 * retries the same periods. Longer outages leave gaps. Only new periods read the event tables.
 */
export async function saveStrategyReports(sql: Client, now: Date, billing: boolean): Promise<void> {
  const today = now.toISOString().slice(0, 10)
  await sql`
    WITH periods(cadence, first_day, days) AS (VALUES
      ('daily', ${today}::date - 1, 1),
      ('weekly', date_trunc('week', ${today}::timestamp)::date - 7, 7)
    ), missing AS MATERIALIZED (
      SELECT *, first_day::timestamp AT TIME ZONE 'UTC' AS lo,
        (first_day + days)::timestamp AT TIME ZONE 'UTC' AS hi
      FROM periods p WHERE NOT EXISTS (
        SELECT 1 FROM strategy_reports r WHERE r.cadence = p.cadence AND r.first_day = p.first_day
      )
    ), counts AS MATERIALIZED (
      SELECT m.*, (
        SELECT count(DISTINCT user_id) FROM auth_audits
        WHERE event_type IN (${AuthAuditEventType.SIGNED_UP}, ${AuthAuditEventType.GUEST_KEPT})
          AND created_at >= lo AND created_at < hi
      ) AS sign_ups, b.*
      FROM missing m LEFT JOIN LATERAL (
        SELECT count(*) FILTER (WHERE event_type = ${BillingEventType.SubscriptionCreated}) AS started,
          count(*) FILTER (WHERE event_type = ${BillingEventType.SubscriptionCanceled}) AS ended
        FROM billing_events WHERE received_at >= lo AND received_at < hi
      ) b ON ${billing}
    )
    INSERT INTO strategy_reports (cadence, first_day, sign_ups, started, ended, action)
    SELECT c.cadence, c.first_day, c.sign_ups, c.started, c.ended, CASE
      WHEN c.ended > c.started THEN 'lost'
      WHEN c.sign_ups < p.sign_ups THEN 'drop'
      WHEN c.sign_ups > 0 AND p.sign_ups > 0 AND c.started = 0 AND p.started = 0 THEN 'stalled'
      ELSE 'none' END
    FROM counts c LEFT JOIN strategy_reports p
      ON p.cadence = c.cadence AND p.first_day = c.first_day - c.days
    ON CONFLICT DO NOTHING
  `
}

/** Join only the exact preceding period. A missing comparison is never zero. */
export async function readStrategyReports(sql: Client, latest = false): Promise<StrategyReport[]> {
  return await sql<StrategyReport[]>`
    SELECT ${latest ? sql`DISTINCT ON (r.cadence)` : sql``}
      r.cadence, to_char(r.first_day, 'YYYY-MM-DD') AS start,
      to_char(r.first_day + days - 1, 'YYYY-MM-DD') AS "end",
      r.sign_ups AS "signUps", r.started, r.ended, r.action, r.issues,
      CASE WHEN p.first_day IS NOT NULL THEN json_build_object(
        'start', to_char(p.first_day, 'YYYY-MM-DD'), 'end', to_char(r.first_day - 1, 'YYYY-MM-DD'),
        'signUps', p.sign_ups, 'started', p.started, 'ended', p.ended
      ) END AS previous
    FROM strategy_reports r
    CROSS JOIN LATERAL (SELECT CASE WHEN r.cadence = 'daily' THEN 1 ELSE 7 END AS days) d
    LEFT JOIN strategy_reports p ON p.cadence = r.cadence AND p.first_day = r.first_day - days
    ORDER BY r.cadence, r.first_day DESC
  `
}

/** Append at most three distinct issue numbers. A retry of a saved link succeeds. */
export async function linkStrategyIssue(
  sql: Client,
  cadence: StrategyReport["cadence"],
  start: string,
  issue: number,
): Promise<boolean> {
  const rows = await sql`
    UPDATE strategy_reports
    SET issues = CASE WHEN ${issue} = ANY(issues) THEN issues ELSE array_append(issues,${issue}) END
    WHERE cadence = ${cadence} AND first_day = ${start}::date
      AND (cardinality(issues) < 3 OR ${issue} = ANY(issues))
    RETURNING first_day
  `
  return rows.length === 1
}
