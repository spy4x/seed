import type { CommandHandler } from "@spy4x/platform/cqrs"
import {
  BillingError,
  BillingPeriod,
  findPlan,
  hasLiveSubscription,
  isUserPlan,
  type PersonalBillingCheckoutCommand,
  type PersonalBillingPortalCommand,
  type PersonalBillingRepository,
  personalReference,
  priceOf,
} from "@domain/billing"
import { appUrl, type BillingHandlerDependencies, trialOf } from "./handlers.ts"

/** What the handlers of a person's own plan need: the groups' provider and settings. */
export interface PersonalBillingHandlerDependencies extends
  Pick<
    BillingHandlerDependencies,
    "provider" | "webAppUrl" | "log" | "trialRequiresCard" | "promotionCodes" | "tax" | "plans"
  > {
  billing: PersonalBillingRepository
}

/** The profile's section about the person's own plan, where the provider sends them back. */
const PROFILE_BILLING = "/profile/billing"

/**
 * Opens the provider's checkout for a plan a person pays for themselves. The plan can only go to
 * the actor: their id is the checkout's reference, and nothing in the command names anyone else.
 */
export function createPersonalBillingCheckoutHandler(
  dependencies: PersonalBillingHandlerDependencies,
): CommandHandler<PersonalBillingCheckoutCommand> {
  return async ({ data }) => {
    const { billing, provider } = dependencies
    const { userId } = data.actor
    if (!provider) throw new BillingError("BILLING_DISABLED", "Billing is off")
    const plan = findPlan(data.planId, dependencies.plans)
    if (!isUserPlan(plan)) throw new BillingError("UNKNOWN_PLAN", "No such plan")
    if (priceOf(plan, data.period) === null) {
      throw new BillingError("PERIOD_NOT_OFFERED", "The plan is not sold for that billing period")
    }
    const [current, customerId] = await Promise.all([
      billing.get(userId),
      billing.customerOf(userId),
    ])
    // A second checkout would charge twice; the portal changes the plan of the one they have.
    if (hasLiveSubscription(current)) {
      throw new BillingError("PERSONAL_PLAN_EXISTS", "The person already has a personal plan")
    }
    const result = await provider.createCheckout({
      planId: plan.id,
      period: data.period,
      successUrl: appUrl(dependencies, `${PROFILE_BILLING}?checkout=done`),
      // Coming back without paying names the period the person chose, for the profile's section to
      // keep selected.
      cancelUrl: appUrl(
        dependencies,
        `${PROFILE_BILLING}${data.period === BillingPeriod.Yearly ? "?period=year" : ""}`,
      ),
      reference: personalReference(userId),
      // Someone who ever paid or tried has a customer, and gets no trial. Claimed last, so a
      // refused checkout never uses the trial up.
      ...(customerId
        ? { customerId }
        : plan.trialDays > 0 && await billing.claimTrial(userId)
        ? trialOf(plan.trialDays, dependencies.trialRequiresCard)
        : {}),
      ...(dependencies.promotionCodes ? { allowPromotionCodes: true } : {}),
      ...(dependencies.tax ? { automaticTax: true } : {}),
      // Scoped to the person, so one person's key never replays another's checkout.
      ...(data.idempotencyKey
        ? { idempotencyKey: `personal:${userId}:${data.idempotencyKey}` }
        : {}),
    })
    if (!result.ok) {
      dependencies.log("error: personal billing checkout failed", result.error)
      throw new BillingError("PROVIDER_ERROR", "The payment provider did not answer")
    }
    return { url: result.value.url }
  }
}

/** Opens the provider's portal for the actor's own subscription, and never for anyone else's. */
export function createPersonalBillingPortalHandler(
  dependencies: PersonalBillingHandlerDependencies,
): CommandHandler<PersonalBillingPortalCommand> {
  return async ({ data }) => {
    if (!dependencies.provider) throw new BillingError("BILLING_DISABLED", "Billing is off")
    const customerId = await dependencies.billing.customerOf(data.actor.userId)
    if (!customerId) {
      throw new BillingError("PERSONAL_PLAN_MISSING", "The person has never paid for a plan")
    }
    const result = await dependencies.provider.createPortalSession({
      customerId,
      returnUrl: appUrl(dependencies, PROFILE_BILLING),
    })
    if (!result.ok) {
      dependencies.log("error: personal billing portal failed", result.error)
      throw new BillingError("PROVIDER_ERROR", "The payment provider did not answer")
    }
    return { url: result.value.url }
  }
}
