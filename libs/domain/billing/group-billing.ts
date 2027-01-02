import type { FoundingOffer } from "./founding.ts"
import { type } from "arktype"
import { BillingPeriod } from "@spy4x/billing"
import { canManageBilling, canManageInvitations, type GroupRole } from "@domain/groups"
import type { PlanRefusal } from "./errors.ts"
import {
  attachmentRulesOf,
  entitlementsOf,
  type FeatureKey,
  findPlan,
  FREE_PLAN_ID,
  freePlanAllowsNothing,
  isGroupPlan,
  isUserPlan,
  type LimitKey,
  type Plan,
  PLANS,
  priceOf,
} from "./plans.ts"
import type { StoredPersonalSubscription } from "./personal.ts"
import type { ProductOffer } from "./products.ts"
import { ownedCovers, planRank } from "./plan-purchases.ts"
import { type GroupPurchase, readProducts, readPurchases } from "./purchases.ts"
import {
  readRecordedWithdrawals,
  readWithdrawableContracts,
  type RecordedWithdrawal,
  type WithdrawableContract,
} from "./withdrawals.ts"
import {
  type BillingNotice,
  BillingNoticeKind,
  billingNoticeOf,
  BillingStatus,
  effectivePlanId,
  giftIsActive,
  handoverTrialDays,
  hasLiveSubscription,
  isSeatBilled,
  livePersonalPlanId,
  type SeatPrice,
  type StoredGift,
  type StoredSubscription,
} from "./subscription.ts"

/**
 * Client-facing billing views (`GroupBilling`, `PersonTrial`), how they are assembled from stored
 * state, and their JSON decoders.
 *
 * @module
 */

/**
 * A group's billing as the API returns it to a member. Only the owner sees the subscription
 * status, dates, period and flags. Admins also see the seat price, including its period.
 */
export interface GroupBilling {
  /** `false` when this deployment takes no payments: every group is on the free plan. */
  enabled: boolean
  planId: string
  /**
   * The current owner's live personal plan when it raises at least one allowance above
   * {@link planId}, or `null`. Visible to every member; carries no personal payment details.
   */
  ownerPlanId: string | null
  /** The subscription's status, or `null` when the group never had one. */
  status: BillingStatus | null
  currentPeriodEnd: Date | null
  cancelAtPeriodEnd: boolean
  /** The date the subscription ends on by itself, or `null` when none is set. */
  cancelAt: Date | null
  /** When the trial ends, or `null` when there is none. */
  trialEnd: Date | null
  /**
   * How often the group's live subscription bills, or `null` when it has none or its price is in no
   * plan.
   */
  period: BillingPeriod | null
  /** What the owner is told about the subscription; always `null` for anyone else. */
  notice: BillingNotice | null
  /** Whether the person asking may open checkout or the portal: billing is on and they own it. */
  canManage: boolean
  /**
   * The group has a subscription that is not cancelled and that its owner pays, so it cannot check
   * out again. A subscription the previous owner still pays after a transfer of ownership does not
   * count: the new owner may check out (see {@link handoverTrialDays}).
   */
  subscribed: boolean
  /** The group has a provider customer, so its portal (invoices, card, plan) can be opened. */
  hasCustomer: boolean
  /** After a handover, the manager's checkout trial length. Zero means no trial. */
  handoverTrialDays?: number
  /** The per-member price for owners and admins to confirm when inviting a member. */
  seatPrice: SeatPrice | null
  /** The subscription is on the founding rate ({@link Plan.founding}). */
  founding: boolean
  /** What the group would get at checkout, its own held place counted as free; else `null`. */
  foundingOffer: FoundingOffer | null
  /**
   * The gift that gives the group its plan now, or `null`: none, ended, past its end date, its plan
   * gone from the catalog, or billing off. Every member reads it, like the plan.
   */
  gift: GroupGift | null
  /** Only for billing managers with referrals enabled. */
  referralCode: string | null
  /**
   * The group is on {@link planId} because it bought it for one payment, with no end and no renewal.
   * `false` while a higher gift or subscription gives its plan. Every member reads it, like the plan.
   */
  owned: boolean
  /** What may be bought now (`productOffers`); empty for anyone who may not manage the billing. */
  products: readonly ProductOffer[]
  /** The newest `PURCHASE_LIST_LIMIT` purchases, newest first. Every member reads them. */
  purchases: readonly GroupPurchase[]
  /** Paid contracts within the 14-day withdrawal window; empty for non-owners or billing off. */
  withdrawableContracts?: readonly WithdrawableContract[]
  /** Recorded withdrawals for the group, newest first; empty for non-owners or billing off. */
  withdrawals?: readonly RecordedWithdrawal[]
  /**
   * How many live notes the group holds, or `null` when its plan has no note cap or billing is off:
   * they are counted only where there is a cap to compare them with.
   */
  notesUsed: number | null
  /** Members including the owner, excluding pending invitations. Null with no cap or billing off. */
  membersUsed: number | null
}

