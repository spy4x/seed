/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { BillingEventType, createStripeBilling, SubscriptionStatus } from "@spy4x/billing"
import {
  DEV_PRO_PRICE_ID,
  DEV_WEBHOOK_SECRET,
  proWebhook,
  purchaseEvent,
  stripeSignature,
  subscriptionEvent,
  subscriptionWebhook,
} from "./billing.ts"

Deno.test("subscriptionEvent is signed so that the Stripe adapter accepts it as the event it names", async () => {
  const stripe = createStripeBilling({
    secretKey: "sk_test_unused",
    webhookSecret: DEV_WEBHOOK_SECRET,
    plans: [{ planId: "pro", priceId: DEV_PRO_PRICE_ID }],
    fetch: () => Promise.reject(new Error("no network")),
  })
  const body = subscriptionEvent({
    eventId: "evt_9",
    reference: "group-1",
    type: "customer.subscription.updated",
    status: "past_due",
  })

  const parsed = await stripe.parseEvent(new TextEncoder().encode(body), {
    "Stripe-Signature": await stripeSignature(body),
  })

  expect(parsed).toMatchObject({
    ok: true,
    event: {
      id: "evt_9",
      type: BillingEventType.SubscriptionUpdated,
      subscription: { reference: "group-1", planId: "pro", status: 3 },
    },
  })
})

Deno.test("purchaseEvent is signed so that the Stripe adapter reads the paid purchase it names", async () => {
  const stripe = createStripeBilling({
    secretKey: "sk_test_unused",
    webhookSecret: DEV_WEBHOOK_SECRET,
    plans: [{ planId: "pro", priceId: DEV_PRO_PRICE_ID }],
    fetch: () => Promise.reject(new Error("no network")),
  })
  const body = purchaseEvent({ reference: "group-1", checkoutId: "cs_test_9", quantity: 3 })

  const parsed = await stripe.parseEvent(new TextEncoder().encode(body), {
    "Stripe-Signature": await stripeSignature(body),
  })

  expect(parsed).toMatchObject({
    ok: true,
    event: {
      type: BillingEventType.PurchaseCompleted,
      purchase: {
        reference: "group-1",
        checkoutId: "cs_test_9",
        productId: "credits",
        quantity: 3,
      },
    },
  })
})

Deno.test("proWebhook puts its group on Pro with a subscription no other call shares", async () => {
  const stripe = createStripeBilling({
    secretKey: "sk_test_unused",
    webhookSecret: DEV_WEBHOOK_SECRET,
    plans: [{ planId: "pro", priceId: DEV_PRO_PRICE_ID }],
    fetch: () => Promise.reject(new Error("no network")),
  })
  const read = async (groupId: string) => {
    const { headers, data } = await proWebhook(groupId)
    return await stripe.parseEvent(new TextEncoder().encode(data), {
      "Stripe-Signature": headers["stripe-signature"],
    })
  }

  const first = await read("group-1")
  const second = await read("group-2")

  expect(first).toMatchObject({
    ok: true,
    event: {
      subscription: { reference: "group-1", planId: "pro", status: SubscriptionStatus.Active },
    },
  })
  const ids = [first, second].map((parsed) => {
    const { subscription } =
      (parsed as unknown as { event: { subscription: Record<string, string> } })
        .event
    return [subscription.id, subscription.customerId]
  })
  expect(ids[0][0]).not.toBe(ids[1][0])
  expect(ids[0][1]).not.toBe(ids[1][1])
})

Deno.test("subscriptionWebhook dates each event later than the last and keys it to its group", async () => {
  const groupId = `0190aaaa-bbbb-7ccc-8ddd-eeeeffff0001`
  const id = groupId.replaceAll(`-`, ``)

  const bodies = []
  for (const status of [`active`, `canceled`, `past_due`] as const) {
    bodies.push(JSON.parse((await subscriptionWebhook(groupId, status)).data))
  }

  expect(bodies[1].created).toBeGreaterThan(bodies[0].created)
  expect(bodies[2].created).toBeGreaterThan(bodies[1].created)
  expect(bodies.map((body) => body.type)).toEqual([
    `customer.subscription.created`,
    `customer.subscription.deleted`,
    `customer.subscription.created`,
  ])
  expect(bodies.map((body) => body.data.object.status)).toEqual([`active`, `canceled`, `past_due`])
  for (const body of bodies) {
    expect(body.data.object.id).toBe(`sub_${id}`)
    expect(body.data.object.customer).toBe(`cus_${id}`)
  }
})
