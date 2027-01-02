import type { CommandHandler, QueryHandler } from "@spy4x/platform/cqrs"
import type { BillingProvider } from "@spy4x/billing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import {
  assertCanManageBilling,
  assertCanReadBilling,
  BillingCheckoutCommand,
  BillingError,
  BillingGetQuery,
  BillingPeriod,
  BillingPortalCommand,
  BillingPurchaseCommand,
  type BillingRepository,
  BillingTrialQuery,
  BillingWithdrawCommand,
  endsWithinPeriod,
  entitlementsOf,
  findPlan,
  FOUNDING_OFFER,
  type FoundingPlaces,
  FREE_PLAN_ID,
  giftIsActive,
  groupReference,
  type GroupRoleLookup,
  handoverTrialDays,
  hasLiveSubscription,
  isGroupPlan,
  isOnSale,
  longestTrialDays,
  ownedCovers,
  ownedPlanId,
  type Plan,
  planRank,
  PLANS,
  priceOf,
  type Product,
  productOffers,
  PRODUCTS,
  type StoredGift,
  type StoredSubscription,
  toGroupBilling,
  unknownProductIds,
  withdrawableContractsOf,
} from "@domain/billing"
import { canManageBilling } from "@domain/groups"

/** What every billing handler needs. */
export interface BillingHandlerDependencies {
  billing: BillingRepository
  /** The founding rate's places; needed once a plan has `founding`. */
  founding?: FoundingPlaces
  groups: GroupRoleLookup
  /** `null` when this deployment takes no payments. */
  provider: BillingProvider | null
  /** The web app's own URL, such as `https://app.example.com`: where the provider sends people back. */
  webAppUrl: string
  /** Where a provider failure is written; the person sees only `PROVIDER_ERROR`. */
  log: (message: string, detail?: unknown) => void
  /** Days a past-due group keeps its plan (`BILLING_GRACE_DAYS`). */
  graceDays: number
  /** Whether a trial's checkout asks for a card (`BILLING_TRIAL_REQUIRES_CARD`). */
  trialRequiresCard: boolean
  /** Whether checkout takes a promotion code (`BILLING_PROMOTION_CODES`). */
  promotionCodes: boolean
  /** Whether checkout collects tax with Stripe Tax (`BILLING_TAX`). */
  tax: boolean
  /** Whether groups get referral links (`BILLING_REFERRALS`). */
  referrals: boolean
  /** How many live notes the group holds, the count its plan's note cap is checked against. */
  countNotes: (groupId: string) => Promise<number>
  /** The current time; tests pass a fixed one. */
  now: () => Date
  /**
   * The plan catalog, free plan first: {@link PLANS} unless a test passes its own. A checkout may
   * name any group plan of it but the free one.
   */
  plans?: readonly Plan[]
  /** The products with a provider price (`BillingSetup.products`); a window may close one. */
  products?: readonly Product[]
  /**
   * Every product, on sale or not, which decides what a purchase granted: {@link PRODUCTS} unless a
   * test passes its own.
   */
  catalog?: readonly Product[]
}

/**
 * The billing handlers. Any member reads the group's plan; only the owner opens checkout or the
 * portal, and a stranger is told the group does not exist. The role is read from Postgres on every
 * call, never from a cache.
 */
