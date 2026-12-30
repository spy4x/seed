import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { renderToString } from "preact-render-to-string"
import { PRO_PLAN_ID } from "@domain/billing"
import { BillingInterval, PricingTable } from "@spy4x/preact-ui/billing"
import { siteTranslator } from "../languages.ts"
import { SiteLanguage } from "../use-site.tsx"
import { demoPlans, demoSavings, PricingDemoPlans } from "./pricing-demo-plans.tsx"
import { TEST_PLANS, TEST_USER_PLAN } from "../../../libs/domain/billing/test-plans.ts"

const t = siteTranslator(`en`)

/** The test catalog with Pro sold yearly too, at $40 against $4 a month, as Pursekin sells it. */
const YEARLY = TEST_PLANS.map((plan) =>
  plan.id === PRO_PLAN_ID ? { ...plan, amount: 400, yearlyAmount: 4000, currency: `USD` } : plan
)

describe("demoPlans", () => {
  it("lists one monthly entry per plan when no plan sells yearly", () => {
    const plans = demoPlans(t, TEST_PLANS)

    expect(plans.map((plan) => [plan.id, plan.interval])).toEqual(
      TEST_PLANS.map((plan) => [plan.id, BillingInterval.Month]),
    )
  })

  it("adds a yearly entry for a plan sold yearly and shows the free plan under both", () => {
    const plans = demoPlans(t, YEARLY)

    expect(plans.map((plan) => [plan.id, plan.interval, plan.amount])).toEqual([
      [`free`, undefined, 0],
      [PRO_PLAN_ID, BillingInterval.Month, 400],
      [`${PRO_PLAN_ID}-yearly`, BillingInterval.Year, 4000],
    ])
  })

  it("gives the free plan its four per-group lines in German, not the English fallback", () => {
    const free = demoPlans(siteTranslator(`de`), TEST_PLANS).find((plan) => plan.id === `free`)

    expect(free?.features).toEqual([
      `Bis zu 10 Notizen pro Gruppe`,
      `Bis zu 3 Mitglieder pro Gruppe`,
      `100 Dateien, 200 MB pro Gruppe`,
      `Bis zu 3 Free-Gruppen pro Person`,
    ])
  })

  it("lists no plan a person pays for, nor its saving", () => {
    const personal = { ...TEST_USER_PLAN, amount: 500, yearlyAmount: 4000 }
    const catalog = [...TEST_PLANS, personal]

    expect(demoPlans(t, catalog).map((plan) => plan.id)).toEqual(TEST_PLANS.map((plan) => plan.id))
    expect(demoSavings(t, catalog)).toEqual([])
  })

  it("turns on the table's own Monthly/Yearly toggle, monthly first", () => {
    const html = renderToString(<PricingTable plans={demoPlans(t, YEARLY)} />)

    expect(html).toContain(`data-pricing-interval="month"`)
    expect(html).toContain(`data-pricing-interval="year"`)
    expect(html.indexOf(`data-pricing-interval="month"`)).toBeLessThan(
      html.indexOf(`data-pricing-interval="year"`),
    )
  })
})

describe("demoSavings", () => {
  it("labels both prices and the saving per member only for per-seat plans", () => {
    expect(demoSavings(t, YEARLY)).toEqual([
      `Pro costs $4 a month or $40 a year per member. Each member saves $8 compared with paying monthly.`,
    ])
    expect(demoSavings(t, YEARLY.map((plan) => ({ ...plan, perSeat: false })))).toEqual([
      `Pro costs $4 a month or $40 a year: $8 less than paying monthly.`,
    ])
  })

  it("says nothing when no plan sells yearly or the year saves nothing", () => {
    const even = YEARLY.map((plan) =>
      plan.id === PRO_PLAN_ID ? { ...plan, yearlyAmount: 4800 } : plan
    )

    expect(demoSavings(t, TEST_PLANS)).toEqual([])
    expect(demoSavings(t, even)).toEqual([])
  })
})

describe("PricingDemoPlans", () => {
  it("says under the plans that their prices include tax", () => {
    const html = renderToString(
      <SiteLanguage language="en">
        <PricingDemoPlans />
      </SiteLanguage>,
    )

    expect(html).toContain(
      `<p class="text-sm text-muted">Prices include VAT and sales tax where they apply.</p>`,
    )
  })
})