/** A gift as the billing read shows it: the plan it gives, and when it stops (`null`: never). */
export interface GroupGift {
  planId: string
  endsAt: Date | null
}

/** Returns `ownerPlanId` only when it is a user plan that raises an allowance above `planId`. */
function liftingOwnerPlanId(
  planId: string,
  ownerPlanId: string | null,
  plans: readonly Plan[],
): string | null {
  if (ownerPlanId === null || !isUserPlan(findPlan(ownerPlanId, plans))) return null
  const base = entitlementsOf(planId, true, plans)
  const combined = entitlementsOf(planId, true, plans, ownerPlanId)
  const liftsFeature = (Object.keys(base.features) as FeatureKey[]).some((key) =>
    !base.features[key] && combined.features[key]
  )
  const liftsLimit = (Object.keys(base.limits) as LimitKey[]).some((key) => {
    const groupCap = base.limits[key]
    const combinedCap = combined.limits[key]
    return groupCap !== null && (combinedCap === null || combinedCap > groupCap)
  })
  if (liftsFeature || liftsLimit) return ownerPlanId
  const baseRules = attachmentRulesOf(planId, true, plans)
  const combinedRules = attachmentRulesOf(planId, true, plans, ownerPlanId)
  return combinedRules.maxFileBytes > baseRules.maxFileBytes ||
      combinedRules.maxPerRecord > baseRules.maxPerRecord
    ? ownerPlanId
    : null
}

/**
 * Builds the {@link GroupBilling} view of one group for one member, with the plan it is on at `now`
 * (see {@link effectivePlanId}). `members` is the group's member count, the owner included.
 * `handedOver` is true when the group's provider customer belongs to an owner who has since
 * transferred the group: the subscription then is not the current owner's to manage, so the view
 * offers a checkout instead and gives no notice about it. `plans` is the catalog, {@link PLANS}
 * unless a test passes its own. `gift` is the group's gift ({@link StoredGift}): while it is active,
 * `planId` is its plan. `ownedPlan` is the plan the group bought for one payment
 * ({@link ownedPlanId}): a higher gift or subscription outranks it ({@link effectivePlanId}), and
 * nothing is said about the bill of a subscription to a plan it covers. `ownerSubscription` is the
 * current owner's personal subscription: only its id is exposed, and only when live and lifting.
 */
