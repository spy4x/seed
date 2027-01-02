import { ONE_DAY_IN_MILLISECONDS } from "@spy4x/platform/universal/time-constants"
import type { BillingPeriod } from "@spy4x/billing"
import { findPlan, FREE_PLAN_ID, isGroupPlan, isUserPlan, type Plan, PLANS } from "./plans.ts"
import type { BillingRepository } from "./commands.ts"
import type { StoredPersonalSubscription } from "./personal.ts"
import { ownedPlanId, planRank } from "./plan-purchases.ts"
import { type Product, PRODUCTS } from "./products.ts"

/**
 * Subscription state, lifecycle dates, owner notices and per-seat billing rules.
 *
 * @module
 */

/** The outbox event kinds of a plan change and a recorded purchase, on the group's change log. */
export const BILLING_EVENTS = {
  planChanged: "group.plan.changed",
  purchaseRecorded: "group.purchase.recorded",
  purchaseRefunded: "group.purchase.refunded",
} as const

/**
 * Where a subscription stands. The same numbers as `@spy4x/billing`'s `SubscriptionStatus`, kept
 * here so the domain does not depend on the provider package; a unit test pins them together.
 */
export enum BillingStatus {
  Trialing = 1,
  Active = 2,
  PastDue = 3,
  Canceled = 4,
  Incomplete = 5,
  Paused = 6,
}

/** The statuses that keep a paid plan for as long as they last. Past due has its own rule. */
const PAID_STATUSES: ReadonlySet<BillingStatus> = new Set([
  BillingStatus.Trialing,
  BillingStatus.Active,
])

/**
 * How many days a past-due group keeps its plan while the provider retries the charge, when
 * `BILLING_GRACE_DAYS` is unset.
 */
export const DEFAULT_GRACE_DAYS = 7

/** A group's subscription as this app stores it. */
export interface StoredSubscription {
  groupId: string
  providerSubscriptionId: string
  /** The app's plan id, or `null` when the provider bills a price no plan maps to. */
  planId: string | null
  status: BillingStatus
  currentPeriodEnd: Date | null
  cancelAtPeriodEnd: boolean
  /**
   * The date the subscription ends on by itself (Stripe's `cancel_at`), or `null` when none is set.
   * Ask {@link isEnding} or {@link endsWithinPeriod}, never one of the two cancel fields alone.
   */
  cancelAt: Date | null
  /**
   * When the provider first reported the subscription past due, kept through every later past-due
   * event (Stripe's `unpaid` arrives as past due too); `null` whenever the status is not past due.
   */
  pastDueSince: Date | null
  /** When the trial ends, or `null` when the subscription has none. */
  trialEnd: Date | null
  /** The seats the provider last reported it bills, or `null` when it reported none. */
  quantity: number | null
  /**
   * How often the price the provider last reported bills, or `null` when that price is in no plan.
   * It always comes from the provider's price, never from what the checkout asked for.
   */
  period: BillingPeriod | null
  /**
   * Whether the provider ever reported this subscription active, so it has paid at least once. Only
   * then does a failed payment keep the plan for the grace period.
   */
  everActive: boolean
  /** Whether the provider reports it on the founding rate; absent reads as `false`. */
  founding?: boolean
}

/** What says a subscription ends by itself. The admin panel's answers carry the dates as strings. */
export interface CancellationDates {
  cancelAtPeriodEnd: boolean
  cancelAt: Date | string | null
  currentPeriodEnd: Date | string | null
}

/** Whether the subscription is set to end by itself, at its period's end or on a date of its own. */
export function isEnding(
  subscription: Pick<CancellationDates, "cancelAtPeriodEnd" | "cancelAt">,
): boolean {
  return subscription.cancelAtPeriodEnd || subscription.cancelAt !== null
}

/**
 * Whether the subscription ends no later than its current period, so it never charges again. One
 * that ends on a later date still renews before it.
 */
export function endsWithinPeriod(
  { cancelAtPeriodEnd, cancelAt, currentPeriodEnd }: CancellationDates,
): boolean {
  return cancelAtPeriodEnd ||
    (cancelAt !== null && currentPeriodEnd !== null &&
      new Date(cancelAt) <= new Date(currentPeriodEnd))
}

/** When a subscription that {@link isEnding} ends, the earlier of its two dates; else `null`. */
export function cancellationEndsAt(
  { cancelAtPeriodEnd, cancelAt, currentPeriodEnd }: CancellationDates,
): Date | null {
  const ends = [cancelAtPeriodEnd ? currentPeriodEnd : null, cancelAt]
    .filter((date) => date !== null)
  if (ends.length === 0) return null
  return new Date(Math.min(...ends.map((date) => new Date(date).getTime())))
}

