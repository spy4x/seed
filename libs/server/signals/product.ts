/**
 * The product collector: counts from the product's own Postgres, for the period and the one
 * before. It reads only aggregates and the strategy archive in a read-only transaction, so no person's
 * row, address or id ever leaves the database. A count whose table this database does not have
 * is left out, not an error. `SIGNALS_DATABASE_URL` names a read-only role when set; otherwise the
 * app's own `DB_*` settings connect.
 *
 * @module
 */
import postgres from "postgres"
import { createSqlFromEnv, PostgresEnvName } from "@spy4x/server/db"
import { type EnvReader, readEnvRecord } from "@spy4x/platform/server/process"
import { BillingEventType } from "@spy4x/billing"
import { AuthAuditEventType, type StrategyReport } from "@domain/identity"
import {
  BILLING_SIGNAL_TABLES,
  type BillingSignals,
  readBillingSignals,
} from "@server/billing/billing-signals.ts"
import { readStrategyReports } from "./strategy.ts"
import type { SignalsPeriod } from "./bundle.ts"

/** The optional setting naming the product's main table, whose new rows are counted. */
export const MAIN_TABLE_SETTING = `SIGNALS_MAIN_TABLE`

/** The optional setting with a read-only role's connection URL. */
export const DATABASE_URL_SETTING = `SIGNALS_DATABASE_URL`

/** A number for the period and for the period before. */
export interface PeriodCount {
  current: number
  previous: number
}

/** What the product collector counts, each for the period and the one before. */
export interface ProductCounts {
  /** Completed registrations, including guests who kept their accounts. */
  signUps: PeriodCount
  /** Successful sign-ins. */
  signIns: PeriodCount
  /** Subscriptions the payment provider reported created (trials included). */
  subscriptionsCreated: PeriodCount
  /** Subscriptions the payment provider reported ended. */
  subscriptionsCanceled: PeriodCount
  /** Events that reported an invoice paid: repeats and zero invoices, such as a trial's, count. */
  paymentsSucceeded: PeriodCount
  /** Payment attempts that failed. */
  paymentsFailed: PeriodCount
  /** Background jobs the worker gave up on after their last attempt (docs/jobs.md). */
  failedJobs: PeriodCount
}

/** The product collector's section of a bundle. A count whose table is missing is left out. */
export interface ProductSignals extends Partial<ProductCounts> {
  /** First payers, cash and recurring value; left out when a table they need cannot be read. */
  billing?: BillingSignals
  /** Latest saved reports, with their own UTC dates independent of the rolling window. */
  strategy?: StrategyReport[]
  /** Rows created in `SIGNALS_MAIN_TABLE`, when it is set and valid. */
  mainTable?: { name: string; created: PeriodCount }
}

/** One count: its table, the time column the period is read on, and an optional condition. */
interface CountQuery {
  table: string
  column: string
  where?: (
    sql: postgres.Sql | postgres.TransactionSql,
  ) => postgres.PendingQuery<postgres.Row[]> | postgres.Fragment
}

/** Every count but the main table's. Each names only its table; values are bound parameters. */
const COUNTS: Record<keyof ProductCounts, CountQuery> = {
  signUps: {
    table: `auth_audits`,
    column: `created_at`,
    where: (sql) =>
      sql`event_type IN (${AuthAuditEventType.SIGNED_UP}, ${AuthAuditEventType.GUEST_KEPT})`,
  },
  signIns: {
    table: `auth_audits`,
    column: `created_at`,
    where: (sql) => sql`event_type = ${AuthAuditEventType.SIGNED_IN}`,
  },
  subscriptionsCreated: {
    table: `billing_events`,
    column: `received_at`,
    where: (sql) => sql`event_type = ${BillingEventType.SubscriptionCreated}`,
  },
  subscriptionsCanceled: {
    table: `billing_events`,
    column: `received_at`,
    where: (sql) => sql`event_type = ${BillingEventType.SubscriptionCanceled}`,
  },
  paymentsSucceeded: {
    table: `billing_events`,
    column: `received_at`,
    where: (sql) => sql`event_type = ${BillingEventType.PaymentSucceeded}`,
  },
  paymentsFailed: {
    table: `billing_events`,
    column: `received_at`,
    where: (sql) => sql`event_type = ${BillingEventType.PaymentFailed}`,
  },
  // The worker closes a job it gives up on with its error's class (libs/server/jobs/job-failures.ts).
  failedJobs: {
    table: `outbox_events`,
    column: `processed_at`,
    where: (sql) => sql`last_error_code IS NOT NULL AND cancelled_at IS NULL`,
  },
}

