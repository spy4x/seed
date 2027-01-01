import { type } from "arktype"
import { isUuid } from "@spy4x/platform/universal/uuid"
import { adminBillingIdempotencyKey, adminBillingReason } from "./admin-fields.ts"

/**
 * Referrals: each group has a link, `/r/<code>`, and the first group of an account made through it
 * is recorded as referred by the link's group. The worker's `billing.referral-rewards` job rewards a
 * pending referral once the referred group pays: one member's monthly price of each group's own
 * plan as credit, capped at its own first payment. An operator can refuse a pending referral and
 * revoke a rewarded one.
 *
 * @module
 */

/** Where a referral stands; the `referrals.status` column holds the number. */
export enum ReferralStatus {
  /** Recorded at sign-up; the referrer has no reward yet, though the friend may have theirs. */
  Pending = 1,
  Rewarded = 2,
  /** Never rewarded: by the worker, or by an operator while it was pending. */
  Refused = 3,
  /** An operator took a rewarded one back. The credit already given stays. */
  Revoked = 4,
}

/** Which group of a referral a reward is for; the `referral_credits.side` column holds the number. */
export enum ReferralSide {
  /** The group that signed up through the link. */
  Friend = 1,
  /** The group whose link it was. */
  Referrer = 2,
}

/**
 * Why the worker refused a referral, as `referrals.status_reason` holds it. Any other text there is
 * an operator's own words.
 */
export const REFERRAL_REFUSAL_CODES = [`payment_refunded`, `payment_disputed`, `same_card`] as const
export type ReferralRefusalCode = typeof REFERRAL_REFUSAL_CODES[number]

/** How far the credit of one side got. */
export enum ReferralCreditState {
  /** The payment provider confirmed it. */
  Granted = 1,
  /** Sent, with no confirmation yet: the worker sends it again. */
  Sent = 2,
  /** Never confirmed in time: an operator settles it by hand. */
  Failed = 3,
}

/** One side's reward, as the admin app shows it. */
export interface AdminReferralCredit {
  side: ReferralSide
  /** In the currency's smallest unit. */
  amount: number
  currency: string
  state: ReferralCreditState
  /** The provider's customer to look at, on a failed credit only. */
  customerId?: string
}

/** A group on the admin app's referral listing, linked to its page there. */
export interface AdminReferral {
  /** The referral's id. */
  id: string
  /** The group on the other side. */
  groupId: string
  name: string
  status: ReferralStatus
  /** Why it was refused or revoked: a {@link ReferralRefusalCode} or an operator's words. */
  reason: string | null
  /** The credits started, the friend's first. */
  credits: AdminReferralCredit[]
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

/** What an operator can do to a referral: `refuse` a pending one, `revoke` a rewarded one. */
export type ReferralAction = "refuse" | "revoke"

/** The body of `POST /api/admin/billing/:groupId/referrals/:referralId/refuse` and `/revoke`. */
export const adminReferralActionSchema = type({
  idempotencyKey: adminBillingIdempotencyKey,
  /** Kept on the referral and in the audit log. */
  reason: adminBillingReason,
  "+": "reject",
})

/** The answer of both: the referrals of the group in the address. */
export interface AdminReferralActionResponse {
  referrals: AdminReferrals
}

/**
 * The referral code a sign-up request carries, or `null` for anything that is not a UUID. A bad
 * code is ignored rather than refused: it must never stop someone signing up.
 */
export function referralCodeFrom(value: unknown): string | null {
  return isUuid(value) ? value : null
}