/**
 * When a subscription stops paying for its plan by itself, whatever the provider reports later: the
 * end of a trial, or the end of a cancelled subscription ({@link cancellationEndsAt}), whichever
 * comes first. `null` when it renews. The provider's webhook normally arrives at that moment; this
 * bounds a late or lost one.
 */
export function accessEndsAt(subscription: StoredPersonalSubscription): Date | null {
  const ends = [
    subscription.status === BillingStatus.Trialing ? subscription.trialEnd : null,
    cancellationEndsAt(subscription),
  ].filter((date): date is Date => date !== null)
  if (ends.length === 0) return null
  return new Date(Math.min(...ends.map((date) => date.getTime())))
}

/**
 * The moment a past-due subscription stops keeping its plan: `graceDays` after it first became past
 * due. `null` for any other status. A past-due subscription with no recorded start has no grace, and
 * neither has one that never was active: a trial whose first charge fails ends when it fails.
 */
export function graceEndsAt(
  subscription: StoredPersonalSubscription,
  graceDays: number,
): Date | null {
  if (subscription.status !== BillingStatus.PastDue) return null
  if (subscription.pastDueSince === null) return new Date(0)
  if (!subscription.everActive) return subscription.pastDueSince
  return new Date(subscription.pastDueSince.getTime() + graceDays * ONE_DAY_IN_MILLISECONDS)
}

/**
 * A paid plan an operator gave a group free, as stored: no provider, no card. The group's one gift
 * that is not ended, or `null` (`BillingRepository.giftOf`).
 */
export interface StoredGift {
  planId: string
  /** When the gift stops giving its plan, or `null` for no end. */
  endsAt: Date | null
  /** When an operator ended it, or `null`. */
  endedAt: Date | null
}

/**
 * Whether the gift gives its plan at `now`: not ended, and its end date, if any, not reached. Every
 * read compares the end date with the clock; the daily gift endings job only mails and audits.
 */
export function giftIsActive(gift: StoredGift | null, now: Date): gift is StoredGift {
  return gift !== null && gift.endedAt === null &&
    (gift.endsAt === null || now.getTime() < gift.endsAt.getTime())
}

/**
 * The plan a group is on at `now`: the highest of the plan it bought for one payment (`owned`, from
 * {@link ownedPlanId}) and the plan a gift or its subscription gives, the later plan of the catalog
 * being the higher one and the purchase winning a tie. Without a purchase an active gift
 * ({@link giftIsActive}) of a group plan of the catalog ({@link isGroupPlan}) comes before the
 * subscription. A subscription gives its plan, when that is a group plan of the catalog, while it is
 * trialing or active, or past due for less than `graceDays`, and only until {@link accessEndsAt}.
 * With none of the three the group is on the free plan.
 * Nothing is deleted when the grace or the gift ends; the group only gets the free plan's
 * entitlements, and a payment that makes it active brings the plan back. `plans` is the catalog,
 * {@link PLANS} unless a test passes its own.
 */
export function effectivePlanId(
  subscription: StoredSubscription | null,
  now: Date,
  graceDays: number,
  plans: readonly Plan[] = PLANS,
  gift: StoredGift | null = null,
  owned: string | null = null,
): string {
  const given = giftIsActive(gift, now) && isGroupPlan(findPlan(gift.planId, plans))
    ? gift.planId
    : null
  const subscribed = subscribedPlanId(subscription, now, graceDays, plans, isGroupPlan)
  if (planRank(owned, plans) < 0) return given ?? subscribed ?? FREE_PLAN_ID
  return [given, subscribed].reduce<string>(
    (best, planId) => planRank(planId, plans) > planRank(best, plans) ? planId! : best,
    owned!,
  )
}

/**
 * The personal plan a person's subscription gives at `now`, or `null` when it gives none. Uses
 * {@link isUserPlan} rather than {@link isGroupPlan} so a live or in-grace personal plan is kept.
 */
export function personalPlanId(
  subscription: StoredPersonalSubscription | null,
  now: Date,
  graceDays: number,
  plans: readonly Plan[] = PLANS,
): string | null {
  return subscribedPlanId(subscription, now, graceDays, plans, isUserPlan)
}

