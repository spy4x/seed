import { isUuid } from "@spy4x/platform/universal/uuid"

/**
 * Referrals: each group has a link, `/r/<code>`, and the first group of an account made through it
 * is recorded as referred by the link's group. The worker's `billing.referral-rewards` job rewards a
 * pending referral once the referred group pays: a month's price as credit for each group.
 *
 * @module
 */

/** Where a referral stands; the `referrals.status` column holds the number. */
export enum ReferralStatus {
  /** Recorded at sign-up; the referrer has no reward yet, though the friend may have theirs. */
  Pending = 1,
  Rewarded = 2,
  Refused = 3,
  Revoked = 4,
}

/** Which group of a referral a reward is for; the `referral_credits.side` column holds the number. */
export enum ReferralSide {
  /** The group that signed up through the link. */
  Friend = 1,
  /** The group whose link it was. */
  Referrer = 2,
}

/** A group on the admin app's referral listing, linked to its page there. */
export interface AdminReferral {
  groupId: string
  name: string
  status: ReferralStatus
  /** ISO date and time. */
  createdAt: string
}

/** A group's referrals in the admin app. */
export interface AdminReferrals {
  /** The group whose link this group's owner signed up through, or `null`. */
  referredBy: AdminReferral | null
  /** The groups it referred, oldest first. */
  referrals: AdminReferral[]
}

/**
 * The referral code a sign-up request carries, or `null` for anything that is not a UUID. A bad
 * code is ignored rather than refused: it must never stop someone signing up.
 */
export function referralCodeFrom(value: unknown): string | null {
  return isUuid(value) ? value : null
}
