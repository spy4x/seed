import type { EnvReader } from "@spy4x/server/config"
import { parseBoundedInteger } from "@spy4x/platform/universal/bounded-integer"
import {
  type BalanceCredit,
  BillingPeriod,
  type BillingProvider,
  CheckoutStatus,
  createStripeBilling,
  type PaidPayment,
  type PlanRef,
  type ProductRef,
  type Refund,
  RefundStatus,
  type Subscription,
  type SubscriptionEvent,
  SubscriptionStatus,
} from "@spy4x/billing"
import {
  assertOneSalePerPlan,
  CREDITS_PRODUCT_ID,
  DEFAULT_GRACE_DAYS,
  findPlan,
  FOUNDING_OFFER,
  isGroupPlan,
  PAID_PLANS,
  type Plan,
  PRO_PLAN_ID,
  type Product,
  PRODUCTS,
} from "@domain/billing"
import { currencyDecimals } from "@spy4x/platform/universal/money"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import type { FakeFirstPayments, FakePayment, FakePayments } from "./fake-payments.ts"

/**
 * The webhook signing secret of the development provider. It is public on purpose: the e2e tests
 * and a developer sign recorded Stripe events with it (`e2e/fixtures/billing.ts` keeps a copy, and
 * a test checks the two match). Production refuses the development provider, so it never verifies
 * a real webhook.
 */
export const FAKE_WEBHOOK_SECRET = "whsec_template_development_only"

/** The price the development provider maps to the Pro plan when `STRIPE_PRICE_PRO` is unset. */
export const FAKE_PRO_PRICE_ID = "price_fake_pro"

/**
 * The yearly price the development provider maps to the Pro plan when `STRIPE_PRICE_PRO_YEARLY` is
 * unset. It is always listed, so a signed event for it is read as yearly in development, the demo and
 * the e2e tests; checkout still sells yearly only when the catalog has a yearly amount.
 */
export const FAKE_PRO_YEARLY_PRICE_ID = "price_fake_pro_yearly"

/** The price the development provider sells the credits on when `STRIPE_PRICE_CREDITS` is unset. */
export const FAKE_CREDITS_PRICE_ID = "price_fake_credits"

/** The development provider's founding prices, used while the settings are unset. */
export const FAKE_PRO_FOUNDING_PRICE_ID = "price_fake_pro_founding"
export const FAKE_PRO_FOUNDING_YEARLY_PRICE_ID = "price_fake_pro_founding_yearly"

/** Which provider takes payments. */
export enum BillingMode {
  /** No payments: every group is on the free plan and the billing routes answer 404. */
  Off = 1,
  /** Stripe, with the keys from the environment. */
  Stripe = 2,
  /** Development only: checkout and portal return straight to the app, webhooks are signed locally. */
  Fake = 3,
}

export interface BillingSetup {
  mode: BillingMode
  /** `null` when billing is off. Every optional call is there: the operator area uses them. */
  provider: Required<BillingProvider> | null
  /**
   * The provider's dashboard, where an operator checks a customer: Stripe's test-mode dashboard for
   * a test key, its live one otherwise. `null` when billing is off or the development provider runs,
   * since neither has a dashboard to open.
   */
  dashboardUrl: string | null
  /** Days a past-due group keeps its plan while the provider retries the charge. */
  graceDays: number
  /** Whether starting a trial asks for a card (`BILLING_TRIAL_REQUIRES_CARD`, default true). */
  trialRequiresCard: boolean
  /** Whether checkout takes a promotion code (`BILLING_PROMOTION_CODES`, default false). */
  promotionCodes: boolean
  /** Whether checkout collects tax with Stripe Tax (`BILLING_TAX`, default false). */
  tax: boolean
  /** Whether groups get referral links (`BILLING_REFERRALS`, default false). */
  referrals: boolean
  /** The products of the catalog with a provider price: the only ones on sale. */
  products: readonly Product[]
}

/** What a process asks of {@link readBillingSetup}. */
export interface BillingSetupOptions {
  /**
   * Whether this process verifies the provider's webhooks. The API does, so Stripe also needs
   * `STRIPE_WEBHOOK_SECRET`. The worker does not, so that variable is neither required nor read.
   */
  webhooks: boolean
  /** Replaces the network for Stripe's API calls; tests pass one, the apps never do. */
  fetch?: typeof fetch
  /**
   * Where the development provider reads a subscription's last payment (`postgresFakePayments`).
   * Without it, every subscription's last payment is one month of Pro for one member, paid now.
   */
  fakePayments?: FakePayments
  /**
   * Where the development provider reads a customer's first payment (`postgresFakeFirstPayments`).
   * Without it, no customer has paid.
   */
  fakeFirstPayments?: FakeFirstPayments
  /** The paid plans: {@link PAID_PLANS} unless a test passes a catalog Seed does not sell. */
  plans?: readonly Plan[]
}

