import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { Hono } from "hono"
import {
  type BillingErrorCode,
  type BillingEvent,
  BillingEventType,
  BillingPeriod,
  type BillingProvider,
  type DisputeEvent,
  SubscriptionStatus,
} from "@spy4x/billing"
import type { BillingApplyOutcome } from "@domain/billing"
import type { APIContext } from "../_types.ts"
import { createFakeBilling, FAKE_PRO_PRICE_ID } from "@server/billing/setup.ts"
import {
  DEV_PRO_YEARLY_PRICE_ID,
  stripeSignature,
  subscriptionEvent,
} from "../../../e2e/fixtures/billing.ts"
import { type BillingWebhookDependencies, createBillingWebhookRoute } from "./billing-webhook.ts"

const groupId = "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111002"

function webhook(
  {
    enabled = true,
    apply,
    applyDispute = () => Promise.resolve(),
    applyDisputeCharge = () => Promise.resolve(),
    provider = (fake) => fake,
  }: {
    enabled?: boolean
    apply?: (event: BillingEvent) => Promise<BillingApplyOutcome>
    applyDispute?: BillingWebhookDependencies["applyDispute"]
    applyDisputeCharge?: BillingWebhookDependencies["applyDisputeCharge"]
    /** Changes the development provider, such as its subscription read. */
    provider?: (fake: Required<BillingProvider>) => BillingProvider
  } = {},
) {
  const applied: BillingEvent[] = []
  const disputes: DisputeEvent[] = []
  const logged: string[] = []
  const details: unknown[] = []
  const app = new Hono<APIContext>()
  app.route(
    "/webhooks/billing",
    createBillingWebhookRoute({
      provider: enabled ? provider(createFakeBilling(FAKE_PRO_PRICE_ID)) : null,
      applyDispute: (event: DisputeEvent) => {
        disputes.push(event)
        return applyDispute(event)
      },
      applyDisputeCharge,
      applyEvent: (event) => {
        applied.push(event)
        return apply ? apply(event) : Promise.resolve("applied")
      },
      log: (message, detail) => {
        logged.push(message)
        details.push(detail)
      },
    }),
  )
  const post = (body: string, signature: string | null) =>
    app.request("http://local/webhooks/billing", {
      method: "POST",
      headers: signature === null ? {} : { "stripe-signature": signature },
      body,
    })
  return { applied, disputes, logged, details, post }
}

const DISPUTE_BODY = JSON.stringify({
  id: `evt_open`,
  type: `charge.dispute.created`,
  created: 1800000000,
  api_version: `2026-09-30.endive`,
  data: {
    object: {
      id: `du_1`,
      charge: `ch_1`,
      status: `needs_response`,
      amount: 4900,
      currency: `eur`,
      evidence_details: { due_by: 1800100000 },
    },
  },
})
const PAID_AT = new Date(`2026-11-03T09:30:00Z`)

/** Posts a signed dispute and answers what the webhook did, in order. */
async function postDispute(
  { failing, ...patch }: {
    /** The write that fails: the dispute's or its charge's. */
    failing?: `store` | `fill`
    readCharge?: BillingProvider["readCharge"]
  } = {},
) {
  const steps: string[] = []
  const step = (name: string, line: string) => {
    steps.push(line)
    return name === failing ? Promise.reject(new Error(`No database`)) : Promise.resolve()
  }
  const { readCharge } = {
    readCharge: ({ chargeId }: { chargeId: string }) =>
      Promise.resolve({
        ok: true as const,
        value: { id: chargeId, customerId: `cus_1`, createdAt: PAID_AT },
      }),
    ...patch,
  }
  const { post, logged, details } = webhook({
    provider: (fake) => ({
      ...fake,
      readCharge: readCharge && ((request) => {
        steps.push(`read ${request.chargeId}`)
        return readCharge(request)
      }),
    }),
    applyDispute: (event) => step(`store`, `store ${event.disputeId}`),
    applyDisputeCharge: (disputeId, { customerId, createdAt }) =>
      step(`fill`, `fill ${disputeId} ${customerId} ${createdAt.toISOString()}`),
  })
  const response = await post(DISPUTE_BODY, await stripeSignature(DISPUTE_BODY))
  return { response, steps, logged, details }
}

