/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { Hono } from "hono"
import postgres from "postgres"
import {
  BillingEventType,
  type BillingProvider,
  type PurchaseEvent,
  type RefundEvent,
  type SubscriptionEvent,
  SubscriptionStatus,
} from "@spy4x/billing"
import {
  BillingNoticeKind,
  CREDITS_PRODUCT_ID,
  FREE_PLAN_ID,
  groupPlanId,
  PRO_PLAN_ID,
  type Product,
  PRODUCTS,
} from "@domain/billing"
import { TEST_PLANS, TEST_PRO_PLAN } from "../../libs/domain/billing/test-plans.ts"
import { PostgresBillingRepository } from "@server/billing/postgres-billing-repository.ts"
import { OWNED_PLAN_CANCEL_JOB, ownedPlanCancelJob } from "@server/billing/owned-plans.ts"
import { handOverBilling } from "@server/billing/handover.ts"
import { BILLING_NOTICE_JOBS } from "@server/billing/billing-notices.ts"
import { queueSeatDrift, seatSyncJob } from "@server/billing/seat-sync.ts"
import { JOB_RETRY } from "@server/jobs/job-failures.ts"
import { billingNoticeMailJob } from "@server/jobs/billing-notice-mail.ts"
import { OUTBOX_CLEANUP_JOB } from "@server/jobs/jobs.ts"
import { type JobDeps, JOBS } from "@server/jobs/registry.ts"
import { claimAdminBillingAction } from "@server/billing/admin-billing.ts"
import { BillingGiftOutcome, giveBillingGift } from "@server/billing/billing-gifts.ts"
import { listAdminGroups, readAdminGroup } from "@server/groups/admin-groups.ts"
import { UserRole } from "@domain/identity"
import { ADMIN_GROUP_NO_FILTER } from "@domain/groups"
import { operatorUser } from "./group-team.ts"
import { PostgresGroupRepository } from "@server/groups/postgres-group-repository.ts"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { createFakeBilling, FAKE_PRO_PRICE_ID } from "@server/billing/setup.ts"
import type { APIContext } from "../../apps/api/_types.ts"
import { createBillingWebhookRoute } from "../../apps/api/routes/billing-webhook.ts"
import { chargeRefundedEvent, stripeSignature } from "../../e2e/fixtures/billing.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * Plans sold for one payment, applied to a real Postgres built from the migrations: ownership,
 * full refunds and the subscription the group no longer needs. Needs `DB_HOST`, `DB_USER`,
 * `DB_PASS` and `DB_NAME` (`test:integration:throwaway`); it fails when they are missing.
 */

const PRO_ONCE: Product = { id: "pro-once", amount: 4900, currency: "EUR", grantsPlan: PRO_PLAN_ID }
const CATALOG = [...PRODUCTS, PRO_ONCE]
const NOW = new Date("2026-12-01T10:00:00Z")

interface Setup {
  sql: postgres.Sql
  billing: PostgresBillingRepository
  groupId: string
  planId: () => Promise<string>
}

async function withGroup(
  body: (setup: Setup) => Promise<void>,
  connections = 10,
): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const schema = `owned_plan_test_${uuidV7().replaceAll("-", "")}`
  const sql = postgres({
    ...settings,
    max: connections,
    transform: postgres.camel,
    database: schema,
    onnotice: () => {},
  })
  try {
    await createTestDatabase(admin, schema)
    const owner = (await sql<{ id: number }[]>`
      WITH auth_user AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id)
      INSERT INTO users (id) SELECT id FROM auth_user RETURNING id
    `)[0].id
    const groupId = uuidV7()
    await new PostgresGroupRepository(sql).create({ id: groupId, name: "Team" }, owner)
    const billing = new PostgresBillingRepository(sql, TEST_PLANS, CATALOG)
    const planId = () => groupPlanId(billing, groupId, NOW, 7, TEST_PLANS, CATALOG)
    await body({ sql, billing, groupId, planId })
  } finally {
    await sql.end({ timeout: 5 })
    await dropTestDatabase(admin, schema)
    await admin.end({ timeout: 5 })
  }
}

