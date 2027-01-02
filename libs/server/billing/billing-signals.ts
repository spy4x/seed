/**
 * The billing measures of the daily report (docs/self-improving.md, "Billing measures"): first
 * payers, cash by kind and currency, and recurring value. Accounts are matched inside the queries,
 * so only counts, sums and dates leave here: no customer, subscription, group or person.
 *
 * @module
 */
import type postgres from "postgres"
import { currencyDecimals } from "@spy4x/platform/universal/money"
import {
  billedPriceOf,
  BillingPeriod,
  BillingStatus,
  listPriceOf,
  type Plan,
  PLANS,
} from "@domain/billing"
import { hasPaid, joinReceipts } from "./payment-evidence.ts"

/** What the measures read. A database user that lacks one of these gets no billing measures. */
export const BILLING_SIGNAL_TABLES = [
  `billing_customers`,
  `billing_duplicate_subscriptions`,
  `billing_handed_over_customers`,
  `billing_invoices`,
  `billing_purchases`,
  `billing_refunds`,
  `billing_replaced_subscriptions`,
  `migrations`,
  `subscriptions`,
  `user_billing_customers`,
  `user_subscriptions`,
]

/** The migration that started each record, so the day its history begins. */
const COVERAGE_MIGRATIONS = {
  invoices: `2027_02_10_0012_billing_invoices.sql`,
  sales: `2027_01_23_0001_billing_purchases.sql`,
  refunds: `2027_02_09_0001_billing_refunds.sql`,
}

/** The records the measures are read from. */
export type BillingRecord = keyof typeof COVERAGE_MIGRATIONS

/** A sum in the currency's smallest unit, which has `decimals` digits after the point. */
export interface BillingAmount {
  amount: number
  currency: string
  decimals: number
}

/**
 * A measure for the period and for the one before. `null` is unknown: the period ended before its
 * record began. A period the record began in holds what was recorded since.
 */
export interface KnownOrNot<T> {
  current: T | null
  previous: T | null
}

/** The billing section of a report. Sums have one entry per currency; none is a known zero. */
export interface BillingSignals {
  /** When each record began, ISO 8601; `null` when the database does not say. */
  coverage: Record<BillingRecord, string | null>
  /** Groups and people whose earliest payment above zero is in the period. */
  firstPayers: KnownOrNot<number>
  /** The same, for those who may have paid before invoices were recorded. */
  payersWithUnknownHistory: KnownOrNot<number>
  /** Paid invoices above zero of no group or person the database still has. */
  unlinkedPayments: KnownOrNot<number>
  /** Paid on invoices of a subscription, after discounts and before refunds. */
  subscriptionCash: KnownOrNot<BillingAmount[]>
  /** Paid on invoices that name no subscription, before refunds. */
  otherInvoiceCash: KnownOrNot<BillingAmount[]>
  /** One-time purchases, before refunds. */
  oneTimeSales: KnownOrNot<BillingAmount[]>
  /** One-time purchases refunded in full, by the day of the refund. */
  refundedSales: KnownOrNot<BillingAmount[]>
  /** Full refunds of a payment that is no stored purchase, so their amount is unknown. */
  refundsWithoutAmount: KnownOrNot<number>
  /** The subscriptions that pay when the report is made, at their plan's list price. */
  recurringNow: {
    /** One month of each: a yearly price counts as its twelfth. */
    monthly: BillingAmount[]
    /** One year of each: a monthly price counts twelve times. */
    annualized: BillingAmount[]
    /** Paying subscriptions left out because no plan names their price. */
    unpriced: number
  }
}

interface Span {
  from: string
  to: string
}

/** What a query counted for the period and the one before. */
interface Counted {
  current: string
  previous: string
}

/**
 * Reads the billing measures in the caller's transaction, which needs every table of
 * {@link BILLING_SIGNAL_TABLES}. `plans` is the catalog, `PLANS` unless a test passes its own. Column
 * names are written in camelCase, because the report's own connection converts none.
 */