describe("the billing webhook", () => {
  it("stores only verified disputes and never reads a subscription or applies a plan", async () => {
    let reads = 0
    const { applied, disputes, post } = webhook({
      provider: (fake) => ({
        ...fake,
        readSubscription(input) {
          reads++
          return fake.readSubscription(input)
        },
      }),
    })
    const body = DISPUTE_BODY
    expect((await post(body, null)).status).toBe(400)
    const wrong = body.replace(`endive`, `basil`)
    expect((await post(wrong, await stripeSignature(wrong))).status).toBe(500)
    expect(disputes).toEqual([])
    expect((await post(body, await stripeSignature(body))).status).toBe(200)
    expect(disputes).toEqual([{
      id: `evt_open`,
      occurredAt: new Date(1800000000000),
      phase: `created`,
      disputeId: `du_1`,
      chargeId: `ch_1`,
      paymentIntentId: null,
      status: `needs_response`,
      evidenceDueBy: new Date(1800100000000),
      disputedAmount: { amount: 4900, currency: `EUR`, decimals: 2 },
    }])
    expect(reads).toBe(0)
    expect(applied).toEqual([])
  })

  it("stores a dispute first, then whose charge it is and when it was made", async () => {
    const { response, steps, logged } = await postDispute()

    expect(response.status).toBe(200)
    expect(steps).toEqual([`store du_1`, `read ch_1`, `fill du_1 cus_1 ${PAID_AT.toISOString()}`])
    expect(logged).toEqual([])
  })

  /** The failures, as `readCharge` answers them; every message holds a detail no log may show. */
  const failed = (code: BillingErrorCode, status: number | null) => () =>
    Promise.resolve({
      ok: false as const,
      error: { code, status, message: `Customer jane@example.com` },
    })
  const chargeFailures = {
    "no answer": [failed(`network_error`, null), 500],
    "a rate limit": [failed(`provider_error`, 429), 500],
    "a 500": [failed(`provider_error`, 500), 500],
    "a 503": [failed(`provider_error`, 503), 500],
    "a throw": [() => Promise.reject(new Error(`Customer jane@example.com`)), 500],
    "a 401": [failed(`provider_error`, 401), 200],
    "a 403": [failed(`provider_error`, 403), 200],
    "a 404": [failed(`provider_error`, 404), 200],
    "an unreadable answer": [failed(`malformed_response`, null), 200],
    "a refused request": [failed(`invalid_request`, null), 200],
  } as const
  for (const [failure, [readCharge, status]] of Object.entries(chargeFailures)) {
    it(`keeps a dispute, logs and answers ${status} when its charge read ends in ${failure}`, async () => {
      const { response, steps, logged, details } = await postDispute({ readCharge })

      expect(response.status).toBe(status)
      expect(steps).toEqual([`store du_1`, `read ch_1`])
      expect(logged).toEqual([`error: billing disputed charge could not be read`])
      expect(details).toMatchObject([{ eventId: `evt_open`, disputeId: `du_1` }])
      expect(JSON.stringify(details)).not.toContain(`jane@example.com`)
    })
  }

  it("stores a dispute when the provider cannot read charges", async () => {
    const { response, steps, logged } = await postDispute({ readCharge: undefined })

    expect(response.status).toBe(200)
    expect(steps).toEqual([`store du_1`])
    expect(logged).toEqual([])
  })

  it("reads no charge for a dispute it could not store", async () => {
    const { response, steps } = await postDispute({ failing: `store` })

    expect(response.status).toBe(500)
    expect(steps).toEqual([`store du_1`])
  })

  it("asks for a dispute again when its charge could not be stored", async () => {
    const { response, logged, details } = await postDispute({ failing: `fill` })

    expect(response.status).toBe(500)
    expect(logged).toEqual([`error: billing disputed charge failed to apply`])
    expect(details).toEqual([{ eventId: `evt_open`, disputeId: `du_1` }])
  })

  it("applies a signed subscription event for the group its checkout named", async () => {
    const { applied, logged, post } = webhook()
    const body = subscriptionEvent({ eventId: "evt_1", reference: groupId })

    const response = await post(body, await stripeSignature(body))

    expect(response.status).toBe(200)
    expect(logged).toEqual([])
    expect(applied).toHaveLength(1)
    expect(applied[0]).toMatchObject({
      id: "evt_1",
      type: BillingEventType.SubscriptionCreated,
      subscription: { reference: groupId, planId: "pro", status: SubscriptionStatus.Active },
    })
  })

  // https://github.com/spy4x/seed/issues/2641
  it("applies the end date of a portal cancellation that leaves the period-end flag off", async () => {
    const { applied, post } = webhook()
    const body = subscriptionEvent({ reference: groupId, cancelAt: 1682288167 })

    const response = await post(body, await stripeSignature(body))

    expect(response.status).toBe(200)
    expect(applied).toMatchObject([
      { subscription: { cancelAtPeriodEnd: false, cancelAt: new Date(1682288167 * 1000) } },
    ])
  })

  it(`logs only a fixed error for each unsigned, forged, stale or tampered delivery`, async () => {
    const body = subscriptionEvent({ reference: groupId })
    const forged = await stripeSignature(body, "whsec_someone_else")
    const old = await stripeSignature(body, undefined, Math.floor(Date.now() / 1000) - 3600)
    const tampered = await stripeSignature(body)

    const deliveries = [
      [body, null],
      [body, forged],
      [body, old],
      [body.replace("active", "canceled"), tampered],
    ] as const
    for (const [payload, signature] of deliveries) {
      const { applied, logged, details, post } = webhook()
      const response = await post(payload, signature)
      expect(response.status).toBe(400)
      expect(applied).toEqual([])
      expect(logged).toEqual([`error: billing webhook signature rejected`])
      expect(details).toEqual([undefined])
    }
  })

  it("answers a signed body it cannot read with 200, so the provider stops sending it", async () => {
    const { applied, post } = webhook()
    const body = JSON.stringify({ id: "evt_2", type: "customer.subscription.created" })

    const response = await post(body, await stripeSignature(body))

    expect(response.status).toBe(200)
    expect(applied).toEqual([])
  })

  it("answers 500 to an event from an endpoint on another API release and logs both releases", async () => {
    const { applied, logged, details, post } = webhook()
    const body = subscriptionEvent({ reference: groupId })
      .replace(`"2026-09-30.endive"`, `"2025-03-31.basil"`)

    const response = await post(body, await stripeSignature(body))

    expect(response.status).toBe(500)
    expect(applied).toEqual([])
    expect(logged).toHaveLength(1)
    expect(logged[0]).toMatch(/^error: /)
    expect(String(details[0])).toContain(`2025-03-31.basil`)
    expect(String(details[0])).toContain(`.endive`)
  })

  it("answers a signed event of a kind it does not handle with 200 and applies nothing", async () => {
    const { applied, disputes, post } = webhook()
    const body = subscriptionEvent({ reference: groupId, type: "customer.created" })

    const response = await post(body, await stripeSignature(body))

    expect(response.status).toBe(200)
    expect(disputes).toEqual([])
    expect(applied).toEqual([])
  })

  it("answers 500 when the event could not be applied, so the provider sends it again", async () => {
    const { post } = webhook({ apply: () => Promise.reject(new Error("database down")) })
    const body = subscriptionEvent({ reference: groupId })

    const response = await post(body, await stripeSignature(body))

    expect(response.status).toBe(500)
  })

  it("reads the billing period from the price the event bills, never from anything else", async () => {
    const { applied, post } = webhook()
    const yearly = subscriptionEvent({ reference: groupId, priceId: DEV_PRO_YEARLY_PRICE_ID })
    const monthly = subscriptionEvent({ reference: groupId })

    await post(yearly, await stripeSignature(yearly))
    await post(monthly, await stripeSignature(monthly))

    expect(applied.map((event) => "subscription" in event && event.subscription))
      .toMatchObject([
        { planId: "pro", priceId: DEV_PRO_YEARLY_PRICE_ID, period: BillingPeriod.Yearly },
        { planId: "pro", period: BillingPeriod.Monthly },
      ])
  })

  it("logs an event for a price no plan maps to, with no plan or period, and answers 200", async () => {
    const { applied, logged, post } = webhook({ apply: () => Promise.resolve("unknown_price") })
    const body = subscriptionEvent({ reference: groupId, priceId: "price_nobody_sells" })

    const response = await post(body, await stripeSignature(body))

    expect(response.status).toBe(200)
    expect("subscription" in applied[0] && applied[0].subscription).toMatchObject({
      planId: null,
      priceId: "price_nobody_sells",
    })
    expect("subscription" in applied[0] && applied[0].subscription).not.toHaveProperty("period")
    expect(logged).toEqual(["warn: billing event bills a price no plan maps to"])
  })

  for (
    const [outcome, message] of [
      [
        "canceling",
        "error: billing refused a paying subscription; the worker cancels and refunds it",
      ],
      [
        "refused",
        "error: billing refused a paying subscription that nothing cancels; cancel it in Stripe",
      ],
    ] as const
  ) {
    it(`logs a ${outcome} subscription as an error naming it and answers 200`, async () => {
      const { logged, details, post } = webhook({ apply: () => Promise.resolve(outcome) })
      const body = subscriptionEvent({ reference: groupId })

      const response = await post(body, await stripeSignature(body))

      expect(response.status).toBe(200)
      expect(logged).toEqual([message])
      const { id, data } = JSON.parse(body)
      expect(details).toEqual([{ eventId: id, subscriptionId: data.object.id }])
    })
  }

  it("logs nothing for a stale event", async () => {
    const { logged, post } = webhook({ apply: () => Promise.resolve("stale") })
    const body = subscriptionEvent({ reference: groupId })

    expect((await post(body, await stripeSignature(body))).status).toBe(200)
    expect(logged).toEqual([])
  })

  it("logs a purchase that names no group of this app as a warning and answers 200", async () => {
    const event: BillingEvent = {
      id: "evt_purchase",
      type: BillingEventType.PurchaseCompleted,
      occurredAt: new Date("2026-12-01T10:00:00Z"),
      purchase: {
        checkoutId: "cs_1",
        productId: "credits",
        quantity: 1,
        customerId: null,
        paymentId: "pi_1",
        reference: null,
        amount: 500,
        currency: "eur",
        decimals: 2,
      },
    }
    const { logged, details, post } = webhook({
      apply: () => Promise.resolve("ignored"),
      provider: (fake) => ({ ...fake, parseEvent: () => Promise.resolve({ ok: true, event }) }),
    })

    const response = await post("{}", "t=1,v1=unchecked")

    expect(response.status).toBe(200)
    expect(logged).toEqual(["warn: billing purchase names no group"])
    expect(details).toEqual([{ eventId: "evt_purchase", checkoutId: "cs_1" }])
  })

  describe("re-reading the subscription from the provider", () => {
    const statusOf = (event: BillingEvent) => "subscription" in event && event.subscription.status
    const read = (answer: BillingProvider["readSubscription"]) =>
      webhook({ provider: (fake) => ({ ...fake, readSubscription: answer }) })

    it("applies the subscription the provider reads, not the event's copy", async () => {
      const { applied, post } = read((request) =>
        Promise.resolve({
          ok: true,
          value: {
            id: request.subscriptionId,
            customerId: `cus_read`,
            status: SubscriptionStatus.PastDue,
            planId: `pro`,
            priceId: FAKE_PRO_PRICE_ID,
            currentPeriodEnd: null,
            cancelAtPeriodEnd: false,
            trialEnd: null,
            quantity: 3,
            reference: groupId,
          },
        })
      )
      const body = subscriptionEvent({ eventId: `evt_read`, reference: groupId })

      const response = await post(body, await stripeSignature(body))

      expect(response.status).toBe(200)
      expect(applied).toHaveLength(1)
      expect(applied[0]).toMatchObject({
        id: `evt_read`,
        subscription: { customerId: `cus_read`, status: SubscriptionStatus.PastDue, quantity: 3 },
      })
    })

    it("ends on the provider's current state when an older event arrives after a newer one", async () => {
      const { applied, post } = webhook()
      const canceled = subscriptionEvent({
        reference: groupId,
        status: `canceled`,
        createdAt: 1700000200,
      })
      const active = subscriptionEvent({
        reference: groupId,
        status: `active`,
        createdAt: 1700000100,
      })

      await post(canceled, await stripeSignature(canceled))
      await post(active, await stripeSignature(active))

      expect(applied.map(statusOf)).toEqual([
        SubscriptionStatus.Canceled,
        SubscriptionStatus.Canceled,
      ])
    })

    it("answers 500 and applies nothing when the provider refuses the read", async () => {
      const { applied, logged, post } = read(() =>
        Promise.resolve({
          ok: false,
          error: { code: `provider_error`, message: `Stripe answered 500`, status: 500 },
        })
      )
      const body = subscriptionEvent({ reference: groupId })

      const response = await post(body, await stripeSignature(body))

      expect(response.status).toBe(500)
      expect(applied).toEqual([])
      expect(logged).toEqual([`error: billing subscription could not be read`])
    })

    it("answers 500 and applies nothing when the read throws", async () => {
      const { applied, logged, post } = read(() => Promise.reject(new Error(`network down`)))
      const body = subscriptionEvent({ reference: groupId })

      const response = await post(body, await stripeSignature(body))

      expect(response.status).toBe(500)
      expect(applied).toEqual([])
      expect(logged).toEqual([`error: billing subscription could not be read`])
    })

    it("applies the event's copy when the provider cannot read a subscription", async () => {
      const { applied, post } = webhook({
        provider: ({ readSubscription: _, ...fake }) => fake,
      })
      const body = subscriptionEvent({ reference: groupId, status: `past_due` })

      const response = await post(body, await stripeSignature(body))

      expect(response.status).toBe(200)
      expect(applied.map(statusOf)).toEqual([SubscriptionStatus.PastDue])
    })

    it("reads no subscription for a payment event", async () => {
      let reads = 0
      const { applied, post } = webhook({
        provider: (fake) => ({
          ...fake,
          readSubscription: (request) => {
            reads++
            return fake.readSubscription(request)
          },
        }),
      })
      const body = JSON.stringify({
        id: `evt_paid`,
        object: `event`,
        api_version: `2026-09-30.endive`,
        created: 1700000100,
        type: `invoice.paid`,
        data: {
          object: {
            id: `in_paid`,
            object: `invoice`,
            customer: `cus_Na6dX7aXxi11N4`,
            currency: `eur`,
            amount_paid: 900,
            amount_due: 900,
            parent: {
              type: `subscription_details`,
              subscription_details: { subscription: `sub_1MowQVLkdIwHu7ixeRlqHVzs` },
            },
          },
        },
      })

      const response = await post(body, await stripeSignature(body))

      expect(response.status).toBe(200)
      expect(applied).toHaveLength(1)
      expect(reads).toBe(0)
    })
  })

  it("answers 404 and reads nothing while billing is off", async () => {
    const { applied, post } = webhook({ enabled: false })
    const body = subscriptionEvent({ reference: groupId })

    const response = await post(body, await stripeSignature(body))

    expect(response.status).toBe(404)
    expect(applied).toEqual([])
  })
})
