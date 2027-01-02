import type postgres from "postgres"
import { BillingEventType, type SubscriptionEvent, SubscriptionStatus } from "@spy4x/billing"
import { endsWithinPeriod } from "@domain/billing"
import { recordDuplicateSubscription } from "./duplicate-subscriptions.ts"

/** The verified status at occurredAt when a fresh read replaced the event's subscription. */
export interface SubscriptionHistory {
  eventStatus?: SubscriptionStatus
}

/**
 * Whose subscription an event is about, and the table that keeps it. The names go into the SQL as
 * they are, so they only ever come from this type.
 */
export type SubscriptionHolder =
  | { table: "subscriptions"; key: "group_id"; id: string }
  | { table: "user_subscriptions"; key: "user_id"; id: number }

/** What the group or person held before an event, as far as deciding what changed needs. */
export interface HeldRow extends postgres.Row {
  providerSubscriptionId: string
  planId: string | null
  status: number
  billingPeriod: number | null
  cancelAtPeriodEnd: boolean
  cancelAt: Date | null
  trialEnd: Date | null
  everActive: boolean
  activeSince: Date | null
  canceledAt: Date | null
  /** The held subscription's customer was handed over by a transfer of ownership. */
  handedOver: boolean
}

/**
 * How events of one second are ordered. The provider stamps events in whole seconds, so a creation
 * and its first update can share one; a creation never follows an update, and nothing follows the
 * end of a subscription.
 */
const EVENT_RANK: Record<SubscriptionEvent["type"], number> = {
  [BillingEventType.SubscriptionCreated]: 1,
  [BillingEventType.SubscriptionUpdated]: 2,
  [BillingEventType.SubscriptionCanceled]: 3,
}

/** The statuses of a subscription that pays for its plan: a trial, or an active one. */
const PAYING_STATUSES: readonly SubscriptionStatus[] = [
  SubscriptionStatus.Trialing,
  SubscriptionStatus.Active,
]

/**
 * The statuses that give a subscription's plan: paying ones, and past due for its grace period.
 */
export const PLAN_GRANTING_STATUSES: readonly SubscriptionStatus[] = [
  ...PAYING_STATUSES,
  SubscriptionStatus.PastDue,
]

/** Why an event left the held subscription as it was; see `BillingApplyOutcome`. */
export type Refusal = "stale" | "canceling" | "refused"

/** What {@link storeSubscription} replaced, and the plan and period it stored. */
interface StoredChange {
  /** The subscription held before the event; `undefined` when this is the first. */
  before: HeldRow | undefined
  planId: string | null
  period: number | null
}

/**
 * What refusing a subscription that is not the held one means: `canceling` when the worker cancels
 * and refunds it, `refused` when it grants a plan and renews but nothing cancels it, else `stale`.
 */
export async function refusalOf(
  sql: postgres.TransactionSql,
  { id, status, cancelAtPeriodEnd, cancelAt, currentPeriodEnd }: SubscriptionEvent["subscription"],
): Promise<Refusal> {
  if (
    !PLAN_GRANTING_STATUSES.includes(status) ||
    endsWithinPeriod({ cancelAtPeriodEnd, cancelAt: cancelAt ?? null, currentPeriodEnd })
  ) {
    return "stale"
  }
  const recorded = await sql`
    SELECT 1 FROM billing_duplicate_subscriptions WHERE provider_subscription_id = ${id}
  `
  return recorded.length > 0 ? "canceling" : "refused"
}

/**
 * Stores one webhook event's subscription for the group or person in `holder`, whose own row the
 * caller has locked, by the rules `PostgresBillingRepository.applyEvent` describes: an older event
 * can correct grace history but cannot replace state. A second paying subscription is recorded as a
 * duplicate instead. A {@link Refusal} when the held subscription stays as it was.
 *
 * `handedOver` says the event's customer paid for a group before a transfer of ownership; never so
 * for a person.
 */