/** The plan the subscription alone gives at `now` when `canHold` it, or `null` for none. */
function subscribedPlanId(
  subscription: StoredPersonalSubscription | null,
  now: Date,
  graceDays: number,
  plans: readonly Plan[],
  canHold: (plan: Plan | null) => boolean,
): string | null {
  if (subscription === null || subscription.planId === null) return null
  const graceEnd = graceEndsAt(subscription, graceDays)
  const paid = PAID_STATUSES.has(subscription.status) ||
    (graceEnd !== null && now.getTime() < graceEnd.getTime())
  if (!paid) return null
  const accessEnd = accessEndsAt(subscription)
  if (accessEnd !== null && now.getTime() >= accessEnd.getTime()) return null
  return canHold(findPlan(subscription.planId, plans)) ? subscription.planId : null
}

/**
 * The plan a group is on at `now`, read from the repository: its subscription, its gift and what it
 * bought, through {@link effectivePlanId}. Every plan check outside a billing read goes through
 * here, so none can forget a gift or a purchase. `products` is the whole catalog, not only what is
 * on sale.
 */
export async function groupPlanId(
  billing: Pick<BillingRepository, "get" | "giftOf" | "purchasedProductsOf">,
  groupId: string,
  now: Date,
  graceDays: number,
  plans: readonly Plan[] = PLANS,
  products: readonly Product[] = PRODUCTS,
): Promise<string> {
  const [subscription, gift, bought] = await Promise.all([
    billing.get(groupId),
    billing.giftOf(groupId),
    billing.purchasedProductsOf(groupId),
  ])
  const owned = ownedPlanId(bought, plans, products)
  return effectivePlanId(subscription, now, graceDays, plans, gift, owned)
}

/** The plans that count for a group, as `entitlementsOf` and `attachmentRulesOf` combine them. */
export interface GroupPlans {
  /** The group's own plan ({@link groupPlanId}). */
  planId: string
  /** The live personal plan of the group's current owner, or `null`. */
  ownerPlanId: string | null
}

/** The live personal plan the subscription gives at `now`, or `null`. */
export function livePersonalPlanId(
  subscription: StoredPersonalSubscription | null,
  now: Date,
  graceDays: number,
  plans: readonly Plan[] = PLANS,
): string | null {
  return subscribedPlanId(subscription, now, graceDays, plans, isUserPlan)
}

/**
 * The group's own plan at `now` and its current owner's personal one. The owner is read from the
 * group, never taken from the caller. A personal subscription follows the same status, grace and end
 * rules as a group's.
 */
export async function groupPlans(
  billing: Pick<
    BillingRepository,
    "get" | "giftOf" | "purchasedProductsOf" | "ownerSubscriptionOf"
  >,
  groupId: string,
  now: Date,
  graceDays: number,
  plans: readonly Plan[] = PLANS,
  products: readonly Product[] = PRODUCTS,
): Promise<GroupPlans> {
  const [planId, personal] = await Promise.all([
    groupPlanId(billing, groupId, now, graceDays, plans, products),
    billing.ownerSubscriptionOf(groupId),
  ])
  return { planId, ownerPlanId: livePersonalPlanId(personal, now, graceDays, plans) }
}

/** Days before the end of a trial that its owner is told it is ending. */
export const TRIAL_NOTICE_DAYS = 3

/** What a group's owner is told about its subscription, by e-mail and on the plan section. */
export enum BillingNoticeKind {
  /** The trial ends within {@link TRIAL_NOTICE_DAYS} days and the subscription then renews. */
  TrialEnding = 1,
  /** A payment failed: the plan is kept for the grace period while the provider retries. */
  PaymentFailed = 2,
  /** The subscription {@link isEnding}: the plan ends at its period's end or on its own date. */
  PlanEnding = 3,
}

/**
 * The notice in force for a subscription at `now`, or `null`. A failed payment comes first, then a
 * plan that ends, then a trial that ends soon; a trial cancelled at its end is a plan that ends.
 */
export function billingNoticeKindOf(
  subscription: StoredPersonalSubscription | null,
  now: Date,
): BillingNoticeKind | null {
  if (subscription === null) return null
  if (subscription.status === BillingStatus.PastDue) return BillingNoticeKind.PaymentFailed
  if (!PAID_STATUSES.has(subscription.status)) return null
  const accessEnd = accessEndsAt(subscription)
  if (accessEnd !== null && now.getTime() >= accessEnd.getTime()) return null
  if (isEnding(subscription)) return BillingNoticeKind.PlanEnding
  if (subscription.status !== BillingStatus.Trialing || accessEnd === null) return null
  const noticeFrom = accessEnd.getTime() - TRIAL_NOTICE_DAYS * ONE_DAY_IN_MILLISECONDS
  return now.getTime() >= noticeFrom ? BillingNoticeKind.TrialEnding : null
}

