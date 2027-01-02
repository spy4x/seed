import type postgres from "postgres"
import type { SubscriptionEvent } from "@spy4x/billing"
import {
  type PersonalBillingRepository,
  personalReferenceUserId,
  type StoredPersonalSubscription,
} from "@domain/billing"
import { hasPaid, joinReceipts } from "./payment-evidence.ts"
import { type Refusal, storeSubscription } from "./subscription-store.ts"

/**
 * A person's own subscription in Postgres. It checks nothing about who asks: the handlers pass the
 * signed-in person's id and no other.
 */
export class PostgresPersonalBillingRepository implements PersonalBillingRepository {
  constructor(private readonly sql: postgres.Sql) {}

  get(userId: number): Promise<StoredPersonalSubscription | null> {
    return readPersonalSubscription(this.sql, this.sql`${userId}`)
  }

  async customerOf(userId: number): Promise<string | null> {
    const [row] = await this.sql<{ providerCustomerId: string }[]>`
      SELECT provider_customer_id FROM user_billing_customers WHERE user_id = ${userId}
    `
    return row?.providerCustomerId ?? null
  }

  /**
   * One conditional `UPDATE` of the row `PostgresBillingRepository.claimTrial` updates, so Postgres
   * lets one of the two through. A trial used with no group is this person's own earlier claim,
   * such as a checkout they left without paying, and may be claimed again; the checkout offers no
   * trial once they have a customer.
   */
  async claimTrial(userId: number): Promise<boolean> {
    const rows = await this.sql`
      UPDATE users SET trial_used_at = COALESCE(trial_used_at, now())
      WHERE id = ${userId} AND trial_group_id IS NULL
      RETURNING id
    `
    return rows.length > 0
  }
}

/** The stored subscription of the person `userId` gives: a value or a subquery. */
async function readPersonalSubscription(
  sql: postgres.Sql,
  userId: postgres.PendingQuery<postgres.Row[]>,
): Promise<StoredPersonalSubscription | null> {
  const [row] = await sql<StoredPersonalSubscription[]>`
    SELECT
      s.provider_subscription_id,
      s.plan_id,
      s.status,
      s.current_period_end,
      s.cancel_at_period_end,
      s.cancel_at,
      s.past_due_since,
      s.trial_end,
      s.quantity,
      s.billing_period AS period,
      s.ever_active,
      ${hasPaid(sql)} AS has_paid
    FROM user_subscriptions s
    ${joinReceipts(sql)}
    WHERE s.user_id = (${userId})
  `
  return row ?? null
}

/** The personal subscription of the group's owner at this moment: a member's own never counts. */
export function ownerSubscriptionOf(
  sql: postgres.Sql,
  groupId: string,
): Promise<StoredPersonalSubscription | null> {
  return readPersonalSubscription(sql, sql`SELECT owner_user_id FROM groups WHERE id = ${groupId}`)
}

/**
 * The person a checkout's `reference` names, or `null`. Their row is locked before the
 * subscription's, so two first events of one person run one after the other.
 */
export async function lockPersonNamed(
  sql: postgres.TransactionSql,
  reference: string | null,
): Promise<number | null> {
  const [row] = await sql<{ id: number }[]>`
    SELECT id FROM users WHERE id = ${personalReferenceUserId(reference)} FOR NO KEY UPDATE
  `
  return row?.id ?? null
}

/** The person whose own provider customer this is, locked as {@link lockPersonNamed} does. */
export async function lockPersonPaying(
  sql: postgres.TransactionSql,
  customerId: string,
): Promise<number | null> {
  const [row] = await sql<{ id: number }[]>`
    SELECT users.id FROM user_billing_customers
    JOIN users ON users.id = user_billing_customers.user_id
    WHERE user_billing_customers.provider_customer_id = ${customerId}
    FOR NO KEY UPDATE OF users
  `
  return row?.id ?? null
}

/**
 * Applies a webhook event to the locked person's own subscription and keeps the customer it bills.
 * A customer that another person or a group holds, or that a group's former owner paid with, stays
 * theirs: nobody opens the portal of another payer, and an event naming it is still applied instead
 * of failing forever.
 */
export async function applyPersonalEvent(
  sql: postgres.TransactionSql,
  userId: number,
  event: SubscriptionEvent,
  unknownPrice: boolean,
): Promise<"applied" | Refusal> {
  const stored = await storeSubscription(
    sql,
    { table: "user_subscriptions", key: "user_id", id: userId },
    event,
    { unknownPrice, handedOver: false },
  )
  if (typeof stored === "string") return stored
  const { customerId } = event.subscription
  await sql`
    INSERT INTO user_billing_customers (user_id, provider_customer_id)
    SELECT ${userId}, ${customerId}
    WHERE NOT EXISTS (
      SELECT 1 FROM user_billing_customers
      WHERE provider_customer_id = ${customerId} AND user_id <> ${userId}
    )
    AND NOT EXISTS (SELECT 1 FROM billing_customers WHERE provider_customer_id = ${customerId})
    AND NOT EXISTS (
      SELECT 1 FROM billing_handed_over_customers WHERE provider_customer_id = ${customerId}
    )
    ON CONFLICT (user_id) DO UPDATE SET provider_customer_id = EXCLUDED.provider_customer_id
  `
  return "applied"
}
