/**
 * What the stored rows prove about money, as SQL shared by the billing module and the dashboard.
 * `ever_active` is entitlement, not payment: a trial turns active before its first invoice is
 * charged, and a fully discounted subscription is active for free.
 *
 * @module
 */

import type postgres from "postgres"

type Sql = postgres.Sql | postgres.TransactionSql

/**
 * The receipts of the subscription `s`, joined as `r` for {@link hasPaid}. They match by
 * subscription, never by customer or owner, so a person's own plan never counts for their group.
 * Grouped before the join, because `billing_invoices` has no index on the subscription and a
 * lookup per row would read every receipt each time.
 */
export function joinReceipts(sql: Sql) {
  return sql`
    LEFT JOIN (
      SELECT subscription_id, bool_or(amount > 0) AS paid, MIN(occurred_at) AS first_at
      FROM billing_invoices
      GROUP BY subscription_id
    ) r ON r.subscription_id = s.provider_subscription_id
  `
}

/**
 * Whether the subscription `s` has paid: a boolean, never null, over {@link joinReceipts}. A
 * receipt above zero proves it. Without one, a subscription that was ever active counts as paid
 * unless its receipts reach back to its start, because then none of them was a payment. One older
 * than the receipts, or with an unknown start, keeps the provider's word.
 */
export function hasPaid(sql: Sql) {
  return sql`(
    COALESCE(r.paid, FALSE)
    OR (s.ever_active AND COALESCE(r.first_at > s.active_since + interval '24 hours', TRUE))
  )`
}

/**
 * Whether the group `g` never paid for anything: no subscription that has paid, no receipt above
 * zero of its current or handed-over customer or of a subscription a later one replaced, and no
 * one-time purchase above zero. A refund does not erase a purchase. A replaced subscription needs
 * the receipt, because a trial that was cancelled before it paid is kept there too.
 *
 * The groups that paid are collected once, as `NOT IN`: with a `NOT EXISTS` per group, Postgres
 * read every receipt again for each group it listed. No branch may answer a null group, which
 * would empty the list.
 */
export function neverPaid(sql: Sql) {
  return sql`g.id NOT IN (
    SELECT s.group_id FROM subscriptions s ${joinReceipts(sql)} WHERE ${hasPaid(sql)}
    UNION ALL
    SELECT c.group_id FROM billing_customers c
    JOIN billing_invoices i ON i.customer_id = c.provider_customer_id
    WHERE i.amount > 0
    UNION ALL
    SELECT h.group_id FROM billing_handed_over_customers h
    JOIN billing_invoices i ON i.customer_id = h.provider_customer_id
    WHERE i.amount > 0
    UNION ALL
    SELECT old.group_id FROM billing_replaced_subscriptions old
    JOIN billing_invoices i ON i.subscription_id = old.provider_subscription_id
    WHERE old.group_id IS NOT NULL AND i.amount > 0
    UNION ALL
    SELECT b.group_id FROM billing_purchases b WHERE b.amount > 0
  )`
}
