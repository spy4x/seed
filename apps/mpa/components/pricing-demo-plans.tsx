import type { JSX } from "preact"
import {
  BillingPeriod,
  FREE_PLAN_ID,
  isGroupPlan,
  type Plan,
  PLANS,
  priceOf,
  PRO_PLAN_ID,
  yearlySavingOf,
} from "@domain/billing"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { BillingInterval, PlanCard, type PricingPlan, PricingTable } from "@spy4x/preact-ui/billing"
import { Button } from "@spy4x/preact-ui/button"
import { Notice } from "@spy4x/preact-ui/notice"
import { code, useSite } from "../use-site.tsx"
import { Band } from "./band.tsx"
import { SectionIntro } from "./section-intro.tsx"
import { periodPrice } from "./founding-words.ts"
import type { SaleOffer } from "../founding.ts"
import { sitePrice } from "@ui/blog/site-price.ts"

/**
 * The website's words for the demo's plans, by plan id, as keys of the `site` catalog: the plan
 * catalog (`PLANS`) is the app's data, in English. A plan with no entry here, as when a product
 * changes `PLANS`, shows its catalog's own words.
 */
const PLAN_TEXT: Readonly<Record<string, { description: string; features: readonly string[] }>> = {
  [FREE_PLAN_ID]: {
    description: `DemoPlan.freeDescription`,
    features: [
      `DemoPlan.freeNotes`,
      `DemoPlan.freeMembers`,
      `DemoPlan.freeFiles`,
      `DemoPlan.freeGroups`,
    ],
  },
  [PRO_PLAN_ID]: {
    description: `DemoPlan.proDescription`,
    features: [
      `DemoPlan.proBilled`,
      `DemoPlan.proNotes`,
      `DemoPlan.proFiles`,
      `DemoPlan.proMembers`,
      `DemoPlan.proRoles`,
    ],
  },
}

/**
 * The demo app's plans, read from its catalog (`catalog`, `PLANS` unless a test passes another): a
 * product that changes `PLANS` changes this list. Only group plans are listed: a plan a person pays
 * for has no screen to buy it on yet. A plan with a trial says so first. A plan sold yearly too gets a second
 * entry, `<id>-yearly`, which turns on the table's own Monthly/Yearly toggle; a free plan then
 * carries no interval, so it shows under both.
 */
export function demoPlans(t: Translator<string>, catalog: readonly Plan[] = PLANS): PricingPlan[] {
  const plans = catalog.filter(isGroupPlan)
  const toggled = plans.some((plan) => plan.yearlyAmount !== null)
  return plans.flatMap((plan) => {
    const text = PLAN_TEXT[plan.id]
    const features = text && text.features.length === plan.features.length
      ? text.features.map((key) => t.t(key))
      : plan.features
    const monthly: PricingPlan = {
      id: plan.id,
      name: plan.name,
      amount: plan.amount,
      currency: plan.currency,
      interval: toggled && plan.amount === 0 ? undefined : BillingInterval.Month,
      description: text ? t.t(text.description) : plan.description,
      features: plan.trialDays > 0
        ? [t.t(`DemoPlans.trial`, { count: plan.trialDays }), ...features]
        : [...features],
      highlighted: plan.amount > 0,
      unit: plan.perSeat ? t.t(`DemoPlans.member`) : undefined,
    }
    return plan.yearlyAmount === null ? [monthly] : [monthly, {
      ...monthly,
      id: `${plan.id}-yearly`,
      amount: plan.yearlyAmount,
      interval: BillingInterval.Year,
    }]
  })
}

/**
 * One sentence per plan sold both ways that saves money yearly: both prices and the saving, in the
 * page's markup, so a reader and a search engine see them without touching the toggle.
 */
export function demoSavings(t: Translator<string>, catalog: readonly Plan[] = PLANS): string[] {
  return catalog.filter(isGroupPlan).flatMap((plan) => {
    const saving = yearlySavingOf(plan)
    if (plan.yearlyAmount === null || saving === 0) return []
    const money = (amount: number) =>
      sitePrice(amount, plan.currency, t.language, { trailingZeroDisplay: `stripIfInteger` })
    return [t.t(plan.perSeat ? `Pricing.savingMember` : `Pricing.saving`, {
      plan: plan.name,
      monthly: money(plan.amount),
      yearly: money(plan.yearlyAmount),
      saving: money(saving),
    })]
  })
}

/**
 * The plans as cards while a founding price is on sale: both periods at once, the regular price
 * struck beside the founding one, and the places left. The table with its period toggle has no
 * struck price.
 */