/** A paid checkout of the plan, its ids made from `n`. */
function bought(groupId: string, n = 1): PurchaseEvent {
  return {
    id: `evt_buy_${n}`,
    type: BillingEventType.PurchaseCompleted,
    occurredAt: NOW,
    purchase: {
      checkoutId: `cs_${n}`,
      productId: PRO_ONCE.id,
      quantity: 1,
      customerId: null,
      paymentId: `pi_${n}`,
      reference: groupId,
      amount: 4900,
      currency: "eur",
      decimals: 2,
    },
  }
}

/** What the provider reports of the refunds of the payment so far; all of it unless patched. */
function refunded(
  paymentId: string,
  { at = NOW, id = `evt_refund_${paymentId}`, ...patch }:
    & Partial<RefundEvent["refund"]>
    & { at?: Date; id?: string } = {},
): RefundEvent {
  return {
    id,
    type: BillingEventType.PaymentRefunded,
    occurredAt: at,
    refund: {
      paymentId,
      customerId: null,
      amount: 4900,
      amountRefunded: 4900,
      refunded: true,
      currency: "EUR",
      decimals: 2,
      ...patch,
    },
  }
}

let eventCount = 0

/** What the provider reports of the group's subscription `id`. */
function subscribed(
  groupId: string,
  patch: Partial<SubscriptionEvent["subscription"]> = {},
): SubscriptionEvent {
  eventCount++
  return {
    id: `evt_sub_${eventCount}`,
    type: BillingEventType.SubscriptionUpdated,
    occurredAt: new Date(NOW.getTime() + eventCount * 1000),
    subscription: {
      id: "sub_1",
      customerId: "cus_1",
      status: SubscriptionStatus.Active,
      planId: PRO_PLAN_ID,
      priceId: "price_pro",
      currentPeriodEnd: new Date("2027-01-01T10:00:00Z"),
      cancelAtPeriodEnd: false,
      trialEnd: null,
      quantity: 1,
      reference: groupId,
      ...patch,
    },
  }
}

async function queued(sql: postgres.Sql, kind: string): Promise<number> {
  const [{ total }] = await sql<{ total: number }[]>`
    SELECT COUNT(*)::int AS total FROM outbox_events WHERE event_kind = ${kind}
  `
  return total
}

/** Runs the cancel job for the group and returns what it asked the provider to cancel. */
async function runCancelJob(sql: postgres.Sql, groupId: string): Promise<string[]> {
  const cancelled: string[] = []
  const provider = {
    setCancelAtPeriodEnd: (input: { subscriptionId: string; cancelAtPeriodEnd: boolean }) => {
      if (input.cancelAtPeriodEnd) cancelled.push(input.subscriptionId)
      return Promise.resolve({ ok: true })
    },
  } as unknown as BillingProvider
  const job = ownedPlanCancelJob({
    sql,
    provider,
    plans: TEST_PLANS,
    products: CATALOG,
    log: () => {},
  })
  await job({ id: uuidV7(), aggregateId: groupId } as Parameters<typeof job>[0])
  return cancelled
}

/** The test plans and one above Pro. */
const TIERS = [...TEST_PLANS, { ...TEST_PRO_PLAN, id: "team" }]

/** Closes the waiting cancel jobs the way the worker does when it gives them up. */
async function giveUpCancels(sql: postgres.Sql): Promise<void> {
  await sql`
    UPDATE outbox_events
    SET processed_at = now(), attempt_count = ${JOB_RETRY.maxAttempts}, last_error_code = 'Error'
    WHERE event_kind = ${OWNED_PLAN_CANCEL_JOB} AND processed_at IS NULL
  `
}