/** Thrown at start-up when billing is asked for but cannot run. Names variables, never values. */
export class BillingConfigError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "BillingConfigError"
  }
}

/** The Stripe variables every process with billing needs. */
const STRIPE_KEYS = ["STRIPE_SECRET_KEY", "STRIPE_PRICE_PRO"] as const

/** The longest grace period `BILLING_GRACE_DAYS` accepts. */
export const MAX_GRACE_DAYS = 90

/**
 * Reads `BILLING_PROVIDER` (`stripe`, `fake` or `off`) and builds the provider,
 * `BILLING_GRACE_DAYS`, a whole number of days from 0 to {@link MAX_GRACE_DAYS} (unset:
 * {@link DEFAULT_GRACE_DAYS}), `BILLING_TRIAL_REQUIRES_CARD`, `true` or `false` (unset: true), and
 * `BILLING_PROMOTION_CODES`, `BILLING_TAX`, `BILLING_REFERRALS` and `BILLING_MANAGED_PAYMENTS`,
 * each `true` or `false` (unset: false).
 *
 * - `STRIPE_PRICE_CREDITS`, optional, is the Stripe price of the sample product
 *   (`CREDITS_PRODUCT_ID`). Unset, Stripe sells nothing once and every purchase is `unknown_plan`.
 * - `BILLING_MANAGED_PAYMENTS=true` has Stripe sell as the merchant of record; its checkouts then
 *   leave out Stripe Tax, whatever `BILLING_TAX` says.
 * - Unset, it is `fake` in development and `off` in production, so a deployment with no billing
 *   keys starts and keeps every group on the free plan.
 * - `stripe` needs `STRIPE_SECRET_KEY` and `STRIPE_PRICE_PRO`, `STRIPE_PRICE_PRO_YEARLY` too when
 *   Pro has a yearly price, and `STRIPE_WEBHOOK_SECRET` when `options.webhooks` is true; a missing
 *   one stops start-up with an error naming it. `STRIPE_PRICE_PRO_YEARLY` set for a Pro with no
 *   yearly price stops it too, since that price could never be sold.
 * - `fake` is refused in production.
 */
