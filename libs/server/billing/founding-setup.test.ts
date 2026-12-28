/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { BillingPeriod } from "@spy4x/billing"
import { createEnvReader } from "@spy4x/server/config"
import { type Plan, priceOf, PRO_PLAN_ID, yearlySavingOf } from "@domain/billing"
import { TEST_PLANS } from "../../domain/billing/test-plans.ts"
import { BillingConfigError, readBillingSetup } from "./setup.ts"

const PRO: Plan = {
  ...TEST_PLANS.find((plan) => plan.id === PRO_PLAN_ID)!,
  amount: 500,
  yearlyAmount: 5000,
  founding: { places: 100, amount: 300, yearlyAmount: 3000 },
}
const KEYS = {
  BILLING_PROVIDER: "stripe",
  STRIPE_SECRET_KEY: "sk_test_placeholder",
  STRIPE_WEBHOOK_SECRET: "whsec_placeholder",
  STRIPE_PRICE_PRO: "price_month",
  STRIPE_PRICE_PRO_YEARLY: "price_year",
}
const FOUNDING = {
  STRIPE_PRICE_PRO_FOUNDING: "price_founding_month",
  STRIPE_PRICE_PRO_FOUNDING_YEARLY: "price_founding_year",
}

function setup(env: Record<string, string>, plan: Plan = PRO, fetch?: typeof globalThis.fetch) {
  return readBillingSetup(createEnvReader(env), "prod", { webhooks: true, plans: [plan], fetch })
}

describe("a founding rate", () => {
  it("answers its own prices and saving when asked for", () => {
    expect(priceOf(PRO, BillingPeriod.Monthly)).toBe(500)
    expect(priceOf(PRO, BillingPeriod.Monthly, true)).toBe(300)
    expect(priceOf(PRO, BillingPeriod.Yearly, true)).toBe(3000)
    expect(yearlySavingOf(PRO)).toBe(1000)
    expect(yearlySavingOf(PRO, true)).toBe(600)
  })

  it("sends each period's founding price to Stripe, and the regular one without the offer", async () => {
    const prices: string[] = []
    const provider = setup({ ...KEYS, ...FOUNDING }, PRO, (_input, init) => {
      prices.push(new URLSearchParams(String(init?.body)).get("line_items[0][price]")!)
      return Promise.resolve(Response.json({ id: "cs_1", url: "https://checkout.stripe.com/c" }))
    }).provider!
    for (const period of [BillingPeriod.Monthly, BillingPeriod.Yearly]) {
      for (const offer of [undefined, "founding"]) {
        await provider.createCheckout({
          planId: PRO_PLAN_ID,
          period,
          offer,
          successUrl: "https://app.example.com/done",
          cancelUrl: "https://app.example.com/back",
        })
      }
    }

    expect(prices).toEqual([
      "price_month",
      "price_founding_month",
      "price_year",
      "price_founding_year",
    ])
  })

  it("stops start-up while a founding price is missing, naming it", () => {
    expect(() => setup(KEYS)).toThrow(
      "needs STRIPE_PRICE_PRO_FOUNDING, STRIPE_PRICE_PRO_FOUNDING_YEARLY",
    )
  })

  it("stops start-up on a founding price the catalog does not sell", () => {
    expect(() => setup({ ...KEYS, ...FOUNDING }, { ...PRO, founding: undefined })).toThrow(
      "STRIPE_PRICE_PRO_FOUNDING is set",
    )
  })

  it("stops start-up on a rate that cannot be sold", () => {
    const rate = PRO.founding!
    const broken: Plan[] = [
      { ...PRO, founding: { ...rate, places: -1 } },
      { ...PRO, founding: { ...rate, places: 1.5 } },
      { ...PRO, founding: { ...rate, amount: 500 } },
      { ...PRO, founding: { ...rate, amount: 0 } },
      { ...PRO, founding: { ...rate, yearlyAmount: 5000 } },
      { ...PRO, founding: { ...rate, yearlyAmount: null } },
      { ...PRO, subject: 2 },
    ]
    for (const plan of broken) {
      expect(() => setup({ BILLING_PROVIDER: "off" }, plan)).toThrow(BillingConfigError)
    }
    expect(() => setup({ BILLING_PROVIDER: "off" }, { ...PRO, founding: { ...rate, places: 0 } }))
      .not.toThrow()
  })
})
