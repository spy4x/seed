/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import { SubscriptionStatus } from "@spy4x/billing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { effectivePlanId, FREE_PLAN_ID, personalReference, PRO_PLAN_ID } from "@domain/billing"
import { ADMIN_GROUP_NO_FILTER } from "@domain/groups"
import { PostgresBillingRepository } from "@server/billing/postgres-billing-repository.ts"
import { PostgresPersonalBillingRepository } from "@server/billing/personal-billing.ts"
import { createFakeBilling, FAKE_PRO_PRICE_ID } from "@server/billing/setup.ts"
import { adminGroupRows } from "@server/groups/admin-groups.ts"
import { PostgresGroupRepository } from "@server/groups/postgres-group-repository.ts"
import { createBillingWebhookRoute } from "../../apps/api/routes/billing-webhook.ts"
import { stripeSignature, subscriptionEvent } from "../../e2e/fixtures/billing.ts"
import { insertUser, withSchema } from "./group-team.ts"

const { Trialing, Active, PastDue, Canceled } = SubscriptionStatus
const day = (n: number) => new Date(Date.UTC(2024, 0, 1 + n))
const atTime = (n: number, seconds = 0) => new Date(Date.UTC(2024, 0, 1 + n, 0, 0, seconds))

function invoiceEvent(input: {
  type: "invoice.paid" | "invoice.payment_failed"
  eventId: string
  invoiceId: string
  subscriptionId: string
  customerId: string
  amountPaid: number
  amountDue: number
  createdAt: Date
  billingReason: "subscription_create" | "subscription_cycle"
}): string {
  return JSON.stringify({
    id: input.eventId,
    object: "event",
    api_version: "2026-09-30.endive",
    created: Math.floor(input.createdAt.getTime() / 1000),
    type: input.type,
    data: {
      object: {
        id: input.invoiceId,
        object: "invoice",
        billing_reason: input.billingReason,
        customer: input.customerId,
        currency: "eur",
        amount_paid: input.amountPaid,
        amount_due: input.amountDue,
        status: input.type === "invoice.paid" ? "paid" : "open",
        parent: {
          type: "subscription_details",
          subscription_details: { subscription: input.subscriptionId },
        },
      },
    },
  })
}

/** Deliver signed events while the provider already sees a later state. */
async function webhook(sql: postgres.Sql, personal = false) {
  const owner = await insertUser(sql)
  const groupId = uuidV7()
  if (!personal) await new PostgresGroupRepository(sql).create({ id: groupId, name: "Team" }, owner)
  const billing = new PostgresBillingRepository(sql)
  const fake = createFakeBilling(FAKE_PRO_PRICE_ID)
  let current = PastDue
  const route = createBillingWebhookRoute({
    provider: {
      ...fake,
      async readSubscription(request) {
        const read = await fake.readSubscription(request)
        if (!read.ok) return read
        return { ok: true, value: { ...read.value, status: current } }
      },
    },
    applyEvent: (event) => billing.applyEvent(event),
    applyDispute: (event) => billing.applyDispute(event),
    applyDisputeCharge: (disputeId, charge) => billing.applyDisputeCharge(disputeId, charge),
    log: () => {},
  })
  const post = async (body: string) => {
    const response = await route.request("/", {
      method: "POST",
      headers: { "stripe-signature": await stripeSignature(body) },
      body,
    })
    expect(response.status).toBe(200)
    return (await response.json()).outcome
  }
  return {
    groupId,
    billing,
    async get(lock?: postgres.TransactionSql) {
      if (!personal) return await billing.get(groupId, lock)
      const held = await new PostgresPersonalBillingRepository(sql).get(owner)
      return held && { ...held, groupId }
    },
    async send(n: number, status: string, now: SubscriptionStatus, subscriptionId = "sub_1") {
      current = now
      return await post(
        subscriptionEvent({
          reference: personal ? personalReference(owner) : groupId,
          eventId: `evt_${subscriptionId}_${n}`,
          type: "customer.subscription.updated",
          subscriptionId,
          createdAt: day(n).getTime() / 1000,
          status,
        }),
      )
    },
    async sendSubscription(input: {
      eventId: string
      type:
        | "customer.subscription.created"
        | "customer.subscription.updated"
        | "customer.subscription.deleted"
      status: string
      now: SubscriptionStatus
      at: Date
      subscriptionId?: string
      customerId?: string
    }) {
      current = input.now
      return await post(
        subscriptionEvent({
          reference: personal ? personalReference(owner) : groupId,
          eventId: input.eventId,
          type: input.type,
          subscriptionId: input.subscriptionId ?? "sub_1",
          customerId: input.customerId ?? "cus_1",
          createdAt: Math.floor(input.at.getTime() / 1000),
          status: input.status,
        }),
      )
    },
    async sendInvoice(input: {
      type: "invoice.paid" | "invoice.payment_failed"
      eventId: string
      invoiceId: string
      amountPaid: number
      amountDue: number
      at: Date
      billingReason: "subscription_create" | "subscription_cycle"
      subscriptionId?: string
      customerId?: string
    }) {
      return await post(
        invoiceEvent({
          ...input,
          subscriptionId: input.subscriptionId ?? "sub_1",
          customerId: input.customerId ?? "cus_1",
          createdAt: input.at,
        }),
      )
    },
  }
}

