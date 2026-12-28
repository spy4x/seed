import { Hono, type MiddlewareHandler } from "hono"
import { type BillingOffersResponse, type FoundingPlaces, type Plan, PLANS } from "@domain/billing"

/**
 * The founding rates on sale, mounted at `/api/billing/offers` for the public website. No session,
 * and no group's data: only each plan's places and how many are left.
 */
export function createPublicBillingOffersRoute(
  read: () => Promise<BillingOffersResponse>,
  limit?: MiddlewareHandler,
): Hono {
  const app = new Hono()
  if (limit) app.use(`*`, limit)
  return app.get(`/`, async (c) => c.json(await read()))
}

/** Every plan with a founding rate; none with billing off (`founding` is then `null`). */
export function createPublicBillingOffersRead(
  founding: FoundingPlaces | null,
  plans: readonly Plan[] = PLANS,
): () => Promise<BillingOffersResponse> {
  return async () => {
    const sold = founding ? plans.filter((plan) => plan.founding) : []
    if (sold.length === 0) return { offers: [] }
    const counts = await founding!.counts()
    return {
      offers: sold.map((plan) => {
        const { places } = plan.founding!
        const count = counts.get(plan.id)
        const used = (count?.taken ?? 0) + (count?.reserved ?? 0)
        return { planId: plan.id, places, remaining: Math.max(0, places - used) }
      }),
    }
  }
}
