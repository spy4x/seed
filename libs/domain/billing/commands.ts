import { type } from "arktype"
import { BillingPeriod } from "@spy4x/billing"
import type { Command, Query } from "@spy4x/platform/cqrs"
import type { Actor } from "@domain/identity"
import type { GroupRole } from "@domain/groups"
import type { GroupBilling, PersonTrial } from "./group-billing.ts"
import type { StoredPersonalSubscription } from "./personal.ts"
import type { GroupPurchase } from "./purchases.ts"
import type { StoredGift, StoredSubscription } from "./subscription.ts"
import type {
  RecordedWithdrawal,
  RecordWithdrawalInput,
  WithdrawalContractKind,
} from "./withdrawals.ts"

/**
 * Billing request schemas, CQRS commands and queries, and repository ports.
 *
 * @module
 */

// #region Request schemas
/**
 * `POST /api/groups/:groupId/billing/checkout`, from the Billing tab: the plan chosen, and how
 * often to bill it ({@link BillingPeriod}, monthly when left out).
 */
export const billingCheckoutRequestSchema = type({
  planId: "0 < string <= 64",
  "period?": type.enumerated(BillingPeriod.Monthly, BillingPeriod.Yearly),
  /** The screen showed the founding price: a checkout without a place is then refused. */
  "founding?": "boolean",
  "+": "reject",
})
export type BillingCheckoutRequest = typeof billingCheckoutRequestSchema.infer

/**
 * `POST /api/groups/:groupId/billing/purchase`: a product of the catalog bought once, and how many
 * units (one when left out).
 */
export const billingPurchaseRequestSchema = type({
  productId: "0 < string <= 64",
  "quantity?": "1 <= number.integer <= 100",
  "+": "reject",
})
// #endregion Request schemas

// #region Commands and queries
export interface BillingCheckoutPayload {
  actor: Actor
  groupId: string
  planId: string
  /** How often to bill the plan; the checkout refuses a period the plan is not sold for. */
  period: BillingPeriod
  /** The screen showed the founding price. */
  founding?: boolean
  idempotencyKey?: string
}

/** Where to send the person: the provider's hosted page. */
export interface BillingRedirect {
  url: string
}

export class BillingCheckoutCommand implements Command<BillingCheckoutPayload, BillingRedirect> {
  __resultType?: BillingRedirect
  constructor(public data: BillingCheckoutPayload) {}
}

export interface BillingPurchasePayload {
  actor: Actor
  groupId: string
  productId: string
  quantity: number
  idempotencyKey?: string
}

export class BillingPurchaseCommand implements Command<BillingPurchasePayload, BillingRedirect> {
  __resultType?: BillingRedirect
  constructor(public data: BillingPurchasePayload) {}
}

export interface BillingPortalPayload {
  actor: Actor
  groupId: string
  idempotencyKey?: string
}

export class BillingPortalCommand implements Command<BillingPortalPayload, BillingRedirect> {
  __resultType?: BillingRedirect
  constructor(public data: BillingPortalPayload) {}
}

export interface BillingGetPayload {
  actor: Actor
  groupId: string
}

export class BillingGetQuery implements Query<BillingGetPayload, { billing: GroupBilling }> {
  __resultType?: { billing: GroupBilling }
  constructor(public data: BillingGetPayload) {}
}

export interface BillingTrialPayload {
  actor: Actor
}

/** Whether the actor's trial is still to be used; see {@link PersonTrial}. */
export class BillingTrialQuery implements Query<BillingTrialPayload, { trial: PersonTrial }> {
  __resultType?: { trial: PersonTrial }
  constructor(public data: BillingTrialPayload) {}
}

export interface BillingWithdrawPayload {
  actor: Actor
  groupId: string
  contractKind: WithdrawalContractKind
  contractId: string
  buyerName: string
  buyerEmail: string
}

export class BillingWithdrawCommand
  implements Command<BillingWithdrawPayload, { withdrawal: RecordedWithdrawal }> {
  __resultType?: { withdrawal: RecordedWithdrawal }
  constructor(public data: BillingWithdrawPayload) {}
}
// #endregion Commands and queries

