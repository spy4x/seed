/**
 * Gifts of a paid plan over Postgres (`billing_gifts`): reading a group's active gift, giving one
 * and ending one. Each operator write runs in one transaction with its audit row, the mark on its
 * idempotency key (`admin_billing_actions`) and a plan change stamped on the group by its owner, so
 * open tabs reload the plan and a retry with the same key writes nothing twice. No provider is
 * called. The routes check the operator's role and the body before calling here; each write checks
 * the operator's role, block, deletion and membership again on their live row.
 *
 * The daily gift endings job's two steps live here too: queueing the mail a week before a gift
 * ends, and closing a gift past its end date with its audit row and plan change. Each marks what it
 * did on the gift's row in the same transaction, so a rerun does nothing twice.
 *
 * @module
 */

import type postgres from "postgres"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { ONE_DAY_IN_MILLISECONDS } from "@spy4x/platform/universal/time-constants"
import {
  type AdminBillingGift,
  BILLING_AUDIT_EVENTS,
  BILLING_EVENTS,
  billingAuditIdentifier,
  BillingStatus,
  GIFT_NOTICE_DAYS,
  ownedPlanId,
  PLANS,
  type Product,
  PRODUCTS,
} from "@domain/billing"
import type { UserRole } from "@domain/identity"
import { AdminBillingClaimOutcome, operatorRefusal } from "./admin-billing.ts"
import { recordGroupChange } from "@server/groups/group-change-log.ts"
import { JOB_AGGREGATE } from "@server/jobs/jobs.ts"
import { purchasedProductsOf } from "./owned-plans.ts"

/** The daily job that warns of gifts ending soon and closes the ones past their end date. */
export const GIFT_ENDINGS_JOB = "billing.gift-endings"

/** The job that mails a group's owner that its gift ends soon. */
export const GIFT_ENDING_MAIL_JOB = "billing.gift-ending-mail"

/** What a gift write found. */
export enum BillingGiftOutcome {
  /** The gift was given or ended, with its audit row. */
  Done = 1,
  /** An earlier try with the same key already did it: nothing was written again. */
  AlreadyDone = 2,
  /** The group has a subscription that is not cancelled, which the provider may still charge. */
  Subscribed = 3,
  /** The group already has an active gift. */
  AlreadyGifted = 4,
  /** The group has no active gift to end. */
  NoGift = 5,
  /** The group does not exist or is in the trash. */
  GroupGone = 6,
  /** The operator is deleted, blocked or below the write's role now. */
  NotAllowed = 7,
  /** The operator owns or belongs to the group now. */
  Member = 8,
  /** The group bought its plan, which wins over any gift. */
  Owned = 9,
}

/**
 * Who asks, by which key, and what the audit row records about the request: a gift's write, or a
 * referral's (`referral-actions.ts`).
 */
export interface OperatorWrite {
  idempotencyKey: string
  groupId: string
  operatorId: number
  /** The least operator-area role the write needs, checked again on the operator's live row. */
  minRole: UserRole
  now: Date
  ip: string | null
  userAgent: string | null
}

/** What giving a gift writes. */
export interface GiveBillingGift extends OperatorWrite {
  planId: string
  reason: string
  endsAt: Date | null
}

/** What ending a gift writes. */
export interface EndBillingGift extends OperatorWrite {
  note: string
}

/** The group's gift that gives its plan at `now`, or `null`. */
export async function readBillingGift(
  sql: postgres.Sql,
  groupId: string,
  now: Date,
): Promise<AdminBillingGift | null> {
  const [row] = await sql<
    {
      id: string
      planId: string
      reason: string
      givenBy: string | null
      givenAt: Date
      endsAt: Date | null
    }[]
  >`
    SELECT g.id, g.plan_id, g.reason, g.given_at, g.ends_at,
      NULLIF(btrim(concat_ws(' ', u.first_name, u.last_name)), '') AS given_by
    FROM billing_gifts g
    LEFT JOIN users u ON u.id = g.given_by
    WHERE g.group_id = ${groupId} AND g.ended_at IS NULL AND (g.ends_at IS NULL OR g.ends_at > ${now})
  `
  if (!row) return null
  return {
    id: row.id,
    planId: row.planId,
    reason: row.reason,
    givenBy: row.givenBy,
    givenAt: row.givenAt.toISOString(),
    endsAt: row.endsAt?.toISOString() ?? null,
  }
}

/**
 * Why the operator may not write now, re-read live under a lock on their row taken before any other
 * ({@link operatorRefusal}), or `null` when they may.
 */
async function refusalOf(tx: postgres.TransactionSql, request: OperatorWrite) {
  const refusal = await operatorRefusal(tx, request.operatorId, request.groupId, request.minRole)
  if (refusal === null) return null
  return refusal === AdminBillingClaimOutcome.Member
    ? BillingGiftOutcome.Member
    : BillingGiftOutcome.NotAllowed
}

