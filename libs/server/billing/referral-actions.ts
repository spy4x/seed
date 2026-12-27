/**
 * An operator's two writes on a referral: refusing a pending one, so the worker starts no more
 * credit for it (`referral-rewards.ts`), and revoking a rewarded one. Each runs in one transaction
 * with its audit row and the mark on its idempotency key, as a gift's write does
 * (`billing-gifts.ts`). The payment provider is never called: no money is taken back.
 *
 * @module
 */

import type postgres from "postgres"
import {
  BILLING_AUDIT_EVENTS,
  billingAuditIdentifier,
  type ReferralAction,
  ReferralStatus,
} from "@domain/billing"
import { AdminBillingClaimOutcome, operatorRefusal } from "./admin-billing.ts"
import { alreadyAudited, audit, type OperatorWrite } from "./billing-gifts.ts"

/** What a write on a referral found. */
export enum ReferralActionOutcome {
  /** The referral was refused or revoked, with its audit row. */
  Done = 1,
  /** An earlier try with the same key already did it: nothing was written again. */
  AlreadyDone = 2,
  /** The key already refused or revoked another referral. */
  KeyReused = 3,
  /** The group is on neither side of such a referral. */
  NotFound = 4,
  /** The referral is no longer in the status the action starts from. */
  Changed = 5,
  /** The operator is deleted, blocked or below the write's role now. */
  NotAllowed = 6,
  /** The operator owns or belongs to a group of the referral now, on either side. */
  Member = 7,
}

export interface ActOnReferral extends OperatorWrite {
  referralId: string
  action: ReferralAction
  reason: string
}

const RULES = {
  refuse: {
    from: ReferralStatus.Pending,
    to: ReferralStatus.Refused,
    event: BILLING_AUDIT_EVENTS.referralRefused,
  },
  revoke: {
    from: ReferralStatus.Rewarded,
    to: ReferralStatus.Revoked,
    event: BILLING_AUDIT_EVENTS.referralRevoked,
  },
} as const

/**
 * Refuses or revokes a referral of the group, with the operator's reason. The operator is read
 * again live for both of its groups, so nobody settles a referral they gain from. The groups' rows
 * are locked before the referral's, in id order, as the worker, a transfer and the purge take them.
 * A group in the trash stops nothing: restored, it would be rewarded.
 */
export function actOnReferral(
  sql: postgres.Sql,
  write: ActOnReferral,
): Promise<ReferralActionOutcome> {
  const { from, to, event } = RULES[write.action]
  return sql.begin(async (tx) => {
    const [referral] = await tx<
      { id: string; referrerGroupId: string; referredGroupId: string }[]
    >`
      SELECT id, referrer_group_id, referred_group_id FROM referrals
      WHERE id = ${write.referralId}
        AND ${write.groupId} IN (referrer_group_id, referred_group_id)
    `
    if (!referral) return ReferralActionOutcome.NotFound
    const groupIds = [referral.referrerGroupId, referral.referredGroupId]
    for (const groupId of groupIds) {
      const refusal = await operatorRefusal(tx, write.operatorId, groupId, write.minRole)
      if (refusal !== null) {
        return refusal === AdminBillingClaimOutcome.Member
          ? ReferralActionOutcome.Member
          : ReferralActionOutcome.NotAllowed
      }
    }
    const facts = { groupId: write.groupId, objectId: referral.id }
    if (await alreadyAudited(tx, write.idempotencyKey)) {
      // The claim holds the action and the group, not the referral: the audit row names that.
      const [same] = await tx`
        SELECT 1 FROM auth_audits
        WHERE user_id = ${write.operatorId} AND event_type = ${event}
          AND starts_with(identifier, ${billingAuditIdentifier({ ...facts, note: `` })})
      `
      return same ? ReferralActionOutcome.AlreadyDone : ReferralActionOutcome.KeyReused
    }
    await tx`SELECT 1 FROM groups WHERE id IN ${tx(groupIds)} ORDER BY id FOR NO KEY UPDATE`
    const reason = write.reason.trim()
    const [changed] = await tx`
      UPDATE referrals SET status = ${to}, status_reason = ${reason}
      WHERE id = ${referral.id} AND status = ${from}
      RETURNING id
    `
    if (!changed) return ReferralActionOutcome.Changed
    await audit(tx, write, event, billingAuditIdentifier({ ...facts, note: reason }))
    return ReferralActionOutcome.Done
  })
}