export function createBillingGetHandler(
  {
    billing,
    founding,
    groups,
    provider,
    graceDays,
    referrals,
    countNotes,
    now,
    log,
    plans,
    products = PRODUCTS,
    catalog = PRODUCTS,
  }: BillingHandlerDependencies,
): QueryHandler<BillingGetQuery> {
  const grants = new Map(catalog.map(({ id, grantsPlan }) => [id, grantsPlan]))
  return async ({ data }) => {
    const role = await groups.roleOf(data.groupId, data.actor.userId)
    assertCanReadBilling(role)
    const [
      subscription,
      customerId,
      members,
      handedOver,
      gift,
      purchases,
      bought,
      ownerSubscription,
    ] = provider
      ? await Promise.all([
        billing.get(data.groupId),
        billing.customerOf(data.groupId),
        billing.membersOf(data.groupId),
        billing.handedOver(data.groupId),
        billing.giftOf(data.groupId),
        billing.purchasesOf(data.groupId),
        billing.purchasedProductsOf(data.groupId),
        billing.ownerSubscriptionOf(data.groupId),
      ])
      : [null, null, 0, false, null, [], [], null]
    const unknown = unknownProductIds(bought, catalog)
    if (unknown.length > 0) {
      log(`error: a group bought a product the catalog no longer names, so it grants nothing`, {
        groupId: data.groupId,
        productIds: unknown,
      })
    }
    // Only someone who manages the billing gets the link, and only when a referral can pay off.
    const owner = provider !== null && canManageBilling(role)
    const referralCode = owner && referrals ? await billing.referralCodeOf(data.groupId) : null
    const [paidAt, withdrawals, withdrawnContracts] = owner
      ? await Promise.all([
        billing.subscriptionPaidAtOf(data.groupId),
        billing.withdrawalsOf(data.groupId, data.actor.userId),
        billing.withdrawnContractsOf(data.groupId),
      ])
      : [null, [], []]
    const owned = ownedPlanId(bought, plans, catalog)
    const at = now()
    const view = toGroupBilling(
      subscription,
      role,
      provider !== null,
      customerId !== null,
      at,
      graceDays,
      members,
      handedOver,
      plans,
      gift,
      owned,
      ownerSubscription,
    )
    // A group with no note cap may hold any number of notes, so they are not counted.
    const capped = entitlementsOf(view.planId, view.enabled, plans, view.ownerPlanId).limits
      .maxNotes !== null
    const notesUsed = capped ? await countNotes(data.groupId) : null
    // Only a group that could check out now has an offer to take.
    const sold = (plans ?? PLANS).find((plan) => plan.founding)
    const foundingOffer = view.canManage && sold &&
        !checkoutBlock(sold.id, owned, gift, subscription, handedOver, at, plans)
      ? await founding!.offerFor(sold.id, sold.founding!.places, data.groupId)
      : null
    return {
      billing: {
        ...view,
        foundingOffer,
        referralCode,
        notesUsed,
        products: provider && canManageBilling(role)
          ? productOffers(products, at, {
            ownedPlan: owned,
            giftPlan: view.gift?.planId ?? null,
            subscribedPlan: view.subscribed ? subscription!.planId : null,
            plans,
          })
          : [],
        purchases: purchases.map((purchase) => {
          const grantsPlan = grants.get(purchase.productId)
          return grantsPlan === undefined ? purchase : { ...purchase, grantsPlan }
        }),
        withdrawableContracts: owner
          ? withdrawableContractsOf({
            subscription: subscription
              ? {
                providerSubscriptionId: subscription.providerSubscriptionId,
                planId: subscription.planId,
                paidAt,
                handedOver,
              }
              : null,
            purchases,
            withdrawals: withdrawnContracts,
            now: at,
            plans,
            products: catalog,
          })
          : [],
        withdrawals,
      },
    }
  }
}

/** The same plan restrictions apply when showing an offer and when opening checkout. */
function checkoutBlock(
  planId: string,
  owned: string | null,
  gift: StoredGift | null,
  current: StoredSubscription | null,
  handedOver: boolean,
  now: Date,
  plans: readonly Plan[] = PLANS,
): BillingError | null {
  // A plan above the bought one is still for sale by subscription.
  if (ownedCovers(owned, planId, plans)) {
    return new BillingError("PLAN_OWNED", "The group owns its plan")
  }
  if (giftIsActive(gift, now) && isGroupPlan(findPlan(gift.planId, plans))) {
    return new BillingError("GIFTED_PLAN", "The group has its plan as a gift")
  }
  if (hasLiveSubscription(current) && !(handedOver && endsWithinPeriod(current!))) {
    return new BillingError("ALREADY_SUBSCRIBED", "The group already has a subscription")
  }
  return null
}

