import type postgres from "postgres"
import { BillingStatus } from "@domain/billing"
import { queueHandoverCancel } from "./handover-cancel.ts"

interface HeldRow extends postgres.Row {
  status: BillingStatus
}

/**
 * The billing half of a transfer of ownership, run in the transfer's transaction after the
 * group row is locked.
 *
 * - A subscription that has not ended gets its cancel at its period's end queued
 *   (`HANDOVER_CANCEL_JOB`), so the old owner's card is never charged again for a group they no
 *   longer own. One stored as ending already is queued too: its renewal may be back on at the
 *   provider, with the webhook that says so still on its way.
 * - The group's provider customer, and the held subscription's, are recorded as handed over, for
 *   good: the app opens no portal for them any more, so the new owner never sees the old owner's
 *   card, address or invoices, and the new owner's checkout makes a customer of their own. None of
 *   their subscriptions takes the group back, seat changes skip them, and their notices go to the
 *   owner recorded here. The held subscription is recorded with its customer: it was paid for this
 *   group before the transfer, so it runs out and is never refunded, unlike a checkout that customer
 *   pays later (`PostgresBillingRepository.applyEvent`).
 *
 * The provider is not called here: the job calls it once the transfer commits, and a transfer that
 * rolls back takes its job with it, so nothing needs to be undone.
 */
export async function handOverBilling(
  sql: postgres.TransactionSql,
  groupId: string,
): Promise<void> {
  const held = (
    await sql<HeldRow[]>`
      SELECT status FROM subscriptions WHERE group_id = ${groupId}
    `
  )[0]
  if (held && held.status !== BillingStatus.Canceled) {
    await queueHandoverCancel(sql, groupId)
  }
  // Read before the transfer moves the owner: the owner who paid with these customers.
  await sql`
    INSERT INTO billing_handed_over_customers (
      provider_customer_id, group_id, previous_owner_user_id, provider_subscription_id
    )
    SELECT customers.id, ${groupId}, groups.owner_user_id, (
      SELECT provider_subscription_id FROM subscriptions
      WHERE group_id = ${groupId} AND provider_customer_id = customers.id
    )
    FROM groups, (
      SELECT provider_customer_id AS id FROM billing_customers WHERE group_id = ${groupId}
      UNION
      SELECT provider_customer_id FROM subscriptions
      WHERE group_id = ${groupId} AND provider_customer_id IS NOT NULL
    ) AS customers
    WHERE groups.id = ${groupId}
    ON CONFLICT (provider_customer_id) DO NOTHING
  `
}