Deno.test("a late update cannot backdate grace before the failed payment", async () => {
  await withSchema(async (sql) => {
    const { send, get } = await webhook(sql)
    const start = Date.now()
    await send(42, "active", PastDue)
    const observed = await get()
    expect(observed).toMatchObject({ status: PastDue, everActive: true })
    expect(observed?.pastDueSince?.getTime()).toBeGreaterThanOrEqual(start)
    expect(observed?.pastDueSince?.getTime()).toBeLessThanOrEqual(Date.now())
    await send(44, "past_due", PastDue)
    expect(await send(44, "past_due", PastDue)).toBe("duplicate")
    await send(46, "past_due", PastDue)
    const held = await get()
    expect(held?.pastDueSince).toEqual(day(44))
    expect(effectivePlanId(held, new Date(day(51).getTime() - 1), 7)).toBe(PRO_PLAN_ID)
    expect(effectivePlanId(held, day(51), 7)).toBe(FREE_PLAN_ID)
  })
})

for (const personal of [false, true]) {
  Deno.test(`a retry delivered first cannot extend ${personal ? "personal" : "group"} grace`, async () => {
    await withSchema(async (sql) => {
      const { send, get } = await webhook(sql, personal)
      await send(42, "active", PastDue)
      await send(46, "past_due", PastDue)
      expect(await send(44, "past_due", PastDue)).toBe("stale")
      expect(await send(44, "past_due", PastDue)).toBe("duplicate")
      const held = await get()
      expect(held?.pastDueSince).toEqual(day(44))
      expect(effectivePlanId(held, new Date(day(51).getTime() - 1), 7)).toBe(PRO_PLAN_ID)
      expect(effectivePlanId(held, day(51), 7)).toBe(FREE_PLAN_ID)
      expect(await send(45, "past_due", Active)).toBe("stale")
      expect((await get())?.status).toBe(PastDue)
      expect((await get())?.pastDueSince).toEqual(day(44))
    })
  })
}

Deno.test("a recovery read as overdue separates two failures", async () => {
  await withSchema(async (sql) => {
    const { send, get } = await webhook(sql)
    await send(28, "active", Active)
    await send(30, "past_due", PastDue)
    await send(42, "active", PastDue)
    await send(44, "past_due", PastDue)
    expect((await get())?.pastDueSince).toEqual(day(44))
  })
})

Deno.test("a late recovery protects the current period even after a previous activation", async () => {
  await withSchema(async (sql) => {
    const { send, get } = await webhook(sql)
    await send(28, "active", Active)
    await send(46, "past_due", PastDue)
    expect(await send(42, "active", PastDue)).toBe("stale")
    await send(44, "past_due", PastDue)
    await send(30, "past_due", PastDue)
    expect((await get())?.pastDueSince).toEqual(day(44))
  })
})