export function createBillingCheckoutHandler(
  dependencies: BillingHandlerDependencies,
): CommandHandler<BillingCheckoutCommand> {
  return async ({ data }) => {
    const provider = await authorize(dependencies, data.groupId, data.actor.userId)
    const plan = (dependencies.plans ?? PLANS).find((candidate) =>
      candidate.id === data.planId && candidate.id !== FREE_PLAN_ID && isGroupPlan(candidate)
    )
    if (!plan) throw new BillingError("UNKNOWN_PLAN", "No such plan")
    // The catalog decides which periods a plan is sold for. What the subscription then bills is
    // read from the price the provider reports in its webhook, never from this request.
    if (priceOf(plan, data.period) === null) {
      throw new BillingError("PERIOD_NOT_OFFERED", "The plan is not sold for that billing period")
    }
    // A second checkout would start a second subscription and charge twice; the portal changes the
    // plan of the one the group has. Any stored subscription that is not cancelled counts, even a
    // paused or incomplete one that shows as the free plan. The one exception is a
    // subscription the previous owner pays after a transfer that ends by its period's end: the new
    // owner checks out with a customer of their own, first charged when it ends.
    const [current, customerId, handedOver, gift, owned] = await Promise.all([
      dependencies.billing.get(data.groupId),
      dependencies.billing.customerOf(data.groupId),
      dependencies.billing.handedOver(data.groupId),
      dependencies.billing.giftOf(data.groupId),
      ownedBy(dependencies, data.groupId),
    ])
    const blocked = checkoutBlock(
      data.planId,
      owned,
      gift,
      current,
      handedOver,
      dependencies.now(),
      dependencies.plans,
    )
    if (blocked) throw blocked
    // The client's key is scoped to the group and the person, so one person's key can never
    // replay a checkout the provider made for another group or person.
    const key = data.idempotencyKey
      ? `${data.groupId}:${data.actor.userId}:${data.idempotencyKey}`
      : null
    // The founding rate is only ever cheaper, so it is given without being asked for.
    const reservation = plan.founding
      ? await dependencies.founding!.reserve({
        planId: plan.id,
        places: plan.founding.places,
        groupId: data.groupId,
        checkoutKey: key,
      })
      : null
    if (!reservation && data.founding) {
      throw new BillingError("FOUNDING_SOLD_OUT", "No founding places are left")
    }
    const result = await provider.createCheckout({
      planId: data.planId,
      period: data.period,
      successUrl: appUrl(dependencies, `/groups/${data.groupId}/billing?checkout=done`),
      // Coming back without paying keeps the period the owner chose selected.
      cancelUrl: appUrl(
        dependencies,
        `/groups/${data.groupId}/billing${
          data.period === BillingPeriod.Yearly ? "?period=year" : ""
        }`,
      ),
      reference: groupReference(data.groupId, data.actor.userId),
      // A per-member plan starts with a seat for every member; the worker keeps it in step after.
      ...(plan.perSeat ? { quantity: await dependencies.billing.membersOf(data.groupId) } : {}),
      // Only a group's first checkout starts with a trial: a group that ever paid, or tried, has a
      // customer already. After a transfer the new owner gets no customer of the old owner's, and
      // a trial only for the plan time the old owner already paid for, with a card always asked.
      // Otherwise the trial is the owner's one trial, which goes to the first group they check out,
      // unless a plan of their own had it (`personal-handlers.ts`).
      ...(customerId
        ? { customerId }
        : handedOver
        ? handoverTrial(current, dependencies)
        : plan.trialDays > 0 &&
            await dependencies.billing.claimTrial(data.actor.userId, data.groupId)
        ? trialOf(plan.trialDays, dependencies.trialRequiresCard)
        : {}),
      // Any checkout may take a code, the trial's included: Stripe applies it to the first charge.
      ...(dependencies.promotionCodes ? { allowPromotionCodes: true } : {}),
      ...(dependencies.tax ? { automaticTax: true } : {}),
      ...(reservation
        ? {
          offer: FOUNDING_OFFER,
          expiresAt: reservation.deadline,
          // A new deadline is a new request: the provider refuses a key with changed parameters.
          ...(key
            ? {
              idempotencyKey: `${key}:founding:${
                Math.floor(reservation.deadline.getTime() / 1000)
              }`,
            }
            : {}),
        }
        : key
        ? { idempotencyKey: key }
        : {}),
    })
    if (!result.ok) {
      dependencies.log("error: billing checkout failed", result.error)
      // No URL was handed out, so nobody can pay it.
      if (reservation) await dependencies.founding!.release(reservation)
      throw new BillingError("PROVIDER_ERROR", "The payment provider did not answer")
    }
    if (
      reservation &&
      !await dependencies.founding!.recordCheckout(reservation.id, result.value.id)
    ) {
      dependencies.log("error: billing founding place was lost before checkout", result.value.id)
      throw new BillingError("PROVIDER_ERROR", "The payment provider did not answer")
    }
    return { url: result.value.url }
  }
}

/** The plan the group owns, or `null`. */
async function ownedBy(
  { billing, plans, catalog }: BillingHandlerDependencies,
  groupId: string,
): Promise<string | null> {
  return ownedPlanId(await billing.purchasedProductsOf(groupId), plans, catalog)
}

/**
 * Refuses a purchase of a plan that must not be charged for: more than one unit, a price whose
 * window the server's clock is outside, a plan the group owns or is given, or one below the plan it
 * subscribes to.
 */
