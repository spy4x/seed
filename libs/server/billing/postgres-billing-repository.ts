import type postgres from "postgres"
import {
  type BillingEvent,
  BillingEventType,
  type PurchaseEvent,
  type SubscriptionEvent,
  SubscriptionStatus,
} from "@spy4x/billing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import {
  BILLING_EVENTS,
  type BillingApplyOutcome,
  BillingNoticeKind,
  type BillingRepository,
  findPlan,
  type GroupPurchase,
  type Plan,
  PLANS,
  type StoredGift,
  type StoredSubscription,
} from "@domain/billing"
import type { GroupRole } from "@domain/groups"
import {
  GroupNotActiveError,
  lockActorRole,
  recordGroupChange,
} from "@server/groups/group-change-log.ts"
import { PostgresInvitationRepository } from "@server/groups/postgres-invitation-repository.ts"
import { scheduleBillingNotice, trialNoticeAt } from "./billing-notices.ts"
import { recordDuplicateSubscription } from "./duplicate-subscriptions.ts"
import { readPurchasesOf } from "./purchases.ts"
import { queueSeatSync } from "./seat-sync.ts"
import { recordReferral, referralCodeOf } from "./referrals.ts"

interface SubscriptionRow extends postgres.Row, StoredSubscription {}

interface CustomerRow extends postgres.Row {
  providerCustomerId: string
}

/** What the group held before an event, as far as deciding what changed needs. */
interface HeldRow extends postgres.Row {
  providerSubscriptionId: string
  planId: string | null
  status: number
  billingPeriod: number | null
  cancelAtPeriodEnd: boolean
  trialEnd: Date | null
  /** The held subscription's customer was handed over by a transfer of ownership. */
  handedOver: boolean
}

interface GroupOwnerRow extends postgres.Row {
  id: string
  ownerUserId: number
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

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
 * The statuses that give a group its subscription's plan: paying ones, and past due for its grace
 * period.
 */
const PLAN_GRANTING_STATUSES: readonly SubscriptionStatus[] = [
  ...PAYING_STATUSES,
  SubscriptionStatus.PastDue,
]

/**
 * Billing in Postgres: each group's subscription and customer, and every webhook event already
 * handled. It checks no role; the handlers decide who may call it, and the webhook is trusted only
 * after its signature passes.
 */
export class PostgresBillingRepository implements BillingRepository {
  /** `plans` is the catalog, `PLANS` unless a test passes its own. */
  constructor(
    private readonly sql: postgres.Sql,
    private readonly plans: readonly Plan[] = PLANS,
  ) {}

  async get(groupId: string): Promise<StoredSubscription | null> {
    const row = (
      await this.sql<SubscriptionRow[]>`
        SELECT
          group_id,
          provider_subscription_id,
          plan_id,
          status,
          current_period_end,
          cancel_at_period_end,
          past_due_since,
          trial_end,
          quantity,
          billing_period AS period,
          ever_active
        FROM subscriptions
        WHERE group_id = ${groupId}
      `
    )[0]
    return row
      ? {
        groupId: row.groupId,
        providerSubscriptionId: row.providerSubscriptionId,
        planId: row.planId,
        status: row.status,
        currentPeriodEnd: row.currentPeriodEnd,
        cancelAtPeriodEnd: row.cancelAtPeriodEnd,
        pastDueSince: row.pastDueSince,
        trialEnd: row.trialEnd,
        quantity: row.quantity,
        period: row.period,
        everActive: row.everActive,
      }
      : null
  }

  /**
   * The actor's role through `lockActorRole`, in a transaction of its own. The transaction ends
   * before the caller talks to the provider, so no group lock is held over the network.
   */
  async lockedRoleOf(groupId: string, userId: number): Promise<GroupRole | null> {
    try {
      return await this.sql.begin((transaction: postgres.TransactionSql) =>
        lockActorRole(transaction, groupId, userId)
      )
    } catch (error) {
      if (error instanceof GroupNotActiveError) return null
      throw error
    }
  }

  async customerOf(groupId: string): Promise<string | null> {
    const row = (
      await this.sql<CustomerRow[]>`
        SELECT provider_customer_id FROM billing_customers
        WHERE group_id = ${groupId} AND NOT EXISTS (
          SELECT 1 FROM billing_handed_over_customers AS handed
          WHERE handed.provider_customer_id = billing_customers.provider_customer_id
        )
      `
    )[0]
    return row?.providerCustomerId ?? null
  }