Deno.test("a late recovery separates an old failure already held from a newer retry", async () => {
  await withSchema(async (sql) => {
    const { send, get } = await webhook(sql)
    await send(28, "active", Active)
    await send(30, "past_due", PastDue)
    await send(46, "past_due", PastDue)
    expect(await send(42, "active", PastDue)).toBe("stale")
    expect((await get())?.pastDueSince).toEqual(day(46))
    await send(44, "past_due", PastDue)
    expect((await get())?.pastDueSince).toEqual(day(44))
  })
})

Deno.test("a previous failure cannot shorten grace after recovery or on another subscription", async () => {
  await withSchema(async (sql) => {
    const { send, get } = await webhook(sql)
    await send(42, "active", Active)
    await send(44, "past_due", PastDue)
    await send(48, "active", Active)
    expect(await send(45, "past_due", PastDue)).toBe("stale")
    expect(await get()).toMatchObject({ status: Active, pastDueSince: null })
    await send(52, "past_due", PastDue)
    expect(await send(46, "past_due", PastDue)).toBe("stale")
    await send(50, "past_due", PastDue, "sub_old")
    expect((await get())?.pastDueSince).toEqual(day(52))
  })
})

Deno.test("a stale activation earns personal grace without reviving a canceled plan", async () => {
  await withSchema(async (sql) => {
    const { send, get } = await webhook(sql, true)
    await send(44, "past_due", PastDue)
    expect(await send(42, "active", PastDue)).toBe("stale")
    expect(await get()).toMatchObject({ status: PastDue, everActive: true, pastDueSince: day(44) })
    await send(48, "canceled", Canceled)
    await send(45, "active", Active)
    expect(await get()).toMatchObject({ status: Canceled, pastDueSince: null })
  })
})

Deno.test("an active read alone earns no grace for a trial", async () => {
  await withSchema(async (sql) => {
    const { send, get } = await webhook(sql)
    await send(42, "trialing", Active)
    expect((await get())?.status).toBe(Active)
    await send(44, "past_due", PastDue)
    await send(41, "active", PastDue, "sub_old")
    expect(effectivePlanId(await get(), day(44), 7)).toBe(FREE_PLAN_ID)
  })
})

