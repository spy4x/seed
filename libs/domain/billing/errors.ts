import { canManageBilling, canRead, type GroupRole } from "@domain/groups"
import { type Entitlements, type FeatureKey, type LimitKey, UNLIMITED } from "./plans.ts"

/**
 * Billing and plan errors, entitlement assertions and billing role checks.
 *
 * @module
 */

export type BillingErrorCode =
  | "ALREADY_SUBSCRIBED"
  | "BILLING_DISABLED"
  | "GIFTED_PLAN"
  | "GROUP_NOT_FOUND"
  | "INVALID_REQUEST"
  | "NO_SUBSCRIPTION"
  | "PERIOD_NOT_OFFERED"
  | "PERSONAL_PLAN_EXISTS"
  | "PERSONAL_PLAN_MISSING"
  | "PLAN_OWNED"
  | "FOUNDING_SOLD_OUT"
  | "PRODUCT_NOT_ON_SALE"
  | "PROVIDER_ERROR"
  | "ROLE_INSUFFICIENT"
  | "SINGLE_PURCHASE"
  | "UNKNOWN_PLAN"
  | "UNKNOWN_PRODUCT"
  | "WITHDRAWAL_NOT_ELIGIBLE"

export class BillingError extends Error {
  constructor(
    public readonly code: BillingErrorCode,
    message: string,
  ) {
    super(message)
    this.name = "BillingError"
  }
}

export type PlanErrorCode = "PLAN_FEATURE_MISSING" | "PLAN_LIMIT_REACHED"

/**
 * A command the group's plan does not allow: a feature it lacks, or a cap it has reached. The API
 * answers it with 402 Payment Required, so a client tells it apart from a role refusal (403).
 */
export class PlanError extends Error {
  constructor(
    public readonly code: PlanErrorCode,
    /** The feature or the cap that refused it. */
    public readonly entitlement: FeatureKey | LimitKey,
    /** The cap that was reached, or `null` for a missing feature. */
    public readonly limit: number | null,
    /** The person asking may change the plan (the owner); anyone else is told to ask the owner. */
    public readonly canUpgrade: boolean,
    message: string,
  ) {
    super(message)
    this.name = "PlanError"
  }
}

/** What the API and the socket send with a {@link PlanError}, beside its code. */
export interface PlanRefusal {
  code: PlanErrorCode
  entitlement: FeatureKey | LimitKey
  limit: number | null
  canUpgrade: boolean
}

/** The fields of a {@link PlanError} a client needs to draw the upgrade prompt. */
export function toPlanRefusal(error: PlanError): PlanRefusal {
  return {
    code: error.code,
    entitlement: error.entitlement,
    limit: error.limit,
    canUpgrade: error.canUpgrade,
  }
}

/** Reads a {@link PlanRefusal} back from an error body or socket details; `null` for anything else. */
export function readPlanRefusal(value: unknown): PlanRefusal | null {
  if (typeof value !== "object" || value === null) return null
  const { code, entitlement, limit, canUpgrade } = value as Record<string, unknown>
  if (code !== "PLAN_FEATURE_MISSING" && code !== "PLAN_LIMIT_REACHED") return null
  if (typeof entitlement !== "string" || typeof canUpgrade !== "boolean") return null
  // A key this build does not know has no wording to show, so it is no refusal it can draw.
  const known = [...Object.keys(UNLIMITED.features), ...Object.keys(UNLIMITED.limits)]
  if (!known.includes(entitlement)) return null
  if (limit !== null && typeof limit !== "number") return null
  return { code, entitlement: entitlement as FeatureKey | LimitKey, limit, canUpgrade }
}

/** Throws {@link PlanError} unless `entitlements` include `feature`. */
export function assertFeature(
  entitlements: Entitlements,
  feature: FeatureKey,
  role: GroupRole,
): void {
  if (entitlements.features[feature]) return
  throw new PlanError(
    "PLAN_FEATURE_MISSING",
    feature,
    null,
    canManageBilling(role),
    "The group's plan does not include this",
  )
}

/**
 * Throws {@link PlanError} unless one more fits under the cap: `used` is the count before the write,
 * and `max` is the plan's cap (`null` for none). A group already over its cap, after a downgrade,
 * keeps what it has and is refused anything more.
 */
export function assertRoomFor(
  limit: LimitKey,
  max: number | null,
  used: number,
  role: GroupRole,
): void {
  if (max === null || used < max) return
  throw new PlanError(
    "PLAN_LIMIT_REACHED",
    limit,
    max,
    canManageBilling(role),
    "The group has reached its plan's limit",
  )
}

// #region Authorization
/** Throws unless `role` is a member's; a stranger is told the group does not exist. */
export function assertCanReadBilling(role: GroupRole | null): asserts role is GroupRole {
  if (role === null || !canRead(role)) throw new BillingError("GROUP_NOT_FOUND", "Group not found")
}

/** Throws unless `role` is the owner's. See {@link assertCanReadBilling}. */
export function assertCanManageBilling(role: GroupRole | null): void {
  assertCanReadBilling(role)
  if (!canManageBilling(role)) {
    throw new BillingError("ROLE_INSUFFICIENT", "Only the owner can manage the group's billing")
  }
}
// #endregion Authorization
