/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import type postgres from "postgres"
import {
  BillingEventType,
  type BillingProvider,
  type CheckoutRequest,
  CheckoutStatus,
  type Subscription,
  type SubscriptionEvent,
  SubscriptionStatus,
} from "@spy4x/billing"
import {
  BillingCheckoutCommand,
  BillingError,
  BillingPeriod,
  type Plan,
  PRO_PLAN_ID,
} from "@domain/billing"
import { readAdminBillingFigures, readAdminBillingRecord } from "@server/billing/admin-billing.ts"
import { PostgresFoundingPlaces } from "@server/billing/founding-places.ts"
import { releaseFoundingPlaces } from "@server/billing/founding-releases.ts"
import { PostgresBillingRepository } from "@server/billing/postgres-billing-repository.ts"
import { TEST_PLANS } from "../../libs/domain/billing/test-plans.ts"
import {
  type BillingHandlerDependencies,
  createBillingCheckoutHandler,
} from "../../apps/api/features/billing/handlers.ts"
import { createPublicBillingOffersRead } from "../../apps/api/routes/billing-offers.ts"
import { team, withSchema } from "./group-team.ts"

/**
 * The founding rate against a real Postgres built from schema.sql: who gets a place, when it is
 * freed and when it is kept for good. Needs "DB_HOST", "DB_USER", "DB_PASS" and "DB_NAME"
 * (`test:integration:throwaway`).
 */

const { Active, Canceled, Trialing } = SubscriptionStatus
const NOW = new Date("2026-10-01T10:00:00Z")
const LATER = new Date(NOW.getTime() + 60 * 60_000)

const plansWith = (places: number): Plan[] =>
  TEST_PLANS.map((plan) =>
    plan.id === PRO_PLAN_ID
      ? { ...plan, founding: { places, amount: 1, yearlyAmount: null } }
      : plan
  )

/** A provider whose checkouts and subscriptions the test sets. */
function scripted() {
  const requests: CheckoutRequest[] = []
  const state = {
    refuse: false,
    checkout: CheckoutStatus.Expired as CheckoutStatus,
    subscription: Active as SubscriptionStatus,
    subscriptionId: "sub_paid",
    checkouts: new Map<string, CheckoutStatus>(),
    payment: null as null | "paid" | "refunded" | "unavailable",
    /** Runs while the job asks the provider. */
    whileReading: async () => {},
  }
  const provider = {
    createCheckout(request: CheckoutRequest) {
      requests.push(request)
      return Promise.resolve(
        state.refuse
          ? { ok: false, error: { code: "provider_error", message: "no", status: 400 } }
          : { ok: true, value: { id: `cs_${requests.length}`, url: "https://pay.example/cs" } },
      )
    },
    async readCheckout({ checkoutId }: { checkoutId: string }) {
      await state.whileReading()
      const status = state.checkouts.get(checkoutId) ?? state.checkout
      return {
        ok: true,
        value: {
          id: checkoutId,
          status,
          subscriptionId: status === CheckoutStatus.Complete ? state.subscriptionId : null,
        },
      }
    },
    readSubscription: () => Promise.resolve({ ok: true, value: { status: state.subscription } }),
    readLastPayment: () =>
      Promise.resolve(
        state.payment === "unavailable" ? { ok: false, error: { message: "unavailable" } } : {
          ok: true,
          value: state.payment && { paidAt: NOW, refunded: state.payment === "refunded" },
        },
      ),
  } as unknown as BillingProvider
  return { provider, requests, state }
}

let events = 0

