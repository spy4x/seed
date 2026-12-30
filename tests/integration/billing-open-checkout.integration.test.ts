/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import {
  BillingEventType,
  type BillingProvider,
  type CancelRequest,
  type CheckoutRequest,
  type RefundRequest,
  type Subscription,
  type SubscriptionEvent,
  SubscriptionStatus,
} from "@spy4x/billing"
import {
  BillingCheckoutCommand,
  BillingError,
  BillingPeriod,
  BillingPortalCommand,
  PRO_PLAN_ID,
} from "@domain/billing"
import { DUPLICATE_SUBSCRIPTION_JOB } from "@server/billing/duplicate-subscriptions.ts"
import { PostgresBillingRepository } from "@server/billing/postgres-billing-repository.ts"
import { createOutboxProcessor } from "@server/jobs/wiring.ts"
import { TEST_PLANS } from "../../libs/domain/billing/test-plans.ts"
import {
  type BillingHandlerDependencies,
  createBillingCheckoutHandler,
  createBillingPortalHandler,
} from "../../apps/api/features/billing/handlers.ts"
import { insertUser, team, withSchema } from "./group-team.ts"
import { JOBS_ON_TEST_PLANS } from "./jobs-on-test-plans.ts"

/**
 * A checkout paid after group deletion or a transfer of ownership,
 * against a real Postgres built from schema.sql: the webhook refuses the old owner's subscription,
 * the new owner never reaches its customer, and the worker cancels and refunds it. Needs
 * "DB_HOST", "DB_USER", "DB_PASS" and "DB_NAME" (`test:integration:throwaway`); it fails when they
 * are missing.
 */

const NOW = new Date("2026-10-01T10:00:00Z")

const { Active, Canceled, Incomplete, PastDue, Trialing } = SubscriptionStatus

/** A provider that records the checkouts, cancels and refunds it is asked for. */
function recordingProvider() {
  const checkouts: CheckoutRequest[] = []
  const cancels: CancelRequest[] = []
  const refunds: RefundRequest[] = []
  const provider = {
    createCheckout(request: CheckoutRequest) {
      checkouts.push(request)
      return Promise.resolve({ ok: true, value: { id: "cs_1", url: "https://pay.example/cs" } })
    },
    createPortalSession: () =>
      Promise.resolve({ ok: true, value: { id: "bps_1", url: "https://pay.example/p" } }),
    cancelNow(request: CancelRequest) {
      cancels.push(request)
      return Promise.resolve({ ok: true, value: {} })
    },
    readLastPayment: ({ subscriptionId }: { subscriptionId: string }) =>
      Promise.resolve({ ok: true, value: { id: `pi_${subscriptionId}`, refunded: false } }),
    refundPayment(request: RefundRequest) {
      refunds.push(request)
      return Promise.resolve({ ok: true, value: { id: `re_${request.paymentId}` } })
    },
  } as unknown as BillingProvider
  return { provider, checkouts, cancels, refunds }
}

const NO_MAIL = {
  store: {} as never,
  sender: { send: () => Promise.reject(new Error("no mail in these tests")) },
  brand: { webAppUrl: "http://app.localhost" },
  log: () => {},
}

let eventCount = 0

/**
 * A team owned by `a`, whose admin `b` the group can be transferred to. A subscription is named by
 * a short name, unique to the group, and bills the customer of the same name unless told otherwise.
 */