for (const personal of [false, true]) {
  const scope = personal ? "personal" : "group"

  Deno.test(`a failed first ${scope} trial charge with zero invoice and temporary active gets no grace`, async () => {
    await withSchema(async (sql) => {
      const { sendInvoice, sendSubscription, get } = await webhook(sql, personal)
      await sendInvoice({
        type: "invoice.paid",
        eventId: "evt_in0",
        invoiceId: "in_create",
        amountPaid: 0,
        amountDue: 0,
        at: atTime(0),
        billingReason: "subscription_create",
      })
      await sendSubscription({
        eventId: "evt_created",
        type: "customer.subscription.created",
        status: "trialing",
        now: Trialing,
        at: atTime(0),
      })
      await sendSubscription({
        eventId: "evt_temp_active",
        type: "customer.subscription.updated",
        status: "active",
        now: Active,
        at: atTime(14, 0),
      })
      await sendSubscription({
        eventId: "evt_past_due",
        type: "customer.subscription.updated",
        status: "past_due",
        now: PastDue,
        at: atTime(14, 1),
      })
      await sendInvoice({
        type: "invoice.payment_failed",
        eventId: "evt_failed",
        invoiceId: "in_cycle_1",
        amountPaid: 0,
        amountDue: 1000,
        at: atTime(14, 1),
        billingReason: "subscription_cycle",
      })
      const held = await get()
      expect(held).toMatchObject({ status: PastDue, everActive: true, hasPaid: false })
      expect(effectivePlanId(held, atTime(14, 1), 7)).toBe(FREE_PLAN_ID)
      expect(effectivePlanId(held, atTime(15, 0), 7)).toBe(FREE_PLAN_ID)
    })
  })

  Deno.test(`a late zero invoice arriving after ${scope} past due still denies grace`, async () => {
    await withSchema(async (sql) => {
      const { sendInvoice, sendSubscription, get } = await webhook(sql, personal)
      await sendSubscription({
        eventId: "evt_created",
        type: "customer.subscription.created",
        status: "trialing",
        now: Trialing,
        at: atTime(0),
      })
      await sendSubscription({
        eventId: "evt_temp_active",
        type: "customer.subscription.updated",
        status: "active",
        now: Active,
        at: atTime(14, 0),
      })
      await sendSubscription({
        eventId: "evt_past_due",
        type: "customer.subscription.updated",
        status: "past_due",
        now: PastDue,
        at: atTime(14, 1),
      })
      await sendInvoice({
        type: "invoice.payment_failed",
        eventId: "evt_failed",
        invoiceId: "in_cycle_1",
        amountPaid: 0,
        amountDue: 1000,
        at: atTime(14, 1),
        billingReason: "subscription_cycle",
      })
      await sendInvoice({
        type: "invoice.paid",
        eventId: "evt_in0_late",
        invoiceId: "in_create",
        amountPaid: 0,
        amountDue: 0,
        at: atTime(0),
        billingReason: "subscription_create",
      })
      const held = await get()
      expect(held).toMatchObject({ status: PastDue, everActive: true, hasPaid: false })
      expect(effectivePlanId(held, atTime(14, 1), 7)).toBe(FREE_PLAN_ID)
    })
  })

  Deno.test(`a paid ${scope} trial conversion followed by a failed renewal keeps 7-day grace`, async () => {
    await withSchema(async (sql) => {
      const { sendInvoice, sendSubscription, get } = await webhook(sql, personal)
      await sendInvoice({
        type: "invoice.paid",
        eventId: "evt_in0",
        invoiceId: "in_create",
        amountPaid: 0,
        amountDue: 0,
        at: atTime(0),
        billingReason: "subscription_create",
      })
      await sendSubscription({
        eventId: "evt_created",
        type: "customer.subscription.created",
        status: "trialing",
        now: Trialing,
        at: atTime(0),
      })
      await sendSubscription({
        eventId: "evt_convert_active",
        type: "customer.subscription.updated",
        status: "active",
        now: Active,
        at: atTime(14, 0),
      })
      await sendInvoice({
        type: "invoice.paid",
        eventId: "evt_paid_1",
        invoiceId: "in_cycle_1",
        amountPaid: 1000,
        amountDue: 1000,
        at: atTime(14, 1),
        billingReason: "subscription_cycle",
      })
      await sendSubscription({
        eventId: "evt_renew_active",
        type: "customer.subscription.updated",
        status: "active",
        now: Active,
        at: atTime(44, 0),
      })
      await sendSubscription({
        eventId: "evt_renew_past_due",
        type: "customer.subscription.updated",
        status: "past_due",
        now: PastDue,
        at: atTime(44, 1),
      })
      await sendInvoice({
        type: "invoice.payment_failed",
        eventId: "evt_renew_failed",
        invoiceId: "in_cycle_2",
        amountPaid: 0,
        amountDue: 1000,
        at: atTime(44, 1),
        billingReason: "subscription_cycle",
      })
      const held = await get()
      expect(held).toMatchObject({ status: PastDue, everActive: true, hasPaid: true })
      expect(effectivePlanId(held, atTime(51, 0), 7)).toBe(PRO_PLAN_ID)
      expect(effectivePlanId(held, atTime(51, 1), 7)).toBe(FREE_PLAN_ID)
    })
  })

  Deno.test(`a late paid invoice arriving after ${scope} past due restores 7-day grace`, async () => {
    await withSchema(async (sql) => {
      const { sendInvoice, sendSubscription, get } = await webhook(sql, personal)
      await sendInvoice({
        type: "invoice.paid",
        eventId: "evt_in0",
        invoiceId: "in_create",
        amountPaid: 0,
        amountDue: 0,
        at: atTime(0),
        billingReason: "subscription_create",
      })
      await sendSubscription({
        eventId: "evt_created",
        type: "customer.subscription.created",
        status: "trialing",
        now: Trialing,
        at: atTime(0),
      })
      await sendSubscription({
        eventId: "evt_convert_active",
        type: "customer.subscription.updated",
        status: "active",
        now: Active,
        at: atTime(14, 0),
      })
      await sendSubscription({
        eventId: "evt_renew_past_due",
        type: "customer.subscription.updated",
        status: "past_due",
        now: PastDue,
        at: atTime(44, 1),
      })
      await sendInvoice({
        type: "invoice.paid",
        eventId: "evt_paid_late",
        invoiceId: "in_cycle_1",
        amountPaid: 1000,
        amountDue: 1000,
        at: atTime(14, 1),
        billingReason: "subscription_cycle",
      })
      const held = await get()
      expect(held).toMatchObject({ status: PastDue, everActive: true, hasPaid: true })
      expect(effectivePlanId(held, atTime(51, 0), 7)).toBe(PRO_PLAN_ID)
      expect(effectivePlanId(held, atTime(51, 1), 7)).toBe(FREE_PLAN_ID)
    })
  })
}