export async function readBillingSignals(
  sql: postgres.TransactionSql,
  period: Span,
  previous: Span,
  plans: readonly Plan[] = PLANS,
): Promise<BillingSignals> {
  const began = await sql<{ name: string; at: Date }[]>`
    SELECT name, created_at AT TIME ZONE current_setting('TimeZone') AS at FROM migrations
    WHERE name IN ${sql(Object.values(COVERAGE_MIGRATIONS))}
  `
  const since = (record: BillingRecord) =>
    began.find((row) => row.name === COVERAGE_MIGRATIONS[record])?.at.toISOString() ?? null
  const coverage = {
    invoices: since(`invoices`),
    sales: since(`sales`),
    refunds: since(`refunds`),
  }
  /** `current` and `previous`, each `null` when its period ended before `record` began. */
  const known = <T>(record: BillingRecord, current: T, before: T): KnownOrNot<T> => {
    const start = coverage[record]
    const covered = (span: Span) => start !== null && new Date(span.to) > new Date(start)
    return {
      current: covered(period) ? current : null,
      previous: covered(previous) ? before : null,
    }
  }

  const within = (column: string, span: Span) =>
    sql`${sql(column)} >= ${span.from} AND ${sql(column)} < ${span.to}`
  const count = async (record: BillingRecord, rows: postgres.Fragment) => {
    const [row] = await sql<Counted[]>`
      SELECT count(*) FILTER (WHERE ${within(`at`, period)}) AS current,
        count(*) FILTER (WHERE ${within(`at`, previous)}) AS previous
      FROM (${rows}) counted
    `
    return known(record, Number(row.current), Number(row.previous))
  }
  const sum = async (record: BillingRecord, rows: postgres.Fragment) => {
    const sums = await sql<(Counted & { currency: string; decimals: number })[]>`
      SELECT currency, decimals,
        COALESCE(SUM(amount) FILTER (WHERE ${within(`at`, period)}), 0) AS current,
        COALESCE(SUM(amount) FILTER (WHERE ${within(`at`, previous)}), 0) AS previous
      FROM (${rows}) summed
      GROUP BY currency, decimals ORDER BY currency, decimals
    `
    const amounts = (key: keyof Counted): BillingAmount[] =>
      sums.filter((row) => Number(row[key]) > 0)
        .map(({ currency, decimals, ...row }) => ({ amount: Number(row[key]), currency, decimals }))
    return known(record, amounts(`current`), amounts(`previous`))
  }

  const payers = firstPayments(sql, coverage.invoices)
  return {
    coverage,
    firstPayers: await count(`invoices`, sql`${payers} WHERE NOT unknown_history`),
    payersWithUnknownHistory: await count(`invoices`, sql`${payers} WHERE unknown_history`),
    unlinkedPayments: await count(
      `invoices`,
      sql`SELECT at FROM (${payments(sql)}) p WHERE account IS NULL`,
    ),
    subscriptionCash: await sum(
      `invoices`,
      sql`SELECT amount, currency, decimals, occurred_at AS at FROM billing_invoices
        WHERE subscription_id IS NOT NULL`,
    ),
    otherInvoiceCash: await sum(
      `invoices`,
      sql`SELECT amount, currency, decimals, occurred_at AS at FROM billing_invoices
        WHERE subscription_id IS NULL`,
    ),
    oneTimeSales: await sum(
      `sales`,
      sql`SELECT amount, currency, decimals, purchased_at AS at FROM billing_purchases`,
    ),
    refundedSales: await sum(
      `refunds`,
      sql`SELECT amount, currency, decimals, refunded_at AS at
        FROM billing_refunds JOIN billing_purchases USING (payment_id)`,
    ),
    refundsWithoutAmount: await count(
      `refunds`,
      sql`SELECT refunded_at AS at FROM billing_refunds r WHERE NOT EXISTS (
        SELECT 1 FROM billing_purchases b WHERE b.payment_id = r.payment_id
      )`,
    ),
    recurringNow: await recurringNow(sql, plans),
  }
}

/** Every subscription a group or person holds or has replaced, with the `account` it belongs to. */
function accountSubscriptions(sql: postgres.TransactionSql) {
  return sql`
    SELECT 'group ' || group_id AS account, provider_subscription_id, ever_active, active_since
    FROM subscriptions
    UNION ALL
    SELECT 'user ' || user_id, provider_subscription_id, ever_active, active_since
    FROM user_subscriptions
    UNION ALL
    -- A row with no cancellation date is from before the history was kept, so it may have paid.
    SELECT COALESCE('group ' || group_id, 'user ' || user_id), provider_subscription_id,
      ever_active OR canceled_at IS NULL, active_since
    FROM billing_replaced_subscriptions
  `
}

/**
 * Every payment above zero, with the `account` that made it, or null when none is known. An
 * invoice belongs to its subscription's account, else to its customer's. The invoices of a
 * subscription that was refused as a duplicate are left out: the worker refunds them.
 */
