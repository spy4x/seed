/** The founding prices on sale, read once per page that shows a price (docs/billing.md). */
import { type BillingOffersResponse, type Plan, PLANS } from "@domain/billing"
import { type } from "arktype"
import type { Api } from "./api.ts"

export type SaleOffer = BillingOffersResponse["offers"][number]

const answer = type({
  offers: type({
    planId: `string`,
    places: `number.integer > 0`,
    remaining: `number.integer >= 0`,
  }).array(),
})

/**
 * The founding rates with a place left, of the plans in `plans` that have one. No rate in the
 * catalog asks nothing; a failed, slow or unreadable answer is none, so the page shows the regular
 * prices.
 */
export async function readFoundingOffers(
  api: Api,
  plans: readonly Plan[] = PLANS,
): Promise<SaleOffer[]> {
  if (!plans.some((plan) => plan.founding)) return []
  const { status, body } = await api.call(`GET`, `/api/billing/offers`)
  const read = answer(body)
  if (status !== 200 || read instanceof type.errors) return []
  return read.offers.filter((offer) =>
    offer.remaining > 0 && plans.some((plan) => plan.id === offer.planId && plan.founding)
  )
}
