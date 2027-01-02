import type postgres from "postgres"
import {
  type BillingEvent,
  BillingEventType,
  type Charge,
  type DisputeEvent,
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
  endsWithinPeriod,
  findPlan,
  type GroupPurchase,
  isEnding,
  ownedCovers,
  ownedPlanId,
  parseGroupReference,
  type Plan,
  PLANS,
  type Product,
  PRODUCTS,
  type RecordedWithdrawal,
  type RecordWithdrawalInput,
  type StoredGift,
  type StoredPersonalSubscription,
  type StoredSubscription,
} from "@domain/billing"
import type { GroupRole } from "@domain/groups"
import {
  GroupNotActiveError,
  lockActorRole,
  recordGroupChange,
} from "@server/groups/group-change-log.ts"
import { PostgresInvitationRepository } from "@server/groups/postgres-invitation-repository.ts"
import { enqueueJob } from "@server/jobs/jobs.ts"
import { scheduleBillingNotice, trialNoticeAt } from "./billing-notices.ts"
import { DISPUTE_ALERT_JOB } from "./dispute-alerts.ts"
import { recordFoundingSubscription } from "./founding-places.ts"
import { recordDuplicateSubscription } from "./duplicate-subscriptions.ts"
import { purchasedProductsOf, queueOwnedPlanCancel, recordPurchaseRefund } from "./owned-plans.ts"
import { readPurchasesOf } from "./purchases.ts"
import {
  readSubscriptionPaidAt,
  readWithdrawalsOf,
  readWithdrawnContractsOf,
  recordWithdrawal,
} from "./withdrawals.ts"
import {
  applyPersonalEvent,
  lockPersonNamed,
  lockPersonPaying,
  ownerSubscriptionOf,
} from "./personal-billing.ts"
import { queueSeatSync } from "./seat-sync.ts"
import { recordReferral, referralCodeOf } from "./referrals.ts"
import {
  type HeldRow,
  PLAN_GRANTING_STATUSES,
  refusalOf,
  storeSubscription,
  type SubscriptionHistory,
} from "./subscription-store.ts"

interface SubscriptionRow extends postgres.Row, StoredSubscription {}

interface CustomerRow extends postgres.Row {
  providerCustomerId: string
}

interface GroupOwnerRow extends postgres.Row {
  id: string
  ownerUserId: number
  deletedAt: Date | null
}

/**
 * Billing in Postgres: each group's subscription and customer, and every webhook event already
 * handled, a person's own included. It checks no role; the handlers decide who may call it, and the
 * webhook is trusted only after its signature passes.
 */
export class PostgresBillingRepository implements BillingRepository {
  /**
   * `plans` and `products` are the catalog, `PLANS` and `PRODUCTS` unless a test passes its own.
   */
  constructor(
    private readonly sql: postgres.Sql,
    private readonly plans: readonly Plan[] = PLANS,
    private readonly products: readonly Product[] = PRODUCTS,
  ) {}

  /**
   * One immutable row per phase, even when Stripe delivers it under a second event id. A new row
   * queues one operator alert in the same transaction, unless `alert` is false (demo data).
   */
  async applyDispute(event: DisputeEvent, { alert = true } = {}): Promise<void> {
    const disputed = event.disputedAmount
    await this.sql.begin(async (tx) => {
      const [stored] = await tx<{ alertId: string | null }[]>`
        INSERT INTO billing_dispute_events (
          event_id, dispute_id, phase, occurred_at, charge_id, payment_intent_id, status,
          evidence_due_by, alert_id, disputed_amount, disputed_currency, disputed_decimals
        ) VALUES (
          ${event.id}, ${event.disputeId}, ${event.phase}, ${event.occurredAt}, ${event.chargeId},
          ${event.paymentIntentId}, ${event.status}, ${event.evidenceDueBy},
          ${alert ? uuidV7() : null}, ${disputed?.amount ?? null}, ${disputed?.currency ?? null},
          ${disputed?.decimals ?? null}
        ) ON CONFLICT DO NOTHING
        RETURNING alert_id
      `
      if (stored?.alertId) await enqueueJob(tx, DISPUTE_ALERT_JOB, stored.alertId, { inMs: 0 })
    })
  }