export async function storeSubscription(
  sql: postgres.TransactionSql,
  holder: SubscriptionHolder,
  event: SubscriptionEvent & SubscriptionHistory,
  { unknownPrice, handedOver }: { unknownPrice: boolean; handedOver: boolean },
): Promise<StoredChange | Refusal> {
  const table = sql(holder.table)
  const key = sql(holder.key)
  const { subscription } = event
  const rank = EVENT_RANK[event.type]
  // Only a payment on a known price can take over regardless of the held event's time.
  const paying = PAYING_STATUSES.includes(subscription.status) && !unknownPrice
  // Only the event proves what happened at occurredAt. If the read alone shows a failure,
  // start grace at observation until the failure event supplies an earlier date.
  const eventStatus = event.eventStatus ?? subscription.status
  const active = eventStatus === SubscriptionStatus.Active
  const failed = eventStatus === SubscriptionStatus.PastDue
  const overdue = subscription.status === SubscriptionStatus.PastDue
  const failure = failed ? event.occurredAt : new Date()
  const before = (
    await sql<HeldRow[]>`
      SELECT provider_subscription_id, plan_id, status, billing_period, cancel_at_period_end,
        cancel_at, trial_end, ever_active, active_since, canceled_at, EXISTS (
          SELECT 1 FROM billing_handed_over_customers AS handed
          WHERE handed.provider_customer_id = held.provider_customer_id
        ) AS handed_over
      FROM ${table} AS held WHERE ${key} = ${holder.id} FOR UPDATE
    `
  )[0]
  // A second subscription that pays while the held one pays too, such as two checkouts paid
  // side by side, would charge twice: the held one and its customer stay, and the worker cancels
  // and refunds the newcomer. After a transfer of ownership the held one
  // only runs out its period, so the new owner's takes over; the old owner's own events, from a
  // handed-over customer, are no newcomer.
  const different = before !== undefined && before.providerSubscriptionId !== subscription.id
  if (different && !handedOver) {
    // A different checkout can have paid earlier too. Only a known cancellation distinguishes
    // a late payment for a subscription this holder has already replaced.
    const replaced = await sql`
      SELECT 1 FROM billing_replaced_subscriptions
      WHERE ${key} = ${holder.id} AND provider_subscription_id = ${subscription.id}
    `
    if (replaced.length > 0) return "stale"
    // The group caller already checks this before resolving the owner. A personal duplicate
    // awaiting its refund cannot take over when the held subscription stops paying either.
    if (holder.table === "user_subscriptions" && !PAYING_STATUSES.includes(before.status)) {
      const duplicate = await sql`
        SELECT 1 FROM billing_duplicate_subscriptions
        WHERE provider_subscription_id = ${subscription.id}
      `
      if (duplicate.length > 0) {
        return PLAN_GRANTING_STATUSES.includes(subscription.status) ? "canceling" : "stale"
      }
    }
    if (paying && PAYING_STATUSES.includes(before.status) && !before.handedOver) {
      await recordDuplicateSubscription(sql, holder, subscription)
      return "canceling"
    }
  }
  // On a price no plan maps to, the held subscription keeps the plan it has. Any other one, or one
  // that has ended, gets no plan: a first subscription is still stored, so nobody can pay twice
  // through a second checkout.
  const kept = unknownPrice && before?.providerSubscriptionId === subscription.id &&
    before.status !== SubscriptionStatus.Canceled
  const planId = kept ? before.planId : subscription.planId
  const period = kept ? before.billingPeriod : subscription.period ?? null
  const written = await sql`
    INSERT INTO ${table} AS held (
      ${key},
      provider_subscription_id,
      plan_id,
      status,
      current_period_end,
      cancel_at_period_end,
      cancel_at,
      provider_event_at,
      provider_event_rank,
      past_due_since,
      grace_after,
      trial_end,
      quantity,
      ever_active,
      provider_customer_id,
      billing_period,
      active_since,
      canceled_at
    ) VALUES (
      ${holder.id},
      ${subscription.id},
      ${planId},
      ${subscription.status},
      ${subscription.currentPeriodEnd},
      ${subscription.cancelAtPeriodEnd},
      ${subscription.cancelAt ?? null},
      ${event.occurredAt},
      ${rank},
      ${overdue ? failure : null},
      ${failed && overdue ? null : event.occurredAt},
      ${subscription.trialEnd},
      ${subscription.quantity},
      ${active},
      ${subscription.customerId},
      ${period},
      ${active ? event.occurredAt : null},
      ${subscription.status === SubscriptionStatus.Canceled ? event.occurredAt : null}
    )
    ON CONFLICT (${key}) DO UPDATE SET
      provider_subscription_id = EXCLUDED.provider_subscription_id,
      plan_id = EXCLUDED.plan_id,
      status = EXCLUDED.status,
      current_period_end = EXCLUDED.current_period_end,
      cancel_at_period_end = EXCLUDED.cancel_at_period_end,
      cancel_at = EXCLUDED.cancel_at,
      provider_event_at = EXCLUDED.provider_event_at,
      provider_event_rank = EXCLUDED.provider_event_rank,
      past_due_since = CASE
        WHEN EXCLUDED.past_due_since IS NULL THEN NULL
        WHEN EXCLUDED.grace_after > held.past_due_since THEN EXCLUDED.past_due_since
        WHEN held.provider_subscription_id = EXCLUDED.provider_subscription_id
          THEN LEAST(held.past_due_since, EXCLUDED.past_due_since)
        ELSE EXCLUDED.past_due_since
      END,
      grace_after = CASE
        WHEN held.provider_subscription_id = EXCLUDED.provider_subscription_id
          THEN COALESCE(EXCLUDED.grace_after, held.grace_after)
        ELSE EXCLUDED.grace_after
      END,
      trial_end = EXCLUDED.trial_end,
      quantity = EXCLUDED.quantity,
      ever_active = EXCLUDED.ever_active OR (
        held.ever_active
        AND held.provider_subscription_id = EXCLUDED.provider_subscription_id
      ),
      provider_customer_id = EXCLUDED.provider_customer_id,
      billing_period = EXCLUDED.billing_period,
      -- When the held subscription first paid and was first canceled: written once, kept by a
      -- renewal or a second cancellation; another subscription starts both afresh.
      active_since = CASE
        WHEN held.provider_subscription_id = EXCLUDED.provider_subscription_id
          AND held.ever_active THEN held.active_since
        ELSE EXCLUDED.active_since
      END,
      canceled_at = CASE
        WHEN EXCLUDED.canceled_at IS NULL THEN NULL
        WHEN held.provider_subscription_id = EXCLUDED.provider_subscription_id
          THEN COALESCE(held.canceled_at, EXCLUDED.canceled_at)
        ELSE EXCLUDED.canceled_at
      END,
      updated_at = CURRENT_TIMESTAMP
    WHERE ${different && !handedOver && paying}
      OR ((held.provider_event_at, held.provider_event_rank)
          <= (EXCLUDED.provider_event_at, EXCLUDED.provider_event_rank)
        AND (held.provider_subscription_id = EXCLUDED.provider_subscription_id
          OR (NOT ${handedOver} AND held.status = ${SubscriptionStatus.Canceled}
            AND EXCLUDED.status <> ${SubscriptionStatus.Canceled})))
    RETURNING ${key}
  `
  if (written.length === 0) {
    // A retry may arrive before the first failure. Correct only this uninterrupted period.
    if (
      failed && before?.status === SubscriptionStatus.PastDue &&
      before.providerSubscriptionId === subscription.id
    ) {
      await sql`
        UPDATE ${table} SET past_due_since = ${event.occurredAt}, updated_at = CURRENT_TIMESTAMP
        WHERE ${key} = ${holder.id} AND past_due_since > ${event.occurredAt}
          AND (grace_after IS NULL OR grace_after < ${event.occurredAt})
      `
    }
    // If a recovery separates two known failures, only the latest failure is still certain.
    // An earlier failure after that recovery can still correct it, as above.
    if (active) {
      await sql`
        UPDATE ${table}
        SET ever_active = TRUE,
          active_since = CASE WHEN ever_active THEN active_since ELSE ${event.occurredAt} END,
          grace_after = GREATEST(grace_after, ${event.occurredAt}),
          past_due_since = CASE WHEN past_due_since < ${event.occurredAt}
            THEN provider_event_at ELSE past_due_since END,
          updated_at = CURRENT_TIMESTAMP
        WHERE ${key} = ${holder.id} AND provider_subscription_id = ${subscription.id}
          AND (NOT ever_active OR (past_due_since IS NOT NULL
            AND (grace_after IS NULL OR grace_after < ${event.occurredAt})))
      `
    }
    if (before?.providerSubscriptionId === subscription.id) return "stale"
    // On a price no plan maps to, a resend may still apply it once the price is in the settings.
    if (unknownPrice && !handedOver) return "stale"
    return await refusalOf(sql, subscription)
  }
  if (different && before.status === SubscriptionStatus.Canceled) {
    await sql`
      INSERT INTO billing_replaced_subscriptions (
        ${key}, provider_subscription_id, ever_active, active_since, canceled_at
      ) VALUES (
        ${holder.id}, ${before.providerSubscriptionId}, ${before.everActive},
        ${before.activeSince}, ${before.canceledAt}
      )
      ON CONFLICT DO NOTHING
    `
  }
  return { before, planId, period }
}
