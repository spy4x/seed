import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { createEnvReader, type EnvReader } from "@spy4x/server/config"
import { BillingPeriod, CheckoutStatus, SubscriptionStatus } from "@spy4x/billing"
import {
  CREDITS_PRODUCT_ID,
  DEFAULT_GRACE_DAYS,
  type Plan,
  PRO_PLAN_ID,
  PRODUCTS,
} from "@domain/billing"
import { TEST_PAID_PLANS, TEST_PRO_PLAN } from "../../domain/billing/test-plans.ts"
import { isUuid } from "@spy4x/platform/universal/uuid"
import {
  DEV_PRO_PRICE_ID,
  DEV_PRO_YEARLY_PRICE_ID,
  DEV_WEBHOOK_SECRET,
  stripeSignature,
  subscriptionEvent,
} from "../../../e2e/fixtures/billing.ts"
import {
  BillingConfigError,
  BillingMode,
  createFakeBilling,
  FAKE_PRO_PRICE_ID,
  FAKE_PRO_YEARLY_PRICE_ID,
  FAKE_WEBHOOK_SECRET,
  readBillingSetup,
  stripeDashboardUrl,
} from "./setup.ts"

const STRIPE_KEYS = {
  STRIPE_SECRET_KEY: "sk_test_x",
  STRIPE_WEBHOOK_SECRET: "whsec_placeholder",
  STRIPE_PRICE_PRO: "price_placeholder",
}

/** The API's options: it verifies Stripe's webhooks. Pro is sold monthly only, on the test catalog. */
const API = { webhooks: true, plans: TEST_PAID_PLANS }
/** The worker's options: it changes subscriptions and verifies no webhook. */
const WORKER = { webhooks: false, plans: TEST_PAID_PLANS }

