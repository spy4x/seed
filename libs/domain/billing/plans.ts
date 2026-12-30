import { BillingPeriod } from "@spy4x/billing"

/**
 * The plans and what each one entitles a group to. The package's other modules import these from
 * here, never from `+lib.ts`, so the Vite dev server loads each one once
 * (`tests/no-lib-back-imports.test.ts`).
 *
 * @module
 */

/** The plan every group is on until a paid subscription says otherwise. */
export const FREE_PLAN_ID = "free"

/**
 * The paid plan. Its provider prices come from the environment: `STRIPE_PRICE_PRO` bills it
 * monthly, and `STRIPE_PRICE_PRO_YEARLY` yearly when the plan has a {@link Plan.yearlyAmount}.
 */
export const PRO_PLAN_ID = "pro"

/**
 * How many live groups on the {@link FREE_PLAN_ID free plan} one person may own while billing is
 * on. The free caps count per group, so without this one person could make free room without end
 * by making more groups. Creating, importing and restoring a group check it; a person's first
 * group, a transfer and an accepted invitation do not. Paid and gifted groups do not count.
 */
export const FREE_GROUPS_PER_OWNER = 3

/**
 * How many groups on the {@link FREE_PLAN_ID free plan} that one person imported from a file may be
 * stored at once while billing is on. It bounds the disk that importing, deleting and importing
 * again can fill: a deleted group counts until it is purged, and one given to another owner counts
 * for the person who imported it. Only an import checks it.
 */
export const FREE_IMPORTS_STORED_MAX = 10

// #region Entitlements
/**
 * A feature a plan may include. A product adds its own keys here, and TypeScript then asks for the
 * key in every plan's `entitlements.features` and in {@link UNLIMITED}.
 */
export type FeatureKey =
  /** Give a member another role after they joined. */
  "memberRoles"

/**
 * A count a plan caps. A product adds its own keys the same way as {@link FeatureKey}.
 *
 * - `maxMembers`: members of the group, the owner included. Creating an invitation and accepting
 *   one count against it; a pending invitation takes no seat.
 * - `maxNotes`: notes in the group that are not deleted.
 * - `maxAttachments`: files attached to the group's records of every attachment kind (its notes
 *   and any kind a product adds), deleted records' files included until the records are purged.
 * - `storageBytes`: bytes of those files.
 */
export type LimitKey = "maxMembers" | "maxNotes" | "maxAttachments" | "storageBytes"

/** What a plan allows: which features it includes, and how much of each count, `null` for no cap. */
export interface Entitlements {
  features: Readonly<Record<FeatureKey, boolean>>
  limits: Readonly<Record<LimitKey, number | null>>
}

/** What a deployment that takes no payments allows every group: everything, with no cap. */
export const UNLIMITED: Entitlements = {
  features: { memberRoles: true },
  limits: { maxMembers: null, maxNotes: null, maxAttachments: null, storageBytes: null },
}

/**
 * The rules for one file and one record of any attachment kind: the largest file, and how many
 * files one record (a note) holds. They hold with billing off too: they protect the store and the
 * record's page, they are not what a plan sells. A plan may raise them.
 */
export interface AttachmentRules {
  maxFileBytes: number
  maxPerRecord: number
}

/** What a command needs from the group's plan: a feature it includes, or room under a cap. */
export type EntitlementNeed = { feature: FeatureKey } | { limit: LimitKey }
// #endregion Entitlements

/**
 * How often a paid plan bills: `@spy4x/billing`'s own enum, so a period read from the provider's
 * price needs no mapping. Its numbers match preact-components' `BillingInterval`, so a screen passes
 * it to `PricingTable` as it is.
 */
export { BillingPeriod }

/** Who pays for a plan, and so whom it lifts. */
export enum PlanSubject {
  /** A group pays, through its owner, and the plan lifts that group. */
  Group = 1,
  /**
   * A person pays, and the plan is theirs, not a group's: only the personal checkout sells it
   * (`personal.ts`). It can raise allowances for groups they own.
   */
  User = 2,
}