/**
 * How the product collector connects: a read-only role's URL, or the app's `DB_*` settings; `null`
 * when neither is set. Nothing connects, or reads the driver's own `PG*` variables, until it is
 * called.
 */
export function productConnection(env: EnvReader): (() => postgres.Sql) | null {
  const url = env.get(DATABASE_URL_SETTING)?.trim()
  if (url) return () => postgres(url, { max: 1, onnotice: () => {} })
  const settings = readEnvRecord(Object.values(PostgresEnvName), env)
  if (!settings[PostgresEnvName.Host]) return null
  return () => {
    const sql = createSqlFromEnv(settings, { max: 1 })
    if (!sql) throw new Error(`the DB_* settings are incomplete`)
    return sql
  }
}

/**
 * Counts `period` and `previous` in `sql`'s current schema, in one read-only transaction. A
 * `mainTable` (`table`, or `schema.table` for another schema) that names no table with a
 * `created_at` column is passed to `fail` and left out; the other counts still come back. Throws
 * only when the database does.
 */
export async function readProductSignals(
  sql: postgres.Sql,
  period: SignalsPeriod,
  previous: SignalsPeriod,
  mainTable: string | null,
  fail: (reason: string) => void,
): Promise<ProductSignals> {
  return await sql.begin(`READ ONLY`, async (tx) => {
    const rows = await tx<
      { schema: string; table: string; column: string; current: boolean }[]
    >`
      SELECT table_schema AS schema, table_name AS table, column_name AS column,
        table_schema = current_schema() AS current
      FROM information_schema.columns
      WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
    `
    const has = (table: string, column: string, schema?: string) =>
      rows.some((row) =>
        row.table === table && row.column === column &&
        (schema === undefined ? row.current : row.schema === schema)
      )
    const count = async (query: CountQuery): Promise<PeriodCount> => {
      const [row] = await tx<{ current: string; previous: string }[]>`
        SELECT
          count(*) FILTER (WHERE ${tx(query.column)} >= ${period.from}
            AND ${tx(query.column)} < ${period.to}) AS current,
          count(*) FILTER (WHERE ${tx(query.column)} >= ${previous.from}
            AND ${tx(query.column)} < ${previous.to}) AS previous
        FROM ${tx(query.table)}
        WHERE ${tx(query.column)} >= ${previous.from}
          ${query.where ? tx`AND ${query.where(tx)}` : tx``}
      `
      return { current: Number(row.current), previous: Number(row.previous) }
    }
    const signals: ProductSignals = {}
    if (has("strategy_reports", "first_day")) {
      const strategy = await readStrategyReports(tx, true)
      if (strategy.length) signals.strategy = strategy
    }
    for (const [name, query] of Object.entries(COUNTS) as [keyof ProductCounts, CountQuery][]) {
      if (has(query.table, query.column)) signals[name] = await count(query)
    }
    const unread = BILLING_SIGNAL_TABLES.filter((table) =>
      !rows.some((row) => row.current && row.table === table)
    )
    if (unread.length === 0) signals.billing = await readBillingSignals(tx, period, previous)
    else if (signals.paymentsSucceeded) {
      const more = unread.length > 1 ? ` and ${unread.length - 1} more` : ``
      fail(`billing measures need SELECT on ${unread[0]}${more}`)
    }
    if (mainTable !== null) {
      const parts = mainTable.split(`.`)
      const found = parts.length === 1
        ? has(mainTable, `created_at`)
        : parts.length === 2 && has(parts[1], `created_at`, parts[0])
      if (found) {
        signals.mainTable = {
          name: mainTable,
          created: await count({ table: mainTable, column: `created_at` }),
        }
      } else fail(`${MAIN_TABLE_SETTING} names no table with a created_at column`)
    }
    return signals
  }) as ProductSignals
}