export function toGroupBilling(
  subscription: StoredSubscription | null,
  role: GroupRole,
  enabled: boolean,
  hasCustomer: boolean,
  now: Date,
  graceDays: number,
  members: number,
  handedOver = false,
  plans: readonly Plan[] = PLANS,
  gift: StoredGift | null = null,
  ownedPlan: string | null = null,
  ownerSubscription: StoredPersonalSubscription | null = null,
): GroupBilling {
  const canManage = enabled && canManageBilling(role)
  const managed = canManage ? subscription : null
  const live = hasLiveSubscription(managed) ? managed : null
  const planId = enabled
    ? effectivePlanId(subscription, now, graceDays, plans, gift, ownedPlan)
    : FREE_PLAN_ID
  const ownerPlanId = enabled
    ? liftingOwnerPlanId(
      planId,
      livePersonalPlanId(ownerSubscription, now, graceDays, plans),
      plans,
    )
    : null
  const ownedRank = enabled ? planRank(ownedPlan, plans) : -1
  // The purchase is why the group is on its plan: nothing higher outranks it.
  const owned = ownedRank >= 0 && planId === ownedPlan
  // The subscription's plan is one the group has bought, so nothing about its bill is said.
  const covered = enabled && ownedCovers(ownedPlan, subscription?.planId ?? null, plans)
  const seatPlan =
    enabled && canManageInvitations(role) && !covered && isSeatBilled(subscription, plans)
      ? findPlan(subscription!.planId!, plans)
      : null
  const seatPeriod = subscription?.period ?? BillingPeriod.Monthly
  const seatAmount = seatPlan && priceOf(seatPlan, seatPeriod, subscription!.founding)
  const giving =
    enabled && !owned && giftIsActive(gift, now) && isGroupPlan(findPlan(gift.planId, plans))
      ? gift
      : null
  return {
    enabled,
    planId,
    ownerPlanId,
    status: managed?.status ?? null,
    currentPeriodEnd: managed?.currentPeriodEnd ?? null,
    cancelAtPeriodEnd: managed?.cancelAtPeriodEnd ?? false,
    cancelAt: managed?.cancelAt ?? null,
    trialEnd: managed?.trialEnd ?? null,
    period: live?.period ?? null,
    notice: canManage && !handedOver && !covered
      ? billingNoticeOf(subscription, now, graceDays)
      : null,
    canManage,
    subscribed: live !== null && !handedOver,
    hasCustomer: canManage && hasCustomer,
    ...(canManage && handedOver && ownedRank < 0 && {
      handoverTrialDays: hasCustomer
        ? 0
        : handoverTrialDays(subscription, now, graceDays, plans) ?? 0,
    }),
    // A period the plan no longer sells has no price to show.
    seatPrice: seatPlan && seatAmount !== null
      ? { seats: members, amount: seatAmount, currency: seatPlan.currency, period: seatPeriod }
      : null,
    founding: live?.founding ?? false,
    foundingOffer: null,
    gift: giving && { planId: giving.planId, endsAt: giving.endsAt },
    referralCode: null,
    owned,
    products: [],
    purchases: [],
    withdrawableContracts: [],
    withdrawals: [],
    notesUsed: null,
    membersUsed: entitlementsOf(planId, enabled, plans, ownerPlanId).limits.maxMembers === null
      ? null
      : members,
  }
}

function readFoundingOffer(value: unknown): FoundingOffer | null {
  const offer = value as Partial<FoundingOffer> | null | undefined
  return offer && whole(offer.places) && whole(offer.remaining)
    ? { places: offer.places, remaining: offer.remaining }
    : null
}

/**
 * Whether the group's owner should choose a plan before anything else: the free plan allows nothing
 * ({@link freePlanAllowsNothing}), billing is on, the person reading is the owner, and the group is
 * on the free plan and never had a subscription. An abandoned checkout leaves no subscription, so
 * this stays true after it; a group that paid once and lapsed is not new and gets `false`.
 */
export function needsFirstPlan(billing: GroupBilling, plans: readonly Plan[] = PLANS): boolean {
  return billing.enabled && billing.canManage && billing.planId === FREE_PLAN_ID &&
    billing.ownerPlanId === null && billing.status === null && !billing.subscribed &&
    freePlanAllowsNothing(plans)
}

/** The actions a group's plan refuses whatever the group holds, because their cap is 0. */
export interface PlanRefusals {
  /** `maxNotes` is 0: no note can be written. */
  notes: boolean
  /** `maxMembers` is 1 or less: nobody but the owner can join. */
  members: boolean
  /** `maxAttachments` or `storageBytes` is 0: no file can be attached. */
  attachments: boolean
}

/** A plan that refuses none of the actions of {@link PlanRefusals}. */
export const NO_REFUSALS: PlanRefusals = { notes: false, members: false, attachments: false }

/**
 * Which actions the group's plan refuses outright, so the app leaves them out instead of offering
 * what the server always refuses. A cap that is reached but not 0 refuses nothing here. With
 * billing off nothing is refused ({@link entitlementsOf}). `plans` is the catalog, {@link PLANS}
 * unless a test passes its own.
 */
export function planRefusalsOf(
  billing: Pick<GroupBilling, "enabled" | "planId"> & Partial<Pick<GroupBilling, "ownerPlanId">>,
  plans: readonly Plan[] = PLANS,
): PlanRefusals {
  const { limits } = entitlementsOf(billing.planId, billing.enabled, plans, billing.ownerPlanId)
  return {
    notes: limits.maxNotes === 0,
    members: limits.maxMembers !== null && limits.maxMembers <= 1,
    attachments: limits.maxAttachments === 0 || limits.storageBytes === 0,
  }
}

/**
 * Whether any plan of the catalog refuses an action of {@link PlanRefusals}. Only then is a group's
 * billing worth reading to know what to leave out: with Seed's own catalog it never is.
 */