  async handedOver(groupId: string): Promise<boolean> {
    const rows = await this.sql`
      SELECT 1 FROM billing_handed_over_customers AS handed
      WHERE handed.group_id = ${groupId} AND (
        handed.provider_customer_id IN (
          SELECT provider_customer_id FROM billing_customers WHERE group_id = ${groupId}
        )
        OR handed.provider_customer_id IN (
          SELECT provider_customer_id FROM subscriptions WHERE group_id = ${groupId}
        )
      )
    `
    return rows.length > 0
  }

  /** Counted by the invitations' own count, so a seat and the `maxMembers` cap never disagree. */
  async membersOf(groupId: string): Promise<number> {
    return await new PostgresInvitationRepository(this.sql).countMembers(groupId)
  }

  /**
   * One conditional `UPDATE`: Postgres locks the person's row, so a second checkout of another
   * group that runs at the same time re-reads it after the first commits and finds the trial gone.
   * The time is kept from the first claim.
   *
   * A repeat claim holds only while the trial's group is the one made before the first claim: a
   * group purged and made again with its old id (the client picks a new group's id) is newer than
   * the claim and gets no second trial. Both times are compared in milliseconds, rounded as
   * `groups.created_at` is stored, so a group made in the claim's millisecond still counts.
   */
  async claimTrial(userId: number, groupId: string): Promise<boolean> {
    const rows = await this.sql`
      UPDATE users SET
        trial_group_id = ${groupId},
        trial_used_at = COALESCE(trial_used_at, now())
      WHERE id = ${userId} AND (
        trial_group_id IS NULL OR (
          trial_group_id = ${groupId} AND EXISTS (
            SELECT 1 FROM groups
            WHERE groups.id = ${groupId}
              AND groups.created_at <= users.trial_used_at::TIMESTAMPTZ(3)
          )
        )
      )
      RETURNING id
    `
    return rows.length > 0
  }

  /**
   * The trial's group counts only when made before the claim, as {@link claimTrial} decides. Its
   * name is read only for a member: a person who left the group no longer sees it.
   */
  async trialOf(
    userId: number,
  ): Promise<{ groupId: string | null; groupName: string | null } | null> {
    const [row] = await this.sql<{ groupId: string | null; groupName: string | null }[]>`
      SELECT groups.id AS group_id,
        CASE WHEN group_members.user_id IS NOT NULL THEN groups.name END AS group_name
      FROM users
      LEFT JOIN groups ON groups.id = users.trial_group_id
        AND groups.created_at <= users.trial_used_at::TIMESTAMPTZ(3)
      LEFT JOIN group_members ON group_members.group_id = groups.id
        AND group_members.user_id = users.id
      WHERE users.id = ${userId} AND users.trial_group_id IS NOT NULL
    `
    return row ? { groupId: row.groupId, groupName: row.groupName } : null
  }

  async giftOf(groupId: string): Promise<StoredGift | null> {
    const [row] = await this.sql<(postgres.Row & StoredGift)[]>`
      SELECT plan_id, ends_at, ended_at FROM billing_gifts
      WHERE group_id = ${groupId} AND ended_at IS NULL
    `
    return row ? { planId: row.planId, endsAt: row.endsAt, endedAt: row.endedAt } : null
  }

  referralCodeOf(groupId: string): Promise<string> {
    return referralCodeOf(this.sql, groupId)
  }

  purchasesOf(groupId: string): Promise<GroupPurchase[]> {
    return readPurchasesOf(this.sql, groupId)
  }

  /** Records `referredGroupId` as referred by the group whose link has `code`; see `referrals.ts`. */
  recordReferral(code: string, referredGroupId: string): Promise<void> {
    return recordReferral(this.sql, code, referredGroupId)
  }

