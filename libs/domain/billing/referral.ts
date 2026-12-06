import { isUuid } from "@spy4x/platform/universal/uuid"

/**
 * Referrals: each group has a link, `/r/<code>`, and the first group of an account made through it
 * is recorded as referred by the link's group. The reward that ends a pending referral is a later
 * step (#1418).
 *
 * @module
 */

/** Where a referral stands; the `referrals.status` column holds the number. */
export enum ReferralStatus {
  /** Recorded at sign-up; no reward given yet. */
  Pending = 1,
  Rewarded = 2,
  Refused = 3,
  Revoked = 4,
}

/** A group on the admin app's referral listing, linked to its page there. */
export interface AdminReferralGroup {
  groupId: string
  name: string
}

/** A group this group referred: when it signed up and where its referral stands. */
export interface AdminReferral extends AdminReferralGroup {
  status: ReferralStatus
  /** ISO date and time. */
  createdAt: string
}

/** A group's referrals on its billing page in the admin app. */
export interface AdminReferrals {
  /** The group whose link this group's owner signed up through, or `null`. */
  referredBy: AdminReferralGroup | null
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