async function assertPlanForSale(
  dependencies: BillingHandlerDependencies,
  product: Product,
  quantity: number,
  groupId: string,
): Promise<void> {
  const { billing, plans, now } = dependencies
  const rank = planRank(product.grantsPlan!, plans)
  if (rank < 0) throw new BillingError("UNKNOWN_PRODUCT", "No such product")
  if (quantity !== 1) throw new BillingError("SINGLE_PURCHASE", "A plan is bought once")
  if (!isOnSale(product, now())) {
    throw new BillingError("PRODUCT_NOT_ON_SALE", "The product is not on sale now")
  }
  const [owned, gift, subscription, handedOver] = await Promise.all([
    ownedBy(dependencies, groupId),
    billing.giftOf(groupId),
    billing.get(groupId),
    billing.handedOver(groupId),
  ])
  if (planRank(owned, plans) >= rank) {
    throw new BillingError("PLAN_OWNED", "The group owns its plan")
  }
  if (giftIsActive(gift, now()) && planRank(gift.planId, plans) >= rank) {
    throw new BillingError("GIFTED_PLAN", "The group has its plan as a gift")
  }
  if (
    !handedOver && hasLiveSubscription(subscription) &&
    planRank(subscription!.planId, plans) > rank
  ) {
    throw new BillingError("ALREADY_SUBSCRIBED", "The group already has a subscription")
  }
}

/**
 * Opens the provider's checkout for one product of the catalog, bought once. A product that grants a
 * plan is refused when the group must not pay for it ({@link assertPlanForSale}); any other is
 * independent of the plan. The paid purchase arrives by webhook and is recorded for the group the
 * checkout names. A checkout page opened while a price was on sale may be paid after it: that
 * purchase counts.
 */
export function createBillingPurchaseHandler(
  dependencies: BillingHandlerDependencies,
): CommandHandler<BillingPurchaseCommand> {
  return async ({ data }) => {
    const provider = await authorize(dependencies, data.groupId, data.actor.userId)
    const product = (dependencies.products ?? PRODUCTS).find(({ id }) => id === data.productId)
    if (!product) throw new BillingError("UNKNOWN_PRODUCT", "No such product")
    if (product.grantsPlan !== undefined) {
      await assertPlanForSale(dependencies, product, data.quantity, data.groupId)
    }
    if (!provider.createPurchaseCheckout) {
      dependencies.log("error: billing provider sells no one-time purchase")
      throw new BillingError("PROVIDER_ERROR", "The payment provider did not answer")
    }
    const [customerId, [newest]] = await Promise.all([
      dependencies.billing.customerOf(data.groupId),
      dependencies.billing.purchasesOf(data.groupId),
    ])
    const result = await provider.createPurchaseCheckout({
      productId: data.productId,
      quantity: data.quantity,
      // The app waits for a purchase newer than `after`, so one that lands first is recognised too,
      // and a plan checkout waits for a receipt granting that plan.
      successUrl: appUrl(
        dependencies,
        `/groups/${data.groupId}/billing?purchase=done` +
          (product.grantsPlan === undefined
            ? ``
            : `&for=plan&plan=${encodeURIComponent(product.grantsPlan)}`) +
          (newest ? `&after=${newest.id}` : ``),
      ),
      cancelUrl: appUrl(dependencies, `/groups/${data.groupId}/billing`),
      reference: data.groupId,
      ...(customerId ? { customerId } : {}),
      // A code for the whole price would give a plan away for good, with no payment to refund.
      ...(dependencies.promotionCodes && product.grantsPlan === undefined
        ? { allowPromotionCodes: true }
        : {}),
      ...(dependencies.tax ? { automaticTax: true } : {}),
      // Scoped as checkout's is: one person's key never replays another group's or person's.
      ...(data.idempotencyKey
        ? { idempotencyKey: `${data.groupId}:${data.actor.userId}:${data.idempotencyKey}` }
        : {}),
    })
    if (!result.ok) {
      // The catalog lists the product, but the provider has no price for it: its setting is unset.
      if (result.error.code === "unknown_plan") {
        throw new BillingError("UNKNOWN_PRODUCT", "No such product")
      }
      dependencies.log("error: billing purchase failed", result.error)
      throw new BillingError("PROVIDER_ERROR", "The payment provider did not answer")
    }
    return { url: result.value.url }
  }
}

/**
 * The actor's own trial: whether it went to a group already, and how long it lasts. Any signed-in
 * person may ask about their own; nobody can ask about anyone else's.
 */
export function createBillingTrialHandler(
  { billing, provider, plans }: BillingHandlerDependencies,
): QueryHandler<BillingTrialQuery> {
  return async ({ data }) => {
    const used = provider === null ? null : await billing.trialOf(data.actor.userId)
    return {
      trial: {
        enabled: provider !== null,
        used: used !== null,
        groupId: used?.groupId ?? null,
        groupName: used?.groupName ?? null,
        days: provider === null ? 0 : longestTrialDays(plans),
      },
    }
  }
}