/** A notice as the owner sees it: what happened, and when the plan ends or renews because of it. */
export interface BillingNotice {
  kind: BillingNoticeKind
  /**
   * When the trial ends, when a cancelled plan ends, or when the grace of a failed payment is over.
   */
  at: Date
  /** Whole days from the read until {@link at}, rounded up; `0` once it has passed. */
  daysLeft: number
}

/** The {@link BillingNotice} in force for a subscription at `now`, or `null`. */
export function billingNoticeOf(
  subscription: StoredSubscription | null,
  now: Date,
  graceDays: number,
): BillingNotice | null {
  const kind = billingNoticeKindOf(subscription, now)
  if (subscription === null || kind === null) return null
  const at = kind === BillingNoticeKind.PaymentFailed
    ? graceEndsAt(subscription, graceDays)
    : !subscription.cancelAtPeriodEnd && subscription.cancelAt !== null
    ? subscription.cancelAt
    : accessEndsAt(subscription) ?? subscription.currentPeriodEnd
  if (at === null) return null
  const daysLeft = Math.max(0, Math.ceil((at.getTime() - now.getTime()) / ONE_DAY_IN_MILLISECONDS))
  return { kind, at, daysLeft }
}

/**
 * Whether the group or person has a subscription the provider may still charge: any stored one that is not
 * cancelled, whatever plan or price it bills. A second checkout while one exists would start a
 * second subscription.
 */
export function hasLiveSubscription(
  subscription: Pick<StoredSubscription, "status"> | null,
): boolean {
  return subscription !== null && subscription.status !== BillingStatus.Canceled
}

/**
 * The trial a new owner's checkout starts with after a transfer of ownership: the whole days, rounded
 * up, that the old owner's subscription still gives the group its plan, so the new owner is first
 * charged when the old owner's plan ends and the two never bill the same days. `null` when the
 * group is not on a paid plan at `now` (the old subscription has ended, or is past due beyond its
 * grace), or when that subscription still renews (not {@link endsWithinPeriod}) and so has no end to
 * wait for. `plans` is the catalog, {@link PLANS} unless a test passes its own.
 */
export function handoverTrialDays(
  subscription: StoredSubscription | null,
  now: Date,
  graceDays: number,
  plans: readonly Plan[] = PLANS,
): number | null {
  if (
    subscription === null || !endsWithinPeriod(subscription) ||
    effectivePlanId(subscription, now, graceDays, plans) === FREE_PLAN_ID
  ) {
    return null
  }
  // A past-due subscription keeps the plan only for its grace, whatever period it was billing.
  const ends = [accessEndsAt(subscription), graceEndsAt(subscription, graceDays)]
    .filter((date): date is Date => date !== null)
  if (ends.length === 0) return null
  const end = Math.min(...ends.map((date) => date.getTime()))
  return Math.ceil((end - now.getTime()) / ONE_DAY_IN_MILLISECONDS)
}

/**
 * Whether the provider bills the group per member: its subscription is live and its plan is
 * {@link Plan.perSeat}. A past-due subscription past its grace still counts, since the provider
 * keeps charging it; the subscription's quantity then follows the member count. `plans` is the
 * catalog, {@link PLANS} unless a test passes its own.
 */
export function isSeatBilled(
  subscription: StoredSubscription | null,
  plans: readonly Plan[] = PLANS,
): boolean {
  if (!hasLiveSubscription(subscription) || subscription?.planId == null) return false
  return findPlan(subscription.planId, plans)?.perSeat === true
}

/** The per-member price a group pays, as the invitation form shows it before a new member joins. */
export interface SeatPrice {
  /** Members the group pays for now, the owner included. */
  seats: number
  /** The price of one seat for one {@link period}, in the currency's smallest unit. */
  amount: number
  currency: string
  /** How often the group is billed. */
  period: BillingPeriod
}

/**
 * The provider page a checkout or portal answer names, when it is an `http:` or `https:` URL; any
 * other scheme (`javascript:`, `data:`) or a value that is no URL gives `null`, so the app never
 * sends a person there.
 */
export function providerPageUrl(value: unknown): string | null {
  if (typeof value !== "string") return null
  try {
    const url = new URL(value)
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null
  } catch {
    return null
  }
}