/** Runs the worker's nightly cleanup job; returns the groups with a cancel waiting, and its log. */
async function runCleanup(
  sql: postgres.Sql,
  provider: BillingProvider | null = createFakeBilling(FAKE_PRO_PRICE_ID),
): Promise<{ waiting: string[]; lines: string[] }> {
  const lines: string[] = []
  const job = JOBS.find(({ kind }) => kind === OUTBOX_CLEANUP_JOB)!.handler({
    sql,
    provider,
    mail: { log: (line: string) => lines.push(line) },
    files: null,
    plans: TIERS,
    products: CATALOG,
  } as unknown as JobDeps)
  await job({ id: uuidV7() } as Parameters<typeof job>[0])
  const rows = await sql<{ aggregateId: string }[]>`
    SELECT aggregate_id FROM outbox_events
    WHERE event_kind = ${OWNED_PLAN_CANCEL_JOB} AND processed_at IS NULL
  `
  return { waiting: rows.map((row) => row.aggregateId), lines }
}

Deno.test("signed disputes keep each transition once and leave the purchased plan alone", async () => {
  await withGroup(async ({ sql, billing, groupId, planId }) => {
    await billing.applyEvent(bought(groupId))
    const route = createBillingWebhookRoute({
      provider: createFakeBilling(FAKE_PRO_PRICE_ID),
      applyDispute: (event) => billing.applyDispute(event),
      applyDisputeCharge: (disputeId, charge) => billing.applyDisputeCharge(disputeId, charge),
      applyEvent: (event) => billing.applyEvent(event),
      log: () => {},
    })
    const post = async (id: string, dispute: string, closed = false) => {
      const body = JSON.stringify({
        id,
        type: closed ? `charge.dispute.closed` : `charge.dispute.created`,
        created: 1800000000,
        api_version: `2026-09-30.endive`,
        data: {
          object: {
            id: dispute,
            charge: `ch_1`,
            payment_intent: closed ? null : `pi_1`,
            status: closed ? `lost` : `needs_response`,
            evidence_details: { due_by: closed ? null : 1800100000 },
          },
        },
      })
      const response = await route.request(`/`, {
        method: `POST`,
        headers: { "stripe-signature": await stripeSignature(body) },
        body,
      })
      return response.status
    }
    await sql`ALTER TABLE billing_dispute_events ADD CONSTRAINT reject CHECK (false)`
    expect(await post(`evt_open`, `du_1`)).toBe(500)
    expect(await sql`SELECT * FROM billing_dispute_events`).toHaveLength(0)
    await sql`ALTER TABLE billing_dispute_events DROP CONSTRAINT reject`
    expect(await Promise.all([post(`evt_open`, `du_1`), post(`evt_open`, `du_1`)]))
      .toEqual([200, 200])
    expect(await sql`SELECT * FROM billing_dispute_events`)
      .toMatchObject([{ customerId: `cus_fake`, chargedAt: expect.any(Date) }])
    expect(await post(`evt_repeat`, `du_1`)).toBe(200)
    expect(await post(`evt_open`, `du_other`)).toBe(200)
    const current = () =>
      sql`
      SELECT dispute_id, charge_id, payment_intent_id, status, evidence_due_by
      FROM billing_disputes ORDER BY dispute_id
    `
    expect([...(await current())]).toEqual([{
      disputeId: `du_1`,
      chargeId: `ch_1`,
      paymentIntentId: `pi_1`,
      status: `needs_response`,
      evidenceDueBy: new Date(1800100000000),
    }])
    expect(await post(`evt_end`, `du_1`, true)).toBe(200)
    expect(await post(`evt_end2`, `du_2`, true)).toBe(200)
    const lost = {
      chargeId: `ch_1`,
      paymentIntentId: `pi_1`,
      status: `lost`,
      evidenceDueBy: null,
    }
    expect([...(await current())]).toEqual([
      { ...lost, disputeId: `du_1` },
      { ...lost, disputeId: `du_2`, paymentIntentId: null },
    ])
    expect(await post(`evt_late`, `du_2`)).toBe(200)
    expect(await post(`evt_end3`, `du_2`, true)).toBe(200)
    expect([...(await current())]).toEqual([
      { ...lost, disputeId: `du_1` },
      { ...lost, disputeId: `du_2` },
    ])
    const events = await sql`
      SELECT event_id FROM billing_dispute_events WHERE occurred_at = to_timestamp(1800000000)
      ORDER BY event_id
    `
    expect(events.map((event) => event.eventId))
      .toEqual([`evt_end`, `evt_end2`, `evt_late`, `evt_open`])
    expect(await planId()).toBe(PRO_PLAN_ID)
    expect(await sql`SELECT * FROM billing_events`).toHaveLength(1)
  })
})