export function plansMayRefuse(plans: readonly Plan[] = PLANS): boolean {
  return plans.some((plan) => {
    const refusals = planRefusalsOf({ enabled: true, planId: plan.id }, plans)
    return refusals.notes || refusals.members || refusals.attachments
  })
}

/**
 * What the server would answer a new note in this group now: the refusal once the group holds as
 * many notes as its plan allows, as `assertRoomFor` decides it, or `null` while one more fits. An
 * unknown count (`notesUsed` is `null`) refuses nothing. `plans` is the catalog, {@link PLANS}
 * unless a test passes its own.
 */
export function noteCapRefusalOf(
  billing:
    & Pick<GroupBilling, "enabled" | "planId" | "canManage" | "notesUsed">
    & Partial<Pick<GroupBilling, "ownerPlanId">>,
  plans: readonly Plan[] = PLANS,
): PlanRefusal | null {
  const limit = entitlementsOf(billing.planId, billing.enabled, plans, billing.ownerPlanId).limits
    .maxNotes
  if (limit === null || billing.notesUsed === null || billing.notesUsed < limit) return null
  return {
    code: "PLAN_LIMIT_REACHED",
    entitlement: "maxNotes",
    limit,
    canUpgrade: billing.canManage,
  }
}

/**
 * The first of `limits` that leaves the group no room for one more record, as the refusal the
 * server would send, or `null` while each has room. A cap of 0 needs no count; a cap whose count
 * {@link GroupBilling} does not carry refuses nothing here, as the server still does. `plans` is
 * the catalog, {@link PLANS} unless a test passes its own.
 */
export function roomRefusalOf(
  billing:
    & Pick<GroupBilling, "enabled" | "planId" | "canManage" | "notesUsed" | "membersUsed">
    & Partial<Pick<GroupBilling, "ownerPlanId">>,
  limits: readonly LimitKey[],
  plans: readonly Plan[] = PLANS,
): PlanRefusal | null {
  const caps = entitlementsOf(billing.planId, billing.enabled, plans, billing.ownerPlanId).limits
  const used: Partial<Record<LimitKey, number | null>> = {
    maxNotes: billing.notesUsed,
    maxMembers: billing.membersUsed,
  }
  const entitlement = limits.find((key) => {
    const cap = caps[key]
    return cap !== null && (cap === 0 || (used[key] ?? 0) >= cap)
  })
  return entitlement === undefined ? null : {
    code: "PLAN_LIMIT_REACHED",
    entitlement,
    limit: caps[entitlement],
    canUpgrade: billing.canManage,
  }
}

/** A date as JSON carries it, an ISO string, back to a date; `undefined` for anything else. */
function jsonDate(value: unknown): Date | null | undefined {
  if (value === null) return null
  if (typeof value !== "string") return undefined
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? undefined : date
}

/** Whether `n` is a count or an amount: a whole number, 0 or more. */
function whole(n: unknown): n is number {
  return typeof n === "number" && Number.isInteger(n) && n >= 0
}

function readSeatPrice(value: unknown): SeatPrice | null | undefined {
  if (value === null) return null
  if (typeof value !== "object" || value === undefined) return undefined
  const { seats, amount, currency, period } = value as Record<string, unknown>
  if (!whole(seats) || !whole(amount) || typeof currency !== "string") return undefined
  if (!isBillingPeriod(period)) return undefined
  return { seats, amount, currency, period }
}

function readGift(value: unknown): GroupGift | null | undefined {
  if (value === null) return null
  if (typeof value !== "object" || value === undefined) return undefined
  const { planId, endsAt } = value as Record<string, unknown>
  const end = jsonDate(endsAt)
  if (typeof planId !== "string" || end === undefined) return undefined
  return { planId, endsAt: end }
}

/** Whether `value` is one of the {@link BillingPeriod} numbers. */
function isBillingPeriod(value: unknown): value is BillingPeriod {
  return value === BillingPeriod.Monthly || value === BillingPeriod.Yearly
}

function readNotice(value: unknown): BillingNotice | null | undefined {
  if (value === null) return null
  if (typeof value !== "object" || value === undefined) return undefined
  const { kind, at, daysLeft } = value as Record<string, unknown>
  const date = jsonDate(at)
  if (typeof kind !== "number" || !(kind in BillingNoticeKind) || !date) return undefined
  if (typeof daysLeft !== "number" || !Number.isInteger(daysLeft) || daysLeft < 0) return undefined
  return { kind, at: date, daysLeft }
}