export function readBillingSetup(
  env: EnvReader,
  appEnv: "dev" | "prod",
  options: BillingSetupOptions,
): BillingSetup {
  // Two prices for one plan at one moment would leave the offer without a single answer.
  assertOneSalePerPlan(PRODUCTS)
  assertFoundingRates(options.plans ?? PAID_PLANS)
  const graceDays = readGraceDays(env.get("BILLING_GRACE_DAYS"))
  const trialRequiresCard = readTrialRequiresCard(env.get("BILLING_TRIAL_REQUIRES_CARD"))
  const promotionCodes = readOffByDefault(
    `BILLING_PROMOTION_CODES`,
    env.get("BILLING_PROMOTION_CODES"),
  )
  const referrals = readOffByDefault(`BILLING_REFERRALS`, env.get("BILLING_REFERRALS"))
  const tax = readOffByDefault(`BILLING_TAX`, env.get("BILLING_TAX"))
  const managedPayments = readOffByDefault(
    `BILLING_MANAGED_PAYMENTS`,
    env.get("BILLING_MANAGED_PAYMENTS"),
  )
  const chosen = env.get("BILLING_PROVIDER") ?? (appEnv === "dev" ? "fake" : "off")
  switch (chosen) {
    case "off":
      return {
        mode: BillingMode.Off,
        provider: null,
        dashboardUrl: null,
        graceDays,
        trialRequiresCard,
        promotionCodes,
        tax,
        referrals,
        products: [],
      }
    case "fake":
      if (appEnv !== "dev") {
        throw new BillingConfigError(
          "BILLING_PROVIDER=fake is for development only; use stripe or off in production",
        )
      }
      return {
        mode: BillingMode.Fake,
        provider: createFakeBilling(
          env.get("STRIPE_PRICE_PRO") ?? FAKE_PRO_PRICE_ID,
          options.fakePayments,
          env.get("STRIPE_PRICE_PRO_YEARLY") ?? FAKE_PRO_YEARLY_PRICE_ID,
          options.plans,
          env.get("STRIPE_PRICE_CREDITS") ?? FAKE_CREDITS_PRICE_ID,
          options.fakeFirstPayments,
          {
            monthly: env.get("STRIPE_PRICE_PRO_FOUNDING") ?? FAKE_PRO_FOUNDING_PRICE_ID,
            yearly: env.get("STRIPE_PRICE_PRO_FOUNDING_YEARLY") ??
              FAKE_PRO_FOUNDING_YEARLY_PRICE_ID,
          },
        ),
        dashboardUrl: null,
        graceDays,
        trialRequiresCard,
        promotionCodes,
        tax,
        referrals,
        products: pricedProducts(productRefs(FAKE_CREDITS_PRICE_ID)),
      }
    case "stripe": {
      const yearly = sellsYearly(options.plans ?? PAID_PLANS)
      if (!yearly && env.get("STRIPE_PRICE_PRO_YEARLY") !== undefined) {
        throw new BillingConfigError(
          "STRIPE_PRICE_PRO_YEARLY is set, but Pro has no yearly price (see docs/billing.md)",
        )
      }
      const rate = findPlan(PRO_PLAN_ID, options.plans ?? PAID_PLANS)?.founding
      const founding = [
        { name: "STRIPE_PRICE_PRO_FOUNDING", sold: rate !== undefined },
        {
          name: "STRIPE_PRICE_PRO_FOUNDING_YEARLY",
          sold: (rate?.yearlyAmount ?? null) !== null,
        },
      ]
      const unsold = founding.find(({ name, sold }) => !sold && env.get(name) !== undefined)
      if (unsold) {
        throw new BillingConfigError(
          `${unsold.name} is set, but Pro has no such founding price; unset it or add ` +
            `\`founding\` to the plan (see docs/billing.md)`,
        )
      }
      const required = [
        ...founding.filter(({ sold }) => sold).map(({ name }) => name),
        ...(options.webhooks
          ? ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_PRO"]
          : STRIPE_KEYS),
        ...(yearly ? ["STRIPE_PRICE_PRO_YEARLY"] : []),
      ]
      const missing = required.filter((name) => env.get(name) === undefined)
      if (missing.length > 0) {
        throw new BillingConfigError(
          `BILLING_PROVIDER=stripe needs ${missing.join(", ")} (see docs/billing.md)`,
        )
      }
      const products = productRefs(env.get("STRIPE_PRICE_CREDITS"))
      return {
        mode: BillingMode.Stripe,
        provider: createStripeBilling({
          secretKey: env.get("STRIPE_SECRET_KEY")!,
          // A process that verifies no webhook holds no secret: its `parseEvent` answers
          // `invalid_secret`.
          webhookSecret: options.webhooks ? env.get("STRIPE_WEBHOOK_SECRET")! : undefined,
          plans: planRefs(
            env.get("STRIPE_PRICE_PRO")!,
            yearly ? env.get("STRIPE_PRICE_PRO_YEARLY")! : null,
            rate && {
              monthly: env.get("STRIPE_PRICE_PRO_FOUNDING")!,
              yearly: env.get("STRIPE_PRICE_PRO_FOUNDING_YEARLY") ?? null,
            },
          ),
          products,
          managedPayments,
          fetch: options.fetch,
        }),
        dashboardUrl: stripeDashboardUrl(env.get("STRIPE_SECRET_KEY")!),
        graceDays,
        trialRequiresCard,
        promotionCodes,
        tax,
        referrals,
        products: pricedProducts(products),
      }
    }
    default:
      throw new BillingConfigError("BILLING_PROVIDER must be stripe, fake or off")
  }
}

/**
 * Stripe's dashboard for a secret key: a test key (`sk_test_…`, or a restricted `rk_test_…`) only
 * sees test-mode customers, which live under `/test`.
 */
export function stripeDashboardUrl(secretKey: string): string {
  return /^(sk|rk)_test_/.test(secretKey)
    ? "https://dashboard.stripe.com/test"
    : "https://dashboard.stripe.com"
}

function readTrialRequiresCard(value: string | undefined): boolean {
  if (value === undefined || value === "true") return true
  if (value === "false") return false
  throw new BillingConfigError("BILLING_TRIAL_REQUIRES_CARD must be true or false")
}