Deno.test("plans bought for one payment, against Postgres", async (t) => {
  await t.step("gives the group the plan it bought", async () => {
    await withGroup(async ({ billing, groupId, planId }) => {
      expect(await billing.applyEvent(bought(groupId))).toBe("applied")
      expect(await planId()).toBe(PRO_PLAN_ID)
    })
  })

  await t.step("ends the plan on a full refund, once, and keeps the row", async () => {
    await withGroup(async ({ sql, billing, groupId, planId }) => {
      await billing.applyEvent(bought(groupId))
      const at = new Date("2026-12-02T10:00:00Z")

      const first = await billing.applyEvent(refunded("pi_1", { at }))
      const redelivered = await billing.applyEvent(refunded("pi_1", { at }))
      const again = await billing.applyEvent(
        refunded("pi_1", { id: "evt_refund_2", at: new Date("2026-12-03T10:00:00Z") }),
      )

      expect([first, redelivered, again]).toEqual(["applied", "duplicate", "duplicate"])
      expect(await planId()).toBe(FREE_PLAN_ID)
      expect((await billing.purchasesOf(groupId)).map((row) => row.refundedAt))
        .toEqual([at.toISOString()])
      expect(await queued(sql, "group.purchase.refunded")).toBe(1)
    })
  })

  await t.step("lands a purchase already refunded when the refund came first", async () => {
    await withGroup(async ({ billing, groupId, planId }) => {
      expect(await billing.applyEvent(refunded("pi_1"))).toBe("ignored")

      expect(await billing.applyEvent(bought(groupId))).toBe("applied")

      expect(await planId()).toBe(FREE_PLAN_ID)
      expect((await billing.purchasesOf(groupId))[0].refundedAt).toBe(NOW.toISOString())
    })
  })

  await t.step("changes nothing on a partial refund, and ends the plan on the rest", async () => {
    await withGroup(async ({ sql, billing, groupId, planId }) => {
      await billing.applyEvent(bought(groupId))

      const part = refunded("pi_1", { id: "evt_part", amountRefunded: 100, refunded: false })
      expect(await billing.applyEvent(part)).toBe("ignored")
      expect(await planId()).toBe(PRO_PLAN_ID)
      expect((await billing.purchasesOf(groupId))[0].refundedAt).toBeNull()
      expect(await queued(sql, "group.purchase.refunded")).toBe(0)

      expect(await billing.applyEvent(refunded("pi_1"))).toBe("applied")
      expect(await planId()).toBe(FREE_PLAN_ID)
    })
  })

  // A refund recorded outside the event's transaction waits for a second connection of a busy
  // pool, which never comes.
  await t.step("records a refund on the event's own connection", async () => {
    await withGroup(async ({ billing, groupId }) => {
      await billing.applyEvent(bought(groupId))
      let timer: ReturnType<typeof setTimeout> | undefined
      const deadline = new Promise<string>((resolve) => {
        timer = setTimeout(() => resolve("still waiting after 5s"), 5000)
      })

      const outcome = await Promise.race([billing.applyEvent(refunded("pi_1")), deadline])
      clearTimeout(timer)

      expect(outcome).toBe("applied")
    }, 1)
  })

  await t.step("acknowledges a refund of a payment it sold nothing for", async () => {
    await withGroup(async ({ sql, billing, groupId, planId }) => {
      await billing.applyEvent(bought(groupId))

      expect(await billing.applyEvent(refunded("pi_elsewhere"))).toBe("ignored")

      expect(await planId()).toBe(PRO_PLAN_ID)
      expect(await queued(sql, "group.purchase.refunded")).toBe(0)
    })
  })

  await t.step("ends the plan on a signed charge.refunded sent to the webhook route", async () => {
    await withGroup(async ({ billing, groupId, planId }) => {
      await billing.applyEvent(bought(groupId))
      const app = new Hono<APIContext>()
      app.route(
        "/webhooks/billing",
        createBillingWebhookRoute({
          provider: createFakeBilling(FAKE_PRO_PRICE_ID),
          applyDispute: (event) => billing.applyDispute(event),
          applyDisputeCharge: (disputeId, charge) => billing.applyDisputeCharge(disputeId, charge),
          applyEvent: (event) => billing.applyEvent(event),
          log: () => {},
        }),
      )
      const body = chargeRefundedEvent({ paymentId: "pi_1", amount: 4900 })

      const response = await app.request("http://local/webhooks/billing", {
        method: "POST",
        headers: { "stripe-signature": await stripeSignature(body) },
        body,
      })

      expect([response.status, await response.json()])
        .toEqual([200, { received: true, outcome: "applied" }])
      expect(await planId()).toBe(FREE_PLAN_ID)
    })
  })

  await t.step("records a second purchase of an owned plan as one to refund", async () => {
    await withGroup(async ({ billing, groupId, planId }) => {
      await billing.applyEvent(bought(groupId, 1))

      expect(await billing.applyEvent(bought(groupId, 2))).toBe("bought_twice")
      expect(await billing.purchasesOf(groupId)).toHaveLength(2)
      await billing.applyEvent(refunded("pi_2"))
      expect(await planId()).toBe(PRO_PLAN_ID)
    })
  })

  await t.step("cancels a renewing subscription at the end of its period, once", async () => {
    await withGroup(async ({ sql, billing, groupId }) => {
      await billing.applyEvent(subscribed(groupId))
      await billing.applyEvent(bought(groupId))
      expect(await queued(sql, OWNED_PLAN_CANCEL_JOB)).toBe(1)

      expect(await runCancelJob(sql, groupId)).toEqual(["sub_1"])
      await billing.applyEvent(subscribed(groupId, { cancelAtPeriodEnd: true }))
      expect(await runCancelJob(sql, groupId)).toEqual([])
    })
  })

  await t.step("cancels nothing when the purchase was refunded before the job ran", async () => {
    await withGroup(async ({ sql, billing, groupId }) => {
      await billing.applyEvent(subscribed(groupId))
      await billing.applyEvent(bought(groupId))
      await billing.applyEvent(refunded("pi_1"))

      expect(await runCancelJob(sql, groupId)).toEqual([])
    })
  })

  await t.step("queues the cancel again when the subscription is resumed", async () => {
    await withGroup(async ({ sql, billing, groupId }) => {
      await billing.applyEvent(subscribed(groupId))
      await billing.applyEvent(bought(groupId))
      await sql`DELETE FROM outbox_events WHERE event_kind = ${OWNED_PLAN_CANCEL_JOB}`

      await billing.applyEvent(subscribed(groupId, { quantity: 5 }))

      expect(await queued(sql, OWNED_PLAN_CANCEL_JOB)).toBe(1)
      // The seats of a plan the group owns are no longer synced, which would charge for them.
      expect(await queued(sql, "billing.seat-sync")).toBe(0)
    })
  })

  await t.step("refunds a subscription paid for after the plan was bought", async () => {
    await withGroup(async ({ sql, billing, groupId }) => {
      await billing.applyEvent(bought(groupId))

      expect(await billing.applyEvent(subscribed(groupId))).toBe("canceling")

      expect(await billing.get(groupId)).toBeNull()
      expect(await sql`SELECT 1 FROM billing_duplicate_subscriptions`).toHaveLength(1)
    })
  })

  await t.step("takes a new subscription again after a full refund", async () => {
    await withGroup(async ({ billing, groupId }) => {
      await billing.applyEvent(bought(groupId))
      await billing.applyEvent(refunded("pi_1"))

      expect(await billing.applyEvent(subscribed(groupId))).toBe("applied")
    })
  })

  await t.step("mails an owner no payment notice for the subscription it replaced", async () => {
    await withGroup(async ({ sql, billing, groupId }) => {
      await billing.applyEvent(subscribed(groupId, { status: SubscriptionStatus.PastDue }))
      const [notice] = await sql`
        SELECT id, aggregate_id, aggregate_version FROM outbox_events
        WHERE event_kind = ${BILLING_NOTICE_JOBS[BillingNoticeKind.PaymentFailed]}
      `
      // The owner has no proven address, so a notice the job means to send is logged instead.
      const run = async () => {
        const logged: string[] = []
        const job = billingNoticeMailJob(BillingNoticeKind.PaymentFailed, {
          sql,
          sender: { send: () => Promise.reject(new Error("no address to send to")) },
          brand: { webAppUrl: "https://app.example.com" },
          log: (line) => logged.push(line),
          now: () => NOW,
          graceDays: 7,
          plans: TEST_PLANS,
          products: CATALOG,
        })
        await job(notice as Parameters<typeof job>[0])
        return logged.length
      }
      expect(await run()).toBe(1)

      await billing.applyEvent(bought(groupId))

      expect(await run()).toBe(0)
    })
  })

  await t.step("bills no seats to a group that owns its plan", async () => {
    await withGroup(async ({ sql, billing, groupId }) => {
      const perSeat = TEST_PLANS.map((plan) =>
        plan.id === PRO_PLAN_ID ? { ...plan, perSeat: true } : plan
      )
      await billing.applyEvent(subscribed(groupId, { quantity: 5 }))
      const asked: number[] = []
      const provider = {
        updateQuantity: (input: { quantity: number }) => {
          asked.push(input.quantity)
          return Promise.resolve({ ok: true, value: { quantity: 5 } })
        },
      } as unknown as BillingProvider
      const job = seatSyncJob({ sql, provider, plans: perSeat, products: CATALOG })
      const run = () => job({ id: uuidV7(), aggregateId: groupId } as Parameters<typeof job>[0])
      await run()
      expect(asked).toEqual([1])
      expect(await queueSeatDrift(sql, NOW, perSeat, CATALOG)).toBe(1)

      await billing.applyEvent(bought(groupId))
      await run()

      expect(asked).toEqual([1])
      expect(await queueSeatDrift(sql, NOW, perSeat, CATALOG)).toBe(0)
    })
  })

  await t.step("shows the operator area the owned plan, until it is refunded", async () => {
    await withGroup(async ({ sql, billing, groupId }) => {
      const seen = async () => {
        const detail = await readAdminGroup(sql, groupId, 7, undefined, CATALOG)
        const { groups } = await listAdminGroups(
          sql,
          { ...ADMIN_GROUP_NO_FILTER, query: groupId },
          25,
          7,
          CATALOG,
        )
        expect(groups[0]).toEqual(detail!.group)
        return { planId: detail!.group.planId, planOwned: detail!.group.planOwned }
      }
      expect(await seen()).toEqual({ planId: FREE_PLAN_ID, planOwned: false })

      await billing.applyEvent(bought(groupId))
      expect(await seen()).toEqual({ planId: PRO_PLAN_ID, planOwned: true })

      await billing.applyEvent(refunded("pi_1"))
      expect(await seen()).toEqual({ planId: FREE_PLAN_ID, planOwned: false })
    })
  })

  await t.step("shows the operator area a higher plan paid for over the bought one", async () => {
    const tiers = [...TEST_PLANS, { ...TEST_PRO_PLAN, id: "team" }]
    await withGroup(async ({ sql, groupId }) => {
      const billing = new PostgresBillingRepository(sql, tiers, CATALOG)
      const seen = async () => {
        const detail = await readAdminGroup(sql, groupId, 7, undefined, CATALOG, tiers)
        const { groups } = await listAdminGroups(
          sql,
          { ...ADMIN_GROUP_NO_FILTER, query: groupId },
          25,
          7,
          CATALOG,
          tiers,
        )
        expect(groups[0]).toEqual(detail!.group)
        return { planId: detail!.group.planId, planOwned: detail!.group.planOwned }
      }
      await billing.applyEvent(bought(groupId))
      await billing.applyEvent(
        subscribed(groupId, { planId: "team", currentPeriodEnd: new Date("2099-01-01T00:00:00Z") }),
      )

      expect(await seen()).toEqual({ planId: "team", planOwned: true })
      expect(await groupPlanId(billing, groupId, NOW, 7, tiers, CATALOG)).toBe("team")
    })
  })

  await t.step("refuses an operator's gift to a group that owns its plan", async () => {
    await withGroup(async ({ sql, billing, groupId }) => {
      await billing.applyEvent(bought(groupId))
      const request = {
        idempotencyKey: uuidV7(),
        groupId,
        operatorId: await operatorUser(sql, UserRole.SUPERVISOR),
        minRole: UserRole.SUPERVISOR,
      }
      await claimAdminBillingAction(sql, { ...request, action: "gift" })
      const give = () =>
        giveBillingGift(sql, {
          ...request,
          now: NOW,
          ip: null,
          userAgent: null,
          planId: PRO_PLAN_ID,
          reason: "goodwill",
          endsAt: null,
        }, CATALOG)

      expect(await give()).toBe(BillingGiftOutcome.Owned)

      await billing.applyEvent(refunded("pi_1"))
      expect(await give()).toBe(BillingGiftOutcome.Done)
    })
  })
})