async function scene(sql: postgres.Sql) {
  const { repository, groupId, owner: a, admin: b } = await team(sql)
  const billing = new PostgresBillingRepository(sql, TEST_PLANS)
  const recorder = recordingProvider()
  const dependencies: BillingHandlerDependencies = {
    billing,
    groups: {
      roleOf: async (id, userId) => (await repository.getForMember(id, userId))?.role ?? null,
    },
    provider: recorder.provider,
    webAppUrl: "https://app.example.com",
    log: () => {},
    graceDays: 7,
    trialRequiresCard: true,
    promotionCodes: false,
    tax: false,
    referrals: false,
    countNotes: () => Promise.resolve(0),
    now: () => NOW,
    plans: TEST_PLANS,
  }
  const actor = (userId: number) => ({ userId }) as BillingPortalCommand["data"]["actor"]
  const checkoutHandler = createBillingCheckoutHandler(dependencies)
  const portalHandler = createBillingPortalHandler(dependencies)
  const idOf = (name: string) => `${name}_${groupId}`

  /** An event of subscription `name`, one second after the last; `payer` null: a bare reference. */
  const eventOf = (
    name: string,
    payer: number | null,
    { customer = name, at, ...changes }: Partial<Subscription> & { customer?: string; at?: Date } =
      {},
  ): SubscriptionEvent => {
    eventCount++
    return {
      id: `evt_open_${eventCount}`,
      type: BillingEventType.SubscriptionUpdated,
      occurredAt: at ?? new Date(NOW.getTime() + eventCount * 1000),
      subscription: {
        id: idOf(name),
        customerId: `cus_${idOf(customer)}`,
        status: Active,
        planId: PRO_PLAN_ID,
        priceId: "price_pro",
        currentPeriodEnd: new Date("2026-11-01T10:00:00Z"),
        cancelAtPeriodEnd: false,
        trialEnd: null,
        quantity: 5,
        reference: payer === null ? groupId : `${groupId}:${payer}`,
        ...changes,
      },
    }
  }

  return {
    ...recorder,
    repository,
    groupId,
    a,
    b,
    billing,
    eventOf,
    idOf,
    apply: (...input: Parameters<typeof eventOf>) => billing.applyEvent(eventOf(...input)),
    transfer: async (to: number, from: number) => {
      expect(await repository.transferOwnership(groupId, to, from)).toBe(true)
    },
    checkoutAs: (userId: number) =>
      checkoutHandler(
        new BillingCheckoutCommand({
          groupId,
          actor: actor(userId),
          planId: PRO_PLAN_ID,
          period: BillingPeriod.Monthly,
        }),
      ),
    /** The code the portal refuses this person with, or `opened`. */
    portalAs: async (userId: number) => {
      try {
        await portalHandler(new BillingPortalCommand({ groupId, actor: actor(userId) }))
        return "opened"
      } catch (error) {
        if (error instanceof BillingError) return error.code
        throw error
      }
    },
    heldId: async () => (await billing.get(groupId))?.providerSubscriptionId ?? null,
    /** The jobs that cancel and refund subscription `name`: one per recorded row at most. */
    refundJobs: async (name: string) =>
      (await sql<{ count: number }[]>`
        SELECT count(*)::int AS count FROM outbox_events
        JOIN billing_duplicate_subscriptions AS refused
          ON refused.id::text = outbox_events.aggregate_id::text
        WHERE event_kind = ${DUPLICATE_SUBSCRIPTION_JOB}
          AND refused.group_id = ${groupId} AND refused.provider_subscription_id = ${idOf(name)}
      `)[0].count,
    /** Who paid with the handed-over customer `name`; `undefined` when it was not handed over. */
    previousOwner: async (name: string) =>
      (await sql<{ previousOwnerUserId: number | null }[]>`
        SELECT previous_owner_user_id FROM billing_handed_over_customers
        WHERE group_id = ${groupId} AND provider_customer_id = ${`cus_${idOf(name)}`}
      `)[0]?.previousOwnerUserId,
  }
}

for (const change of ["transfer", "deletion"]) {
  Deno.test(`a late payment for a replaced subscription queues no refund after group ${change}`, async () => {
    await withSchema(async (sql) => {
      const s = await scene(sql)
      expect(await s.apply("old", s.a)).toBe("applied")
      const late = s.eventOf("old", s.a)
      expect(await s.apply("old", s.a, { status: Canceled })).toBe("applied")
      expect(await s.apply("new", s.a, { customer: "old" })).toBe("applied")
      if (change === "transfer") {
        await s.transfer(s.b, s.a)
      } else {
        expect(await s.apply("new", s.a, { customer: "old", status: Canceled })).toBe("applied")
        expect(await s.repository.softDelete(s.groupId, s.a)).not.toBeNull()
      }
      const current = await s.billing.get(s.groupId)
      const customer = await s.billing.customerOf(s.groupId)

      const result = await s.billing.applyEvent(late)

      expect(await s.refundJobs("old")).toBe(0)
      const duplicates = await sql`
        SELECT 1 FROM billing_duplicate_subscriptions
        WHERE group_id = ${s.groupId} AND provider_subscription_id = ${s.idOf("old")}
      `
      expect(duplicates).toHaveLength(0)
      expect(result).toBe("stale")
      expect(await s.billing.get(s.groupId)).toEqual(current)
      expect(await s.billing.customerOf(s.groupId)).toBe(customer)
    })
  })
}