async function scene(sql: postgres.Sql, places: number, now = () => NOW) {
  const { provider, requests, state } = scripted()
  const plans = plansWith(places)
  const billing = new PostgresBillingRepository(sql, plans)
  const founding = new PostgresFoundingPlaces(sql, now)
  const group = async () => {
    const made = await team(sql)
    const dependencies: BillingHandlerDependencies = {
      billing,
      founding,
      groups: {
        roleOf: async (id, userId) =>
          (await made.repository.getForMember(id, userId))?.role ?? null,
      },
      provider,
      webAppUrl: "https://app.example.com",
      log: () => {},
      graceDays: 7,
      trialRequiresCard: true,
      promotionCodes: false,
      tax: false,
      referrals: false,
      countNotes: () => Promise.resolve(0),
      now,
      plans,
    }
    const handler = createBillingCheckoutHandler(dependencies)
    const checkout = (extra: { founding?: boolean; idempotencyKey?: string } = {}) =>
      handler(
        new BillingCheckoutCommand({
          actor: { userId: made.owner } as BillingCheckoutCommand["data"]["actor"],
          groupId: made.groupId,
          planId: PRO_PLAN_ID,
          period: BillingPeriod.Monthly,
          ...extra,
        }),
      )
    /** Applies an event of the group's subscription on the founding rate. */
    const event = (changes: Partial<Subscription> = {}): SubscriptionEvent => {
      events++
      return {
        id: `evt_founding_${events}`,
        type: BillingEventType.SubscriptionUpdated,
        occurredAt: new Date(NOW.getTime() + events * 1000),
        subscription: {
          id: `sub_${made.groupId}`,
          customerId: `cus_${made.groupId}`,
          status: Active,
          planId: PRO_PLAN_ID,
          priceId: "price_founding",
          offer: "founding",
          currentPeriodEnd: null,
          cancelAtPeriodEnd: false,
          trialEnd: null,
          quantity: 2,
          reference: made.groupId,
          ...changes,
        },
      }
    }
    return { ...made, checkout, event }
  }
  const taken = async () =>
    (await sql<{ count: number }[]>`SELECT count(*)::int AS count FROM billing_founding_places`)[0]
      .count
  const release = () => releaseFoundingPlaces(sql, provider, { now: LATER })
  return { billing, founding, requests, state, group, taken, release }
}

Deno.test("many groups racing for the last place: exactly one gets it", async () => {
  await withSchema(async (sql) => {
    const { founding, group, taken } = await scene(sql, 1)
    const groups = []
    for (let i = 0; i < 6; i++) groups.push(await group())
    const answers = await Promise.all(
      groups.map(({ groupId }) =>
        founding.reserve({ planId: PRO_PLAN_ID, places: 1, groupId, checkoutKey: null })
      ),
    )
    expect(answers.filter(Boolean).length).toBe(1)
    expect(await taken()).toBe(1)
  })
})

Deno.test("a checkout holds one place per group, and a retry sends the same request", async () => {
  await withSchema(async (sql) => {
    let at = NOW
    const { requests, group, taken } = await scene(sql, 2, () => at)
    const a = await group()
    await a.checkout({ idempotencyKey: "k" })
    at = new Date(NOW.getTime() + 60_000)
    await a.checkout({ idempotencyKey: "k" })
    await a.checkout({ idempotencyKey: "other" })

    expect(await taken()).toBe(1)
    expect(requests[0].offer).toBe("founding")
    expect(requests[0].expiresAt).toEqual(new Date(NOW.getTime() + 40 * 60_000))
    expect(requests[1]).toEqual(requests[0])
    expect(requests[2].expiresAt).toEqual(new Date(NOW.getTime() + 41 * 60_000))
    expect(requests[2].idempotencyKey).toContain(
      `:other:founding:${requests[2].expiresAt!.getTime() / 1000}`,
    )
  })
})

Deno.test("sold out answers the regular price, or 409 for a screen that showed the founding one", async () => {
  await withSchema(async (sql) => {
    const { requests, group } = await scene(sql, 0)
    const a = await group()
    await a.checkout()
    expect(requests[0].offer).toBeUndefined()
    expect(requests[0].expiresAt).toBeUndefined()
    await expect(a.checkout({ founding: true })).rejects.toThrow(BillingError)
    expect(requests.length).toBe(1)
  })
})

Deno.test("a checkout the provider refuses frees its place", async () => {
  await withSchema(async (sql) => {
    const { state, group, taken } = await scene(sql, 1)
    state.refuse = true
    await expect((await group()).checkout()).rejects.toThrow(BillingError)
    expect(await taken()).toBe(0)
  })
})

