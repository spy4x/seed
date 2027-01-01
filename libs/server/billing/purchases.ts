/**
 * The read of a group's one-time purchases (`billing_purchases`), shared by the app and the admin
 * app.
 *
 * @module
 */

import type postgres from "postgres"
import {
  duplicatePlanPurchaseIds,
  type GroupPurchase,
  ownedPlanId,
  type Plan,
  PLANS,
  type Product,
  PRODUCTS,
  PURCHASE_LIST_LIMIT,
} from "@domain/billing"

/**
 * The group's newest {@link PURCHASE_LIST_LIMIT} purchases, the last recorded first: the ids are
 * version 7. The row's customer, payment and checkout ids are never read. When the list hits the
 * limit, older unrefunded purchases are checked too so a later duplicate plan purchase is flagged
 * with `boughtTwice: true`.
 */
export async function readPurchasesOf(
  sql: postgres.Sql,
  groupId: string,
  plans: readonly Plan[] = PLANS,
  products: readonly Product[] = PRODUCTS,
): Promise<GroupPurchase[]> {
  const rows = await sql<
    (Omit<GroupPurchase, "amount" | "purchasedAt" | "refundedAt" | "boughtTwice"> & {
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
  const list: GroupPurchase[] = rows.map((row) => ({
    id: row.id,
    productId: row.productId,
    quantity: row.quantity,
    amount: Number(row.amount),
    currency: row.currency,
    purchasedAt: row.purchasedAt.toISOString(),
    refundedAt: row.refundedAt?.toISOString() ?? null,
  }))
  let alreadyOwned: string | null = null
  if (rows.length === PURCHASE_LIST_LIMIT) {
    const oldest = rows[rows.length - 1]
    const older = await sql<{ productId: string }[]>`
      SELECT DISTINCT p.product_id
      FROM billing_purchases p
      WHERE p.group_id = ${groupId}
        AND p.id < ${oldest.id}
        AND NOT EXISTS (
          SELECT 1 FROM billing_refunds r WHERE r.payment_id = p.payment_id
        )
    `
    alreadyOwned = ownedPlanId(
      older.map((row) => row.productId),
      plans,
      products,
    )
  }
  const duplicates = duplicatePlanPurchaseIds(list, plans, products, alreadyOwned)
  return list.map((purchase) =>
    duplicates.has(purchase.id) ? { ...purchase, boughtTwice: true } : purchase
  )
}