/** Reads a `true` or `false` setting that is off when unset, and stops start-up on anything else. */
function readOffByDefault(name: string, value: string | undefined): boolean {
  if (value === undefined || value === "false") return false
  if (value === "true") return true
  throw new BillingConfigError(`${name} must be true or false`)
}

function readGraceDays(value: string | undefined): number {
  const days = parseBoundedInteger(value, {
    fallback: DEFAULT_GRACE_DAYS,
    min: 0,
    max: MAX_GRACE_DAYS,
  })
  if (days === null) {
    throw new BillingConfigError(
      `BILLING_GRACE_DAYS must be a whole number of days from 0 to ${MAX_GRACE_DAYS}`,
    )
  }
  return days
}

/** Stops start-up on a founding rate the catalog cannot sell, whatever the provider. */
function assertFoundingRates(plans: readonly Plan[]): void {
  for (const plan of plans) {
    const rate = plan.founding
    if (!rate) continue
    const refuse = (problem: string) => {
      throw new BillingConfigError(
        `The founding rate of the "${plan.id}" plan ${problem} (see docs/billing.md)`,
      )
    }
    const cheaper = (amount: number, regular: number) =>
      Number.isInteger(amount) && amount > 0 && amount < regular
    if (!isGroupPlan(plan) || plan.id !== PRO_PLAN_ID) {
      refuse("can only be on Pro, a plan a group pays for; remove `founding`")
    }
    if (!Number.isInteger(rate.places) || rate.places < 0) {
      refuse("needs `places` to be a whole number, 0 or more")
    }
    if ((rate.yearlyAmount === null) !== (plan.yearlyAmount === null)) {
      refuse("needs a `yearlyAmount` exactly when the plan has one")
    }
    if (
      !cheaper(rate.amount, plan.amount) ||
      (rate.yearlyAmount !== null && !cheaper(rate.yearlyAmount, plan.yearlyAmount!))
    ) {
      refuse("needs whole positive amounts below the regular ones")
    }
  }
}

/** Whether the catalog sells Pro yearly, so the provider needs its yearly price. */
function sellsYearly(plans: readonly Plan[]): boolean {
  return (plans.find((plan) => plan.id === PRO_PLAN_ID)?.yearlyAmount ?? null) !== null
}

/**
 * Pro's provider prices, each with the period it bills. Every listing names its period, so a
 * subscription's period is always read from the price the provider reports, and checkout passes the
 * period it means, monthly included.
 */
function planRefs(
  proPriceId: string,
  proYearlyPriceId: string | null,
  founding?: { monthly: string; yearly: string | null },
): PlanRef[] {
  const foundingRef = (priceId: string, period: BillingPeriod): PlanRef => ({
    planId: PRO_PLAN_ID,
    priceId,
    period,
    offer: FOUNDING_OFFER,
  })
  return [
    { planId: PRO_PLAN_ID, priceId: proPriceId, period: BillingPeriod.Monthly },
    ...(proYearlyPriceId === null
      ? []
      : [{ planId: PRO_PLAN_ID, priceId: proYearlyPriceId, period: BillingPeriod.Yearly }]),
    ...(founding ? [foundingRef(founding.monthly, BillingPeriod.Monthly)] : []),
    ...(founding?.yearly ? [foundingRef(founding.yearly, BillingPeriod.Yearly)] : []),
  ]
}

/** The products the provider sells once: the credits on `creditsPriceId`, or none while unset. */
function productRefs(creditsPriceId: string | undefined): ProductRef[] {
  return creditsPriceId === undefined
    ? []
    : [{ productId: CREDITS_PRODUCT_ID, priceId: creditsPriceId }]
}

/** The products of the catalog the provider has a price for. */
function pricedProducts(refs: readonly ProductRef[]): Product[] {
  return PRODUCTS.filter((product) => refs.some((ref) => ref.productId === product.id))
}