/** Whether the key's action was audited already; locks its claim row until the transaction ends. */
export async function alreadyAudited(tx: postgres.TransactionSql, idempotencyKey: string) {
  const [claim] = await tx<{ auditedAt: Date | null }[]>`
    SELECT audited_at FROM admin_billing_actions
    WHERE idempotency_key = ${idempotencyKey}
    FOR UPDATE
  `
  return claim?.auditedAt != null
}

/** Marks the key audited and writes its audit row, inside the write's transaction. */
export async function audit(
  tx: postgres.TransactionSql,
  request: OperatorWrite,
  eventType: number,
  identifier: string,
): Promise<void> {
  await tx`
    UPDATE admin_billing_actions SET audited_at = CURRENT_TIMESTAMP
    WHERE idempotency_key = ${request.idempotencyKey}
  `
  await tx`
    INSERT INTO auth_audits (user_id, event_type, identifier, ip, user_agent)
    VALUES (${request.operatorId}, ${eventType}, ${identifier}, ${request.ip}, ${request.userAgent})
  `
}

/**
 * Gives the group the plan free, under the group's row lock. Refused while the group has a
 * subscription that is not cancelled, so nobody is charged and gifted at once, while it has an
 * active gift, and once it owns a plan. A gift past its end date that nobody ended is closed at that date first. A gift given
 * stamps one plan change by the owner, after the close's own. An operator demoted, blocked, deleted
 * or now in the group since the claim is refused first, and nothing is written.
 */
export function giveBillingGift(
  sql: postgres.Sql,
  gift: GiveBillingGift,
  products: readonly Product[] = PRODUCTS,
): Promise<BillingGiftOutcome> {
  return sql.begin(async (tx) => {
    const refusal = await refusalOf(tx, gift)
    if (refusal !== null) return refusal
    if (await alreadyAudited(tx, gift.idempotencyKey)) return BillingGiftOutcome.AlreadyDone
    const [group] = await tx<{ ownerUserId: number }[]>`
      SELECT owner_user_id FROM groups
      WHERE id = ${gift.groupId} AND deleted_at IS NULL
      FOR UPDATE
    `
    if (!group) return BillingGiftOutcome.GroupGone
    if (ownedPlanId(await purchasedProductsOf(tx, gift.groupId), PLANS, products) !== null) {
      return BillingGiftOutcome.Owned
    }
    const [live] = await tx`
      SELECT 1 FROM subscriptions
      WHERE group_id = ${gift.groupId} AND status <> ${BillingStatus.Canceled}
    `
    if (live) return BillingGiftOutcome.Subscribed
    const [open] = await tx<{ id: string; endsAt: Date | null }[]>`
      SELECT id, ends_at FROM billing_gifts
      WHERE group_id = ${gift.groupId} AND ended_at IS NULL
      FOR UPDATE
    `
    if (open) {
      if (open.endsAt === null || open.endsAt.getTime() > gift.now.getTime()) {
        return BillingGiftOutcome.AlreadyGifted
      }
      await closeExpiredGifts(tx, gift.now, gift.groupId)
    }
    const id = uuidV7()
    const reason = gift.reason.trim()
    await tx`
      INSERT INTO billing_gifts (id, group_id, plan_id, reason, given_by, given_at, ends_at)
      VALUES (
        ${id}, ${gift.groupId}, ${gift.planId}, ${reason}, ${gift.operatorId}, ${gift.now},
        ${gift.endsAt}
      )
    `
    await audit(
      tx,
      gift,
      BILLING_AUDIT_EVENTS.planGiven,
      billingAuditIdentifier({
        groupId: gift.groupId,
        objectId: id,
        ...(gift.endsAt ? { until: gift.endsAt.toISOString() } : {}),
        note: reason,
      }),
    )
    await recordGroupChange(tx, gift.groupId, group.ownerUserId, BILLING_EVENTS.planChanged)
    return BillingGiftOutcome.Done
  })
}

/**
 * Closes every gift past its end date that nobody ended (only `groupId`'s when given): sets
 * `ended_at` to the end date, writes one "gift expired" row on the group owner's trail and stamps
 * one plan change by the owner, in the caller's transaction. The update is the mark: a gift it
 * closed is never found again, so the daily job and the next gift write one row per gift between
 * them. A trashed group's gift is closed and stamped too. Returns how many it closed.
 */
