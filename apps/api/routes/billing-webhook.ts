import { Hono } from "hono"
import type { BillingEvent, BillingProvider, Charge, DisputeEvent } from "@spy4x/billing"
import { readBoundedBody } from "@spy4x/net/bounded-body"
import type { BillingApplyOutcome } from "@domain/billing"
import type { SubscriptionHistory } from "@server/billing/subscription-store.ts"
import type { APIContext } from "../_types.ts"
import { errorResponse } from "../services/error-response.ts"

/** The largest webhook body read. Stripe's events are a few KiB; this leaves room and no more. */
export const MAX_WEBHOOK_BODY_BYTES = 512 * 1024

export interface BillingWebhookDependencies {
  /** `null` when billing is off: the route answers 404 and reads nothing. */
  provider: BillingProvider | null
  /** Stores the event id and applies the event in one transaction. */
  applyEvent(event: BillingEvent & SubscriptionHistory): Promise<BillingApplyOutcome>
  applyDispute(event: DisputeEvent): Promise<void>
  /** Fills in the customer and the payment date of a stored dispute that lacks them. */
  applyDisputeCharge(disputeId: string, charge: Charge): Promise<void>
  log: (message: string, detail?: unknown) => void
}

/**
 * The provider's webhook, mounted at `/api/webhooks/billing`. It takes no session: the signature is
 * the only proof, and it is checked before the body is parsed.
 *
 * - A bad or missing signature, or one outside the time window: 400, nothing applied.
 * - A verified event this app does not handle, or a body it cannot read: 200, so the provider stops
 *   sending it.
 * - A verified event this app handles, sent by an endpoint on another API release: 500, nothing
 *   applied, and an error log naming both releases, so the provider retries and flags the endpoint.
 * - A verified subscription event: the subscription is read again from the provider, and that
 *   answer is applied instead of the event's copy, since events arrive out of order and some never
 *   arrive. The event's own status dates payments and failures. A provider without
 *   `readSubscription` applies the event's copy. A read that fails or throws: 500, nothing
 *   applied, so the provider retries.
 * - A verified event: applied once (a repeat changes nothing), to the group or the person its
 *   subscription belongs to, then 200. One that belongs to neither is logged as a warning, also
 *   200. A canceled, incomplete or paused one on a price no plan maps to applies too and puts the
 *   group on Free. A trialing, active or past-due one on such a price is logged, also 200: its
 *   status applies, but it changes no plan, so the subscription the group or person holds keeps
 *   its plan and any other one gets none. A paying one the group or person does not get, because
 *   another one pays already or the group has a new owner, is logged as an error, also 200: the
 *   message says whether the worker cancels and refunds it or the operator has to cancel it.
 * - A verified paid one-time purchase: recorded once for the group it names, then 200. One that
 *   names no group of this app is logged as a warning, also 200, and nothing is recorded.
 * - A verified dispute: record the transition without changing anyone's plan, then read its charge
 *   from the provider for the customer and the payment date. The dispute stays recorded whatever
 *   that read answers. No answer, 429, a 5xx or a throw: an error log and 500, so the provider's
 *   retry fills them in. Any other refusal or an unreadable answer: an error log and 200, since a
 *   retry would get the same. A provider without `readCharge` fills in nothing.
 * - A failure while applying: 500, so the provider retries; nothing of it was kept, except a
 *   dispute whose charge could not be stored.
 */