function FoundingCards(
  { planHeading, offers }: { planHeading: 3 | 5; offers: readonly SaleOffer[] },
): JSX.Element {
  const { t, href } = useSite()
  const words = demoPlans(t)
  return (
    <div
      class="grid gap-6 md:grid-cols-2 md:grid-rows-[auto_1fr_auto]"
      data-analytics-submit="pricing-plan"
      data-analytics-field="planId"
    >
      {PLANS.filter(isGroupPlan).map((plan) => {
        const offer = offers.find((candidate) => candidate.planId === plan.id)
        const { description, features = [] } = words.find((entry) => entry.id === plan.id)!
        const free = plan.amount === 0
        const founding = offer !== undefined
        const yearly = plan.yearlyAmount !== null
        const price = (period: BillingPeriod, rate = founding) => periodPrice(t, plan, period, rate)
        const orYear = (rate: boolean) =>
          t.t(`Founding.orYear`, { price: price(BillingPeriod.Yearly, rate) })
        return (
          <PlanCard
            key={plan.id}
            subgrid
            headingLevel={planHeading}
            planName={plan.name}
            description={description}
            price={free
              ? sitePrice(0, plan.currency, t.language, { trailingZeroDisplay: `stripIfInteger` })
              : price(BillingPeriod.Monthly)}
            priceNote={!free && yearly ? orYear(founding) : undefined}
            compare={offer && {
              price: sitePrice(
                priceOf(plan, BillingPeriod.Monthly)!,
                plan.currency,
                t.language,
                { trailingZeroDisplay: `stripIfInteger` },
              ),
              priceNote: yearly
                ? sitePrice(plan.yearlyAmount!, plan.currency, t.language, {
                  trailingZeroDisplay: `stripIfInteger`,
                })
                : undefined,
              label: t.t(`Founding.regular`),
              showLabel: true,
              note: t.t(`Founding.offer`, { count: offer.remaining, places: offer.places }),
            }}
            features={offer ? [...features, t.t(`Founding.kept`)] : features}
            highlighted={!free}
            showRecommendation
            labels={{ recommendation: t.t(`DemoPlans.recommended`) }}
            notes={
              <form method="post" action={href(`/pricing`)}>
                <input type="hidden" name="planId" value={plan.id} />
                <Button
                  type="submit"
                  class="w-full"
                  variant={free ? `outline` : `primary`}
                  aria-label={t.t(`DemoPlans.chooseName`, { name: plan.name })}
                >
                  {t.t(`DemoPlans.choose`)}
                </Button>
              </form>
            }
          />
        )
      })}
    </div>
  )
}

/**
 * The plans under their heading: the note that they are an example, the saving sentences, the
 * table, the line on where a plan is changed and the line that prices include tax. Each plan's button is a form that posts to
 * `/pricing` in the page's language, which opens the demo as a guest account, so it works without
 * JavaScript. The plan names sit at `planHeading`.
 */
function DemoPlansTable(
  { planHeading, offers = [] }: { planHeading: 3 | 5; offers?: readonly SaleOffer[] },
): JSX.Element {
  const { t, href, rich } = useSite()
  return (
    <>
      <Notice title={t.t(`DemoPlans.noticeTitle`)}>{rich(`DemoPlans.notice`, { code })}</Notice>
      {offers.length > 0 ? <FoundingCards planHeading={planHeading} offers={offers} /> : (
        <>
          {demoSavings(t).map((sentence) => (
            <p key={sentence} data-e2e="pricing-saving">{sentence}</p>
          ))}
          {/* The table draws its own forms: `/analytics.js` counts a submit inside this wrapper. */}
          <div data-analytics-submit="pricing-plan" data-analytics-field="planId">
            <PricingTable
              plans={demoPlans(t)}
              action={href(`/pricing`)}
              headingLevel={planHeading}
              labels={{
                choose: t.t(`DemoPlans.choose`),
                // The name starts with the visible text, so speech input ("click Try in the demo")
                // finds the button, and the plan tells the buttons apart.
                chooseName: (name) => t.t(`DemoPlans.chooseName`, { name }),
                highlighted: t.t(`DemoPlans.recommended`),
              }}
            />
          </div>
        </>
      )}
      <p class="text-sm text-muted">{t.t(`DemoPlans.start`)}</p>
      <p class="text-sm text-muted">{t.t(`DemoPlans.tax`)}</p>
    </>
  )
}

/**
 * The demo app's plans as an example of the billing Seed ships, under the billing section of
 * `/features` (`#demo-plans`), so Seed's own `/pricing` names no price but Seed's.
 */
export function FeatureDemoPlans(
  { offers }: { offers?: readonly SaleOffer[] },
): JSX.Element {
  const { t } = useSite()
  return (
    <div
      id="demo-plans"
      class="flex flex-col gap-6 border-t border-subtle pt-8"
      data-e2e="demo-plans"
    >
      <div class="flex flex-col gap-2">
        <p class="font-mono text-sm font-medium text-primary">{t.t(`DemoPlans.eyebrow`)}</p>
        <h4 class="text-lg font-semibold tracking-tight text-balance lg:text-xl">
          {t.t(`DemoPlans.title`)}
        </h4>
      </div>
      <DemoPlansTable planHeading={5} offers={offers} />
    </div>
  )
}

/**
 * The plans as a band of their own, for a product's `/pricing`: Seed's own site draws
 * `FeatureDemoPlans` on `/features` instead, and a product built on Seed puts
 * `<PricingDemoPlans />` back on its pricing page to sell its own plans
 * (docs/start-a-product.md, "Your own plans on /pricing").
 */
export function PricingDemoPlans(
  { offers }: { offers?: readonly SaleOffer[] },
): JSX.Element {
  const { t } = useSite()
  return (
    <Band tone="alt" id="demo-plans" labelledBy="demo-plans-title">
      <div class="flex flex-col gap-8">
        <SectionIntro
          id="demo-plans-title"
          eyebrow={t.t(`DemoPlans.eyebrow`)}
          title={t.t(`DemoPlans.title`)}
        />
        <DemoPlansTable planHeading={3} offers={offers} />
      </div>
    </Band>
  )
}