Deno.test("a first checkout paid after group deletion is cancelled and refunded once", async () => {
  await withSchema(async (sql) => {
    const s = await scene(sql)
    await s.checkoutAs(s.a)
    expect(await s.repository.softDelete(s.groupId, s.a)).not.toBeNull()
    const paid = s.eventOf("late", s.a, { reference: s.checkouts[0].reference })
    expect(await s.billing.applyEvent(paid)).toBe("canceling")
    expect(await s.billing.applyEvent(paid)).toBe("duplicate")
    expect(await s.apply("late", s.a)).toBe("canceling")
    expect(await s.heldId()).toBeNull()
    expect(await s.billing.customerOf(s.groupId)).toBeNull()
    expect(await s.repository.restore(s.groupId, s.a)).not.toBeNull()
    expect(await s.apply("late", s.a)).toBe("canceling")
    expect(await s.apply("late", s.a, { status: Canceled })).toBe("stale")
    expect(await s.heldId()).toBeNull()
    expect(await s.refundJobs("late")).toBe(1)
    const processor = createOutboxProcessor({
      sql,
      mail: NO_MAIL,
      provider: s.provider,
      jobs: JOBS_ON_TEST_PLANS,
    })
    expect((await processor.drainOnce()).failed).toBe(0)
    expect(s.cancels.map((call) => call.subscriptionId)).toEqual([s.idOf("late")])
    expect(s.refunds.map((call) => call.paymentId)).toEqual([`pi_${s.idOf("late")}`])
    expect(await s.apply("fresh", s.a)).toBe("applied")
  })
})

Deno.test("group deletion preserves canceled history through incomplete and paying checkouts", async () => {
  await withSchema(async (sql) => {
    const s = await scene(sql)
    expect(await s.apply("old", s.a)).toBe("applied")
    expect(await s.apply("old", s.a, { status: Canceled })).toBe("applied")
    const history = await s.billing.get(s.groupId)
    expect(await s.repository.softDelete(s.groupId, s.a)).not.toBeNull()
    expect(await s.apply("new", s.a, { status: Incomplete })).toBe("stale")
    expect(await s.refundJobs("new")).toBe(0)
    expect(await s.apply("new", s.a)).toBe("canceling")
    expect(await s.apply("trial", null, { status: Trialing })).toBe("canceling")
    expect(
      await s.apply("due", null, {
        reference: null,
        customer: "old",
        status: PastDue,
      }),
    ).toBe("canceling")
    expect(await s.apply("unknown", s.a, { planId: null })).toBe("canceling")
    for (const name of ["new", "trial", "due", "unknown"]) {
      expect(await s.refundJobs(name)).toBe(1)
    }
    expect(await s.apply("old", s.a, { at: NOW })).toBe("stale")
    expect(await s.refundJobs("old")).toBe(0)
    expect(await s.repository.restore(s.groupId, s.a)).not.toBeNull()
    expect(await s.billing.get(s.groupId)).toEqual(history)
    expect(await s.billing.customerOf(s.groupId)).toBe(`cus_${s.idOf("old")}`)

    // A later transfer and replacement must not turn the old owner's payment into a refund.
    await s.transfer(s.b, s.a)
    expect(await s.apply("replacement", s.b)).toBe("applied")
    expect(await s.apply("replacement", s.b, { status: Canceled })).toBe("applied")
    expect(await s.repository.softDelete(s.groupId, s.b)).not.toBeNull()
    expect(await s.apply("old", s.a, { at: NOW })).toBe("refused")
    expect(await s.refundJobs("old")).toBe(0)
    expect(await s.heldId()).toBe(s.idOf("replacement"))
  })
})