export function createBillingWebhookRoute(
  dependencies: BillingWebhookDependencies,
): Hono<APIContext> {
  return new Hono<APIContext>().post("/", async (c) => {
    const provider = dependencies.provider
    if (!provider) return errorResponse(c, `not_found`, { message: "Billing is off" })
    let body: Uint8Array
    try {
      body = await readBoundedBody(c.req.raw, { maxBytes: MAX_WEBHOOK_BODY_BYTES })
    } catch {
      return errorResponse(c, `bad_request`, { message: "Body unreadable or too large" })
    }
    const parsed = await provider.parseEvent(body, c.req.raw.headers)
    if (!parsed.ok) {
      if (parsed.reason === "unsupported_api_version") {
        dependencies.log(
          "error: billing webhook from an endpoint on another API release",
          parsed.message,
        )
        return errorResponse(c, `internal`, { message: "Not applied" })
      }
      if (parsed.reason === "malformed_payload") {
        dependencies.log("warn: billing webhook with an unreadable payload", parsed.message)
        return c.json({ received: true })
      }
      dependencies.log(`error: billing webhook signature rejected`)
      return errorResponse(c, `bad_request`, { message: "Signature rejected" })
    }
    if (parsed.dispute) {
      const { id: eventId, disputeId, chargeId } = parsed.dispute
      try {
        await dependencies.applyDispute(parsed.dispute)
      } catch {
        dependencies.log("error: billing dispute failed to apply", eventId)
        return errorResponse(c, `internal`, { message: `Not applied` })
      }
      if (!provider.readCharge) return c.json({ received: true })
      const read = await provider.readCharge({ chargeId }).catch(() => ({
        ok: false as const,
        error: { code: `network_error` as const, status: null },
      }))
      if (!read.ok) {
        // No message: the provider's own words can name the customer.
        const { code, status } = read.error
        dependencies.log(`error: billing disputed charge could not be read`, {
          eventId,
          disputeId,
          code,
          status,
        })
        const temporary = code === `network_error` || status === 429 ||
          (status !== null && status >= 500)
        return temporary
          ? errorResponse(c, `internal`, { message: `Not applied` })
          : c.json({ received: true })
      }
      try {
        await dependencies.applyDisputeCharge(disputeId, read.value)
        return c.json({ received: true })
      } catch {
        dependencies.log(`error: billing disputed charge failed to apply`, { eventId, disputeId })
        return errorResponse(c, `internal`, { message: `Not applied` })
      }
    }
    if (parsed.event === null) return c.json({ received: true })
    let event: BillingEvent & SubscriptionHistory = parsed.event
    if ("subscription" in event && provider.readSubscription) {
      const subscriptionId = event.subscription.id
      const read = await provider.readSubscription({ subscriptionId }).catch((error: unknown) => ({
        ok: false as const,
        error: { message: error instanceof Error ? error.message : String(error) },
      }))
      if (!read.ok) {
        dependencies.log(`error: billing subscription could not be read`, {
          eventId: event.id,
          subscriptionId,
          message: read.error.message,
        })
        return errorResponse(c, `internal`, { message: `Not applied` })
      }
      event = { ...event, eventStatus: event.subscription.status, subscription: read.value }
    }
    try {
      const outcome = await dependencies.applyEvent(event)
      if (outcome === "ignored" && "subscription" in event) {
        dependencies.log("warn: billing event names no group or person", event.id)
      }
      if (outcome === "ignored" && "purchase" in event) {
        dependencies.log("warn: billing purchase names no group", {
          eventId: event.id,
          checkoutId: event.purchase.checkoutId,
        })
      }
      if (outcome === "bought_twice" && "purchase" in event) {
        dependencies.log("error: billing plan was bought twice; refund this payment in Stripe", {
          eventId: event.id,
          checkoutId: event.purchase.checkoutId,
        })
      }
      if (outcome === "founding_unreserved" && "subscription" in event) {
        dependencies.log(
          "error: billing founding subscription had no place reserved; it is counted past the limit",
          { eventId: event.id, subscriptionId: event.subscription.id },
        )
      }
      if (outcome === "unknown_price" && "subscription" in event) {
        dependencies.log("warn: billing event bills a price no plan maps to", {
          eventId: event.id,
          priceId: event.subscription.priceId,
        })
      }
      if (outcome === "canceling" && "subscription" in event) {
        dependencies.log(
          "error: billing refused a paying subscription; the worker cancels and refunds it",
          { eventId: event.id, subscriptionId: event.subscription.id },
        )
      }
      if (outcome === "refused" && "subscription" in event) {
        dependencies.log(
          "error: billing refused a paying subscription that nothing cancels; cancel it in Stripe",
          { eventId: event.id, subscriptionId: event.subscription.id },
        )
      }
      return c.json({ received: true, outcome })
    } catch (error) {
      dependencies.log("error: billing event failed to apply", error)
      return errorResponse(c, `internal`, { message: "Not applied" })
    }
  })
}
