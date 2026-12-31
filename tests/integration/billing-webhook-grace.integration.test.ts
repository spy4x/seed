/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import { SubscriptionStatus } from "@spy4x/billing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { effectivePlanId, FREE_PLAN_ID, personalReference, PRO_PLAN_ID } from "@domain/billing"
import { PostgresBillingRepository } from "@server/billing/postgres-billing-repository.ts"
import { PostgresPersonalBillingRepository } from "@server/billing/personal-billing.ts"
import { createFakeBilling, FAKE_PRO_PRICE_ID } from "@server/billing/setup.ts"
import { PostgresGroupRepository } from "@server/groups/postgres-group-repository.ts"
import { createBillingWebhookRoute } from "../../apps/api/routes/billing-webhook.ts"
import { stripeSignature, subscriptionEvent } from "../../e2e/fixtures/billing.ts"
import { insertUser, withSchema } from "./group-team.ts"

const { Active, PastDue, Canceled } = SubscriptionStatus
const day = (n: number) => new Date(Date.UTC(2024, 0, 1 + n))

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
  return {
    async get() {
      if (!personal) return await billing.get(groupId)
      const held = await new PostgresPersonalBillingRepository(sql).get(owner)
      return held && { ...held, groupId }
    },
    async send(n: number, status: string, now: SubscriptionStatus, subscriptionId = "sub_1") {
      current = now
      const body = subscriptionEvent({
        reference: personal ? personalReference(owner) : groupId,
        eventId: `evt_${subscriptionId}_${n}`,
        type: "customer.subscription.updated",
        subscriptionId,
        createdAt: day(n).getTime() / 1000,
        status,
      })
      const response = await route.request("/", {
        method: "POST",
        headers: { "stripe-signature": await stripeSignature(body) },
        body,
      })
      expect(response.status).toBe(200)
      return (await response.json()).outcome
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
