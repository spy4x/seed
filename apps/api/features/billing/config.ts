import type { BillingHandlerDependencies } from "./handlers.ts"
import type { BillingSetup } from "@server/billing/setup.ts"
import {
  type BillingRepository,
  entitlementsOf,
  groupPlanId,
  isSeatBilled,
  ownedCovers,
  ownedPlanId,
  type Plan,
  type Product,
  UNLIMITED,
} from "@domain/billing"
import type { InvitationPlan } from "@server/groups/postgres-invitation-repository.ts"
import { canManageInvitations, type GroupRole } from "@domain/groups"

/** What the API decides a group's plan with: the setup's grace period and the system clock. */
export interface PlanClock {
  graceDays: number
  now: () => Date
}

/**
 * The {@link PlanClock} of a running API. The billing read and the command bus's plan check both
 * take it from here, so neither can drift to another clock or grace period.
 */
export function planClockOf(setup: Pick<BillingSetup, "graceDays">): PlanClock {
  return { graceDays: setup.graceDays, now: () => new Date() }
}

/**
 * The settings the billing handlers take from the setup: the {@link PlanClock}, whether a trial
 * asks for a card, whether checkout takes a promotion code or collects tax, whether groups get
 * referral links, and the products on sale. The API spreads these settings into the handlers.
 */
export function billingSettingsOf(
  setup: Pick<
    BillingSetup,
    "graceDays" | "trialRequiresCard" | "promotionCodes" | "tax" | "referrals" | "products"
  >,
): Pick<
  BillingHandlerDependencies,
  "graceDays" | "now" | "trialRequiresCard" | "promotionCodes" | "tax" | "referrals" | "products"
> {
  return {
    ...planClockOf(setup),
    trialRequiresCard: setup.trialRequiresCard,
    promotionCodes: setup.promotionCodes,
    tax: setup.tax,
    referrals: setup.referrals,
    products: setup.products,
  }
}

/** Whether sign-in records a sign-up through a referral link: only while billing is on too. */
export function referralsOn(setup: Pick<BillingSetup, "provider" | "referrals">): boolean {
  return setup.provider !== null && setup.referrals
}

/**
 * The plan a group is on at this moment, its gift and what it bought included, for the command bus's
 * plan check. `plans` is the catalog, `PLANS` unless a test passes its own.
 */
export function createPlanOf(
  billing: Pick<BillingRepository, "get" | "giftOf" | "purchasedProductsOf">,
  setup: Pick<BillingSetup, "graceDays">,
  plans?: readonly Plan[],
): (groupId: string) => Promise<string> {
  const { graceDays, now } = planClockOf(setup)
  return (groupId) => groupPlanId(billing, groupId, now(), graceDays, plans)
}

/**
 * What a group's plan allows an invitation, as the entitlement gate reads it: the member cap and
 * whether roles other than the default may be given. Everything while billing is off. The accept
 * route and a sign-up by invitation both read it here.
 */
export function createInvitationPlanOf(
  billing: Pick<BillingRepository, "get" | "giftOf" | "purchasedProductsOf">,
  setup: Pick<BillingSetup, "graceDays" | "provider">,
): (groupId: string) => Promise<InvitationPlan> {
  const planOf = createPlanOf(billing, setup)
  return async (groupId) => {
    const { limits, features } = setup.provider === null
      ? UNLIMITED
      : entitlementsOf(await planOf(groupId), true)
    return { maxMembers: limits.maxMembers, memberRoles: features.memberRoles }
  }
}

/**
 * Whether a new invitation to the group needs its creator to confirm the per-member price: billing
 * is on, the creator may manage invitations, and the group pays per member. Anyone else learns
 * nothing about the group's bill from the answer. `plans` is the catalog, `PLANS` unless a test
 * passes its own.
 */
export function createSeatPriced(
  billing: Pick<BillingRepository, "get" | "purchasedProductsOf">,
  roleOf: (groupId: string, userId: number) => Promise<GroupRole | null>,
  enabled: boolean,
  plans?: readonly Plan[],
  products?: readonly Product[],
): (groupId: string, userId: number) => Promise<boolean> {
  return async (groupId, userId) => {
    if (!enabled) return false
    const role = await roleOf(groupId, userId)
    if (role === null || !canManageInvitations(role)) return false
    const subscription = await billing.get(groupId)
    // A subscription to a plan the group bought costs nothing more per member.
    const owned = ownedPlanId(await billing.purchasedProductsOf(groupId), plans, products)
    if (ownedCovers(owned, subscription?.planId ?? null, plans)) return false
    return isSeatBilled(subscription, plans)
  }
}
