import { type } from "arktype"
import {
  ADMIN_BILLING_NOTE_MAX_LENGTH,
  adminBillingIdempotencyKey as idempotencyKey,
} from "./admin-fields.ts"
import { findPlan, FREE_PLAN_ID, isGroupPlan, type Plan, PLANS } from "./plans.ts"

/**
 * A gift of a paid plan: an operator gives a group the plan free, stored in this app with no
 * provider and no card. The shapes the operator API reads and answers, and its rules. Which plan a
 * gift gives, and until when, is `effectivePlanId`'s rule in `subscription.ts`.
 *
 * @module
 */

/** The longest gift an operator may give with an end date: ten years. A gift may also have none. */
export const BILLING_GIFT_MAX_YEARS = 10

/** Days before a gift's end date that the group's owner is told it ends. */
export const GIFT_NOTICE_DAYS = 7

/** A group's gift as the operator area shows it. */
export interface AdminBillingGift {
  id: string
  planId: string
  reason: string
  /** The operator's name; `null` when they set none or their account is gone. */
  givenBy: string | null
  givenAt: string
  /** When the gift stops giving its plan, or `null` for no end. */
  endsAt: string | null
}

/** `GET /api/admin/billing/:groupId/gift`, and the answer of giving and ending one. */
export interface AdminBillingGiftResponse {
  /** The group's active gift, or `null` when it has none. */
  gift: AdminBillingGift | null
}

/** The body of `POST /api/admin/billing/:groupId/gift`. */
export const adminBillingGiftSchema = type({
  idempotencyKey,
  /** A paid group plan of the catalog; {@link billingGiftRefusal} checks it. */
  planId: "0 < string <= 64",
  /** Why the group gets the plan free: for the audit log and the next operator. */
  reason: type(`string <= ${ADMIN_BILLING_NOTE_MAX_LENGTH}`).narrow((value, ctx) =>
    value.trim().length > 0 || ctx.mustBe("a reason")
  ),
  /** When the gift ends, an ISO date and time; left out, it has no end. */
  "endsAt?": "string.date.iso.parse",
  "+": "reject",
})

/** The body of `POST /api/admin/billing/:groupId/end-gift`. */
export const adminBillingEndGiftSchema = type({
  idempotencyKey,
  "note?": `string <= ${ADMIN_BILLING_NOTE_MAX_LENGTH}`,
  "+": "reject",
})

/**
 * Why a gift's body is refused before anything is read, or `null` when it passes: the plan must be
 * a paid group plan of `plans`, and an end date must be after `now` and at most
 * {@link BILLING_GIFT_MAX_YEARS} years later.
 */
export function billingGiftRefusal(
  body: { planId: string; endsAt?: Date },
  now: Date,
  plans: readonly Plan[] = PLANS,
): string | null {
  if (body.planId === FREE_PLAN_ID || !isGroupPlan(findPlan(body.planId, plans))) {
    return `Choose a paid plan to give.`
  }
  if (body.endsAt === undefined) return null
  if (body.endsAt.getTime() <= now.getTime()) return `The end date must be in the future.`
  const latest = new Date(now)
  latest.setUTCFullYear(latest.getUTCFullYear() + BILLING_GIFT_MAX_YEARS)
  return body.endsAt.getTime() > latest.getTime()
    ? `The end date must be at most ${BILLING_GIFT_MAX_YEARS} years away.`
    : null
}