Deno.test("a replacement trial subscription does not inherit grace from an earlier paid subscription", async () => {
  await withSchema(async (sql) => {
    const { sendInvoice, sendSubscription, get } = await webhook(sql)
    await sendSubscription({
      eventId: "evt_sub1_created",
      type: "customer.subscription.created",
      status: "active",
      now: Active,
      at: atTime(0),
      subscriptionId: "sub_1",
    })
    await sendInvoice({
      type: "invoice.paid",
      eventId: "evt_sub1_paid",
      invoiceId: "in_sub1_1",
      amountPaid: 1000,
      amountDue: 1000,
      at: atTime(0),
      billingReason: "subscription_cycle",
      subscriptionId: "sub_1",
    })
    await sendSubscription({
      eventId: "evt_sub1_canceled",
      type: "customer.subscription.deleted",
      status: "canceled",
      now: Canceled,
      at: atTime(30),
      subscriptionId: "sub_1",
    })
    await sendInvoice({
      type: "invoice.paid",
      eventId: "evt_sub2_zero",
      invoiceId: "in_sub2_0",
      amountPaid: 0,
      amountDue: 0,
      at: atTime(40),
      billingReason: "subscription_create",
      subscriptionId: "sub_2",
    })
    await sendSubscription({
      eventId: "evt_sub2_trial",
      type: "customer.subscription.created",
      status: "trialing",
      now: Trialing,
      at: atTime(40),
      subscriptionId: "sub_2",
    })
    await sendSubscription({
      eventId: "evt_sub2_active",
      type: "customer.subscription.updated",
      status: "active",
      now: Active,
      at: atTime(54, 0),
      subscriptionId: "sub_2",
    })
    await sendSubscription({
      eventId: "evt_sub2_past_due",
      type: "customer.subscription.updated",
      status: "past_due",
      now: PastDue,
      at: atTime(54, 1),
      subscriptionId: "sub_2",
    })
    const held = await get()
    expect(held).toMatchObject({
      providerSubscriptionId: "sub_2",
      status: PastDue,
      everActive: true,
      hasPaid: false,
    })
    expect(effectivePlanId(held, atTime(54, 1), 7)).toBe(FREE_PLAN_ID)
  })
})

Deno.test("billing.get locks the subscription row inside a transaction alongside receipt evidence", async () => {
  await withSchema(async (sql) => {
    const { sendInvoice, sendSubscription, billing, groupId } = await webhook(sql)
    await sendInvoice({
      type: "invoice.paid",
      eventId: "evt_in0",
      invoiceId: "in_create",
      amountPaid: 0,
      amountDue: 0,
      at: atTime(0),
      billingReason: "subscription_create",
    })
    await sendSubscription({
      eventId: "evt_created",
      type: "customer.subscription.created",
      status: "trialing",
      now: Trialing,
      at: atTime(0),
    })
    await sendSubscription({
      eventId: "evt_active",
      type: "customer.subscription.updated",
      status: "active",
      now: Active,
      at: atTime(14, 0),
    })
    await sendSubscription({
      eventId: "evt_past_due",
      type: "customer.subscription.updated",
      status: "past_due",
      now: PastDue,
      at: atTime(14, 1),
    })
    const locked = await sql.begin((tx) => billing.get(groupId, tx))
    expect(locked).toMatchObject({ status: PastDue, everActive: true, hasPaid: false })
  })
})