Deno.test("the release job frees only a place nobody paid or can still pay", async () => {
  await withSchema(async (sql) => {
    const { state, group, taken, release } = await scene(sql, 1)
    await (await group()).checkout()

    state.checkout = CheckoutStatus.Open
    await release()
    expect(await taken()).toBe(1)
    // Paid, the webhook late.
    state.checkout = CheckoutStatus.Complete
    await release()
    expect(await taken()).toBe(1)
    state.whileReading = () => Promise.reject(new Error("provider down"))
    await release()
    expect(await taken()).toBe(1)
    state.whileReading = async () => {}
    state.checkout = CheckoutStatus.Expired
    await release()
    expect(await taken()).toBe(0)
  })
})

Deno.test("a checkout renewed while the job asks the provider keeps its place", async () => {
  await withSchema(async (sql) => {
    let at = NOW
    const { state, group, taken, release, founding } = await scene(sql, 1, () => at)
    const a = await group()
    await a.checkout()
    state.whileReading = async () => {
      state.whileReading = async () => {}
      at = LATER
      await a.checkout()
    }
    await release()
    expect(await taken()).toBe(1)
    expect(await founding.offerFor(PRO_PLAN_ID, 1, a.groupId)).not.toBeNull()
  })
})

Deno.test("canceling a trial cannot release its sibling checkout's place", async () => {
  await withSchema(async (sql) => {
    const { billing, group, state, release } = await scene(sql, 1)
    const a = await group()
    const b = await group()
    await a.checkout()
    await a.checkout()
    state.checkout = CheckoutStatus.Complete
    state.subscriptionId = `sub_${a.groupId}`
    state.subscription = Canceled
    state.checkouts.set("cs_2", CheckoutStatus.Open)
    await billing.applyEvent(a.event({ status: Trialing }))
    await billing.applyEvent(a.event({ status: Canceled }))
    await expect(b.checkout({ founding: true })).rejects.toThrow(BillingError)
    await release()
    await expect(b.checkout({ founding: true })).rejects.toThrow(BillingError)
    state.checkouts.set("cs_2", CheckoutStatus.Expired)
    await release()
    await b.checkout({ founding: true })
  })
})

for (const snapshot of ["missing", "trial", "canceled"]) {
  Deno.test(`payment before cancellation permanently takes a place with a ${snapshot} snapshot`, async () => {
    await withSchema(async (sql) => {
      const { billing, founding, group, state, release } = await scene(sql, 1)
      const a = await group()
      await a.checkout()
      state.checkout = CheckoutStatus.Complete
      state.subscriptionId = `sub_${a.groupId}`
      state.subscription = Canceled
      if (snapshot === "trial") await billing.applyEvent(a.event({ status: Trialing }))
      if (snapshot !== "missing") {
        const refreshed = a.event({ status: Canceled })
        expect(await billing.applyEvent(refreshed)).toBe("applied")
        expect(await billing.applyEvent(refreshed)).toBe("duplicate")
        await expect(a.checkout({ founding: true })).rejects.toThrow(BillingError)
      }
      state.payment = "unavailable"
      await release()
      const b = await group()
      await expect(b.checkout({ founding: true })).rejects.toThrow(BillingError)
      // Even a full refund does not give the place back unless this was a refused duplicate.
      state.payment = snapshot === "trial" ? "refunded" : "paid"
      await release()
      expect((await founding.counts()).get(PRO_PLAN_ID)).toEqual({ taken: 1, reserved: 0 })
      state.payment = null
      await release()
      await expect(b.checkout({ founding: true })).rejects.toThrow(BillingError)
      await expect(a.checkout({ founding: true })).rejects.toThrow(BillingError)
    })
  })
}

