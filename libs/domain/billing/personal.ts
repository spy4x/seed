import type { BillingPeriod } from "@spy4x/billing"
import type { Command } from "@spy4x/platform/cqrs"
import type { Actor } from "@domain/identity"
import type { BillingRedirect } from "./commands.ts"
import type { StoredSubscription } from "./subscription.ts"

/**
 * A plan a person pays for themselves (`PlanSubject.User`): its commands, its repository port and
 * the checkout reference that names the person.
 *
 * @module
 */

/** The largest `users.id` the database's `INT4` holds. */
export const MAX_USER_ID = 2_147_483_647

/**
 * The checkout's `reference` for a person, which the provider sends back on every event of the
 * subscription. A group's starts with its UUID (`groupReference`), so the two never read as each
 * other.
 */
export function personalReference(userId: number): string {
  return `user:${userId}`
}

/** The person a {@link personalReference} names, or `null` for anything else. */
export function personalReferenceUserId(reference: string | null): number | null {
  const digits = reference?.match(/^user:([1-9]\d{0,9})$/)?.[1]
  const userId = Number(digits ?? NaN)
  return userId <= MAX_USER_ID ? userId : null
}

export interface PersonalBillingCheckoutPayload {
  /** The person who pays, and the only one the plan can go to. */
  actor: Actor
  planId: string
  /** How often to bill the plan; the checkout refuses a period the plan is not sold for. */
  period: BillingPeriod
  idempotencyKey?: string
}

export class PersonalBillingCheckoutCommand
  implements Command<PersonalBillingCheckoutPayload, BillingRedirect> {
  __resultType?: BillingRedirect
  constructor(public data: PersonalBillingCheckoutPayload) {}
}

export interface PersonalBillingPortalPayload {
  /** The person whose own subscription the portal opens. */
  actor: Actor
  idempotencyKey?: string
}

export class PersonalBillingPortalCommand
  implements Command<PersonalBillingPortalPayload, BillingRedirect> {
  __resultType?: BillingRedirect
  constructor(public data: PersonalBillingPortalPayload) {}
}

/** A person's own subscription as this app stores it. */
export type StoredPersonalSubscription = Omit<StoredSubscription, "groupId">

/** Where a person's own subscription is read. The webhook writes it (`BillingRepository`). */
export interface PersonalBillingRepository {
  get(userId: number): Promise<StoredPersonalSubscription | null>
  /** The person's own provider customer, or `null` before their first personal subscription. */
  customerOf(userId: number): Promise<string | null>
  /**
   * Uses the person's one trial for their own plan, in one conditional write: `true` when the trial
   * is unused, or already went to a personal checkout; `false` when a group has it. A checkout of a
   * group and a personal one at once never both get it.
   */
  claimTrial(userId: number): Promise<boolean>
}