Deno.test("admin groups reports Free after a failed first trial charge and Pro during paid renewal grace", async () => {
  await withSchema(async (sql) => {
    const nowMs = Date.now()
    const hoursAgo = (h: number) => new Date(nowMs - h * 60 * 60 * 1000)

    const failedTrial = await webhook(sql)
    await failedTrial.sendInvoice({
      type: "invoice.paid",
      eventId: "evt_ft_in0",
      invoiceId: "in_ft_0",
      amountPaid: 0,
      amountDue: 0,
      at: hoursAgo(14 * 24),
      billingReason: "subscription_create",
      subscriptionId: "sub_ft",
      customerId: "cus_ft",
    })
    await failedTrial.sendSubscription({
      eventId: "evt_ft_trial",
      type: "customer.subscription.created",
      status: "trialing",
      now: Trialing,
      at: hoursAgo(14 * 24),
      subscriptionId: "sub_ft",
      customerId: "cus_ft",
    })
    await failedTrial.sendSubscription({
      eventId: "evt_ft_active",
      type: "customer.subscription.updated",
      status: "active",
      now: Active,
      at: hoursAgo(2),
      subscriptionId: "sub_ft",
      customerId: "cus_ft",
    })
    await failedTrial.sendSubscription({
      eventId: "evt_ft_pd",
      type: "customer.subscription.updated",
      status: "past_due",
      now: PastDue,
      at: hoursAgo(1),
      subscriptionId: "sub_ft",
      customerId: "cus_ft",
    })

    const failedRenewal = await webhook(sql)
    await failedRenewal.sendInvoice({
      type: "invoice.paid",
      eventId: "evt_fr_in0",
      invoiceId: "in_fr_0",
      amountPaid: 0,
      amountDue: 0,
      at: hoursAgo(44 * 24),
      billingReason: "subscription_create",
      subscriptionId: "sub_fr",
      customerId: "cus_fr",
    })
    await failedRenewal.sendSubscription({
      eventId: "evt_fr_trial",
      type: "customer.subscription.created",
      status: "trialing",
      now: Trialing,
      at: hoursAgo(44 * 24),
      subscriptionId: "sub_fr",
      customerId: "cus_fr",
    })
    await failedRenewal.sendSubscription({
      eventId: "evt_fr_conv",
      type: "customer.subscription.updated",
      status: "active",
      now: Active,
      at: hoursAgo(30 * 24),
      subscriptionId: "sub_fr",
      customerId: "cus_fr",
    })
    await failedRenewal.sendInvoice({
      type: "invoice.paid",
      eventId: "evt_fr_paid",
      invoiceId: "in_fr_1",
      amountPaid: 1000,
      amountDue: 1000,
      at: hoursAgo(30 * 24 - 1 / 3600),
      billingReason: "subscription_cycle",
      subscriptionId: "sub_fr",
      customerId: "cus_fr",
    })
    await failedRenewal.sendSubscription({
      eventId: "evt_fr_active",
      type: "customer.subscription.updated",
      status: "active",
      now: Active,
      at: hoursAgo(2),
      subscriptionId: "sub_fr",
      customerId: "cus_fr",
    })
    await failedRenewal.sendSubscription({
      eventId: "evt_fr_pd",
      type: "customer.subscription.updated",
      status: "past_due",
      now: PastDue,
      at: hoursAgo(1),
      subscriptionId: "sub_fr",
      customerId: "cus_fr",
    })

    const rows = adminGroupRows(sql)
    const { groups } = await rows.list(ADMIN_GROUP_NO_FILTER, 50, 7)
    expect(groups.find((g) => g.id === failedTrial.groupId)?.planId).toBe(FREE_PLAN_ID)
    expect((await rows.find(failedTrial.groupId, 7))?.group.planId).toBe(FREE_PLAN_ID)
    expect(groups.find((g) => g.id === failedRenewal.groupId)?.planId).toBe(PRO_PLAN_ID)
    expect((await rows.find(failedRenewal.groupId, 7))?.group.planId).toBe(PRO_PLAN_ID)
  })
})