Deno.test("a paid duplicate holds its place until its refund is confirmed", async () => {
  await withSchema(async (sql) => {
    const { group, state, release, taken } = await scene(sql, 1)
    const a = await group()
    await a.checkout()
    state.checkout = CheckoutStatus.Complete
    state.subscription = Canceled
    state.payment = "paid"
    await sql`
      INSERT INTO billing_duplicate_subscriptions
        (id, group_id, provider_subscription_id, provider_customer_id, canceled_at)
      VALUES (${uuidV7()}, ${a.groupId}, ${state.subscriptionId}, 'cus_duplicate', ${NOW})
    `
    await release()
    expect(await taken()).toBe(1)
    await sql`
      UPDATE billing_duplicate_subscriptions SET refund_id = 're_duplicate', refunded_at = ${NOW}
      WHERE provider_subscription_id = ${state.subscriptionId}
    `
    await release()
    expect(await taken()).toBe(1)
    state.payment = "refunded"
    await release()
    expect(await taken()).toBe(0)
  })
})

Deno.test("an unpaid trial that ends frees its place; a paid one keeps it for good", async () => {
  await withSchema(async (sql) => {
    const { billing, group, taken, release, state } = await scene(sql, 5)
    const trial = await group()
    await trial.checkout()
    await billing.applyEvent(trial.event({ status: Trialing }))
    state.checkout = CheckoutStatus.Complete
    state.subscriptionId = `sub_${trial.groupId}`
    state.subscription = Trialing
    await release()
    expect(await taken()).toBe(1)
    await billing.applyEvent(trial.event({ status: Canceled }))
    state.subscription = Canceled
    await release()
    expect(await taken()).toBe(0)

    const paid = await group()
    await paid.checkout()
    const activated = paid.event()
    expect(await billing.applyEvent(activated)).toBe("applied")
    expect((await billing.get(paid.groupId))?.founding).toBe(true)
    expect(await billing.applyEvent(activated)).toBe("duplicate")
    await billing.applyEvent(paid.event({ status: Canceled }))
    await release()
    expect(await taken()).toBe(1)
    await expect(paid.checkout({ founding: true })).rejects.toThrow(BillingError)
  })
})

Deno.test("a paying subscription with no place gets one past the limit", async () => {
  await withSchema(async (sql) => {
    const { billing, group, taken } = await scene(sql, 0)
    const a = await group()
    expect(await billing.applyEvent(a.event())).toBe("founding_unreserved")
    expect(await taken()).toBe(1)
  })
})

Deno.test("a subscription that lives on keeps the rate for the group's next checkout", async () => {
  await withSchema(async (sql) => {
    const { billing, founding, group } = await scene(sql, 1)
    const a = await group()
    await a.checkout()
    await billing.applyEvent(a.event())
    const again = () =>
      founding.reserve({ planId: PRO_PLAN_ID, places: 1, groupId: a.groupId, checkoutKey: null })

    expect(await again()).not.toBeNull()
    expect(await founding.offerFor(PRO_PLAN_ID, 1, a.groupId)).not.toBeNull()
    await billing.applyEvent(a.event({ status: Canceled }))
    expect(await again()).toBeNull()
    expect(await founding.offerFor(PRO_PLAN_ID, 1, a.groupId)).toBeNull()
  })
})

Deno.test("the reads count the places and price a founding subscriber at the founding amount", async () => {
  await withSchema(async (sql) => {
    const { billing, founding, group } = await scene(sql, 3)
    const paid = await group()
    await paid.checkout()
    await billing.applyEvent(paid.event())
    const holding = await group()
    await holding.checkout()

    expect(await createPublicBillingOffersRead(founding, plansWith(3))()).toEqual({
      offers: [{ planId: PRO_PLAN_ID, places: 3, remaining: 1 }],
    })
    expect(await createPublicBillingOffersRead(null, plansWith(3))()).toEqual({ offers: [] })
    // Its own held place counts as free for it.
    expect(await founding.offerFor(PRO_PLAN_ID, 3, holding.groupId)).toEqual({
      places: 3,
      remaining: 2,
    })
    const figures = await readAdminBillingFigures(sql, NOW, plansWith(3))
    expect(figures.foundingOffers).toEqual([
      { planId: PRO_PLAN_ID, places: 3, taken: 1, reserved: 1, remaining: 1 },
    ])
    // Two seats at the founding amount of 1.
    expect(figures.monthlyRevenue.map((money) => money.amount)).toEqual([2])
    expect((await readAdminBillingRecord(sql, paid.groupId))!.customer.founding).toBe(true)
  })
})
