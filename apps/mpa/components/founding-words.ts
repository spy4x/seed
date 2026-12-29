/** A plan's price as the website's sentences name it, for the founding cards and their question. */
import { BillingPeriod, FOUNDING_HOLD_MS, type Plan, PLANS, priceOf } from "@domain/billing"
import { textDirection, type Translator } from "@spy4x/platform/universal/i18n"
import { formatMoney } from "@spy4x/platform/universal/money-core"
import type { SaleOffer } from "../founding.ts"

/** "$3 a month", or per member for a plan billed that way. */
export function periodPrice(
  t: Translator<string>,
  plan: Plan,
  period: BillingPeriod,
  founding: boolean,
): string {
  const yearly = period === BillingPeriod.Yearly
  const key = plan.perSeat
    ? (yearly ? `Founding.memberYear` : `Founding.memberMonth`)
    : (yearly ? `Founding.year` : `Founding.month`)
  const price = formatMoney(priceOf(plan, period, founding)!, plan.currency, t.language, {
    trailingZeroDisplay: `stripIfInteger`,
  })
  // Isolated, or a right-to-left sentence moves the currency sign away from its number.
  return t.t(key, {
    price: textDirection(t.language) === `rtl` ? `\u2066${price}\u2069` : price,
  })
}

/** The "What is the founding price?" question for the plan `offer` is on. */
export function foundingFaq(t: Translator<string>, offer: SaleOffer) {
  const plan = PLANS.find((candidate) => candidate.id === offer.planId)!
  const prices = (founding: boolean) => {
    const month = periodPrice(t, plan, BillingPeriod.Monthly, founding)
    return plan.yearlyAmount === null ? month : t.t(`Founding.either`, {
      month,
      year: periodPrice(t, plan, BillingPeriod.Yearly, founding),
    })
  }
  return {
    id: `faq-founding`,
    question: t.t(`Founding.faqQuestion`),
    answerText: t.t(`Founding.faqAnswer`, {
      places: offer.places,
      price: prices(true),
      regular: prices(false),
      minutes: FOUNDING_HOLD_MS / 60_000,
    }),
  }
}