Deno.test("the nightly cleanup and a cancel of a replaced subscription that was given up", async (t) => {
  await t.step("queues it again for the group that is due, and for no other", async () => {
    await withGroup(async ({ sql, billing, groupId }) => {
      const [{ ownerUserId }] = await sql<{ ownerUserId: number }[]>`
        SELECT owner_user_id FROM groups WHERE id = ${groupId}
      `
      const other = uuidV7()
      await new PostgresGroupRepository(sql).create({ id: other, name: "Other" }, ownerUserId)
      const credits = bought(other, 2)
      credits.purchase.productId = CREDITS_PRODUCT_ID
      await billing.applyEvent(subscribed(other, { id: "sub_2", customerId: "cus_2" }))
      expect(await billing.applyEvent(credits)).toBe("applied")
      await billing.applyEvent(subscribed(groupId))
      await billing.applyEvent(bought(groupId))
      await giveUpCancels(sql)

      const { waiting, lines } = await runCleanup(sql)

      expect(waiting).toEqual([groupId])
      expect(lines).toContain("Queued a cancel of a replaced subscription for 1 group(s)")
      expect(await runCancelJob(sql, groupId)).toEqual(["sub_1"])
    })
  })

  await t.step("queues nothing without a billing provider", async () => {
    await withGroup(async ({ sql, billing, groupId }) => {
      await billing.applyEvent(subscribed(groupId))
      await billing.applyEvent(bought(groupId))
      await giveUpCancels(sql)

      expect((await runCleanup(sql, null)).waiting).toEqual([])
    })
  })

  /** Each makes the cancel of a group that was due unneeded. */
  const changes: [string, (setup: Setup) => Promise<unknown>][] = [
    [
      "already ends with its period",
      ({ billing, groupId }) =>
        billing.applyEvent(subscribed(groupId, { cancelAtPeriodEnd: true })),
    ],
    ["is canceled", ({ billing, groupId }) =>
      billing.applyEvent({
        ...subscribed(groupId, { status: SubscriptionStatus.Canceled }),
        type: BillingEventType.SubscriptionCanceled,
      })],
    [
      "renews after a full refund of the plan",
      ({ billing }) => billing.applyEvent(refunded("pi_1")),
    ],
    [
      "was handed over to a new owner",
      ({ sql, groupId }) => sql.begin((tx) => handOverBilling(tx, groupId)),
    ],
    [
      "is for a higher plan than the owned one",
      ({ sql, groupId }) =>
        new PostgresBillingRepository(sql, TIERS, CATALOG)
          .applyEvent(subscribed(groupId, { planId: "team" })),
    ],
  ]
  for (const [name, change] of changes) {
    await t.step(`queues nothing once the subscription ${name}`, async () => {
      await withGroup(async (setup) => {
        const { sql, billing, groupId } = setup
        await billing.applyEvent(subscribed(groupId))
        await billing.applyEvent(bought(groupId))
        await giveUpCancels(sql)
        expect((await runCleanup(sql)).waiting).toEqual([groupId])

        await change(setup)
        await giveUpCancels(sql)

        expect((await runCleanup(sql)).waiting).toEqual([])
      })
    })
  }
})