// #region Ports
/** What applying one webhook event did. */
export type BillingApplyOutcome =
  /** Stored, and the group's or person's subscription changed, or the purchase was recorded. */
  | "applied"
  /**
   * Applied, and it pays the founding rate with no place reserved: one was added, past the limit
   * if need be.
   */
  | "founding_unreserved"
  /** This event id was stored before, or its purchase was recorded before: nothing changed. */
  | "duplicate"
  /**
   * Stored, but the held subscription keeps its plan and status: the event is older than what is
   * held, or is about another subscription that does not pay or ends with its period. A late payment
   * is still noted.
   */
  | "stale"
  /**
   * A paying subscription that is not the held one was refused, and the worker cancels and refunds
   * it: a second one beside a paying one, or a checkout paid after its group was transferred.
   */
  | "canceling"
  /**
   * A paying subscription that is not the held one was refused, it renews, and nothing cancels it:
   * the operator has to look at it in the provider's dashboard.
   */
  | "refused"
  /**
   * A purchase of a plan the group already owned: recorded, grants nothing more, and someone has to
   * refund it in the provider's dashboard.
   */
  | "bought_twice"
  /** Stored, but it names no group or person of this app, or is about a payment. */
  | "ignored"
  /**
   * A trialing, active or past-due subscription on a price no plan maps to. Its status applies like
   * any other, but the subscription the group holds keeps its plan and any other one gets none, so
   * a group without a live subscription stores it on the free plan and a second checkout is
   * refused. The event id is not stored, so a resend applies once the operator adds the price; the
   * webhook logs it. A canceled, incomplete or paused event on such a price is `applied` instead
   * (`docs/billing.md`).
   */
  | "unknown_price"

/**
 * Where billing is kept. `applyEvent` stores the provider's event id and applies the event in one
 * transaction, so a second delivery of the same event changes nothing.
 */
export interface BillingRepository {
  get(groupId: string): Promise<StoredSubscription | null>
  /** The personal subscription of the group's current owner, whatever its status, or `null`. */
  ownerSubscriptionOf(groupId: string): Promise<StoredPersonalSubscription | null>
  /**
   * The actor's role in the group, read the way a group write reads it (`lockActorRole`): a removal
   * or a role change committed first is seen, and `null` answers a stranger or a deleted group.
   */
  lockedRoleOf(groupId: string, userId: number): Promise<GroupRole | null>
  /**
   * The provider customer of the group's current owner, or `null` before its first checkout and
   * after a transfer of ownership, until the new owner checks out with a customer of their own.
   */
  customerOf(groupId: string): Promise<string | null>
  /**
   * Whether the group's provider customer belongs to an owner who has since transferred the group.
   * Nobody can open its portal through the app, and the new owner checks out with a new customer.
   */
  handedOver(groupId: string): Promise<boolean>
  /** The group's members, the owner included: the count `maxMembers` caps and seats bill. */
  membersOf(groupId: string): Promise<number>
  /**
   * Gives the person's one trial to the group, in one conditional write: `true` when the trial is
   * unused or already went to this group, `false` when another group has it or the group is a new
   * one made with the trial group's id after that group was purged. Two checkouts of two groups at
   * once never both get it.
   */
  claimTrial(userId: number, groupId: string): Promise<boolean>
  /**
   * The person's used trial, or `null` while it is unused. `groupId` and `groupName` name the
   * group that got it while that group exists (deleted but restorable included), and are `null`
   * once it was purged, also when a new group took its id: {@link claimTrial} refuses that one.
   * `groupName` is also `null` for a person who is no longer a member of the group.
   */
  trialOf(userId: number): Promise<{ groupId: string | null; groupName: string | null } | null>
  /**
   * The group's gift that is not ended (`ended_at` unset), or `null`. One past its end date is
   * returned too; {@link giftIsActive} decides whether it still gives its plan.
   */
  giftOf(groupId: string): Promise<StoredGift | null>
  /**
   * The ids of the products the group bought and was not refunded in full, each once: what
   * {@link ownedPlanId} reads.
   */
  purchasedProductsOf(groupId: string): Promise<string[]>
  /** The group's stable referral code, created on first use. */
  referralCodeOf(groupId: string): Promise<string>
  /** The group's newest `PURCHASE_LIST_LIMIT` purchases, the last recorded first. */
  purchasesOf(groupId: string): Promise<GroupPurchase[]>
  /** Earliest positive payment time for the group's subscription, falling back to `active_since`. */
  subscriptionPaidAtOf(groupId: string): Promise<Date | null>
  /** Recorded 14-day contract withdrawals submitted by `userId` for the group, newest first. */
  withdrawalsOf(groupId: string, userId: number): Promise<RecordedWithdrawal[]>
  /** Contract identifiers already withdrawn for the group, without buyer details. */
  withdrawnContractsOf(
    groupId: string,
  ): Promise<Pick<RecordedWithdrawal, "contractKind" | "contractId">[]>
  /**
   * Records a withdrawal and queues its receipt email and operator alert in one transaction.
   * Returns `null` when another user already withdrew the same contract.
   */
  recordWithdrawal(input: RecordWithdrawalInput): Promise<RecordedWithdrawal | null>
}

/** The actor's role in a group, or `null` when they are not an active member of an active group. */
export interface GroupRoleLookup {
  roleOf(groupId: string, userId: number): Promise<GroupRole | null>
}
// #endregion Ports