  /**
   * Fills in whose payment a stored dispute is about and when it was made, on each of its phases
   * that lacks them. A phase already filled in keeps what it has.
   */
  async applyDisputeCharge(disputeId: string, charge: Omit<Charge, "id">): Promise<void> {
    await this.sql`
      UPDATE billing_dispute_events
      SET customer_id = ${charge.customerId}, charged_at = ${charge.createdAt}
      WHERE dispute_id = ${disputeId} AND charged_at IS NULL
    `
  }

  purchasedProductsOf(groupId: string): Promise<string[]> {
    return purchasedProductsOf(this.sql, groupId)
  }

  ownerSubscriptionOf(groupId: string): Promise<StoredPersonalSubscription | null> {
    return ownerSubscriptionOf(this.sql, groupId)
  }

  /** A trial reminder locks the subscription until it has released a skipped job's slot. */
  async get(groupId: string, lock?: postgres.TransactionSql): Promise<StoredSubscription | null> {
    const sql = lock ?? this.sql
    const row = (
      await sql<SubscriptionRow[]>`
        SELECT
          group_id,
          provider_subscription_id,
          plan_id,
          status,
          current_period_end,
          cancel_at_period_end,
          cancel_at,
          past_due_since,
          trial_end,
          quantity,
          billing_period AS period,
          ever_active,
          founding
        FROM subscriptions
        WHERE group_id = ${groupId}
        ${lock ? sql`FOR UPDATE` : sql``}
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
        cancelAt: row.cancelAt,
        pastDueSince: row.pastDueSince,
        trialEnd: row.trialEnd,
        quantity: row.quantity,
        period: row.period,
        everActive: row.everActive,
        ...(row.founding ? { founding: true } : {}),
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
        trial_used_at IS NULL OR (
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
      WHERE users.id = ${userId} AND users.trial_used_at IS NOT NULL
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

  subscriptionPaidAtOf(groupId: string): Promise<Date | null> {
    return readSubscriptionPaidAt(this.sql, groupId)
  }

  withdrawalsOf(groupId: string, userId: number): Promise<RecordedWithdrawal[]> {
    return readWithdrawalsOf(this.sql, groupId, userId)
  }

  withdrawnContractsOf(
    groupId: string,
  ): Promise<Pick<RecordedWithdrawal, "contractKind" | "contractId">[]> {
    return readWithdrawnContractsOf(this.sql, groupId)
  }

  recordWithdrawal(input: RecordWithdrawalInput): Promise<RecordedWithdrawal | null> {
    return recordWithdrawal(this.sql, input)
  }

  /**
   * Records `referredGroupId` as referred by the group whose link has `code`; see `referrals.ts`.
   */
  recordReferral(code: string, referredGroupId: string): Promise<void> {
    return recordReferral(this.sql, code, referredGroupId)
  }

  /**
   * Applies one verified webhook event in a single transaction: the event id is stored first, so a
   * second delivery finds it and changes nothing. An older event cannot roll back the same
   * subscription. A different one can take over even if its payment predates the held one's
   * cancellation or failed payment. The first subscription or a change to its
   * plan, status, billing period or cancellation flag records `group.plan.changed` in the outbox.
   * A failure rolls back the event id too, so the provider's retry is applied in full.
   *
   * A different subscription that pays (trialing or active) while the group's held one pays too is
   * a duplicate, such as two checkouts paid side by side: the group keeps the held subscription
   * and its customer, and the duplicate is recorded with the worker's job that cancels and refunds
   * it (`recordDuplicateSubscription`), in the same transaction; the outcome is `canceling`. A held
   * subscription whose customer was handed over by a transfer of ownership is never duplicated:
   * the new owner's takes over.
   *
   * A checkout the old owner opened can be paid after a transfer. Its `reference` names who opened
   * it, so a subscription the group does not hold, opened by anyone but the current owner, hands
   * its customer over as the transfer would have, and is never stored. It is cancelled and refunded
   * like a duplicate once it grants a plan (trialing, active, past due), on any price, and so is
   * any other late subscription of a handed-over customer. Two are left alone and only reported
   * (`refused`) while they renew: the one the group held at the transfer, which runs out, and one
   * whose reference names no payer.
   *
   * A deleted group keeps receiving updates to its held subscription but takes no new one.
   * A new one that grants a plan is cancelled and refunded even on a bare reference. The record
   * of that refusal keeps later events from installing it after a restore.
   *
   * The group or person comes from the checkout's `reference` (`groupReference`, the bare group id,
   * or a person's `personalReference`), or else from the customer an earlier event stored. A
   * person's own subscription follows the same rules on their account and records no group change
   * (`applyPersonalEvent`). An event that names nobody of this app is stored and ignored. A paid
   * one-time checkout is recorded for its group the same way (`recordPurchase`), a full refund
   * against its payment (`recordPurchaseRefund`); a payment event is stored and ignored.
   *
   * The stored period is the one of the price the provider reports (`subscription.period`), never
   * anything a checkout asked for. A subscription on a price no plan maps to never gets a paid
   * plan.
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
      if (event.type === BillingEventType.PaymentSucceeded) {
        const payment = event.payment
        await transaction`
          INSERT INTO billing_invoices (
            invoice_id, event_id, occurred_at, customer_id, subscription_id, amount, currency, decimals
          ) VALUES (
            ${payment.invoiceId}, ${event.id}, ${event.occurredAt}, ${payment.customerId},
            ${payment.subscriptionId}, ${payment.amount}, ${payment.currency}, ${payment.decimals}
          ) ON CONFLICT (invoice_id) DO NOTHING
        `
        return "ignored"
      }
      if ("purchase" in event) {
        return await recordPurchase(transaction, event, this.plans, this.products)
      }
      if ("refund" in event) {
        // Only a full refund ends what the payment bought.
        if (!event.refund.refunded) return "ignored"
        return await recordPurchaseRefund(transaction, event.refund.paymentId, event.occurredAt)
      }
      if (!isSubscriptionEvent(event)) return "ignored"
      return await this.applySubscriptionInTx(transaction, event, unknownPrice)
    })
    return unknownPrice && outcome !== "canceling" && outcome !== "refused"
      ? "unknown_price"
      : outcome
  }

  /**
   * Applies a provider subscription snapshot through the webhook rules without recording a
   * `billing_events` row, so nightly refresh never distorts webhook delivery metrics.
   */
  async refreshSubscription(
    event: SubscriptionEvent & SubscriptionHistory,
  ): Promise<BillingApplyOutcome> {
    const unknownPrice = event.subscription.planId === null &&
      PLAN_GRANTING_STATUSES.includes(event.subscription.status)
    const outcome = await this.sql.begin((transaction: postgres.TransactionSql) =>
      this.applySubscriptionInTx(transaction, event, unknownPrice)
    )
    return unknownPrice && outcome !== "canceling" && outcome !== "refused"
      ? "unknown_price"
      : outcome
  }

  private async applySubscriptionInTx(
    transaction: postgres.TransactionSql,
    event: SubscriptionEvent & SubscriptionHistory,
    unknownPrice: boolean,
  ): Promise<BillingApplyOutcome> {
    const subscription = event.subscription
    const named = await lockPersonNamed(transaction, subscription.reference)
    const group = named === null ? await findGroup(transaction, subscription) : null
    if (!group) {
      const userId = named ?? await lockPersonPaying(transaction, subscription.customerId)
      if (userId === null) return "ignored"
      return await applyPersonalEvent(transaction, userId, event, unknownPrice)
    }

    const [{ held, refused, replaced }] = await transaction<
      { held: boolean; refused: boolean; replaced: boolean }[]
    >`
      SELECT EXISTS (
        SELECT 1 FROM subscriptions
        WHERE group_id = ${group.id} AND provider_subscription_id = ${subscription.id}
      ) AS held, EXISTS (
        SELECT 1 FROM billing_duplicate_subscriptions
        WHERE provider_subscription_id = ${subscription.id}
      ) AS refused, EXISTS (
        SELECT 1 FROM billing_replaced_subscriptions
        WHERE group_id = ${group.id} AND provider_subscription_id = ${subscription.id}
      ) AS replaced
    `
    if (!held && refused) {
      return PLAN_GRANTING_STATUSES.includes(subscription.status) ? "canceling" : "stale"
    }
    // Who opened the checkout of a subscription the group does not hold; `null` when its
    // reference is from before checkouts named the payer.
    const payerUserId = held
      ? null
      : parseGroupReference(subscription.reference)?.payerUserId ?? null
    if (payerUserId !== null && payerUserId !== group.ownerUserId) {
      await transaction`
        INSERT INTO billing_handed_over_customers (
          provider_customer_id, group_id, previous_owner_user_id
        ) VALUES (
          ${subscription.customerId}, ${group.id},
          (SELECT id FROM users WHERE id = ${payerUserId})
        )
        ON CONFLICT (provider_customer_id) DO NOTHING
      `
    }
    // A customer handed over by a transfer of ownership only runs out the subscription
    // the group holds: none of its subscriptions takes the group back, even one that pays.
    const [handedOver] = await transaction<{ providerSubscriptionId: string | null }[]>`
      SELECT provider_subscription_id FROM billing_handed_over_customers
      WHERE provider_customer_id = ${subscription.customerId}
    `
    if ((!held && group.deletedAt !== null) || (payerUserId !== null && handedOver)) {
      // The subscription held at the transfer was paid for before it, so it is never refunded.
      if (
        PLAN_GRANTING_STATUSES.includes(subscription.status) &&
        handedOver?.providerSubscriptionId !== subscription.id
      ) {
        // A payment for a canceled plan the group replaced predates the transfer or deletion.
        if (replaced) return "stale"
        await recordDuplicateSubscription(
          transaction,
          { key: "group_id", id: group.id },
          subscription,
        )
        return "canceling"
      }
      return await refusalOf(transaction, subscription)
    }
    const owned = ownedPlanId(
      await purchasedProductsOf(transaction, group.id),
      this.plans,
      this.products,
    )
    // A subscription paid for after the group bought its plan outright is refunded, like a
    // second subscription.
    if (
      !held && PLAN_GRANTING_STATUSES.includes(subscription.status) &&
      ownedCovers(owned, subscription.planId, this.plans)
    ) {
      await recordDuplicateSubscription(
        transaction,
        { key: "group_id", id: group.id },
        subscription,
      )
      return "canceling"
    }
    const stored = await storeSubscription(
      transaction,
      { table: "subscriptions", key: "group_id", id: group.id },
      event,
      { unknownPrice, handedOver: handedOver !== undefined },
    )
    if (typeof stored === "string") return stored
    const { before, planId, period } = stored
    const unreserved = await recordFoundingSubscription(
      transaction,
      group.id,
      event,
      unknownPrice && before?.providerSubscriptionId === subscription.id,
    )
    const applied = unreserved ? "founding_unreserved" : "applied"
    const covered = ownedCovers(owned, planId, this.plans)
    // A subscription still renewing for a plan the group owns, such as one resumed in the portal.
    if (
      covered && subscription.status !== SubscriptionStatus.Canceled &&
      !endsWithinPeriod({
        cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
        cancelAt: subscription.cancelAt ?? null,
        currentPeriodEnd: subscription.currentPeriodEnd,
      })
    ) {
      await queueOwnedPlanCancel(transaction, group.id)
    }

    // One customer pays for one group. A customer another group or a person already holds stays
    // with them, so an event naming it is still applied instead of failing on the unique index
    // forever. A handed-over customer written back here stays handed over: `customerOf` reads
    // through `billing_handed_over_customers`.
    await transaction`
      INSERT INTO billing_customers (group_id, provider_customer_id)
      SELECT ${group.id}, ${subscription.customerId}
      WHERE NOT EXISTS (
        SELECT 1 FROM billing_customers
        WHERE provider_customer_id = ${subscription.customerId} AND group_id <> ${group.id}
      )
      AND NOT EXISTS (
        SELECT 1 FROM user_billing_customers
        WHERE provider_customer_id = ${subscription.customerId}
      )
      ON CONFLICT (group_id) DO UPDATE SET provider_customer_id = EXCLUDED.provider_customer_id
    `
    await scheduleNotices(transaction, group.id, event.occurredAt, before, subscription)
    // A per-member subscription that bills another count than the group has, such as a checkout
    // started before someone joined, is corrected by the worker.
    // A group that owns the plan is not billed for more seats.
    if (
      !covered && subscription.status !== SubscriptionStatus.Canceled &&
      planId !== null && findPlan(planId, this.plans)?.perSeat &&
      subscription.quantity !==
        await new PostgresInvitationRepository(transaction).countMembers(group.id)
    ) {
      await queueSeatSync(transaction, group.id)
    }
    // Scheduling or undoing cancellation changes the date label on open Billing tabs.
    // A renewal that only moves the date stays quiet. The owner pays, so the change is theirs.
    // A deleted group still records it so a restore shows the plan the provider reported.
    const changed = before === undefined || before.planId !== planId ||
      before.status !== subscription.status || before.billingPeriod !== period ||
      before.cancelAtPeriodEnd !== subscription.cancelAtPeriodEnd ||
      (before.cancelAt?.getTime() ?? null) !== (subscription.cancelAt?.getTime() ?? null)
    if (!changed) return applied
    await recordGroupChange(
      transaction,
      group.id,
      group.ownerUserId,
      BILLING_EVENTS.planChanged,
      {
        allowDeleted: true,
      },
    )
    return applied
  }
}

/**
 * Queues the owner's mails this change calls for: a payment that just failed, a cancellation just
 * made or revealed by payment recovery, and the notice before a new, moved or resumed trial. Each
 * job checks again when it runs that its notice still holds.
 */
async function scheduleNotices(
  sql: postgres.Sql | postgres.TransactionSql,
  groupId: string,
  occurredAt: Date,
  before: HeldRow | undefined,
  after: SubscriptionEvent["subscription"],
): Promise<void> {
  const same = before?.providerSubscriptionId === after.id
  const pastDue = after.status === SubscriptionStatus.PastDue
  if (pastDue && (!same || before.status !== SubscriptionStatus.PastDue)) {
    await scheduleBillingNotice(sql, BillingNoticeKind.PaymentFailed, groupId, occurredAt)
  }
  const ending = isEnding({ ...after, cancelAt: after.cancelAt ?? null })
  const beforeEnding = before !== undefined && isEnding(before)
  // Payment failure takes priority. Queue the cancellation only once it can be mailed.
  const recovered = before?.status === SubscriptionStatus.PastDue &&
    (after.status === SubscriptionStatus.Active || after.status === SubscriptionStatus.Trialing)
  if (
    ending && !pastDue && after.status !== SubscriptionStatus.Canceled &&
    (!same || !beforeEnding || recovered)
  ) {
    await scheduleBillingNotice(sql, BillingNoticeKind.PlanEnding, groupId, occurredAt)
  }
  if (
    after.status === SubscriptionStatus.Trialing && after.trialEnd !== null &&
    (before?.trialEnd?.getTime() !== after.trialEnd.getTime() ||
      (beforeEnding && !ending))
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
 *
 * A purchase of a plan also queues the job that stops the group's subscription from renewing. One
 * of a plan the group already owns (two managers paid at once) is recorded all the same and is
 * `bought_twice`: the money has to be refunded by hand.
 */
async function recordPurchase(
  sql: postgres.TransactionSql,
  { occurredAt, purchase }: PurchaseEvent,
  plans: readonly Plan[],
  products: readonly Product[],
): Promise<BillingApplyOutcome> {
  const group = await findGroup(sql, purchase)
  if (!group) return "ignored"
  const owned = ownedPlanId(await purchasedProductsOf(sql, group.id), plans, products)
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
  const granted = products.find((product) => product.id === purchase.productId)?.grantsPlan
  if (granted === undefined) return "applied"
  await queueOwnedPlanCancel(sql, group.id)
  const [{ refunded }] = await sql<{ refunded: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM billing_refunds WHERE payment_id = ${purchase.paymentId}
    ) AS refunded
  `
  return !refunded && ownedCovers(owned, granted, plans) ? "bought_twice" : "applied"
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
  const groupId = parseGroupReference(reference)?.groupId
  if (groupId !== undefined) {
    const row = (
      await sql<GroupOwnerRow[]>`
        SELECT id, owner_user_id, deleted_at FROM groups WHERE id = ${groupId} FOR NO KEY UPDATE
      `
    )[0]
    if (row) return row
  }
  const row = (
    await sql<GroupOwnerRow[]>`
      SELECT groups.id, groups.owner_user_id, groups.deleted_at
      FROM billing_customers
      JOIN groups ON groups.id = billing_customers.group_id
      WHERE billing_customers.provider_customer_id = ${customerId}
      FOR NO KEY UPDATE OF groups
    `
  )[0]
  return row ?? null
}