/** One plan of the catalog, as the pricing page shows it. */
export interface Plan {
  id: string
  name: string
  /**
   * Who pays for the plan; left out, a group ({@link PlanSubject.Group}). A user plan is never per
   * member, and the free plan is a group plan.
   */
  subject?: PlanSubject
  /** The monthly price, in the currency's smallest unit: `900` is €9.00. */
  amount: number
  /**
   * The yearly price, in the same unit and per member too for a {@link perSeat} plan, or `null` when
   * the plan is sold monthly only. Set, checkout offers both periods and the provider needs a
   * second price (`docs/billing.md`).
   */
  yearlyAmount: number | null
  currency: string
  description: string
  features: string[]
  /** What the plan allows. The server checks these; `features` above is only the pricing text. */
  entitlements: Entitlements
  /** The plan's {@link AttachmentRules}. */
  attachments: AttachmentRules
  /**
   * Days of free trial this plan offers; `0` for none. Each person gets one trial, for whichever
   * group, or plan of their own, they first open a checkout for (docs/billing-lifecycle.md, "Trials").
   */
  trialDays: number
  /**
   * The plan bills its price per member, the owner included, so the subscription's quantity
   * follows the group's member count. A pending invitation takes no seat, the same count
   * `maxMembers` caps.
   */
  perSeat: boolean
  /**
   * Days after the first payment within which the product refunds it in full, shown next to the
   * checkout button. Leave it out unless the product honours it: the page then promises nothing.
   */
  refundDays?: number
  /**
   * A cheaper rate for the first {@link FoundingRate.places} paying groups. Only Pro, a plan a
   * group pays for, can have one. To stop selling it, lower `places` to the number
   * taken plus the number held by open checkouts, never below it. Keep the object for as long as
   * anyone pays the rate: without it their price maps to no plan.
   */
  founding?: FoundingRate
}

/** A limited founding rate: see {@link Plan.founding}. */
export interface FoundingRate {
  /** How many groups may have the rate. A group that left does not give its place back. */
  places: number
  /** The monthly price, below the plan's own and per member when the plan is. */
  amount: number
  /** The yearly price; `null` exactly when the plan has no yearly price. */
  yearlyAmount: number | null
}

/** The provider offer under which a founding price is listed, sold and reported. */
export const FOUNDING_OFFER = "founding"

/** Every plan, free first. The paid ones are the ones a checkout may name. */
export const PLANS: readonly Plan[] = [
  {
    id: FREE_PLAN_ID,
    name: "Free",
    amount: 0,
    yearlyAmount: null,
    currency: "EUR",
    description: "For trying things out.",
    features: [
      "Up to 10 notes per group",
      "Up to 3 members per group",
      "100 files, 200 MB per group",
      "Up to 3 Free groups per person",
    ],
    entitlements: {
      features: { memberRoles: false },
      limits: {
        maxMembers: 3,
        maxNotes: 10,
        maxAttachments: 100,
        storageBytes: 200 * 1024 * 1024,
      },
    },
    attachments: { maxFileBytes: 2 * 1024 * 1024, maxPerRecord: 10 },
    trialDays: 0,
    perSeat: false,
  },
  {
    id: PRO_PLAN_ID,
    name: "Pro",
    amount: 900,
    yearlyAmount: null,
    currency: "EUR",
    description: "For a group that relies on it.",
    features: [
      "Billed per member, the owner included",
      "Unlimited notes",
      "Unlimited files, 10 GB in all",
      "Up to 50 members",
      "Promote members to editor or admin",
    ],
    entitlements: {
      features: { memberRoles: true },
      limits: {
        maxMembers: 50,
        maxNotes: null,
        maxAttachments: null,
        storageBytes: 10 * 1024 * 1024 * 1024,
      },
    },
    attachments: { maxFileBytes: 2 * 1024 * 1024, maxPerRecord: 10 },
    trialDays: 14,
    perSeat: true,
  },
]

/** The plans a checkout may name: every plan but the free one. */
export const PAID_PLANS: readonly Plan[] = PLANS.filter((plan) => plan.id !== FREE_PLAN_ID)

/** The plan with this id in `plans` ({@link PLANS} unless a test passes its own), or `null`. */
export function findPlan(id: string, plans: readonly Plan[] = PLANS): Plan | null {
  return plans.find((plan) => plan.id === id) ?? null
}

/**
 * Whether a group can be on `plan`: it is in the catalog (not `null`, as {@link findPlan} gives
 * for an id the catalog lacks) and a group pays for it ({@link PlanSubject.Group}).
 */
export function isGroupPlan(plan: Plan | null): plan is Plan {
  return plan !== null && (plan.subject ?? PlanSubject.Group) === PlanSubject.Group
}

/** Whether a person can buy `plan` for their own account ({@link PlanSubject.User}). */
export function isUserPlan(plan: Plan | null): plan is Plan {
  return plan !== null && plan.subject === PlanSubject.User
}

/** The periods a plan is sold for: monthly always, yearly too when it has a yearly price. */
export function periodsOf(plan: Plan): BillingPeriod[] {
  return plan.yearlyAmount === null
    ? [BillingPeriod.Monthly]
    : [BillingPeriod.Monthly, BillingPeriod.Yearly]
}

