/**
 * The places of a plan's founding rate ({@link Plan.founding}): who holds one and how many are left.
 *
 * @module
 */

/** A place held for one checkout until `deadline`, when the checkout expires too. */
export interface FoundingReservation {
  id: string
  deadline: Date
}

/** How long a checkout holds its place. Stripe takes no deadline under 30 minutes. */
export const FOUNDING_HOLD_MS = 40 * 60_000

export interface FoundingOffer {
  places: number
  remaining: number
}

/** How many of a plan's places are used: `taken` were subscribed to, `reserved` are only held. */
export interface FoundingCount {
  taken: number
  reserved: number
}

export interface FoundingPlaces {
  /** Holds a place for the group's checkout; `null` when it may not have one. */
  reserve(request: {
    planId: string
    places: number
    groupId: string
    /** The checkout's idempotency key: a retry with it gets the same deadline. */
    checkoutKey: string | null
  }): Promise<FoundingReservation | null>
  /** `false` when the place is gone: the checkout's URL must then not be given out. */
  recordCheckout(reservationId: string, checkoutId: string): Promise<boolean>
  /** Frees the place of a checkout the provider never opened. */
  release(reservation: FoundingReservation): Promise<void>
  /** What the group would get at checkout, its own held place counted as free; `null`: nothing. */
  offerFor(planId: string, places: number, groupId: string): Promise<FoundingOffer | null>
  /** The counts of every plan that has a place used, in one query. */
  counts(): Promise<Map<string, FoundingCount>>
}

/** `GET /api/billing/offers`: the founding rates on sale. */
export interface BillingOffersResponse {
  offers: (FoundingOffer & { planId: string })[]
}