/**
 * Reads a {@link GroupBilling} back from the API's JSON, its dates included; `null` when any field
 * required by the wire format (other than `cancelAt`) is missing or of the wrong kind. Missing or
 * invalid usage counts become `null`. Both web apps read the billing through it.
 */
export function readGroupBilling(value: unknown): GroupBilling | null {
  if (typeof value !== "object" || value === null) return null
  const billing = value as Record<string, unknown>
  const { enabled, planId, status, cancelAtPeriodEnd, canManage, subscribed, hasCustomer } = billing
  const currentPeriodEnd = jsonDate(billing.currentPeriodEnd)
  // A device's older copy leaves the field out.
  const cancelAt = jsonDate(billing.cancelAt ?? null)
  const trialEnd = jsonDate(billing.trialEnd)
  const notice = readNotice(billing.notice)
  const seatPrice = readSeatPrice(billing.seatPrice)
  const gift = readGift(billing.gift)
  const period = billing.period
  const days = billing.handoverTrialDays
  if ("handoverTrialDays" in billing && (!whole(days) || !Number.isSafeInteger(days))) return null
  if (
    "ownerPlanId" in billing && billing.ownerPlanId !== null &&
    typeof billing.ownerPlanId !== "string"
  ) {
    return null
  }
  if (
    typeof enabled !== "boolean" || typeof planId !== "string" ||
    typeof cancelAtPeriodEnd !== "boolean" || typeof canManage !== "boolean" ||
    typeof subscribed !== "boolean" || typeof hasCustomer !== "boolean" ||
    !(status === null || (typeof status === "number" && status in BillingStatus)) ||
    currentPeriodEnd === undefined || cancelAt === undefined || trialEnd === undefined ||
    notice === undefined || seatPrice === undefined || gift === undefined ||
    !(period === null || isBillingPeriod(period))
  ) {
    return null
  }
  return {
    enabled,
    planId,
    ownerPlanId: typeof billing.ownerPlanId === "string" ? billing.ownerPlanId : null,
    status: status as BillingStatus | null,
    currentPeriodEnd,
    cancelAtPeriodEnd,
    cancelAt,
    trialEnd,
    period,
    notice,
    canManage,
    subscribed,
    hasCustomer,
    ...(typeof days === "number" && { handoverTrialDays: days }),
    seatPrice,
    // A copy made before the founding rate has neither field.
    founding: billing.founding === true,
    foundingOffer: readFoundingOffer(billing.foundingOffer),
    gift,
    referralCode: typeof billing.referralCode === "string" ? billing.referralCode : null,
    // A copy made before plans could be bought has no flag.
    owned: billing.owned === true,
    products: readProducts(billing.products),
    purchases: readPurchases(billing.purchases),
    withdrawableContracts: readWithdrawableContracts(billing.withdrawableContracts),
    withdrawals: readRecordedWithdrawals(billing.withdrawals),
    notesUsed: whole(billing.notesUsed) ? billing.notesUsed : null,
    membersUsed: whole(billing.membersUsed) ? billing.membersUsed : null,
  }
}

/**
 * The trial a person may still start (`GET /api/billing/trial`). A trial is given once per person:
 * the first group whose checkout they open gets it, and their later groups check out
 * without one. The create-group page says which.
 */
export interface PersonTrial {
  /** `false` when this deployment takes no payments. */
  enabled: boolean
  /** The person's trial went to a group already. */
  used: boolean
  /**
   * The group the trial went to, or `null` while it is unused or once that group was purged (a new
   * group with its id included).
   */
  groupId: string | null
  /** That group's name, `null` whenever `groupId` is and once the person is not a member. */
  groupName: string | null
  /** The longest trial of a paid plan, in days; 0 when no plan has one. */
  days: number
}

const personTrialSchema = type({
  enabled: "boolean",
  used: "boolean",
  groupId: "string | null",
  groupName: "string | null",
  days: "number.integer >= 0",
})

/** Reads a {@link PersonTrial} back from the API's JSON; `null` when it is not one. */
export function readPersonTrial(value: unknown): PersonTrial | null {
  const trial = personTrialSchema(value)
  if (trial instanceof type.errors) return null
  return {
    enabled: trial.enabled,
    used: trial.used,
    groupId: trial.groupId,
    groupName: trial.groupName,
    days: trial.days,
  }
}