function payments(sql: postgres.TransactionSql) {
  return sql`
    SELECT COALESCE(s.account, c.account) AS account, i.occurred_at AS at
    FROM billing_invoices i
    LEFT JOIN (
      SELECT provider_subscription_id AS id, MIN(account) AS account
      FROM (${accountSubscriptions(sql)}) held GROUP BY 1
    ) s ON s.id = i.subscription_id
    LEFT JOIN (
      SELECT id, MIN(account) AS account FROM (
        SELECT provider_customer_id AS id, 'group ' || group_id AS account FROM billing_customers
        UNION ALL
        SELECT provider_customer_id, 'group ' || group_id FROM billing_handed_over_customers
        UNION ALL
        SELECT provider_customer_id, 'user ' || user_id FROM user_billing_customers
      ) customers GROUP BY id
    ) c ON c.id = i.customer_id
    WHERE i.amount > 0 AND (s.account IS NOT NULL OR NOT EXISTS (
      SELECT 1 FROM billing_duplicate_subscriptions d
      WHERE d.provider_subscription_id = i.subscription_id
    ))
    UNION ALL
    SELECT 'group ' || group_id, purchased_at FROM billing_purchases WHERE amount > 0
  `
}

/**
 * Each account once, `at` its earliest payment. `unknown_history` marks one that may have paid
 * earlier: a subscription of its own was active before invoices were recorded (`since`), and its receipts do not reach back to its start. The first day of the record
 * counts as before it, since an older API can still have been handling events then.
 */
function firstPayments(sql: postgres.TransactionSql, since: string | null) {
  return sql`
    SELECT at FROM (
      SELECT f.at, EXISTS (
        SELECT 1 FROM (${accountSubscriptions(sql)}) s ${joinReceipts(sql)}
        WHERE s.account = f.account AND s.ever_active
          AND COALESCE(s.active_since < ${since}::timestamptz + interval '24 hours', TRUE)
          AND COALESCE(r.first_at > s.active_since + interval '24 hours', TRUE)
      ) AS unknown_history
      FROM (
        SELECT account, MIN(at) AS at FROM (${payments(sql)}) p
        WHERE account IS NOT NULL GROUP BY account
      ) f
    ) payers
  `
}

/**
 * What the paying subscriptions of groups and people are worth at list price. A receipt cannot say
 * it: one invoice can hold a setup fee, a changed seat count or a single month's discount.
 */
async function recurringNow(
  sql: postgres.TransactionSql,
  plans: readonly Plan[],
): Promise<BillingSignals["recurringNow"]> {
  const rows = await sql<
    {
      planId: string | null
      quantity: number | null
      period: BillingPeriod | null
      founding: boolean
      count: number
    }[]
  >`
    SELECT plan_id AS "planId", quantity, billing_period AS period, founding, count(*)::int AS count
    FROM (
      SELECT provider_subscription_id, status, plan_id, quantity, billing_period, founding,
        ever_active, active_since
      FROM subscriptions
      UNION ALL
      SELECT provider_subscription_id, status, plan_id, quantity, billing_period, FALSE,
        ever_active, active_since
      FROM user_subscriptions
    ) s ${joinReceipts(sql)}
    WHERE status IN (${BillingStatus.Active}, ${BillingStatus.PastDue}) AND ${hasPaid(sql)}
    GROUP BY 1, 2, 3, 4
  `
  const monthly = new Map<string, number>()
  const annualized = new Map<string, number>()
  let unpriced = 0
  for (const row of rows) {
    const month = listPriceOf(row, plans)
    const billed = billedPriceOf(row, plans)
    if (month === null || billed === null) {
      unpriced += row.count
      continue
    }
    const { currency } = billed
    const year = row.period === BillingPeriod.Yearly ? billed.amount : billed.amount * 12
    monthly.set(currency, (monthly.get(currency) ?? 0) + month.amount * row.count)
    annualized.set(currency, (annualized.get(currency) ?? 0) + year * row.count)
  }
  const amounts = (sums: Map<string, number>) =>
    [...sums].map(([currency, amount]): BillingAmount => ({
      amount,
      currency,
      decimals: currencyDecimals(currency),
    })).sort((a, b) => a.currency.localeCompare(b.currency))
  return { monthly: amounts(monthly), annualized: amounts(annualized), unpriced }
}
