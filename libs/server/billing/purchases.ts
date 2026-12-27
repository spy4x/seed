/**
 * The read of a group's one-time purchases (`billing_purchases`), shared by the app and the admin
 * app.
 *
 * @module
 */

import type postgres from "postgres"
import { type GroupPurchase, PURCHASE_LIST_LIMIT } from "@domain/billing"

/**
 * The group's newest {@link PURCHASE_LIST_LIMIT} purchases, the last recorded first: the ids are
 * version 7. The row's customer, payment and checkout ids are never read.
 */
export async function readPurchasesOf(
  sql: postgres.Sql,
  groupId: string,
): Promise<GroupPurchase[]> {
  const rows = await sql<
    (Omit<GroupPurchase, "amount" | "purchasedAt" | "refundedAt"> & {
      amount: string
      purchasedAt: Date
      refundedAt: Date | null
    })[]
  >`
    SELECT id, product_id, quantity, amount::text AS amount, currency, purchased_at, refunded_at
    FROM billing_purchases LEFT JOIN billing_refunds USING (payment_id)
    WHERE group_id = ${groupId}
    ORDER BY id DESC LIMIT ${PURCHASE_LIST_LIMIT}
  `
  return rows.map((row) => ({
    id: row.id,
    productId: row.productId,
    quantity: row.quantity,
    amount: Number(row.amount),
    currency: row.currency,
    purchasedAt: row.purchasedAt.toISOString(),
    refundedAt: row.refundedAt?.toISOString() ?? null,
  }))
}