/** The new owner's trial after a transfer: the old owner's remaining plan time, or none. */
function handoverTrial(
  current: StoredSubscription | null,
  { now, graceDays, plans }: BillingHandlerDependencies,
): { trialDays?: number } {
  const days = handoverTrialDays(current, now(), graceDays, plans)
  return days === null ? {} : { trialDays: days }
}

/** The checkout's trial fields: none for a plan without trial days. */
export function trialOf(
  trialDays: number,
  requiresCard: boolean,
): { trialDays?: number; trialWithoutPaymentMethod?: boolean } {
  if (trialDays <= 0) return {}
  return requiresCard ? { trialDays } : { trialDays, trialWithoutPaymentMethod: true }
}

export function createBillingPortalHandler(
  dependencies: BillingHandlerDependencies,
): CommandHandler<BillingPortalCommand> {
  return async ({ data }) => {
    const provider = await authorize(dependencies, data.groupId, data.actor.userId)
    const customerId = await dependencies.billing.customerOf(data.groupId)
    if (!customerId) throw new BillingError("NO_SUBSCRIPTION", "The group has never paid")
    const result = await provider.createPortalSession({
      customerId,
      returnUrl: appUrl(dependencies, `/groups/${data.groupId}/billing`),
    })
    if (!result.ok) {
      dependencies.log("error: billing portal failed", result.error)
      throw new BillingError("PROVIDER_ERROR", "The payment provider did not answer")
    }
    return { url: result.value.url }
  }
}

/**
 * Records a statutory 14-day contract withdrawal for the group owner. Already-recorded
 * withdrawals return the original receipt idempotently even after the 14-day window closes.
 */
export function createBillingWithdrawHandler(
  dependencies: BillingHandlerDependencies,
): CommandHandler<BillingWithdrawCommand> {
  return async ({ data }) => {
    await authorize(dependencies, data.groupId, data.actor.userId)
    const ownWithdrawals = await dependencies.billing.withdrawalsOf(
      data.groupId,
      data.actor.userId,
    )
    const existing = ownWithdrawals.find(
      (item) => item.contractKind === data.contractKind && item.contractId === data.contractId,
    )
    if (existing) return { withdrawal: existing }
    const [subscription, paidAt, handedOver, purchases, withdrawnContracts] = await Promise.all([
      dependencies.billing.get(data.groupId),
      dependencies.billing.subscriptionPaidAtOf(data.groupId),
      dependencies.billing.handedOver(data.groupId),
      dependencies.billing.purchasesOf(data.groupId),
      dependencies.billing.withdrawnContractsOf(data.groupId),
    ])
    const match = withdrawableContractsOf({
      subscription: subscription
        ? {
          providerSubscriptionId: subscription.providerSubscriptionId,
          planId: subscription.planId,
          paidAt,
          handedOver,
        }
        : null,
      purchases,
      withdrawals: withdrawnContracts,
      now: dependencies.now(),
      plans: dependencies.plans,
      products: dependencies.catalog,
    }).find((item) => item.kind === data.contractKind && item.contractId === data.contractId)
    if (!match) {
      throw new BillingError(
        "WITHDRAWAL_NOT_ELIGIBLE",
        "This contract is not eligible for withdrawal",
      )
    }
    const withdrawal = await dependencies.billing.recordWithdrawal({
      id: uuidV7(),
      groupId: data.groupId,
      userId: data.actor.userId,
      contractKind: data.contractKind,
      contractId: data.contractId,
      contractLabel: match.label,
      buyerName: data.buyerName,
      buyerEmail: data.buyerEmail,
      submittedAt: dependencies.now(),
    })
    if (!withdrawal) {
      throw new BillingError(
        "WITHDRAWAL_NOT_ELIGIBLE",
        "This contract is not eligible for withdrawal",
      )
    }
    return { withdrawal }
  }
}

/**
 * Only the owner of an active group passes, and only while billing is on. Returns the provider. The
 * role is read the way group writes read it, so an ownership change committed first is seen.
 */
async function authorize(
  { billing, provider }: BillingHandlerDependencies,
  groupId: string,
  userId: number,
): Promise<BillingProvider> {
  assertCanManageBilling(await billing.lockedRoleOf(groupId, userId))
  if (!provider) throw new BillingError("BILLING_DISABLED", "Billing is off")
  return provider
}

/** The absolute URL of the web app's `path`, for the provider to send the person back to. */
export function appUrl(
  { webAppUrl }: Pick<BillingHandlerDependencies, "webAppUrl">,
  path: string,
): string {
  return new URL(path, webAppUrl).href
}
