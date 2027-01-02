import type { BillingHandlerDependencies } from "./handlers.ts"
import type { BillingSetup } from "@server/billing/setup.ts"
import {
  type AttachmentRules,
  attachmentRulesOf,
  type BillingRepository,
  type Entitlements,
  entitlementsOf,
  FREE_PLAN_ID,
  groupPlanId,
  type GroupPlans,
  groupPlans,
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

type GroupPlansBilling = Pick<
  BillingRepository,
  "get" | "giftOf" | "purchasedProductsOf" | "ownerSubscriptionOf"
>

/**
 * The group's own plan and its current owner's live personal plan at this moment, for the command
 * bus's plan check and the other API checks. `plans` is the catalog, `PLANS` unless a test passes
 * its own.
 */
export function createPlanOf(
  billing: GroupPlansBilling,
  setup: Pick<BillingSetup, "graceDays">,
  plans?: readonly Plan[],
): (groupId: string) => Promise<GroupPlans> {
  const { graceDays, now } = planClockOf(setup)
  return (groupId) => groupPlans(billing, groupId, now(), graceDays, plans)
}

/**
 * The group's own plan id at this moment, its gift and what it bought included, without its
 * owner's personal plan. Used where the group's payment identity decides (Free group caps, stored
 * Free import caps, and restoring a Free group). `plans` is the catalog, `PLANS` unless a test
 * passes its own.
 */
export function createGroupPlanOf(
  billing: Pick<BillingRepository, "get" | "giftOf" | "purchasedProductsOf">,
  setup: Pick<BillingSetup, "graceDays">,
  plans?: readonly Plan[],
): (groupId: string) => Promise<string> {
  const { graceDays, now } = planClockOf(setup)
  return (groupId) => groupPlanId(billing, groupId, now(), graceDays, plans)
}

/**
 * What a group's plan and its current owner's personal plan allow an invitation, as the entitlement
 * gate reads them: the member cap and whether roles other than the default may be given. Everything
 * while billing is off, without reading billing. The accept route and a sign-up by invitation both
 * read it here. `plans` is the catalog, `PLANS` unless a test passes its own.
 */
export function createInvitationPlanOf(
  billing: GroupPlansBilling,
  setup: Pick<BillingSetup, "graceDays" | "provider">,
  plans?: readonly Plan[],
): (groupId: string) => Promise<InvitationPlan> {
  const planOf = createPlanOf(billing, setup, plans)
  return async (groupId) => {
    if (setup.provider === null) {
      return {
        maxMembers: UNLIMITED.limits.maxMembers,
        memberRoles: UNLIMITED.features.memberRoles,
      }
    }
    const { planId, ownerPlanId } = await planOf(groupId)
    const { limits, features } = entitlementsOf(planId, true, plans, ownerPlanId)
    return { maxMembers: limits.maxMembers, memberRoles: features.memberRoles }
  }
}

/**
 * A group's attachment caps and file rules from its own plan and its current owner's personal plan.
 * While billing is off, caps are lifted and Free's file rules still apply without reading billing.
 * `plans` is the catalog, `PLANS` unless a test passes its own.
 */
export function createAttachmentPlansOf(
  billing: GroupPlansBilling,
  setup: Pick<BillingSetup, "graceDays" | "provider">,
  plans?: readonly Plan[],
): (groupId: string) => Promise<{ limits: Entitlements["limits"]; rules: AttachmentRules }> {
  const planOf = createPlanOf(billing, setup, plans)
  return async (groupId) => {
    if (setup.provider === null) {
      return { limits: UNLIMITED.limits, rules: attachmentRulesOf(FREE_PLAN_ID, false, plans) }
    }
    const { planId, ownerPlanId } = await planOf(groupId)
    return {
      limits: entitlementsOf(planId, true, plans, ownerPlanId).limits,
      rules: attachmentRulesOf(planId, true, plans, ownerPlanId),
    }
  }
}

/**
 * A group's file count and byte caps for the operator's group view, from its own plan and its
 * current owner's personal plan. Uncapped without reading billing while billing is off. `plans` is
 * the catalog, `PLANS` unless a test passes its own.
 */
export function createAdminFileCaps(
  billing: GroupPlansBilling,
  setup: Pick<BillingSetup, "graceDays" | "provider">,
  plans?: readonly Plan[],
): (groupId: string) => Promise<{ maxFiles: number | null; maxBytes: number | null }> {
  const planOf = createPlanOf(billing, setup, plans)
  return async (groupId) => {
    if (setup.provider === null) return { maxFiles: null, maxBytes: null }
    const { planId, ownerPlanId } = await planOf(groupId)
    const { limits } = entitlementsOf(planId, true, plans, ownerPlanId)
    return { maxFiles: limits.maxAttachments, maxBytes: limits.storageBytes }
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