Deno.test("a first checkout paid after a transfer is cancelled, refunded and never the new owner's", async (t) => {
  await withSchema(async (sql) => {
    await t.step(
      "from the checkout the old owner opened to the refund of its payment",
      async () => {
        const s = await scene(sql)
        await s.checkoutAs(s.a)
        const { reference } = s.checkouts[0]
        await s.transfer(s.b, s.a)
        const paid = s.eventOf("sub1", s.a, { reference })

        expect(await s.billing.applyEvent(paid)).toBe("canceling")
        expect(await s.billing.applyEvent(paid)).toBe("duplicate")

        expect(await s.refundJobs("sub1")).toBe(1)
        expect(await s.previousOwner("sub1")).toBe(s.a)
        expect(await s.billing.customerOf(s.groupId)).toBeNull()
        expect(await s.billing.get(s.groupId)).toBeNull()
        expect(await s.portalAs(s.b)).toBe("NO_SUBSCRIPTION")

        const processor = createOutboxProcessor({
          sql,
          mail: NO_MAIL,
          provider: s.provider,
          jobs: JOBS_ON_TEST_PLANS,
        })
        expect((await processor.drainOnce()).failed).toBe(0)
        expect(s.cancels.map((call) => call.subscriptionId)).toEqual([s.idOf("sub1")])
        expect(s.refunds.map((call) => call.paymentId)).toEqual([`pi_${s.idOf("sub1")}`])
      },
    )

    await t.step("one that is incomplete at first is refunded once it pays", async () => {
      const s = await scene(sql)
      await s.transfer(s.b, s.a)

      expect(await s.apply("sub1", s.a, { status: Incomplete })).toBe("stale")
      expect(await s.refundJobs("sub1")).toBe(0)
      expect(await s.apply("sub1", s.a)).toBe("canceling")
      expect(await s.refundJobs("sub1")).toBe(1)
      expect(await s.heldId()).toBeNull()
    })

    await t.step("one that has already ended is refused with nothing to refund", async () => {
      const s = await scene(sql)
      await s.transfer(s.b, s.a)

      expect(await s.apply("sub1", s.a, { status: Canceled })).toBe("stale")

      expect(await s.previousOwner("sub1")).toBe(s.a)
      expect(await s.refundJobs("sub1")).toBe(0)
      expect(await s.heldId()).toBeNull()
    })

    for (
      const [state, changes] of [
        ["trialing", { status: Trialing }],
        ["past due", { status: PastDue }],
        ["set to end with its period", { cancelAtPeriodEnd: true }],
      ] as const
    ) {
      await t.step(`one that is ${state} is refunded too`, async () => {
        const s = await scene(sql)
        await s.transfer(s.b, s.a)

        expect(await s.apply("sub1", s.a, changes)).toBe("canceling")

        expect(await s.refundJobs("sub1")).toBe(1)
        expect(await s.heldId()).toBeNull()
      })
    }

    await t.step(
      "one on a price no plan maps to is refunded, and a resend adds no job",
      async () => {
        const s = await scene(sql)
        await s.transfer(s.b, s.a)
        const paid = s.eventOf("sub1", s.a, { planId: null, priceId: "price_unmapped" })

        expect(await s.billing.applyEvent(paid)).toBe("canceling")
        await s.billing.applyEvent(paid)

        expect(await s.refundJobs("sub1")).toBe(1)
        expect(await s.heldId()).toBeNull()
        expect(await s.billing.customerOf(s.groupId)).toBeNull()
      },
    )

    await t.step("one paid by an account deleted since names no previous owner", async () => {
      const s = await scene(sql)
      const deleted = await insertUser(sql)
      await sql`DELETE FROM auth_users WHERE id = ${deleted}`

      expect(await s.apply("sub1", deleted)).toBe("canceling")

      expect(await s.previousOwner("sub1")).toBeNull()
      expect(await s.refundJobs("sub1")).toBe(1)
    })

    await t.step(
      "the new owner's paid plan stays when the old checkout is paid later",
      async () => {
        const s = await scene(sql)
        await s.transfer(s.b, s.a)
        expect(await s.apply("sub2", s.b)).toBe("applied")

        expect(await s.apply("sub1", s.a)).toBe("canceling")

        expect(await s.refundJobs("sub1")).toBe(1)
        expect(await s.heldId()).toBe(s.idOf("sub2"))
        expect(await s.billing.customerOf(s.groupId)).toBe(`cus_${s.idOf("sub2")}`)
      },
    )

    await t.step(
      "the new owner's own checkout still works after the old one's refund",
      async () => {
        const s = await scene(sql)
        await s.transfer(s.b, s.a)
        expect(await s.apply("sub1", s.a)).toBe("canceling")

        expect(await s.apply("sub2", s.b)).toBe("applied")

        expect(await s.refundJobs("sub2")).toBe(0)
        expect(await s.heldId()).toBe(s.idOf("sub2"))
        expect(await s.portalAs(s.b)).toBe("opened")
      },
    )
  })
})