describe("billing configuration", () => {
  it("starts with billing off in production when no billing variable is set", () => {
    const setup = readBillingSetup(createEnvReader({}), "prod", API)

    expect(setup).toEqual({
      mode: BillingMode.Off,
      provider: null,
      dashboardUrl: null,
      graceDays: DEFAULT_GRACE_DAYS,
      trialRequiresCard: true,
      promotionCodes: false,
      tax: false,
      referrals: false,
      products: [],
    })
  })

  it("starts with the development provider in development when no billing variable is set", () => {
    const setup = readBillingSetup(createEnvReader({}), "dev", API)

    expect(setup.mode).toBe(BillingMode.Fake)
    expect(setup.provider).not.toBeNull()
  })

  it("stops a process that verifies webhooks when Stripe lacks a key, the webhook secret included", () => {
    const env = createEnvReader({
      BILLING_PROVIDER: "stripe",
      STRIPE_SECRET_KEY: "sk_test_x",
    })

    expect(() => readBillingSetup(env, "prod", API)).toThrow(
      new BillingConfigError(
        "BILLING_PROVIDER=stripe needs STRIPE_WEBHOOK_SECRET, STRIPE_PRICE_PRO (see docs/billing.md)",
      ),
    )
  })

  it("runs Stripe when it has every key", () => {
    const env = createEnvReader({ BILLING_PROVIDER: "stripe", ...STRIPE_KEYS })

    const setup = readBillingSetup(env, "prod", API)

    expect(setup.mode).toBe(BillingMode.Stripe)
    expect(setup.provider).not.toBeNull()
  })

  it("verifies a delivery signed with the webhook secret in a process that takes webhooks", async () => {
    const env = createEnvReader({ BILLING_PROVIDER: "stripe", ...STRIPE_KEYS })
    const body = subscriptionEvent({ reference: null })

    const parsed = await readBillingSetup(env, "prod", API).provider!.parseEvent(
      new TextEncoder().encode(body),
      { "stripe-signature": await stripeSignature(body, STRIPE_KEYS.STRIPE_WEBHOOK_SECRET) },
    )

    expect(parsed.ok).toBe(true)
  })

  describe("a Pro sold yearly", () => {
    const yearly = TEST_PAID_PLANS.map((plan) => ({ ...plan, yearlyAmount: plan.amount * 10 }))

    it("stops start-up while Stripe lacks the yearly price", () => {
      const env = createEnvReader({ BILLING_PROVIDER: "stripe", ...STRIPE_KEYS })

      expect(() => readBillingSetup(env, "prod", { ...API, plans: yearly })).toThrow(
        new BillingConfigError(
          "BILLING_PROVIDER=stripe needs STRIPE_PRICE_PRO_YEARLY (see docs/billing.md)",
        ),
      )
    })

    it("runs Stripe once the yearly price is set", () => {
      const env = createEnvReader({
        BILLING_PROVIDER: "stripe",
        ...STRIPE_KEYS,
        STRIPE_PRICE_PRO_YEARLY: "price_yearly_placeholder",
      })

      expect(readBillingSetup(env, "prod", { ...API, plans: yearly }).mode)
        .toBe(BillingMode.Stripe)
    })
  })

  it("stops start-up on a yearly price for a Pro sold monthly only, since it could never sell", () => {
    const env = createEnvReader({
      BILLING_PROVIDER: "stripe",
      ...STRIPE_KEYS,
      STRIPE_PRICE_PRO_YEARLY: "price_yearly_placeholder",
    })

    expect(() => readBillingSetup(env, "prod", API)).toThrow(
      new BillingConfigError(
        "STRIPE_PRICE_PRO_YEARLY is set, but Pro has no yearly price (see docs/billing.md)",
      ),
    )
  })

  it("refuses the development provider in production", () => {
    const env = createEnvReader({ BILLING_PROVIDER: "fake" })

    expect(() => readBillingSetup(env, "prod", API)).toThrow(BillingConfigError)
  })

  it("refuses an unknown provider name", () => {
    const env = createEnvReader({ BILLING_PROVIDER: "paypal" })

    expect(() => readBillingSetup(env, "prod", API)).toThrow(BillingConfigError)
  })

  it("keeps billing off when asked to, even with Stripe's keys present", () => {
    const env = createEnvReader({ BILLING_PROVIDER: "off", ...STRIPE_KEYS })

    expect(readBillingSetup(env, "prod", API)).toMatchObject({
      mode: BillingMode.Off,
      provider: null,
    })
  })

  it("reads the grace period for failed payments in whole days, seven when unset or blank", () => {
    const days = (value?: string) =>
      readBillingSetup(
        createEnvReader(value === undefined ? {} : { BILLING_GRACE_DAYS: value }),
        "dev",
        API,
      )
        .graceDays

    expect(days()).toBe(7)
    expect(days("")).toBe(7)
    expect(days("0")).toBe(0)
    expect(days("14")).toBe(14)
    expect(days("90")).toBe(90)
  })

  it("stops start-up on a grace period that is not a whole number of days from 0 to 90", () => {
    for (const value of ["-1", "1.5", "7d", "91", "1e1", " 7"]) {
      const env = createEnvReader({ BILLING_GRACE_DAYS: value })

      expect(() => readBillingSetup(env, "prod", API)).toThrow(
        new BillingConfigError("BILLING_GRACE_DAYS must be a whole number of days from 0 to 90"),
      )
    }
  })

  it("reads whether a trial asks for a card, yes when unset or blank", () => {
    const requiresCard = (value?: string) =>
      readBillingSetup(
        createEnvReader(value === undefined ? {} : { BILLING_TRIAL_REQUIRES_CARD: value }),
        "dev",
        API,
      ).trialRequiresCard

    expect([requiresCard(), requiresCard(""), requiresCard("true"), requiresCard("false")])
      .toEqual([true, true, true, false])
  })

  it("stops start-up on a trial card setting that is not true or false", () => {
    for (const value of ["yes", "0", "FALSE", " false"]) {
      const env = createEnvReader({ BILLING_TRIAL_REQUIRES_CARD: value })

      expect(() => readBillingSetup(env, "prod", API)).toThrow(
        new BillingConfigError("BILLING_TRIAL_REQUIRES_CARD must be true or false"),
      )
    }
  })

  it("reads whether checkout takes a promotion code, no when unset or blank", () => {
    const promotionCodes = (value?: string) =>
      readBillingSetup(
        createEnvReader(value === undefined ? {} : { BILLING_PROMOTION_CODES: value }),
        "dev",
        API,
      ).promotionCodes

    expect([promotionCodes(), promotionCodes(""), promotionCodes("false"), promotionCodes("true")])
      .toEqual([false, false, false, true])
  })

  it("stops start-up on a promotion code setting that is not true or false", () => {
    for (const value of ["yes", "1", "TRUE", " true"]) {
      const env = createEnvReader({ BILLING_PROMOTION_CODES: value })

      expect(() => readBillingSetup(env, "prod", API)).toThrow(
        new BillingConfigError("BILLING_PROMOTION_CODES must be true or false"),
      )
    }
  })

  it("reads whether referral links are on, no when unset or blank", () => {
    const referrals = (value?: string) =>
      readBillingSetup(
        createEnvReader(value === undefined ? {} : { BILLING_REFERRALS: value }),
        "dev",
        API,
      ).referrals

    expect([referrals(), referrals(""), referrals("false"), referrals("true")])
      .toEqual([false, false, false, true])
  })

  it("stops start-up on a referral setting that is not true or false", () => {
    for (const value of ["yes", "1", "TRUE", " true"]) {
      const env = createEnvReader({ BILLING_REFERRALS: value })

      expect(() => readBillingSetup(env, "prod", API)).toThrow(
        new BillingConfigError("BILLING_REFERRALS must be true or false"),
      )
    }
  })

  it("reads whether checkout collects tax, no when unset or blank", () => {
    const tax = (value?: string) =>
      readBillingSetup(
        createEnvReader(value === undefined ? {} : { BILLING_TAX: value }),
        "dev",
        API,
      ).tax

    expect([tax(), tax(""), tax("false"), tax("true")]).toEqual([false, false, false, true])
  })

  it("stops start-up on a tax setting that is not true or false", () => {
    for (const value of ["yes", "1", "TRUE", " true"]) {
      const env = createEnvReader({ BILLING_TAX: value })

      expect(() => readBillingSetup(env, "prod", API)).toThrow(
        new BillingConfigError("BILLING_TAX must be true or false"),
      )
    }
  })

  it("shares its webhook secret and Pro prices with the e2e fixture that signs events", () => {
    expect([FAKE_WEBHOOK_SECRET, FAKE_PRO_PRICE_ID, FAKE_PRO_YEARLY_PRICE_ID])
      .toEqual([DEV_WEBHOOK_SECRET, DEV_PRO_PRICE_ID, DEV_PRO_YEARLY_PRICE_ID])
  })

  describe("the Stripe price a checkout bills", () => {
    const YEARLY_PLANS = TEST_PAID_PLANS.map((plan) => ({
      ...plan,
      yearlyAmount: plan.amount * 10,
    }))

    /** Opens a Pro checkout for `period` and answers the price Stripe was asked to bill, if any. */
    async function billedPrice(
      plans: readonly Plan[],
      period: BillingPeriod,
      extra: Record<string, string> = {},
    ): Promise<{ ok: boolean; price: string | null }> {
      let price: string | null = null
      const env = createEnvReader({ BILLING_PROVIDER: "stripe", ...STRIPE_KEYS, ...extra })
      const setup = readBillingSetup(env, "prod", {
        ...API,
        plans,
        fetch: async (_input, init) => {
          price = new URLSearchParams(String(init?.body)).get("line_items[0][price]")
          return Response.json({ id: "cs_1", url: "https://checkout.stripe.com/c/cs_1" })
        },
      })
      const result = await setup.provider!.createCheckout({
        planId: PRO_PLAN_ID,
        period,
        successUrl: "https://app.example.com/done",
        cancelUrl: "https://app.example.com/back",
      })
      return { ok: result.ok, price }
    }

    it("bills the monthly price for a Pro sold monthly only, and has no yearly one to bill", async () => {
      expect(await billedPrice(TEST_PAID_PLANS, BillingPeriod.Monthly))
        .toEqual({ ok: true, price: "price_placeholder" })
      expect(await billedPrice(TEST_PAID_PLANS, BillingPeriod.Yearly)).toEqual({
        ok: false,
        price: null,
      })
    })

    it("bills the yearly price for a yearly checkout once Pro is sold yearly", async () => {
      const extra = { STRIPE_PRICE_PRO_YEARLY: "price_yearly_placeholder" }

      expect(await billedPrice(YEARLY_PLANS, BillingPeriod.Yearly, extra))
        .toEqual({ ok: true, price: "price_yearly_placeholder" })
      expect(await billedPrice(YEARLY_PLANS, BillingPeriod.Monthly, extra))
        .toEqual({ ok: true, price: "price_placeholder" })
    })
  })

  describe("one-time purchases and Managed Payments", () => {
    /** The form Stripe receives for a Pro checkout and a credits purchase, both asking for tax. */
    async function sentForms(
      extra: Record<string, string>,
    ): Promise<{ checkout: URLSearchParams; purchase: URLSearchParams | null }> {
      const forms: URLSearchParams[] = []
      const env = createEnvReader({ BILLING_PROVIDER: "stripe", ...STRIPE_KEYS, ...extra })
      const setup = readBillingSetup(env, "prod", {
        ...API,
        fetch: async (_input, init) => {
          forms.push(new URLSearchParams(String(init?.body)))
          return Response.json({ id: "cs_1", url: "https://checkout.stripe.com/c/cs_1" })
        },
      })
      const back = { successUrl: "https://app.example.com/done", cancelUrl: "https://a.example" }
      await setup.provider!.createCheckout({
        planId: PRO_PLAN_ID,
        period: BillingPeriod.Monthly,
        automaticTax: true,
        ...back,
      })
      const bought = await setup.provider!.createPurchaseCheckout({
        productId: CREDITS_PRODUCT_ID,
        automaticTax: true,
        ...back,
      })
      return { checkout: forms[0], purchase: bought.ok ? forms[1] : null }
    }

    it("sells the credits on the price STRIPE_PRICE_CREDITS names, and nothing once while it is unset", async () => {
      const sold = await sentForms({ STRIPE_PRICE_CREDITS: "price_credits" })
      const unset = await sentForms({})

      expect(sold.purchase?.get("line_items[0][price]")).toBe("price_credits")
      expect(sold.purchase?.get("mode")).toBe("payment")
      expect(unset.purchase).toBeNull()
    })

    it("puts a product on sale only while it has a provider price", () => {
      const onSale = (env: Record<string, string>, appEnv: "dev" | "prod") =>
        readBillingSetup(createEnvReader(env), appEnv, API).products
      const stripe = { BILLING_PROVIDER: "stripe", ...STRIPE_KEYS }

      expect(onSale({ ...stripe, STRIPE_PRICE_CREDITS: "price_credits" }, "prod")).toEqual(PRODUCTS)
      expect(onSale(stripe, "prod")).toEqual([])
      expect(onSale({ BILLING_PROVIDER: "fake" }, "dev")).toEqual(PRODUCTS)
    })

    it("sells as merchant of record with BILLING_MANAGED_PAYMENTS=true, never with Stripe Tax", async () => {
      const managed = await sentForms({
        STRIPE_PRICE_CREDITS: "price_credits",
        BILLING_TAX: "true",
        BILLING_MANAGED_PAYMENTS: "true",
      })

      for (const form of [managed.checkout, managed.purchase!]) {
        expect(form.get("managed_payments[enabled]")).toBe("true")
        expect(form.has("automatic_tax[enabled]")).toBe(false)
      }
    })

    it("collects Stripe Tax and leaves Managed Payments off while the setting is unset, blank or false", async () => {
      for (const value of [undefined, "", "false"]) {
        const { checkout, purchase } = await sentForms({
          STRIPE_PRICE_CREDITS: "price_credits",
          BILLING_TAX: "true",
          ...(value === undefined ? {} : { BILLING_MANAGED_PAYMENTS: value }),
        })

        for (const form of [checkout, purchase!]) {
          expect(form.has("managed_payments[enabled]"), value).toBe(false)
          expect(form.get("automatic_tax[enabled]"), value).toBe("true")
        }
      }
    })

    it("stops start-up on a Managed Payments setting that is not true or false", () => {
      for (const value of ["yes", "1", "TRUE", " true"]) {
        const env = createEnvReader({ BILLING_MANAGED_PAYMENTS: value })

        expect(() => readBillingSetup(env, "prod", API)).toThrow(
          new BillingConfigError("BILLING_MANAGED_PAYMENTS must be true or false"),
        )
      }
    })

    it("sends a development purchase straight back to the app, and refuses a product it has no price for", async () => {
      const billing = readBillingSetup(createEnvReader({}), "dev", API).provider!
      const back = { successUrl: "https://app.example.com/done", cancelUrl: "https://a.example" }

      const sold = await billing.createPurchaseCheckout({ productId: CREDITS_PRODUCT_ID, ...back })
      const unknown = await billing.createPurchaseCheckout({ productId: "gold", ...back })

      expect(sold.ok && sold.value.url).toBe("https://app.example.com/done")
      expect(!unknown.ok && unknown.error.code).toBe("unknown_plan")
    })
  })

  it("answers a seat change in development with the asked quantity on the Pro plan", async () => {
    const result = await createFakeBilling("price_dev").updateQuantity({
      subscriptionId: "sub_dev",
      quantity: 4,
      idempotencyKey: "seats:1:4",
    })

    expect(result).toMatchObject({
      ok: true,
      value: { id: "sub_dev", quantity: 4, planId: "pro", priceId: "price_dev" },
    })
  })

  it("answers a subscription read in development with that subscription on the Pro plan", async () => {
    const result = await createFakeBilling("price_dev").readSubscription({
      subscriptionId: "sub_dev",
    })

    expect(result).toMatchObject({
      ok: true,
      value: { id: "sub_dev", planId: "pro", priceId: "price_dev" },
    })
  })

  it("answers a checkout read in development as finished", async () => {
    expect(await createFakeBilling("price_dev").readCheckout({ checkoutId: "cs_dev" })).toEqual({
      ok: true,
      value: { id: "cs_dev", status: CheckoutStatus.Complete, subscriptionId: null },
    })
  })

  describe("a subscription read after signed webhooks, as Stripe's current state", () => {
    const deliver = async (
      billing: ReturnType<typeof createFakeBilling>,
      input: Parameters<typeof subscriptionEvent>[0],
    ) => {
      const body = subscriptionEvent(input)
      const parsed = await billing.parseEvent(new TextEncoder().encode(body), {
        "stripe-signature": await stripeSignature(body),
      })
      expect(parsed.ok).toBe(true)
    }
    const read = (billing: ReturnType<typeof createFakeBilling>) =>
      billing.readSubscription({ subscriptionId: `sub_seen` })

    it("answers the newer event's subscription when an older one arrives after it", async () => {
      const billing = createFakeBilling(DEV_PRO_PRICE_ID)

      await deliver(billing, {
        reference: null,
        subscriptionId: `sub_seen`,
        status: `canceled`,
        createdAt: 1700000200,
      })
      await deliver(billing, {
        reference: null,
        subscriptionId: `sub_seen`,
        status: `active`,
        createdAt: 1700000100,
      })

      expect(await read(billing)).toMatchObject({
        ok: true,
        value: { status: SubscriptionStatus.Canceled },
      })
    })

    it("answers the later delivery when two events share a time", async () => {
      const billing = createFakeBilling(DEV_PRO_PRICE_ID)

      await deliver(billing, { reference: null, subscriptionId: `sub_seen`, status: `canceled` })
      await deliver(billing, { reference: null, subscriptionId: `sub_seen`, status: `past_due` })

      expect(await read(billing)).toMatchObject({
        ok: true,
        value: { status: SubscriptionStatus.PastDue },
      })
    })

    it("answers the fixed Pro subscription for one no event named", async () => {
      const billing = createFakeBilling(DEV_PRO_PRICE_ID)

      await deliver(billing, { reference: null, subscriptionId: `sub_other`, status: `canceled` })

      expect(await read(billing)).toMatchObject({
        ok: true,
        value: {
          id: `sub_seen`,
          status: SubscriptionStatus.Active,
          planId: `pro`,
          priceId: DEV_PRO_PRICE_ID,
        },
      })
    })
  })

  it("links a test key to Stripe's test dashboard and a live key to the live one", () => {
    expect(stripeDashboardUrl("sk_test_x")).toBe("https://dashboard.stripe.com/test")
    expect(stripeDashboardUrl("rk_test_x")).toBe("https://dashboard.stripe.com/test")
    expect(stripeDashboardUrl("sk_live_x")).toBe("https://dashboard.stripe.com")
    const env = createEnvReader({ BILLING_PROVIDER: "stripe", ...STRIPE_KEYS })
    expect(readBillingSetup(env, "prod", API).dashboardUrl).toBe(
      "https://dashboard.stripe.com/test",
    )
    expect(readBillingSetup(createEnvReader({}), "dev", API).dashboardUrl).toBeNull()
  })

  it("gives each development checkout, portal session and refund a version 7 id", async () => {
    const billing = createFakeBilling("price_dev")
    const url = "http://app.localhost/groups/g/billing"
    const checkout = await billing.createCheckout({
      planId: PRO_PLAN_ID,
      successUrl: url,
      cancelUrl: url,
      reference: "g",
    })
    const portal = await billing.createPortalSession({ customerId: "cus_fake", returnUrl: url })
    const payment = await billing.readLastPayment({ subscriptionId: "sub_dev" })
    if (!checkout.ok || !portal.ok || !payment.ok || payment.value === null) {
      throw new Error("expected a checkout, a portal session and a payment")
    }
    const refund = await billing.refundPayment({ paymentId: payment.value.id, idempotencyKey: "k" })
    if (!refund.ok) throw new Error("expected a refund")

    const ids = [
      ["cs_fake_", checkout.value.id],
      ["bps_fake_", portal.value.id],
      ["re_fake_", refund.value.id],
    ]
    for (const [prefix, id] of ids) {
      expect(id.startsWith(prefix)).toBe(true)
      expect(isUuid(id.slice(prefix.length), 7)).toBe(true)
    }
  })

  it("refunds the development payment once, and answers a retry with the same refund", async () => {
    const billing = createFakeBilling("price_dev", undefined, undefined, TEST_PAID_PLANS)
    const read = await billing.readLastPayment({ subscriptionId: "sub_dev" })
    if (!read.ok || read.value === null) throw new Error("expected a payment")
    expect(read.value.refunded).toBe(false)

    const key = "refund-key-1"
    const first = await billing.refundPayment({ paymentId: read.value.id, idempotencyKey: key })
    const retry = await billing.refundPayment({ paymentId: read.value.id, idempotencyKey: key })
    const other = await billing.refundPayment({ paymentId: read.value.id, idempotencyKey: "k2" })

    expect(first.ok).toBe(true)
    expect(retry).toEqual(first)
    expect(other).toMatchObject({ ok: false, error: { code: "provider_error" } })
    expect(await billing.readLastPayment({ subscriptionId: "sub_dev" })).toMatchObject({
      ok: true,
      value: { refunded: true, amountRefunded: TEST_PRO_PLAN.amount },
    })
  })

  it("charges and refunds the development payment at Pro's price, in Pro's currency", async () => {
    const yen = [{ ...TEST_PRO_PLAN, amount: 1200, currency: "JPY" }]
    const billing = createFakeBilling("price_dev", undefined, undefined, yen)

    const read = await billing.readLastPayment({ subscriptionId: "sub_dev" })
    if (!read.ok || read.value === null) throw new Error("expected a payment")
    const refund = await billing.refundPayment({ paymentId: read.value.id, idempotencyKey: "k" })

    expect(read.value).toMatchObject({ amount: 1200, currency: "JPY", decimals: 0 })
    expect(refund).toMatchObject({
      ok: true,
      value: { amount: 1200, currency: "JPY", decimals: 0 },
    })
  })

  it("answers the development payment from its payments port, refunds included", async () => {
    const paidAt = new Date("2026-09-20T08:00:00Z")
    const facts = new Map([
      ["sub_paying", { amount: 5400, paidAt, refunded: false }],
      ["sub_refunded", { amount: 8100, paidAt, refunded: true }],
    ])
    const billing = createFakeBilling("price_dev", (id) => Promise.resolve(facts.get(id) ?? null))

    // A trial has paid nothing yet.
    expect(await billing.readLastPayment({ subscriptionId: "sub_trial" })).toEqual({
      ok: true,
      value: null,
    })
    const paying = await billing.readLastPayment({ subscriptionId: "sub_paying" })
    expect(paying).toMatchObject({
      ok: true,
      value: { amount: 5400, paidAt, refunded: false, amountRefunded: 0 },
    })
    expect(await billing.readLastPayment({ subscriptionId: "sub_refunded" })).toMatchObject({
      ok: true,
      value: { amount: 8100, refunded: true, amountRefunded: 8100 },
    })
    // A refund gives back what was paid, not one seat.
    if (!paying.ok || paying.value === null) throw new Error("expected a payment")
    const refund = await billing.refundPayment({ paymentId: paying.value.id, idempotencyKey: "k" })
    expect(refund).toMatchObject({ ok: true, value: { amount: 5400 } })
  })

  it("answers a customer's first payment from its reader, and credits a balance once per key", async () => {
    const paidAt = new Date("2026-09-20T08:00:00Z")
    const first = { subscriptionId: "sub_1", amount: 5400, paidAt, refunded: false }
    const billing = createFakeBilling(
      "price_dev",
      undefined,
      undefined,
      undefined,
      undefined,
      (customerId) => Promise.resolve(customerId === "cus_1" ? first : null),
    )

    expect(await billing.readFirstPayment({ customerId: "cus_2" })).toEqual({
      ok: true,
      value: null,
    })
    const payment = await billing.readFirstPayment({ customerId: "cus_1" })
    expect(payment).toMatchObject({
      ok: true,
      value: { amount: 5400, paidAt, amountRefunded: 0, disputed: false, cardFingerprint: null },
    })
    // A refund made through this provider shows on the payment.
    await billing.refundPayment({ paymentId: "pi_fake_sub_1", idempotencyKey: "r" })
    expect(await billing.readFirstPayment({ customerId: "cus_1" })).toMatchObject({
      ok: true,
      value: { amountRefunded: 5400, refunded: true },
    })

    const credit = { customerId: "cus_1", amount: 900, currency: "eur", idempotencyKey: "k1" }
    const given = await billing.creditBalance(credit)
    expect(given).toMatchObject({ ok: true, value: { amount: 900, currency: "EUR", decimals: 2 } })
    expect(await billing.creditBalance(credit)).toEqual(given)
    expect(await billing.creditBalance({ ...credit, idempotencyKey: "k2" })).not.toEqual(given)
  })

  describe("a process that verifies no webhook, as the worker", () => {
    it("runs Stripe on the secret key and the Pro price alone", () => {
      const env = createEnvReader({
        BILLING_PROVIDER: "stripe",
        STRIPE_SECRET_KEY: "sk_test_x",
        STRIPE_PRICE_PRO: "price_placeholder",
      })

      const setup = readBillingSetup(env, "prod", WORKER)

      expect(setup.mode).toBe(BillingMode.Stripe)
      expect(setup.provider).not.toBeNull()
    })

    it("stops start-up when Stripe lacks the secret key or the Pro price, naming each", () => {
      const env = createEnvReader({ BILLING_PROVIDER: "stripe", STRIPE_WEBHOOK_SECRET: "whsec_x" })

      expect(() => readBillingSetup(env, "prod", WORKER)).toThrow(
        new BillingConfigError(
          "BILLING_PROVIDER=stripe needs STRIPE_SECRET_KEY, STRIPE_PRICE_PRO (see docs/billing.md)",
        ),
      )
    })

    it("never reads the webhook secret, even when it is set", () => {
      const env = createEnvReader({ BILLING_PROVIDER: "stripe", ...STRIPE_KEYS })
      const read: string[] = []
      const recording: EnvReader = {
        ...env,
        get: (name: string) => {
          read.push(name)
          return env.get(name)
        },
      }

      readBillingSetup(recording, "prod", WORKER)

      expect(read).toContain("STRIPE_SECRET_KEY")
      expect(read).not.toContain("STRIPE_WEBHOOK_SECRET")
    })

    it("holds no webhook secret, so its provider refuses every delivery", async () => {
      const env = createEnvReader({ BILLING_PROVIDER: "stripe", ...STRIPE_KEYS })
      const body = subscriptionEvent({ reference: null })

      const parsed = await readBillingSetup(env, "prod", WORKER).provider!.parseEvent(
        new TextEncoder().encode(body),
        { "stripe-signature": await stripeSignature(body, STRIPE_KEYS.STRIPE_WEBHOOK_SECRET) },
      )

      expect(parsed).toMatchObject({ ok: false, reason: "invalid_secret" })
    })
  })
})