/** What the plan costs for one period (per member for a per-member plan), or `null` when not sold. */
export function priceOf(plan: Plan, period: BillingPeriod, founding = false): number | null {
  const rate = (founding ? plan.founding : undefined) ?? plan
  return period === BillingPeriod.Monthly ? rate.amount : rate.yearlyAmount
}

/**
 * What paying yearly saves over twelve monthly payments, in the currency's smallest unit; `0` when
 * the plan has no yearly price or the yearly price saves nothing.
 */
export function yearlySavingOf(plan: Plan, founding = false): number {
  const rate = (founding ? plan.founding : undefined) ?? plan
  return rate.yearlyAmount === null ? 0 : Math.max(0, rate.amount * 12 - rate.yearlyAmount)
}

/** A missing or personal group plan falls back to Free. Only a personal plan can add to it. */
function allowancePlans(planId: string, plans: readonly Plan[], ownerPlanId?: string | null) {
  const group = findPlan(planId, plans)
  const owner = ownerPlanId == null ? null : findPlan(ownerPlanId, plans)
  return {
    group: isGroupPlan(group) ? group : plans[0],
    owner: isUserPlan(owner) ? owner : null,
  }
}

/**
 * Pass the owner's live personal plan to include features from either plan and the higher
 * cap for each count. With billing off nobody could pay to lift a cap, so all are lifted.
 */
export function entitlementsOf(
  planId: string,
  billingEnabled: boolean,
  plans: readonly Plan[] = PLANS,
  ownerPlanId?: string | null,
): Entitlements {
  if (!billingEnabled) return UNLIMITED
  const { group, owner } = allowancePlans(planId, plans, ownerPlanId)
  if (!owner) return group.entitlements

  const features = { ...group.entitlements.features }
  const limits = { ...group.entitlements.limits }
  for (const key of Object.keys(features) as FeatureKey[]) {
    features[key] ||= owner.entitlements.features[key]
  }
  for (const key of Object.keys(limits) as LimitKey[]) {
    const a = limits[key]
    const b = owner.entitlements.limits[key]
    limits[key] = a === null || b === null ? null : Math.max(a, b)
  }
  return { features, limits }
}

/**
 * Whether the free plan allows nothing: every cap is 0, except `maxMembers`, which lets the owner
 * alone in. Every limit key counts, a product's own ones (such as accounts) too. A product that is
 * paid from sign-up sets its free caps so, and its new owners are then sent to checkout (see
 * {@link needsFirstPlan}). `plans` is the catalog, {@link PLANS} unless a test passes its own.
 */
export function freePlanAllowsNothing(plans: readonly Plan[] = PLANS): boolean {
  const free = plans.find((plan) => plan.id === FREE_PLAN_ID)
  if (!free) return false
  return Object.entries(free.entitlements.limits).every(([key, cap]) =>
    key === "maxMembers" ? cap !== null && cap <= 1 : cap === 0
  )
}

/**
 * The caps an imported group's file must fit: the free plan's, which the new group starts on. When
 * that plan {@link freePlanAllowsNothing allows nothing}, no export could ever be imported, so the
 * rows are not capped: the group arrives as one that stopped paying, which keeps what it holds and
 * adds nothing. Uploaded files stay capped, as they cost storage. `plans` is the catalog,
 * {@link PLANS} unless a test passes its own.
 */
export function importLimitsOf(
  billingEnabled: boolean,
  plans: readonly Plan[] = PLANS,
): Entitlements["limits"] {
  const { limits } = entitlementsOf(FREE_PLAN_ID, billingEnabled, plans)
  if (!freePlanAllowsNothing(plans)) return limits
  const { maxAttachments, storageBytes } = limits
  return { ...UNLIMITED.limits, maxAttachments, storageBytes }
}

/** Take the higher of each file rule across both plans. With billing off Free's rules still hold. */
export function attachmentRulesOf(
  planId: string,
  billingEnabled: boolean,
  plans: readonly Plan[] = PLANS,
  ownerPlanId?: string | null,
): AttachmentRules {
  if (!billingEnabled) return plans[0].attachments
  const { group, owner } = allowancePlans(planId, plans, ownerPlanId)
  if (!owner) return group.attachments
  return {
    maxFileBytes: Math.max(group.attachments.maxFileBytes, owner.attachments.maxFileBytes),
    maxPerRecord: Math.max(group.attachments.maxPerRecord, owner.attachments.maxPerRecord),
  }
}

/**
 * The longest trial any plan in the catalog starts with, in days. `plans` is the catalog, {@link PLANS}
 * unless a test passes its own.
 */
export function longestTrialDays(plans: readonly Plan[] = PLANS): number {
  return Math.max(0, ...plans.map((plan) => plan.trialDays))
}