export async function closeExpiredGifts(
  tx: postgres.TransactionSql,
  now: Date,
  groupId: string | null = null,
): Promise<number> {
  const ofGroup = groupId === null ? tx`` : tx`AND g.group_id = ${groupId}`
  // The groups' rows before the gifts', as a gift given takes them: the other order deadlocks.
  await tx`
    SELECT 1 FROM groups
    WHERE id IN (
      SELECT g.group_id FROM billing_gifts g
      WHERE g.ended_at IS NULL AND g.ends_at <= ${now} ${ofGroup}
    )
    ORDER BY id
    FOR NO KEY UPDATE
  `
  const closed = await tx<{ id: string; groupId: string; endsAt: Date; ownerUserId: number }[]>`
    UPDATE billing_gifts g SET ended_at = g.ends_at
    FROM groups
    WHERE groups.id = g.group_id AND g.ended_at IS NULL AND g.ends_at <= ${now} ${ofGroup}
    RETURNING g.id, g.group_id, g.ends_at, groups.owner_user_id
  `
  for (const gift of closed) {
    const identifier = billingAuditIdentifier({
      groupId: gift.groupId,
      objectId: gift.id,
      until: gift.endsAt.toISOString(),
      note: ``,
    })
    await tx`
      INSERT INTO auth_audits (user_id, event_type, identifier)
      VALUES (${gift.ownerUserId}, ${BILLING_AUDIT_EVENTS.giftExpired}, ${identifier})
    `
    await recordGroupChange(tx, gift.groupId, gift.ownerUserId, BILLING_EVENTS.planChanged, {
      allowDeleted: true,
    })
  }
  return closed.length
}

/**
 * Queues the mail that a gift ends soon for every gift that ends within {@link GIFT_NOTICE_DAYS}
 * days of `now`, was not warned yet and whose group is not in the trash, and marks each warned, in
 * one transaction. The job's version is the end date, so its run can tell the gift still ends then.
 * Returns how many it queued.
 */
export function queueGiftEndingMails(sql: postgres.Sql, now: Date): Promise<number> {
  const until = new Date(now.getTime() + GIFT_NOTICE_DAYS * ONE_DAY_IN_MILLISECONDS)
  return sql.begin(async (tx) => {
    const due = await tx<{ groupId: string; endsAt: Date }[]>`
      UPDATE billing_gifts g SET end_warned_at = ${now}
      FROM groups
      WHERE groups.id = g.group_id AND groups.deleted_at IS NULL
        AND g.ended_at IS NULL AND g.end_warned_at IS NULL
        AND g.ends_at > ${now} AND g.ends_at <= ${until}
      RETURNING g.group_id, g.ends_at
    `
    for (const gift of due) {
      await tx`
        INSERT INTO outbox_events (id, event_kind, aggregate_type, aggregate_id, aggregate_version)
        VALUES (
          ${uuidV7()}, ${GIFT_ENDING_MAIL_JOB}, ${JOB_AGGREGATE}, ${gift.groupId},
          ${gift.endsAt.getTime()}
        )
        ON CONFLICT (aggregate_type, aggregate_id, aggregate_version, event_kind) DO NOTHING
      `
    }
    return due.length
  })
}

/**
 * Ends the group's active gift now and stamps one plan change by the owner, even in a trashed
 * group. A gift already past its end date has nothing left to end. An operator demoted, blocked,
 * deleted or now in the group since the claim is refused first, and nothing is written.
 */
export function endBillingGift(
  sql: postgres.Sql,
  end: EndBillingGift,
): Promise<BillingGiftOutcome> {
  return sql.begin(async (tx) => {
    const refusal = await refusalOf(tx, end)
    if (refusal !== null) return refusal
    if (await alreadyAudited(tx, end.idempotencyKey)) return BillingGiftOutcome.AlreadyDone
    const note = end.note.trim()
    // The group's row before the gift's, as a gift given takes them: the other order deadlocks.
    const [group] = await tx<{ ownerUserId: number }[]>`
      SELECT owner_user_id FROM groups WHERE id = ${end.groupId} FOR NO KEY UPDATE
    `
    if (!group) return BillingGiftOutcome.NoGift
    const [ended] = await tx<{ id: string }[]>`
      UPDATE billing_gifts
      SET ended_at = ${end.now}, ended_by = ${end.operatorId}, end_note = ${note || null}
      WHERE group_id = ${end.groupId} AND ended_at IS NULL
        AND (ends_at IS NULL OR ends_at > ${end.now})
      RETURNING id
    `
    if (!ended) return BillingGiftOutcome.NoGift
    await audit(
      tx,
      end,
      BILLING_AUDIT_EVENTS.giftEnded,
      billingAuditIdentifier({ groupId: end.groupId, objectId: ended.id, note }),
    )
    await recordGroupChange(tx, end.groupId, group.ownerUserId, BILLING_EVENTS.planChanged, {
      allowDeleted: true,
    })
    return BillingGiftOutcome.Done
  })
}