Deno.test("a checkout paid with a customer handed over by a transfer is cancelled and refunded", async (t) => {
  await withSchema(async (sql) => {
    await t.step("a group whose earlier subscription had ended keeps that one", async () => {
      const s = await scene(sql)
      await s.apply("sub1", s.a, { status: Canceled })
      await s.transfer(s.b, s.a)

      expect(await s.apply("sub2", s.a, { customer: "sub1" })).toBe("canceling")

      expect(await s.refundJobs("sub2")).toBe(1)
      expect(await s.previousOwner("sub1")).toBe(s.a)
      expect(await s.heldId()).toBe(s.idOf("sub1"))
      expect(await s.billing.customerOf(s.groupId)).toBeNull()
      expect(await s.portalAs(s.b)).toBe("NO_SUBSCRIPTION")
    })

    await t.step(
      "the group came back to the payer: their customer has no portal left",
      async () => {
        const s = await scene(sql)
        await s.apply("sub1", s.a, { status: Canceled })
        await s.transfer(s.b, s.a)
        await s.transfer(s.a, s.b)

        expect(await s.apply("sub2", s.a, { customer: "sub1" })).toBe("canceling")

        expect(await s.refundJobs("sub2")).toBe(1)
        expect(await s.heldId()).toBe(s.idOf("sub1"))
      },
    )
  })
})

Deno.test("a subscription that is no open checkout of a former owner is never refunded", async (t) => {
  await withSchema(async (sql) => {
    await t.step(
      "the group came back before a first checkout was paid: it is applied",
      async () => {
        const s = await scene(sql)
        await s.transfer(s.b, s.a)
        await s.transfer(s.a, s.b)

        expect(await s.apply("sub1", s.a)).toBe("applied")

        expect(await s.heldId()).toBe(s.idOf("sub1"))
        expect(await s.refundJobs("sub1")).toBe(0)
        expect(await s.portalAs(s.a)).toBe("opened")
      },
    )

    await t.step("the held one keeps applying while it runs out", async () => {
      const s = await scene(sql)
      await s.apply("sub1", s.a)
      await s.transfer(s.b, s.a)

      expect(await s.apply("sub1", s.a, { cancelAtPeriodEnd: true })).toBe("applied")

      expect((await s.billing.get(s.groupId))?.cancelAtPeriodEnd).toBe(true)
      expect(await s.refundJobs("sub1")).toBe(0)
    })

    await t.step(
      "the old owner's, once replaced, runs out or is reported as renewing",
      async () => {
        const s = await scene(sql)
        await s.apply("sub1", s.a)
        await s.transfer(s.b, s.a)
        expect(await s.apply("sub2", s.b)).toBe("applied")

        expect(await s.apply("sub1", s.a, { cancelAtPeriodEnd: true })).toBe("stale")
        // The old owner turned the renewal back on at Stripe.
        expect(await s.apply("sub1", s.a)).toBe("refused")
        expect(await s.apply("sub1", s.a, { planId: null })).toBe("refused")

        expect(await s.refundJobs("sub1")).toBe(0)
        expect(await s.heldId()).toBe(s.idOf("sub2"))
      },
    )

    await t.step("one whose checkout names no payer is only reported", async () => {
      const s = await scene(sql)
      await s.apply("sub1", null, { status: Canceled })
      await s.transfer(s.b, s.a)

      expect(await s.apply("sub2", null, { customer: "sub1" })).toBe("refused")
      const unmapped = { customer: "sub1", planId: null }
      expect(await s.apply("sub2", null, unmapped)).toBe("refused")

      expect(await s.refundJobs("sub2")).toBe(0)
      expect(await s.heldId()).toBe(s.idOf("sub1"))
    })
  })
})

Deno.test("without a transfer, a second paying subscription is refunded or reported", async (t) => {
  await withSchema(async (sql) => {
    await t.step("beside a paying one it is refunded, and stays so while past due", async () => {
      const s = await scene(sql)
      await s.apply("sub1", s.a)

      expect(await s.apply("sub2", s.a)).toBe("canceling")
      expect(await s.apply("sub2", s.a, { status: PastDue })).toBe("canceling")

      expect(await s.refundJobs("sub2")).toBe(1)
      expect(await s.heldId()).toBe(s.idOf("sub1"))
      expect(await s.previousOwner("sub2")).toBeUndefined()
    })

    await t.step("with an event older than the held one's end it is only reported", async () => {
      const s = await scene(sql)
      await s.apply("sub1", s.a, { status: Canceled })

      expect(await s.apply("sub2", s.a, { at: NOW })).toBe("refused")
      expect(await s.apply("sub2", s.a, { at: NOW, cancelAtPeriodEnd: true })).toBe("stale")

      expect(await s.refundJobs("sub2")).toBe(0)
      expect(await s.heldId()).toBe(s.idOf("sub1"))
    })
  })
})