  /**
   * Applies one verified webhook event in a single transaction: the event id is stored first, so a
   * second delivery finds it and changes nothing; then the group's subscription is replaced only
   * when the event is not older than the one it holds, and the change is recorded on the group
   * (`group.plan.changed` in the outbox). A failure rolls back the event id too, so the provider's
   * retry is applied in full.
   *
   * A different subscription that pays (trialing or active) while the group's held one pays too is
   * a duplicate, such as two checkouts paid side by side: the group keeps the held subscription
   * and its customer, and the duplicate is recorded with the worker's job that cancels and refunds
   * it (`recordDuplicateSubscription`), in the same transaction; the outcome is `stale`. A held
   * subscription whose customer was handed over by a transfer of ownership is never duplicated:
   * the new owner's takes over.
   *
   * The group comes from the checkout's `reference` (the group id), or else from the customer an
   * earlier event stored. An event that names no group of this app is stored and ignored. A paid
   * one-time checkout is recorded for its group the same way (`recordPurchase`); a payment event
   * is stored and ignored.
   *
   * The stored period is the one of the price the provider reports (`subscription.period`), never
   * anything a checkout asked for. A subscription on a price no plan maps to never gets a paid plan.
   * One that has ended or does not pay (canceled, incomplete, paused) is applied with no plan, so a
   * group whose operator replaced the price still loses the plan its owner stopped paying for. One
   * that would grant a plan (trialing, active, past due) is `unknown_price`: it applies like any
   * other, except that the subscription the group holds keeps its plan and period, any other one
   * gets none and never takes over a live one, and its id is not stored, so the provider's resend
   * applies in full once the price is in the settings. Applying it twice changes nothing more.
   */
  async applyEvent(event: BillingEvent): Promise<BillingApplyOutcome> {
    const unknownPrice = isSubscriptionEvent(event) && event.subscription.planId === null &&
      PLAN_GRANTING_STATUSES.includes(event.subscription.status)
    const outcome = await this.sql.begin(async (transaction: postgres.TransactionSql) => {
      if (!unknownPrice) {
        const stored = await transaction`
          INSERT INTO billing_events (id, event_type) VALUES (${event.id}, ${event.type})
          ON CONFLICT (id) DO NOTHING
          RETURNING id
        `
        if (stored.length === 0) return "duplicate"
      }
      if ("purchase" in event) return await recordPurchase(transaction, event)
      if (!isSubscriptionEvent(event)) return "ignored"

      const group = await findGroup(transaction, event.subscription)
      if (!group) return "ignored"

      const subscription = event.subscription
      const rank = EVENT_RANK[event.type]
      // A different subscription than the one held takes over when it pays and the held one no
      // longer does (a duplicate of a paying one is caught below), or when the held one has ended. One that does not pay, such as a late failed charge
      // or the end of an old subscription, never takes the plan of the one held. Nor does one on a
      // price no plan maps to: the group would lose the plan the held one still pays for.
      const paying = PAYING_STATUSES.includes(subscription.status) && !unknownPrice
      // The grace period counts from the first past-due event of this subscription: a later one
      // (Stripe's `unpaid` arrives as past due too) keeps the stored start, and any other status
      // clears it.
      const pastDue = subscription.status === SubscriptionStatus.PastDue
      // Only a subscription that has paid gets the grace period: `ever_active` turns true at
      // its first active event and stays true while the same subscription is held.
      const active = subscription.status === SubscriptionStatus.Active
      // A customer handed over by a transfer of ownership only runs out the subscription
      // the group holds: none of its subscriptions takes the group back, even one that pays.
      const handedOver = (await transaction`
        SELECT 1 FROM billing_handed_over_customers
        WHERE provider_customer_id = ${subscription.customerId}
      `).length > 0
      const before = (
        await transaction<HeldRow[]>`
          SELECT provider_subscription_id, plan_id, status, billing_period, cancel_at_period_end,
            trial_end, EXISTS (
              SELECT 1 FROM billing_handed_over_customers AS handed
              WHERE handed.provider_customer_id = subscriptions.provider_customer_id
            ) AS handed_over
          FROM subscriptions WHERE group_id = ${group.id} FOR UPDATE
        `
      )[0]
      // A second subscription that pays while the held one pays too, such as two checkouts paid
      // side by side, would charge the owner twice: the group keeps the held one and its customer,
      // and the worker cancels and refunds the newcomer. After a transfer of ownership the held one
      // only runs out its period, so the new owner's takes over; the old owner's own events, from a
      // handed-over customer, are no newcomer.
      if (
        paying && !handedOver && before !== undefined &&
        before.providerSubscriptionId !== subscription.id &&
        PAYING_STATUSES.includes(before.status) && !before.handedOver
      ) {
        await recordDuplicateSubscription(transaction, group.id, subscription)
        return "stale"
      }
      // On a price no plan maps to, the subscription the group holds keeps the plan it has. Any other
      // one, or one that has ended, gets no plan: a first subscription is still stored, so its owner
      // cannot pay twice through a second checkout.
      const kept = unknownPrice && before?.providerSubscriptionId === subscription.id &&
        before.status !== SubscriptionStatus.Canceled
      const planId = kept ? before.planId : subscription.planId
      const period = kept ? before.billingPeriod : subscription.period ?? null
      const written = await transaction`
        INSERT INTO subscriptions (
          group_id,
          provider_subscription_id,
          plan_id,
          status,
          current_period_end,
          cancel_at_period_end,
          provider_event_at,
          provider_event_rank,
          past_due_since,
          trial_end,
          quantity,
          ever_active,
          provider_customer_id,
          billing_period,
          active_since,
          canceled_at
        ) VALUES (
          ${group.id},
          ${subscription.id},
          ${planId},
          ${subscription.status},
          ${subscription.currentPeriodEnd},
          ${subscription.cancelAtPeriodEnd},
          ${event.occurredAt},
          ${rank},
          ${pastDue ? event.occurredAt : null},
          ${subscription.trialEnd},
          ${subscription.quantity},
          ${active},
          ${subscription.customerId},
          ${period},
          ${active ? event.occurredAt : null},
          ${subscription.status === SubscriptionStatus.Canceled ? event.occurredAt : null}
        )
        ON CONFLICT (group_id) DO UPDATE SET
          provider_subscription_id = EXCLUDED.provider_subscription_id,
          plan_id = EXCLUDED.plan_id,
          status = EXCLUDED.status,
          current_period_end = EXCLUDED.current_period_end,
          cancel_at_period_end = EXCLUDED.cancel_at_period_end,
          provider_event_at = EXCLUDED.provider_event_at,
          provider_event_rank = EXCLUDED.provider_event_rank,
          past_due_since = CASE
            WHEN EXCLUDED.past_due_since IS NULL THEN NULL
            WHEN subscriptions.provider_subscription_id = EXCLUDED.provider_subscription_id
              THEN COALESCE(subscriptions.past_due_since, EXCLUDED.past_due_since)
            ELSE EXCLUDED.past_due_since
          END,
          trial_end = EXCLUDED.trial_end,
          quantity = EXCLUDED.quantity,
          ever_active = EXCLUDED.ever_active OR (
            subscriptions.ever_active
            AND subscriptions.provider_subscription_id = EXCLUDED.provider_subscription_id
          ),
          provider_customer_id = EXCLUDED.provider_customer_id,
          billing_period = EXCLUDED.billing_period,
          -- When the held subscription first paid and was first canceled: written once, kept by a
          -- renewal or a second cancellation; another subscription starts both afresh.
          active_since = CASE
            WHEN subscriptions.provider_subscription_id = EXCLUDED.provider_subscription_id
              AND subscriptions.ever_active THEN subscriptions.active_since
            ELSE EXCLUDED.active_since
          END,
          canceled_at = CASE
            WHEN EXCLUDED.canceled_at IS NULL THEN NULL
            WHEN subscriptions.provider_subscription_id = EXCLUDED.provider_subscription_id
              THEN COALESCE(subscriptions.canceled_at, EXCLUDED.canceled_at)
            ELSE EXCLUDED.canceled_at
          END,
          updated_at = CURRENT_TIMESTAMP
        WHERE (subscriptions.provider_event_at, subscriptions.provider_event_rank)
            <= (EXCLUDED.provider_event_at, EXCLUDED.provider_event_rank)
          AND (subscriptions.provider_subscription_id = EXCLUDED.provider_subscription_id
            OR (NOT ${handedOver}
              AND (subscriptions.status = ${SubscriptionStatus.Canceled} OR ${paying})))
        RETURNING group_id
      `
      if (written.length === 0) {
        // A late active event changes nothing else, but still proves that the subscription paid.
        if (active) {
          await transaction`
            UPDATE subscriptions
            SET ever_active = TRUE, active_since = ${event.occurredAt},
              updated_at = CURRENT_TIMESTAMP
            WHERE group_id = ${group.id} AND provider_subscription_id = ${subscription.id}
              AND NOT ever_active
          `
        }
        return "stale"
      }

      // One customer pays for one group. A customer another group already holds stays with it, so
      // an event naming it is still applied instead of failing on the unique index forever. A
      // handed-over customer written back here stays handed over: `customerOf` reads through
      // `billing_handed_over_customers`.
      await transaction`
        INSERT INTO billing_customers (group_id, provider_customer_id)
        SELECT ${group.id}, ${subscription.customerId}
        WHERE NOT EXISTS (
          SELECT 1 FROM billing_customers
          WHERE provider_customer_id = ${subscription.customerId} AND group_id <> ${group.id}
        )
        ON CONFLICT (group_id) DO UPDATE SET provider_customer_id = EXCLUDED.provider_customer_id
      `
      await scheduleNotices(transaction, group.id, event.occurredAt, before, subscription)
      // A per-member subscription that bills another count than the group has, such as a checkout
      // started before someone joined, is corrected by the worker.
      if (
        subscription.status !== SubscriptionStatus.Canceled &&
        planId !== null && findPlan(planId, this.plans)?.perSeat &&
        subscription.quantity !==
          await new PostgresInvitationRepository(transaction).countMembers(group.id)
      ) {
        await queueSeatSync(transaction, group.id)
      }
      // Only a new plan, status or billing period is news to the group's pages; a renewal that moves
      // the period's end is not. The owner pays, so the change is theirs; a deleted group still records it, so a
      // restore shows the plan the provider reported meanwhile.
      const changed = before === undefined || before.planId !== planId ||
        before.status !== subscription.status || before.billingPeriod !== period
      if (!changed) return "applied"
      await recordGroupChange(
        transaction,
        group.id,
        group.ownerUserId,
        BILLING_EVENTS.planChanged,
        {
          allowDeleted: true,
        },
      )
      return "applied"
    })
    return unknownPrice ? "unknown_price" : outcome
  }
}

/**
 * Queues the owner's mails this change calls for: a payment that just failed, a cancellation just
 * made, and, for a trial whose end is new, the notice {@link trialNoticeAt} before that end. Each
 * job checks again when it runs that its notice still holds.
 */
async function scheduleNotices(
  sql: postgres.Sql | postgres.TransactionSql,
  groupId: string,
  occurredAt: Date,
  before: HeldRow | undefined,
  after: SubscriptionEvent["subscription"],
): Promise<void> {
  const live = after.status !== SubscriptionStatus.Canceled
  if (
    after.status === SubscriptionStatus.PastDue && before?.status !== SubscriptionStatus.PastDue
  ) {
    await scheduleBillingNotice(sql, BillingNoticeKind.PaymentFailed, groupId, occurredAt)
  }
  if (live && after.cancelAtPeriodEnd && !before?.cancelAtPeriodEnd) {
    await scheduleBillingNotice(sql, BillingNoticeKind.PlanEnding, groupId, occurredAt)
  }
  if (
    after.status === SubscriptionStatus.Trialing && after.trialEnd !== null &&
    before?.trialEnd?.getTime() !== after.trialEnd.getTime()
  ) {
    await scheduleBillingNotice(
      sql,
      BillingNoticeKind.TrialEnding,
      groupId,
      trialNoticeAt(after.trialEnd),
    )
  }
}

function isSubscriptionEvent(event: BillingEvent): event is SubscriptionEvent {
  return "subscription" in event
}

/**
 * Records a paid one-time checkout for the group it names, found as a subscription's is. The
 * checkout id is unique, so a second event about the same checkout (a delayed payment reported as
 * completed, then as paid) writes nothing and is a duplicate. The purchase's customer is never
 * stored as the group's: the group's customer stays the one its subscription made. A recorded
 * purchase is a change of the group, so its open pages load it; a deleted group's is recorded too.
 */
async function recordPurchase(
  sql: postgres.TransactionSql,
  { occurredAt, purchase }: PurchaseEvent,
): Promise<BillingApplyOutcome> {
  const group = await findGroup(sql, purchase)
  if (!group) return "ignored"
  const written = await sql`
    INSERT INTO billing_purchases (
      id, group_id, checkout_id, product_id, quantity, customer_id, payment_id, amount, currency,
      decimals, purchased_at
    ) VALUES (
      ${uuidV7()}, ${group.id}, ${purchase.checkoutId}, ${purchase.productId}, ${purchase.quantity},
      ${purchase.customerId}, ${purchase.paymentId}, ${purchase.amount}, ${purchase.currency},
      ${purchase.decimals}, ${occurredAt}
    )
    ON CONFLICT (checkout_id) DO NOTHING
    RETURNING id
  `
  if (written.length === 0) return "duplicate"
  await recordGroupChange(
    sql,
    group.id,
    group.ownerUserId,
    BILLING_EVENTS.purchaseRecorded,
    { allowDeleted: true },
  )
  return "applied"
}

/**
 * The group a subscription or purchase is about, with its row locked. The group is locked before
 * the subscription and the customer, the order a transfer of ownership takes them in
 * (`handOverBilling`), so the two never wait on each other. A `null` customer matches no row.
 */
async function findGroup(
  sql: postgres.Sql | postgres.TransactionSql,
  { reference, customerId }: { reference: string | null; customerId: string | null },
): Promise<GroupOwnerRow | null> {
  if (reference !== null && UUID.test(reference)) {
    const row = (
      await sql<GroupOwnerRow[]>`
        SELECT id, owner_user_id FROM groups WHERE id = ${reference} FOR NO KEY UPDATE
      `
    )[0]
    if (row) return row
  }
  const row = (
    await sql<GroupOwnerRow[]>`
      SELECT groups.id, groups.owner_user_id
      FROM billing_customers
      JOIN groups ON groups.id = billing_customers.group_id
      WHERE billing_customers.provider_customer_id = ${customerId}
      FOR NO KEY UPDATE OF groups
    `
  )[0]
  return row ?? null
}