/**
 * The development provider. Checkout and the portal send the person straight back to the app, as if
 * they had paid or closed the portal; the plan changes only when a signed webhook says so, exactly
 * as with Stripe. Webhooks are verified and parsed by the real Stripe adapter with
 * {@link FAKE_WEBHOOK_SECRET}, and its network is a `fetch` that refuses every call.
 *
 * The operator calls answer as Stripe would, without a webhook following: a subscription's last
 * payment comes from `payments` (one month of Pro for one member, paid now, without it), in Pro's
 * currency from `catalog`, refundable once per provider, and the subscription changes are only
 * answered. A customer's first payment comes from `firstPayments` (none without it), on no known
 * card. A retried refund or balance credit with the same idempotency key answers the same one. It
 * bills Pro monthly on `proPriceId` and yearly on `proYearlyPriceId`, and sells the credits once on
 * `creditsPriceId`: a purchase checkout returns to the app as if paid, and a signed purchase event
 * records it.
 *
 * It holds Stripe's current state: a subscription read answers the subscription of the newest
 * verified event for it (by `occurredAt`, a tie going to the later delivery), and one on the Pro
 * plan for a subscription no event named.
 */
export function createFakeBilling(
  proPriceId: string,
  payments?: FakePayments,
  proYearlyPriceId: string = FAKE_PRO_YEARLY_PRICE_ID,
  catalog: readonly Plan[] = PAID_PLANS,
  creditsPriceId: string = FAKE_CREDITS_PRICE_ID,
  firstPayments?: FakeFirstPayments,
  foundingPrices = {
    monthly: FAKE_PRO_FOUNDING_PRICE_ID,
    yearly: FAKE_PRO_FOUNDING_YEARLY_PRICE_ID,
  },
): Required<BillingProvider> {
  const pro = findPlan(PRO_PLAN_ID, catalog)
  if (!pro) throw new BillingConfigError(`The plan catalog has no "${PRO_PLAN_ID}" plan`)
  const money = { currency: pro.currency, decimals: currencyDecimals(pro.currency) }
  const plans = planRefs(proPriceId, proYearlyPriceId, pro.founding && foundingPrices)
  /** The checkouts opened on this provider, each with the moment it expires. */
  const checkouts = new Map<string, Date | null>()
  const products = productRefs(creditsPriceId)
  const stripe = createStripeBilling({
    secretKey: "sk_test_fake",
    webhookSecret: FAKE_WEBHOOK_SECRET,
    plans,
    products,
    fetch: () => Promise.reject(new Error("The development billing provider makes no requests")),
  })
  const refunds = new Map<string, Refund>()
  const credits = new Map<string, BalanceCredit>()
  const refunded = new Set<string>()
  const amounts = new Map<string, number>()
  const latest = new Map<string, SubscriptionEvent>()
  const paymentIdOf = (subscriptionId: string) => `pi_fake_${subscriptionId}`
  /** The payment as the provider answers it, with a refund made through this provider counted. */
  const paid = (subscriptionId: string, payment: FakePayment): PaidPayment => {
    const id = paymentIdOf(subscriptionId)
    amounts.set(id, payment.amount)
    const done = payment.refunded || refunded.has(id)
    return {
      id,
      invoiceId: `in_fake_${subscriptionId}`,
      amount: payment.amount,
      ...money,
      paidAt: payment.paidAt,
      amountRefunded: done ? payment.amount : 0,
      refunded: done,
    }
  }
  const answered = (
    subscriptionId: string,
    change: Partial<Subscription>,
  ): Promise<{ ok: true; value: Subscription }> =>
    Promise.resolve({
      ok: true,
      value: {
        id: subscriptionId,
        customerId: "cus_fake",
        status: SubscriptionStatus.Active,
        planId: PRO_PLAN_ID,
        priceId: proPriceId,
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
        trialEnd: null,
        quantity: 1,
        reference: null,
        ...change,
      },
    })
  return {
    createCheckout(request) {
      // The same answer as Stripe's adapter for a plan it has no price for. Pro is listed for both
      // periods here, so every period the checkout schema accepts has a price.
      if (!plans.some((plan) => plan.planId === request.planId && plan.offer === request.offer)) {
        return Promise.resolve({
          ok: false,
          error: { code: "unknown_plan", message: "unknown plan", status: null },
        })
      }
      const id = `cs_fake_${uuidV7()}`
      checkouts.set(id, request.expiresAt ?? null)
      return Promise.resolve({ ok: true, value: { id, url: request.successUrl } })
    },
    // Nobody pays here, so a checkout is open until its deadline. One another process opened is
    // unknown here and reads as expired: only checkouts past their deadline are read.
    readCheckout({ checkoutId }) {
      const expiresAt = checkouts.get(checkoutId)
      const open = expiresAt !== undefined && (expiresAt === null || expiresAt > new Date())
      return Promise.resolve({
        ok: true,
        value: {
          id: checkoutId,
          status: open ? CheckoutStatus.Open : CheckoutStatus.Expired,
          subscriptionId: null,
        },
      })
    },
    // As Stripe's adapter does, a product with no price is `unknown_plan`.
    createPurchaseCheckout(request) {
      if (!products.some((product) => product.productId === request.productId)) {
        return Promise.resolve({
          ok: false,
          error: { code: "unknown_plan", message: "unknown product", status: null },
        })
      }
      return Promise.resolve({
        ok: true,
        value: { id: `cs_fake_${uuidV7()}`, url: request.successUrl },
      })
    },
    // Nothing is billed in development, so the change is only answered: the subscription as it
    // would stand, on the Pro plan.
    updateQuantity(request) {
      return Promise.resolve({
        ok: true,
        value: {
          id: request.subscriptionId,
          customerId: "cus_fake",
          status: SubscriptionStatus.Active,
          planId: PRO_PLAN_ID,
          priceId: proPriceId,
          currentPeriodEnd: null,
          cancelAtPeriodEnd: false,
          trialEnd: null,
          quantity: request.quantity,
          reference: null,
        },
      })
    },
    // Stripe's current state: the subscription of the newest event seen, else one on the Pro plan.
    readSubscription(request) {
      const seen = latest.get(request.subscriptionId)
      return seen
        ? Promise.resolve({ ok: true, value: seen.subscription })
        : answered(request.subscriptionId, {})
    },
    // The fake's checkout sends the person straight back, so it is finished at once.
    readCheckout(request) {
      return Promise.resolve({
        ok: true,
        value: { id: request.checkoutId, status: CheckoutStatus.Complete, subscriptionId: null },
      })
    },
    createPortalSession(request) {
      return Promise.resolve({
        ok: true,
        value: { id: `bps_fake_${uuidV7()}`, url: request.returnUrl },
      })
    },
    async readLastPayment(request) {
      const payment = payments
        ? await payments(request.subscriptionId)
        : { amount: pro.amount, paidAt: new Date(), refunded: false }
      return { ok: true, value: payment && paid(request.subscriptionId, payment) }
    },
    async readFirstPayment(request) {
      const payment = await firstPayments?.(request.customerId)
      return {
        ok: true,
        value: payment
          ? { ...paid(payment.subscriptionId, payment), disputed: false, cardFingerprint: null }
          : null,
      }
    },
    creditBalance(request) {
      const currency = request.currency.toUpperCase()
      const credit = credits.get(request.idempotencyKey) ?? {
        id: `cbtxn_fake_${uuidV7()}`,
        amount: request.amount,
        currency,
        decimals: currencyDecimals(currency),
      }
      credits.set(request.idempotencyKey, credit)
      return Promise.resolve({ ok: true, value: credit })
    },
    refundPayment(request) {
      const again = refunds.get(request.idempotencyKey)
      if (again) return Promise.resolve({ ok: true, value: again })
      if (!request.paymentId.startsWith("pi_fake_") || refunded.has(request.paymentId)) {
        return Promise.resolve({
          ok: false,
          error: {
            code: "provider_error",
            message: "Stripe answered 400: this payment cannot be refunded",
            status: 400,
          },
        })
      }
      const refund: Refund = {
        id: `re_fake_${uuidV7()}`,
        paymentId: request.paymentId,
        amount: amounts.get(request.paymentId) ?? pro.amount,
        ...money,
        status: RefundStatus.Succeeded,
      }
      refunded.add(request.paymentId)
      refunds.set(request.idempotencyKey, refund)
      return Promise.resolve({ ok: true, value: refund })
    },
    setTrialEnd: (request) =>
      answered(request.subscriptionId, {
        status: SubscriptionStatus.Trialing,
        trialEnd: request.trialEnd,
        currentPeriodEnd: request.trialEnd,
      }),
    cancelNow: (request) =>
      answered(request.subscriptionId, { status: SubscriptionStatus.Canceled }),
    setCancelAtPeriodEnd: (request) =>
      answered(request.subscriptionId, { cancelAtPeriodEnd: request.cancelAtPeriodEnd }),
    async parseEvent(rawBody, headers) {
      const parsed = await stripe.parseEvent(rawBody, headers)
      const event = parsed.ok ? parsed.event : null
      if (event && "subscription" in event) {
        const seen = latest.get(event.subscription.id)
        // A tie goes to the later delivery.
        if (!seen || seen.occurredAt <= event.occurredAt) latest.set(event.subscription.id, event)
      }
      return parsed
    },
  }
}
