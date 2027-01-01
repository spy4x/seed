/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import {
  type BillingEvent,
  BillingEventType,
  BillingPeriod,
  type BillingProvider,
  type SubscriptionEvent,
  SubscriptionStatus,
} from "@spy4x/billing"
import {
  BILLING_EVENTS,
  BillingCheckoutCommand,
  BillingError,
  BillingNoticeKind,
  effectivePlanId,
  findPlan,
  FREE_PLAN_ID,
  type Plan,
  PRO_PLAN_ID,
} from "@domain/billing"
import { GroupError, GroupRole } from "@domain/groups"
import { PostgresBillingRepository } from "@server/billing/postgres-billing-repository.ts"
import { readAdminUserParts } from "@server/auth/admin-users.ts"
import { BILLING_NOTICE_JOBS } from "@server/billing/billing-notices.ts"
import { billingNoticeMailJob } from "@server/jobs/billing-notice-mail.ts"
import { AdminJobActionOutcome, UserRole } from "@domain/identity"
import { runJobNow } from "@server/jobs/admin-jobs.ts"
import { operatorUser } from "./group-team.ts"
import { JOB_AGGREGATE, type JobHandler } from "@server/jobs/jobs.ts"
import { TEST_PLANS, TEST_PRO_PLAN } from "../../libs/domain/billing/test-plans.ts"
import { createOutboxProcessor } from "@server/jobs/wiring.ts"
import { capturingLogger, loggingProcessor } from "./job-logs.ts"
import type { EmailMessage } from "@spy4x/email/message"
import type { EmailSender } from "@spy4x/email/sender"
import { createPostgresAuthStore } from "@spy4x/server/auth/postgres"
import { PostgresGroupRepository } from "@server/groups/postgres-group-repository.ts"
import { purgeDeletedGroups } from "@server/groups/purge-deleted-groups.ts"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { expectVersion7Ids } from "./ids.ts"
import { createBillingCheckoutHandler } from "../../apps/api/features/billing/handlers.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * Webhook events applied to a real Postgres built from the migrations. Needs `DB_HOST`, `DB_USER`,
 * `DB_PASS` and `DB_NAME` (`test:integration:throwaway`); it fails when they are missing rather
 * than skipping.
 */

async function withSchema(body: (sql: postgres.Sql) => Promise<void>): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const schema = `billing_test_${uuidV7().replaceAll("-", "")}`
  const sql = postgres({
    ...settings,
    max: 10,
    transform: postgres.camel,
    database: schema,
    onnotice: () => {},
  })
  try {
    await createTestDatabase(admin, schema)
    await body(sql)
  } finally {
    await sql.end({ timeout: 5 })
    await dropTestDatabase(admin, schema)
    await admin.end({ timeout: 5 })
  }
}

/** A new user and the group they own. */
async function seedGroup(sql: postgres.Sql): Promise<{ groupId: string; owner: number }> {
  const owner = (await sql<{ id: number }[]>`
    WITH auth_user AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id)
    INSERT INTO users (id) SELECT id FROM auth_user RETURNING id
  `)[0].id
  const groupId = uuidV7()
  await new PostgresGroupRepository(sql).create({ id: groupId, name: "Team" }, owner)
  return { groupId, owner }
}

const T0 = new Date("2026-10-01T10:00:00Z")
// The worker names the plan from the product's own catalog, so a product that renames it still
// passes.
const PRO_NAME = findPlan(PRO_PLAN_ID)!.name

function event(
  input: {
    id: string
    type?: SubscriptionEvent["type"]
    at?: Date
    reference?: string | null
    subscriptionId?: string
    customerId?: string
    status?: SubscriptionStatus
    currentPeriodEnd?: Date
    cancelAtPeriodEnd?: boolean
    trialEnd?: Date | null
    quantity?: number | null
    /** The price the event bills, with the plan and period the adapter maps it to. */
    price?: { priceId: string; planId: string | null; period?: BillingPeriod }
  },
): SubscriptionEvent {
  const price = input.price ??
    { priceId: "price_pro", planId: PRO_PLAN_ID, period: BillingPeriod.Monthly }
  return {
    id: input.id,
    type: input.type ?? BillingEventType.SubscriptionCreated,
    occurredAt: input.at ?? T0,
    subscription: {
      id: input.subscriptionId ?? "sub_1",
      customerId: input.customerId ?? "cus_1",
      status: input.status ?? SubscriptionStatus.Active,
      planId: price.planId,
      priceId: price.priceId,
      ...(price.period === undefined ? {} : { period: price.period }),
      currentPeriodEnd: input.currentPeriodEnd ?? new Date("2026-11-01T10:00:00Z"),
      cancelAtPeriodEnd: input.cancelAtPeriodEnd ?? false,
      trialEnd: input.trialEnd ?? null,
      quantity: input.quantity === undefined ? 1 : input.quantity,
      reference: input.reference === undefined ? null : input.reference,
    },
  }
}

interface ChangeRow extends postgres.Row {
  eventKind: string
  actorUserId: number
}

async function planChanges(sql: postgres.Sql, groupId: string): Promise<ChangeRow[]> {
  return await sql<ChangeRow[]>`
    SELECT event_kind, actor_user_id FROM outbox_events
    WHERE group_id = ${groupId} AND event_kind LIKE 'group.plan.%'
    ORDER BY id
  `
}

async function nextSequence(sql: postgres.Sql, groupId: string): Promise<string> {
  return (await sql<{ next: string }[]>`
    SELECT next_change_sequence::text AS next FROM groups WHERE id = ${groupId}
  `)[0].next
}

Deno.test("billing events against Postgres", async (t) => {
  await withSchema(async (sql) => {
    const billing = new PostgresBillingRepository(sql)

    await t.step(
      "paid invoices keep the actual charge and provider time once per invoice",
      async () => {
        const { groupId, owner } = await seedGroup(sql)
        await sql`
          INSERT INTO user_billing_customers (user_id, provider_customer_id)
          VALUES (${owner}, 'cus_person')
        `
        await sql`
          INSERT INTO billing_customers (group_id, provider_customer_id)
          VALUES (${groupId}, 'cus_team')
        `
        const discounted = {
          id: "evt_discount",
          type: BillingEventType.PaymentSucceeded,
          occurredAt: T0,
          payment: {
            invoiceId: "in_discount",
            customerId: "cus_team",
            subscriptionId: "sub_team",
            amount: 735,
            currency: "KWD",
            decimals: 3,
          },
        } as const
        const trial = {
          ...discounted,
          id: "evt_trial",
          occurredAt: new Date(T0.getTime() - 1000),
          payment: { ...discounted.payment, invoiceId: "in_trial", amount: 0 },
        }
        const personal = {
          ...discounted,
          id: "evt_person",
          payment: {
            invoiceId: "in_person",
            customerId: "cus_person",
            subscriptionId: null,
            amount: 1500,
            currency: "JPY",
            decimals: 0,
          },
        }
        const free = {
          ...personal,
          id: "evt_free",
          payment: { ...personal.payment, invoiceId: "in_free", customerId: null, amount: 0 },
        }
        await sql`INSERT INTO billing_events (id, event_type) VALUES ('evt_old', 4)`
        expect(
          (await Promise.all([billing.applyEvent(discounted), billing.applyEvent(discounted)]))
            .sort(),
        )
          .toEqual(["duplicate", "ignored"])
        const replay = { ...discounted, id: "evt_again", occurredAt: new Date(T0.getTime() + 1000) }
        expect(await billing.applyEvent(replay)).toBe("ignored")
        expect(await billing.applyEvent(replay)).toBe("duplicate")
        for (const invoice of [trial, free, personal]) {
          expect(await billing.applyEvent(invoice)).toBe("ignored")
        }
        await billing.applyEvent({
          ...personal,
          id: "evt_failed",
          type: BillingEventType.PaymentFailed,
          payment: { ...personal.payment, invoiceId: "in_failed" },
        })
        const rows = await sql`
          SELECT invoice_id, customer_id, subscription_id, amount::int, currency, decimals, occurred_at
          FROM billing_invoices ORDER BY invoice_id
        `
        expect([...rows]).toEqual(
          [discounted, free, personal, trial].map(({ payment, occurredAt }) => ({
            ...payment,
            occurredAt,
          })),
        )
        await sql`
          ALTER TABLE billing_invoices ADD CONSTRAINT reject_payment CHECK (invoice_id <> 'in_retry')
        `
        const retry = {
          ...personal,
          id: "evt_retry",
          payment: { ...personal.payment, invoiceId: "in_retry" },
        }
        await expect(billing.applyEvent(retry)).rejects.toThrow("reject_payment")
        await sql`ALTER TABLE billing_invoices DROP CONSTRAINT reject_payment`
        expect(await billing.applyEvent(retry)).toBe("ignored")
        expect(await sql`SELECT 1 FROM billing_invoices WHERE invoice_id = 'in_retry'`)
          .toHaveLength(1)
      },
    )

    await t.step(
      "a checkout's subscription puts the group on its plan and writes one plan-changed event",
      async () => {
        const { groupId, owner } = await seedGroup(sql)

        const outcome = await billing.applyEvent(event({ id: "evt_a1", reference: groupId }))

        expect(outcome).toBe("applied")
        expect(await billing.get(groupId)).toMatchObject({
          planId: PRO_PLAN_ID,
          status: SubscriptionStatus.Active,
          providerSubscriptionId: "sub_1",
        })
        expect(await billing.customerOf(groupId)).toBe("cus_1")
        expect(await planChanges(sql, groupId)).toEqual([
          { eventKind: BILLING_EVENTS.planChanged, actorUserId: owner },
        ])
      },
    )

    await t.step("a second delivery of the same event changes nothing", async () => {
      const { groupId } = await seedGroup(sql)
      await billing.applyEvent(event({ id: "evt_b1", reference: groupId, customerId: "cus_b" }))
      const sequence = await nextSequence(sql, groupId)

      const again = await billing.applyEvent(
        event({
          id: "evt_b1",
          reference: groupId,
          customerId: "cus_b",
          type: BillingEventType.SubscriptionCanceled,
          status: SubscriptionStatus.Canceled,
          at: new Date(T0.getTime() + 60_000),
        }),
      )

      expect(again).toBe("duplicate")
      expect((await billing.get(groupId))?.status).toBe(SubscriptionStatus.Active)
      expect(await nextSequence(sql, groupId)).toBe(sequence)
      expect(await planChanges(sql, groupId)).toHaveLength(1)
    })

    await t.step("an event older than the stored one never rolls the plan back", async () => {
      const { groupId } = await seedGroup(sql)
      await billing.applyEvent(
        event({
          id: "evt_c2",
          reference: groupId,
          customerId: "cus_c",
          type: BillingEventType.SubscriptionUpdated,
          status: SubscriptionStatus.PastDue,
          at: new Date(T0.getTime() + 60_000),
        }),
      )

      const late = await billing.applyEvent(
        event({ id: "evt_c1", reference: groupId, customerId: "cus_c", at: T0 }),
      )

      expect(late).toBe("stale")
      expect((await billing.get(groupId))?.status).toBe(SubscriptionStatus.PastDue)
      expect(await planChanges(sql, groupId)).toHaveLength(1)
    })

    await t.step(
      "within one second, a creation arriving after the cancellation does not revive it",
      async () => {
        const { groupId } = await seedGroup(sql)
        await billing.applyEvent(
          event({
            id: "evt_d2",
            reference: groupId,
            customerId: "cus_d",
            type: BillingEventType.SubscriptionCanceled,
            status: SubscriptionStatus.Canceled,
          }),
        )

        const late = await billing.applyEvent(
          event({ id: "evt_d1", reference: groupId, customerId: "cus_d" }),
        )

        expect(late).toBe("stale")
        expect((await billing.get(groupId))?.status).toBe(SubscriptionStatus.Canceled)
      },
    )

    await t.step(
      "a later event without the checkout's reference finds the group by its customer",
      async () => {
        const { groupId } = await seedGroup(sql)
        await billing.applyEvent(event({ id: "evt_e1", reference: groupId, customerId: "cus_e" }))

        const outcome = await billing.applyEvent(
          event({
            id: "evt_e2",
            reference: null,
            customerId: "cus_e",
            type: BillingEventType.SubscriptionCanceled,
            status: SubscriptionStatus.Canceled,
            at: new Date(T0.getTime() + 60_000),
          }),
        )

        expect(outcome).toBe("applied")
        expect((await billing.get(groupId))?.status).toBe(SubscriptionStatus.Canceled)
      },
    )

    await t.step(
      "the end of a group's old subscription does not end the new one that replaced it",
      async () => {
        const { groupId } = await seedGroup(sql)
        await billing.applyEvent(
          event({
            id: "evt_f1",
            reference: groupId,
            customerId: "cus_f",
            subscriptionId: "sub_new",
          }),
        )

        const outcome = await billing.applyEvent(
          event({
            id: "evt_f2",
            reference: groupId,
            customerId: "cus_f",
            subscriptionId: "sub_old",
            type: BillingEventType.SubscriptionCanceled,
            status: SubscriptionStatus.Canceled,
            at: new Date(T0.getTime() + 60_000),
          }),
        )

        expect(outcome).toBe("stale")
        expect(await billing.get(groupId)).toMatchObject({
          providerSubscriptionId: "sub_new",
          status: SubscriptionStatus.Active,
        })
      },
    )

    await t.step("an event that names no group of this app is kept and ignored", async () => {
      const outcome = await billing.applyEvent(
        event({ id: "evt_g1", reference: uuidV7(), customerId: "cus_unknown" }),
      )
      const payment: BillingEvent = {
        id: "evt_g2",
        type: BillingEventType.PaymentSucceeded,
        occurredAt: T0,
        payment: {
          invoiceId: "in_1",
          customerId: "cus_unknown",
          subscriptionId: null,
          amount: 900,
          currency: "EUR",
          decimals: 2,
        },
      }

      expect(outcome).toBe("ignored")
      expect(await billing.applyEvent(payment)).toBe("ignored")
      expect(await billing.applyEvent(payment)).toBe("duplicate")
      const [receipt] =
        await sql`SELECT customer_id FROM billing_invoices WHERE event_id = 'evt_g2'`
      expect(receipt.customerId).toBe("cus_unknown")
    })

    const YEARLY = {
      priceId: "price_pro_yearly",
      planId: PRO_PLAN_ID,
      period: BillingPeriod.Yearly,
    }

    await t.step(
      "the period of the price the provider reports is stored, and a switch updates it and the pages",
      async () => {
        const { groupId } = await seedGroup(sql)

        const bought = await billing.applyEvent(
          event({
            id: "evt_period_1",
            reference: groupId,
            customerId: "cus_period_1",
            price: YEARLY,
          }),
        )
        const yearly = (await billing.get(groupId))?.period
        const switched = await billing.applyEvent(
          event({
            id: "evt_period_2",
            type: BillingEventType.SubscriptionUpdated,
            reference: groupId,
            customerId: "cus_period_1",
            at: new Date(T0.getTime() + 60_000),
          }),
        )

        expect([bought, switched]).toEqual(["applied", "applied"])
        expect([yearly, (await billing.get(groupId))?.period])
          .toEqual([BillingPeriod.Yearly, BillingPeriod.Monthly])
        expect(await planChanges(sql, groupId)).toHaveLength(2)
      },
    )

    await t.step("a second delivery of a yearly event changes nothing", async () => {
      const { groupId } = await seedGroup(sql)
      const yearly = event({
        id: "evt_period_3",
        reference: groupId,
        customerId: "cus_period_2",
        price: YEARLY,
      })
      await billing.applyEvent(yearly)
      const sequence = await nextSequence(sql, groupId)

      const again = await billing.applyEvent({
        ...yearly,
        subscription: { ...yearly.subscription, period: BillingPeriod.Monthly },
      })

      expect(again).toBe("duplicate")
      expect((await billing.get(groupId))?.period).toBe(BillingPeriod.Yearly)
      expect(await nextSequence(sql, groupId)).toBe(sequence)
      expect(await planChanges(sql, groupId)).toHaveLength(1)
    })

    const UNKNOWN_PRICE = { priceId: "price_nobody_sells", planId: null }

    await t.step(
      "a canceled event on a price no plan maps to ends the group's paid plan",
      async () => {
        const { groupId } = await seedGroup(sql)
        await billing.applyEvent(
          event({ id: "evt_unknown_cancel_1", reference: groupId, customerId: "cus_unknown_1" }),
        )

        const outcome = await billing.applyEvent(event({
          id: "evt_unknown_cancel_2",
          type: BillingEventType.SubscriptionCanceled,
          reference: groupId,
          customerId: "cus_unknown_1",
          status: SubscriptionStatus.Canceled,
          at: new Date(T0.getTime() + 60_000),
          price: UNKNOWN_PRICE,
        }))

        const stored = await billing.get(groupId)
        expect(outcome).toBe("applied")
        expect([stored?.planId, stored?.status]).toEqual([null, SubscriptionStatus.Canceled])
        expect(effectivePlanId(stored, T0, 7)).toBe(FREE_PLAN_ID)
        expect(await planChanges(sql, groupId)).toHaveLength(2)
      },
    )

    await t.step(
      "an active event on a price no plan maps to keeps the held subscription, and its resend applies once the price is known",
      async () => {
        const { groupId } = await seedGroup(sql)
        await billing.applyEvent(
          event({ id: "evt_unknown_active_1", reference: groupId, customerId: "cus_unknown_2" }),
        )
        const held = await billing.get(groupId)
        const moved = {
          id: "evt_unknown_active_2",
          type: BillingEventType.SubscriptionUpdated as const,
          reference: groupId,
          customerId: "cus_unknown_2",
          at: new Date(T0.getTime() + 60_000),
        }

        const outcome = await billing.applyEvent(event({ ...moved, price: UNKNOWN_PRICE }))
        const kept = [await billing.get(groupId), (await planChanges(sql, groupId)).length]
        // The operator adds the price to the settings and Stripe resends the same event.
        const resent = await billing.applyEvent(event({
          ...moved,
          price: { ...UNKNOWN_PRICE, planId: PRO_PLAN_ID, period: BillingPeriod.Yearly },
        }))

        expect(outcome).toBe("unknown_price")
        expect(kept).toEqual([held, 1])
        expect(resent).toBe("applied")
        expect((await billing.get(groupId))?.period).toBe(BillingPeriod.Yearly)
      },
    )

    await t.step(
      "a failed payment on a price no plan maps to starts the grace period, and the group is on Free once it is over",
      async () => {
        const { groupId } = await seedGroup(sql)
        await billing.applyEvent(
          event({ id: "evt_unknown_due_1", reference: groupId, customerId: "cus_unknown_4" }),
        )
        const DAY = 24 * 60 * 60_000
        const failedAt = new Date(T0.getTime() + DAY)
        const failed = event({
          id: "evt_unknown_due_2",
          type: BillingEventType.SubscriptionUpdated,
          reference: groupId,
          customerId: "cus_unknown_4",
          status: SubscriptionStatus.PastDue,
          at: failedAt,
          price: UNKNOWN_PRICE,
        })

        const outcomes = [await billing.applyEvent(failed), await billing.applyEvent(failed)]

        const stored = await billing.get(groupId)
        expect(outcomes).toEqual(["unknown_price", "unknown_price"])
        expect([stored?.planId, stored?.status, stored?.pastDueSince])
          .toEqual([PRO_PLAN_ID, SubscriptionStatus.PastDue, failedAt])
        expect(effectivePlanId(stored, new Date(failedAt.getTime() + 6 * DAY), 7))
          .toBe(PRO_PLAN_ID)
        expect(effectivePlanId(stored, new Date(failedAt.getTime() + 8 * DAY), 7))
          .toBe(FREE_PLAN_ID)
        expect(await planChanges(sql, groupId)).toHaveLength(2)

        // A cancellation sent twice while past due waits for payment to recover.
        const later = {
          type: BillingEventType.SubscriptionUpdated as const,
          reference: groupId,
          customerId: "cus_unknown_4",
          status: SubscriptionStatus.PastDue,
          price: UNKNOWN_PRICE,
        }
        const HOUR = 60 * 60_000
        await billing.applyEvent(
          event({ ...later, id: "evt_unknown_due_3", at: new Date(failedAt.getTime() + HOUR) }),
        )
        const ending = event({
          ...later,
          id: "evt_unknown_due_4",
          at: new Date(failedAt.getTime() + 2 * HOUR),
          cancelAtPeriodEnd: true,
        })
        await billing.applyEvent(ending)
        await billing.applyEvent(ending)
        const mails = () =>
          sql<{ eventKind: string }[]>`
          SELECT event_kind FROM outbox_events
          WHERE aggregate_id = ${groupId} AND aggregate_type = ${JOB_AGGREGATE}
          ORDER BY available_at
        `
        expect(await mails()).toEqual([{
          eventKind: BILLING_NOTICE_JOBS[BillingNoticeKind.PaymentFailed],
        }])
        const recovered = event({
          ...later,
          id: "evt_unknown_due_5",
          at: new Date(failedAt.getTime() + 3 * HOUR),
          status: SubscriptionStatus.Active,
          cancelAtPeriodEnd: true,
        })
        await billing.applyEvent(recovered)
        await billing.applyEvent(recovered)
        expect((await mails()).map((mail) => mail.eventKind)).toEqual([
          BILLING_NOTICE_JOBS[BillingNoticeKind.PaymentFailed],
          BILLING_NOTICE_JOBS[BillingNoticeKind.PlanEnding],
        ])
      },
    )

    await t.step(
      "a payment that succeeds after a failed one on a price no plan maps to keeps the paid plan past the grace period and records the change",
      async () => {
        const { groupId } = await seedGroup(sql)
        await billing.applyEvent(
          event({ id: "evt_unknown_back_1", reference: groupId, customerId: "cus_unknown_5" }),
        )
        const DAY = 24 * 60 * 60_000
        const moved = {
          type: BillingEventType.SubscriptionUpdated as const,
          reference: groupId,
          customerId: "cus_unknown_5",
          price: UNKNOWN_PRICE,
        }

        const outcomes = [
          await billing.applyEvent(event({
            ...moved,
            id: "evt_unknown_back_2",
            status: SubscriptionStatus.PastDue,
            at: new Date(T0.getTime() + DAY),
          })),
          await billing.applyEvent(event({
            ...moved,
            id: "evt_unknown_back_3",
            at: new Date(T0.getTime() + 2 * DAY),
          })),
        ]

        const stored = await billing.get(groupId)
        expect(outcomes).toEqual(["unknown_price", "unknown_price"])
        expect([stored?.planId, stored?.status, stored?.pastDueSince])
          .toEqual([PRO_PLAN_ID, SubscriptionStatus.Active, null])
        expect(effectivePlanId(stored, new Date(T0.getTime() + 20 * DAY), 7)).toBe(PRO_PLAN_ID)
        expect(await planChanges(sql, groupId)).toHaveLength(3)
      },
    )

    await t.step(
      "a group whose first subscription bills a price no plan maps to holds it on the free plan and refuses a second checkout",
      async () => {
        const { groupId, owner } = await seedGroup(sql)
        const first = {
          id: "evt_unknown_first_1",
          reference: groupId,
          customerId: "cus_unknown_3",
        }
        const checkout = createBillingCheckoutHandler({
          billing,
          groups: { roleOf: () => Promise.resolve(GroupRole.OWNER) },
          provider: {
            createCheckout: () => Promise.reject(new Error("a second checkout must not start")),
          } as unknown as BillingProvider,
          webAppUrl: "https://app.example.com",
          log: () => {},
          graceDays: 7,
          trialRequiresCard: true,
          promotionCodes: false,
          tax: false,
          referrals: false,
          countNotes: () => Promise.resolve(0),
          now: () => T0,
        })

        const outcome = await billing.applyEvent(event({ ...first, price: UNKNOWN_PRICE }))
        const stored = await billing.get(groupId)
        const refused = await checkout(
          new BillingCheckoutCommand({
            groupId,
            actor: { userId: owner } as BillingCheckoutCommand["data"]["actor"],
            planId: PRO_PLAN_ID,
            period: BillingPeriod.Monthly,
          }),
        ).then(() => null, (error) => error instanceof BillingError ? error.code : error)
        const before = [await billing.customerOf(groupId), (await planChanges(sql, groupId)).length]
        const resent = await billing.applyEvent(event({
          ...first,
          price: { ...UNKNOWN_PRICE, planId: PRO_PLAN_ID, period: BillingPeriod.Monthly },
        }))

        expect(outcome).toBe("unknown_price")
        expect([stored?.planId, stored?.status]).toEqual([null, SubscriptionStatus.Active])
        expect(effectivePlanId(stored, T0, 7)).toBe(FREE_PLAN_ID)
        expect(refused).toBe("ALREADY_SUBSCRIBED")
        expect(before).toEqual(["cus_unknown_3", 1])
        expect(resent).toBe("applied")
        expect((await billing.get(groupId))?.planId).toBe(PRO_PLAN_ID)
        expect(await planChanges(sql, groupId)).toHaveLength(2)
      },
    )

    await t.step(
      "a group with an active gift refuses checkout and leaves the owner's trial unused",
      async () => {
        const { groupId, owner } = await seedGroup(sql)
        await sql`
          INSERT INTO billing_gifts (id, group_id, plan_id, reason, given_by, given_at)
          VALUES (${uuidV7()}, ${groupId}, ${PRO_PLAN_ID}, 'a partner', ${owner}, ${T0})
        `
        const checkout = createBillingCheckoutHandler({
          billing,
          groups: { roleOf: () => Promise.resolve(GroupRole.OWNER) },
          provider: {
            createCheckout: () => Promise.reject(new Error("a gifted group must not check out")),
          } as unknown as BillingProvider,
          webAppUrl: "https://app.example.com",
          log: () => {},
          graceDays: 7,
          trialRequiresCard: true,
          promotionCodes: false,
          tax: false,
          referrals: false,
          countNotes: () => Promise.resolve(0),
          now: () => T0,
        })

        const refused = await checkout(
          new BillingCheckoutCommand({
            groupId,
            actor: { userId: owner } as BillingCheckoutCommand["data"]["actor"],
            planId: PRO_PLAN_ID,
            period: BillingPeriod.Monthly,
          }),
        ).then(() => null, (error) => error instanceof BillingError ? error.code : error)

        expect(refused).toBe("GIFTED_PLAN")
        expect(await billing.trialOf(owner)).toBeNull()
      },
    )

    await t.step(
      "a second subscription on a price no plan maps to never replaces the one the group pays for",
      async () => {
        const { groupId } = await seedGroup(sql)
        await billing.applyEvent(
          event({ id: "evt_unknown_other_1", reference: groupId, customerId: "cus_unknown_6" }),
        )
        const held = await billing.get(groupId)

        const outcome = await billing.applyEvent(event({
          id: "evt_unknown_other_2",
          reference: groupId,
          subscriptionId: "sub_2",
          customerId: "cus_unknown_6",
          at: new Date(T0.getTime() + 60_000),
          price: UNKNOWN_PRICE,
        }))

        expect(outcome).toBe("unknown_price")
        expect(await billing.get(groupId)).toEqual(held)
      },
    )

    await t.step(
      "a canceled subscription that comes back on a price no plan maps to gets no paid plan",
      async () => {
        const { groupId } = await seedGroup(sql)
        const ended = { reference: groupId, customerId: "cus_unknown_7" }
        await billing.applyEvent(event({ ...ended, id: "evt_unknown_ended_1" }))
        await billing.applyEvent(event({
          ...ended,
          id: "evt_unknown_ended_2",
          type: BillingEventType.SubscriptionCanceled,
          status: SubscriptionStatus.Canceled,
          at: new Date(T0.getTime() + 60_000),
        }))

        const outcome = await billing.applyEvent(event({
          ...ended,
          id: "evt_unknown_ended_3",
          type: BillingEventType.SubscriptionUpdated,
          at: new Date(T0.getTime() + 120_000),
          price: UNKNOWN_PRICE,
        }))

        const stored = await billing.get(groupId)
        expect(outcome).toBe("unknown_price")
        expect([stored?.planId, stored?.status]).toEqual([null, SubscriptionStatus.Active])
        expect(effectivePlanId(stored, T0, 7)).toBe(FREE_PLAN_ID)
      },
    )

    await t.step(
      "a failure while applying rolls back the stored event id, so the retry applies in full",
      async () => {
        const { groupId } = await seedGroup(sql)
        await sql`
          ALTER TABLE billing_customers
          ADD CONSTRAINT test_refuse_customer CHECK (provider_customer_id <> 'cus_refused')
        `
        try {
          await expect(
            billing.applyEvent(
              event({ id: "evt_h1", reference: groupId, customerId: "cus_refused" }),
            ),
          ).rejects.toThrow()
        } finally {
          await sql`ALTER TABLE billing_customers DROP CONSTRAINT test_refuse_customer`
        }

        expect(await billing.get(groupId)).toBeNull()
        expect(
          await billing.applyEvent(
            event({ id: "evt_h1", reference: groupId, customerId: "cus_refused" }),
          ),
        ).toBe("applied")
      },
    )

    await t.step(
      "the owner check hides a busy group from a nonmember",
      async () => {
        const { groupId } = await seedGroup(sql)
        const { owner: stranger } = await seedGroup(sql)
        await sql.begin(async (holder) => {
          await holder`SELECT id FROM groups WHERE id = ${groupId} FOR NO KEY UPDATE`
          const result = await billing.lockedRoleOf(groupId, stranger).catch((error) => error)
          expect(result).toBeNull()
        })
      },
    )

    await t.step(
      "the owner check reads the role as group writes do: a removed member and a deleted group get none",
      async () => {
        const { groupId, owner } = await seedGroup(sql)
        const editor = (await sql<{ id: number }[]>`
          WITH auth_user AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id)
          INSERT INTO users (id) SELECT id FROM auth_user RETURNING id
        `)[0].id
        await sql`
          INSERT INTO group_members (group_id, user_id, role, added_by_user_id)
          VALUES (${groupId}, ${editor}, ${GroupRole.EDITOR}, ${owner})
        `

        const before = [
          await billing.lockedRoleOf(groupId, owner),
          await billing.lockedRoleOf(groupId, editor),
        ]
        await sql`DELETE FROM group_members WHERE group_id = ${groupId} AND user_id = ${editor}`
        const removed = await billing.lockedRoleOf(groupId, editor)
        await sql`UPDATE groups SET deleted_at = CURRENT_TIMESTAMP WHERE id = ${groupId}`
        const deleted = await billing.lockedRoleOf(groupId, owner)

        expect(before).toEqual([GroupRole.OWNER, GroupRole.EDITOR])
        expect([removed, deleted]).toEqual([null, null])
      },
    )

    await t.step(
      "within one second, two updates of the same kind: the one that arrives last wins",
      async () => {
        const { groupId } = await seedGroup(sql)
        const update = (id: string, status: SubscriptionStatus) =>
          event({
            id,
            reference: groupId,
            customerId: "cus_i",
            type: BillingEventType.SubscriptionUpdated,
            status,
          })
        await billing.applyEvent(update("evt_i1", SubscriptionStatus.Active))

        const last = await billing.applyEvent(update("evt_i2", SubscriptionStatus.PastDue))

        expect(last).toBe("applied")
        expect((await billing.get(groupId))?.status).toBe(SubscriptionStatus.PastDue)
      },
    )

    await t.step(
      "a renewal that only moves the end date writes no plan-changed event",
      async () => {
        const { groupId } = await seedGroup(sql)
        await billing.applyEvent(event({ id: "evt_j1", reference: groupId, customerId: "cus_j" }))
        const sequence = await nextSequence(sql, groupId)

        const renewed = await billing.applyEvent(
          event({
            id: "evt_j2",
            reference: groupId,
            customerId: "cus_j",
            type: BillingEventType.SubscriptionUpdated,
            at: new Date(T0.getTime() + 60_000),
            currentPeriodEnd: new Date("2026-12-01T10:00:00Z"),
          }),
        )
        const afterRenewal = [await planChanges(sql, groupId), await nextSequence(sql, groupId)]
        await billing.applyEvent(
          event({
            id: "evt_j3",
            reference: groupId,
            customerId: "cus_j",
            type: BillingEventType.SubscriptionUpdated,
            at: new Date(T0.getTime() + 120_000),
            status: SubscriptionStatus.PastDue,
          }),
        )

        expect(renewed).toBe("applied")
        expect(afterRenewal).toEqual([[expect.anything()], sequence])
        expect(await planChanges(sql, groupId)).toHaveLength(2)
      },
    )

    await t.step(
      "a customer another group holds stays with it, and the event still applies",
      async () => {
        const first = await seedGroup(sql)
        const second = await seedGroup(sql)
        await billing.applyEvent(
          event({ id: "evt_k1", reference: first.groupId, customerId: "cus_k" }),
        )

        const outcome = await billing.applyEvent(
          event({
            id: "evt_k2",
            reference: second.groupId,
            customerId: "cus_k",
            subscriptionId: "sub_k2",
          }),
        )

        expect(outcome).toBe("applied")
        expect(await billing.customerOf(first.groupId)).toBe("cus_k")
        expect(await billing.customerOf(second.groupId)).toBeNull()
        await expect(
          sql`
            INSERT INTO billing_customers (group_id, provider_customer_id)
            VALUES (${second.groupId}, 'cus_k')
          `,
        ).rejects.toThrow("idx_billing_customers_provider_customer_id")
      },
    )

    await t.step(
      "a group with a live subscription cannot be deleted until the subscription is cancelled",
      async () => {
        const { groupId, owner } = await seedGroup(sql)
        const groups = new PostgresGroupRepository(sql)
        await groups.create({ id: uuidV7(), name: "Other" }, owner)
        await billing.applyEvent(event({ id: "evt_l1", reference: groupId, customerId: "cus_l" }))

        const refused = await groups.softDelete(groupId, owner).catch((error) => error)
        await billing.applyEvent(
          event({
            id: "evt_l2",
            reference: groupId,
            customerId: "cus_l",
            type: BillingEventType.SubscriptionCanceled,
            status: SubscriptionStatus.Canceled,
            at: new Date(T0.getTime() + 60_000),
          }),
        )
        const deleted = await groups.softDelete(groupId, owner)

        expect(refused).toBeInstanceOf(GroupError)
        expect(refused.code).toBe("GROUP_SUBSCRIBED")
        expect(deleted?.id).toBe(groupId)
      },
    )

    await t.step(
      "the first past-due event starts the grace period, a later one keeps it, a payment clears it",
      async () => {
        const { groupId } = await seedGroup(sql)
        const minutes = (n: number) => new Date(T0.getTime() + n * 60_000)
        const days = (n: number) => minutes(n * 24 * 60)
        const update = (id: string, status: SubscriptionStatus, at: Date) =>
          billing.applyEvent(
            event({
              id,
              reference: groupId,
              customerId: "cus_m",
              type: BillingEventType.SubscriptionUpdated,
              status,
              at,
            }),
          )
        const planAt = async (now: Date) => effectivePlanId(await billing.get(groupId), now, 7)
        await billing.applyEvent(event({ id: "evt_m1", reference: groupId, customerId: "cus_m" }))

        await update("evt_m2", SubscriptionStatus.PastDue, minutes(1))
        // Stripe's `unpaid`, two days later, arrives as past due too.
        await update("evt_m3", SubscriptionStatus.PastDue, days(2))
        const marked = await billing.get(groupId)
        const plans = [
          await planAt(new Date(minutes(1).getTime() + 7 * 24 * 60 * 60_000 - 1)),
          await planAt(new Date(minutes(1).getTime() + 7 * 24 * 60 * 60_000)),
        ]
        await update("evt_m4", SubscriptionStatus.Active, days(9))
        const paid = await billing.get(groupId)
        const planAfterPayment = await planAt(days(9))
        await update("evt_m5", SubscriptionStatus.PastDue, days(40))

        expect(marked).toMatchObject({
          status: SubscriptionStatus.PastDue,
          pastDueSince: minutes(1),
        })
        expect(plans).toEqual([PRO_PLAN_ID, FREE_PLAN_ID])
        expect(paid).toMatchObject({ status: SubscriptionStatus.Active, pastDueSince: null })
        expect(planAfterPayment).toBe(PRO_PLAN_ID)
        expect((await billing.get(groupId))?.pastDueSince).toEqual(days(40))
      },
    )

    await t.step(
      "a trial whose first charge fails is on the free plan from the trial's end, with no grace",
      async () => {
        const { groupId } = await seedGroup(sql)
        const trialEnd = new Date(T0.getTime() + 14 * 24 * 60 * 60_000)
        const trial = (
          id: string,
          type: SubscriptionEvent["type"],
          status: SubscriptionStatus,
          at: Date,
        ) =>
          billing.applyEvent(
            event({ id, reference: groupId, customerId: "cus_tf", type, status, at, trialEnd }),
          )
        await trial(
          "evt_tf1",
          BillingEventType.SubscriptionCreated,
          SubscriptionStatus.Trialing,
          T0,
        )
        const planAt = async (now: Date) => effectivePlanId(await billing.get(groupId), now, 7)
        const duringTrial = await planAt(new Date(trialEnd.getTime() - 1))

        // Stripe charges at the trial's end; the charge fails and the subscription goes past due.
        await trial(
          "evt_tf2",
          BillingEventType.SubscriptionUpdated,
          SubscriptionStatus.PastDue,
          trialEnd,
        )

        expect(duringTrial).toBe(PRO_PLAN_ID)
        expect(await billing.get(groupId)).toMatchObject({
          status: SubscriptionStatus.PastDue,
          pastDueSince: trialEnd,
          everActive: false,
        })
        expect(await planAt(trialEnd)).toBe(FREE_PLAN_ID)
        expect(await planAt(new Date(trialEnd.getTime() + 24 * 60 * 60_000))).toBe(FREE_PLAN_ID)
      },
    )

    await t.step(
      "a subscription that was active and then goes past due keeps the grace period",
      async () => {
        const { groupId } = await seedGroup(sql)
        const day = (n: number) => new Date(T0.getTime() + n * 24 * 60 * 60_000)
        const trialEnd = day(14)
        const update = (id: string, status: SubscriptionStatus, at: Date) =>
          billing.applyEvent(
            event({
              id,
              reference: groupId,
              customerId: "cus_ta",
              type: BillingEventType.SubscriptionUpdated,
              status,
              at,
              trialEnd,
            }),
          )
        await billing.applyEvent(
          event({
            id: "evt_ta1",
            reference: groupId,
            customerId: "cus_ta",
            status: SubscriptionStatus.Trialing,
            trialEnd,
          }),
        )
        // The trial converts: the first charge goes through. The next month's renewal fails.
        await update("evt_ta2", SubscriptionStatus.Active, trialEnd)
        await update("evt_ta3", SubscriptionStatus.PastDue, day(44))
        const planAt = async (now: Date) => effectivePlanId(await billing.get(groupId), now, 7)

        expect(await billing.get(groupId)).toMatchObject({
          status: SubscriptionStatus.PastDue,
          everActive: true,
        })
        expect(await planAt(new Date(day(51).getTime() - 1))).toBe(PRO_PLAN_ID)
        expect(await planAt(day(51))).toBe(FREE_PLAN_ID)
      },
    )

    await t.step(
      "an active event delivered after a newer past-due one still earns the grace period",
      async () => {
        const { groupId } = await seedGroup(sql)
        const day = (n: number) => new Date(T0.getTime() + n * 24 * 60 * 60_000)
        const update = (id: string, status: SubscriptionStatus, at: Date) =>
          billing.applyEvent(
            event({
              id,
              reference: groupId,
              customerId: "cus_tl",
              type: BillingEventType.SubscriptionUpdated,
              status,
              at,
            }),
          )
        await billing.applyEvent(
          event({
            id: "evt_tl1",
            reference: groupId,
            customerId: "cus_tl",
            status: SubscriptionStatus.Trialing,
          }),
        )
        await update("evt_tl3", SubscriptionStatus.PastDue, day(44))

        const late = await update("evt_tl2", SubscriptionStatus.Active, day(14))

        expect(late).toBe("stale")
        expect(await billing.get(groupId)).toMatchObject({
          status: SubscriptionStatus.PastDue,
          pastDueSince: day(44),
          everActive: true,
        })
        expect(effectivePlanId(await billing.get(groupId), day(50), 7)).toBe(PRO_PLAN_ID)
      },
    )

    await t.step(
      "a new subscription does not inherit the old one's payment: its failed trial gets no grace",
      async () => {
        const { groupId } = await seedGroup(sql)
        const day = (n: number) => new Date(T0.getTime() + n * 24 * 60 * 60_000)
        const apply = (
          id: string,
          subscriptionId: string,
          type: SubscriptionEvent["type"],
          status: SubscriptionStatus,
          at: Date,
        ) =>
          billing.applyEvent(
            event({
              id,
              reference: groupId,
              customerId: "cus_ti",
              subscriptionId,
              type,
              status,
              at,
            }),
          )
        await apply(
          "evt_ti1",
          "sub_ti_a",
          BillingEventType.SubscriptionCreated,
          SubscriptionStatus.Active,
          T0,
        )
        await apply(
          "evt_ti2",
          "sub_ti_a",
          BillingEventType.SubscriptionCanceled,
          SubscriptionStatus.Canceled,
          day(30),
        )
        await apply(
          "evt_ti3",
          "sub_ti_b",
          BillingEventType.SubscriptionCreated,
          SubscriptionStatus.Trialing,
          day(40),
        )

        await apply(
          "evt_ti4",
          "sub_ti_b",
          BillingEventType.SubscriptionUpdated,
          SubscriptionStatus.PastDue,
          day(54),
        )

        expect(await billing.get(groupId)).toMatchObject({
          providerSubscriptionId: "sub_ti_b",
          status: SubscriptionStatus.PastDue,
          everActive: false,
        })
        expect(effectivePlanId(await billing.get(groupId), day(54), 7)).toBe(FREE_PLAN_ID)
      },
    )

    await t.step(
      "a late active event of an old subscription does not earn grace for the new one's failed trial",
      async () => {
        const { groupId } = await seedGroup(sql)
        const day = (n: number) => new Date(T0.getTime() + n * 24 * 60 * 60_000)
        const apply = (
          id: string,
          subscriptionId: string,
          type: SubscriptionEvent["type"],
          status: SubscriptionStatus,
          at: Date,
        ) =>
          billing.applyEvent(
            event({
              id,
              reference: groupId,
              customerId: "cus_tx",
              subscriptionId,
              type,
              status,
              at,
            }),
          )
        const { SubscriptionCreated: created, SubscriptionUpdated: updated } = BillingEventType
        await apply("evt_tx1", "sub_tx_a", created, SubscriptionStatus.Trialing, T0)
        await apply(
          "evt_tx2",
          "sub_tx_a",
          BillingEventType.SubscriptionCanceled,
          SubscriptionStatus.Canceled,
          day(30),
        )
        await apply("evt_tx3", "sub_tx_b", created, SubscriptionStatus.Trialing, day(40))
        await apply("evt_tx4", "sub_tx_b", updated, SubscriptionStatus.PastDue, day(54))

        // Subscription A's payment, from before its cancellation, is delivered only now.
        const late = await apply("evt_tx5", "sub_tx_a", updated, SubscriptionStatus.Active, day(14))

        expect(late).toBe("stale")
        expect(await billing.get(groupId)).toMatchObject({
          providerSubscriptionId: "sub_tx_b",
          status: SubscriptionStatus.PastDue,
          everActive: false,
        })
        expect(effectivePlanId(await billing.get(groupId), day(54), 7)).toBe(FREE_PLAN_ID)
      },
    )

    await t.step(
      "a new subscription that follows a past-due one does not inherit its grace start",
      async () => {
        const { groupId } = await seedGroup(sql)
        await billing.applyEvent(
          event({
            id: "evt_n1",
            reference: groupId,
            customerId: "cus_n",
            status: SubscriptionStatus.PastDue,
          }),
        )
        await billing.applyEvent(
          event({
            id: "evt_n1b",
            reference: groupId,
            customerId: "cus_n",
            type: BillingEventType.SubscriptionCanceled,
            status: SubscriptionStatus.Canceled,
            at: new Date(T0.getTime() + 24 * 60 * 60_000),
          }),
        )
        const later = new Date(T0.getTime() + 5 * 24 * 60 * 60_000)

        await billing.applyEvent(
          event({
            id: "evt_n2",
            reference: groupId,
            customerId: "cus_n",
            subscriptionId: "sub_n2",
            status: SubscriptionStatus.PastDue,
            at: later,
          }),
        )

        expect(await billing.get(groupId)).toMatchObject({
          providerSubscriptionId: "sub_n2",
          pastDueSince: later,
        })
      },
    )

    await t.step(
      "a late failed payment of an old subscription never replaces the newer one that pays",
      async () => {
        const { groupId } = await seedGroup(sql)
        const at = (minutes: number) => new Date(T0.getTime() + minutes * 60_000)
        const apply = (
          id: string,
          subscriptionId: string,
          status: SubscriptionStatus,
          when: Date,
        ) =>
          billing.applyEvent(
            event({
              id,
              reference: groupId,
              customerId: "cus_p",
              subscriptionId,
              type: BillingEventType.SubscriptionUpdated,
              status,
              at: when,
            }),
          )

        await apply("evt_p1", "sub_a", SubscriptionStatus.PastDue, at(1))
        const paid = await apply("evt_p2", "sub_b", SubscriptionStatus.Active, at(2))
        const late = await apply("evt_p3", "sub_a", SubscriptionStatus.PastDue, at(3))

        expect([paid, late]).toEqual(["applied", "refused"])
        const held = await billing.get(groupId)
        expect(held).toMatchObject({
          providerSubscriptionId: "sub_b",
          status: SubscriptionStatus.Active,
          pastDueSince: null,
        })
        expect(effectivePlanId(held, at(60 * 24 * 30), 7)).toBe(PRO_PLAN_ID)
      },
    )

    await t.step(
      "a new subscription that pays replaces a past-due one, and the old one's end changes nothing",
      async () => {
        const { groupId } = await seedGroup(sql)
        const at = (minutes: number) => new Date(T0.getTime() + minutes * 60_000)
        const apply = (
          id: string,
          subscriptionId: string,
          type: SubscriptionEvent["type"],
          status: SubscriptionStatus,
          when: Date,
        ) =>
          billing.applyEvent(
            event({
              id,
              reference: groupId,
              customerId: "cus_x",
              subscriptionId,
              type,
              status,
              at: when,
            }),
          )

        await apply(
          "evt_x1",
          "sub_a",
          BillingEventType.SubscriptionCreated,
          SubscriptionStatus.PastDue,
          at(1),
        )
        const replaced = await apply(
          "evt_x2",
          "sub_b",
          BillingEventType.SubscriptionCreated,
          SubscriptionStatus.Active,
          at(2),
        )
        const oldEnd = await apply(
          "evt_x3",
          "sub_a",
          BillingEventType.SubscriptionCanceled,
          SubscriptionStatus.Canceled,
          at(3),
        )

        expect([replaced, oldEnd]).toEqual(["applied", "stale"])
        const held = await billing.get(groupId)
        expect(held).toMatchObject({
          providerSubscriptionId: "sub_b",
          status: SubscriptionStatus.Active,
        })
        expect(effectivePlanId(held, at(60), 7)).toBe(PRO_PLAN_ID)
      },
    )

    await t.step(
      "a trial keeps its plan until the end it was stored with, then gives the free plan",
      async () => {
        const { groupId } = await seedGroup(sql)
        const trialEnd = new Date("2026-10-15T10:00:00Z")
        await billing.applyEvent(
          event({
            id: "evt_q1",
            reference: groupId,
            customerId: "cus_q",
            status: SubscriptionStatus.Trialing,
            trialEnd,
          }),
        )
        const held = await billing.get(groupId)

        expect(held?.trialEnd).toEqual(trialEnd)
        expect(effectivePlanId(held, new Date(trialEnd.getTime() - 1), 7)).toBe(PRO_PLAN_ID)
        expect(effectivePlanId(held, trialEnd, 7)).toBe(FREE_PLAN_ID)
      },
    )

    await t.step(
      "scheduling and undoing cancellation each notify the group once and preserve paid access",
      async () => {
        const { groupId, owner } = await seedGroup(sql)
        const change = { eventKind: BILLING_EVENTS.planChanged, actorUserId: owner }
        const periodEnd = new Date("2026-11-01T10:00:00Z")
        const update = (
          id: string,
          cancelAtPeriodEnd: boolean,
          minutes: number,
          status = SubscriptionStatus.Active,
        ) =>
          billing.applyEvent(
            event({
              id,
              reference: groupId,
              customerId: "cus_r",
              type: BillingEventType.SubscriptionUpdated,
              cancelAtPeriodEnd,
              status,
              currentPeriodEnd: periodEnd,
              at: new Date(T0.getTime() + minutes * 60_000),
            }),
          )
        await update("evt_r1", false, 0)
        expect(await planChanges(sql, groupId)).toEqual([change])

        await update("evt_r2", true, 1)
        const cancelled = await billing.get(groupId)
        expect(cancelled).toMatchObject({ cancelAtPeriodEnd: true, currentPeriodEnd: periodEnd })
        expect(await planChanges(sql, groupId)).toEqual([change, change])
        expect(await update("evt_r2", true, 1)).toBe("duplicate")
        expect(await update("evt_r3", true, 2)).toBe("applied")
        expect(await update("evt_r4", false, 1)).toBe("stale")
        expect(await planChanges(sql, groupId)).toHaveLength(2)

        await update("evt_r5", false, 3)
        const renewed = await billing.get(groupId)
        expect(renewed).toMatchObject({ cancelAtPeriodEnd: false, currentPeriodEnd: periodEnd })
        expect(await planChanges(sql, groupId)).toEqual([change, change, change])
        expect(await update("evt_r6", false, 4)).toBe("applied")
        expect(await planChanges(sql, groupId)).toHaveLength(3)
        await update("evt_r7", true, 5, SubscriptionStatus.PastDue)
        expect(await planChanges(sql, groupId)).toHaveLength(4)

        expect(effectivePlanId(cancelled, new Date(periodEnd.getTime() - 1), 7)).toBe(PRO_PLAN_ID)
        expect(effectivePlanId(cancelled, periodEnd, 7)).toBe(FREE_PLAN_ID)
        expect(effectivePlanId(renewed, periodEnd, 7)).toBe(PRO_PLAN_ID)
      },
    )

    await t.step(
      "queues each owner's mail once: a failed payment, a cancellation, and each end of a trial",
      async () => {
        const { groupId } = await seedGroup(sql)
        const trialEnd = new Date("2026-10-15T10:00:00Z")
        const extendedEnd = new Date("2026-10-16T10:00:00Z")
        const apply = (
          id: string,
          minutes: number,
          changes: { status?: SubscriptionStatus; cancelAtPeriodEnd?: boolean; trialEnd?: Date },
        ) =>
          billing.applyEvent(
            event({
              id,
              reference: groupId,
              customerId: "cus_s",
              type: BillingEventType.SubscriptionUpdated,
              at: new Date(T0.getTime() + minutes * 60_000),
              ...changes,
            }),
          )

        await apply("evt_s1", 0, { status: SubscriptionStatus.Trialing, trialEnd })
        await apply("evt_s2", 1, { status: SubscriptionStatus.Trialing, trialEnd })
        // The trial is extended by a day, then set back: its first end is queued once.
        await apply("evt_s3", 2, { status: SubscriptionStatus.Trialing, trialEnd: extendedEnd })
        await apply("evt_s4", 3, { status: SubscriptionStatus.Trialing, trialEnd })
        await apply("evt_s5", 4, { status: SubscriptionStatus.PastDue })
        await apply("evt_s6", 5, { status: SubscriptionStatus.PastDue })
        await apply("evt_s7", 6, { cancelAtPeriodEnd: true })
        await apply("evt_s8", 7, { cancelAtPeriodEnd: true })

        const jobs = await sql<{ eventKind: string; availableAt: Date }[]>`
          SELECT event_kind, available_at FROM outbox_events
          WHERE aggregate_id = ${groupId} AND aggregate_type = ${JOB_AGGREGATE}
          ORDER BY available_at
        `
        expectVersion7Ids(
          await sql<{ id: string }[]>`
            SELECT id FROM outbox_events
            WHERE aggregate_id = ${groupId} AND aggregate_type = ${JOB_AGGREGATE}
          `,
        )
        expect(jobs).toEqual([
          {
            eventKind: BILLING_NOTICE_JOBS[BillingNoticeKind.PaymentFailed],
            availableAt: new Date(T0.getTime() + 4 * 60_000),
          },
          {
            eventKind: BILLING_NOTICE_JOBS[BillingNoticeKind.PlanEnding],
            availableAt: new Date(T0.getTime() + 6 * 60_000),
          },
          {
            eventKind: BILLING_NOTICE_JOBS[BillingNoticeKind.TrialEnding],
            availableAt: new Date("2026-10-12T10:00:00Z"),
          },
          {
            eventKind: BILLING_NOTICE_JOBS[BillingNoticeKind.TrialEnding],
            availableAt: new Date("2026-10-13T10:00:00Z"),
          },
        ])
      },
    )

    await t.step(
      "the database refuses a past-due subscription without a grace start, and a start on any other",
      async () => {
        const { groupId } = await seedGroup(sql)
        const insert = (status: SubscriptionStatus, since: Date | null) =>
          sql`
            INSERT INTO subscriptions (group_id, provider_subscription_id, plan_id, status,
              provider_event_at, provider_event_rank, past_due_since)
            VALUES (${groupId}, 'sub_o', 'pro', ${status}, ${T0}, 1, ${since})
          `

        await expect(insert(SubscriptionStatus.PastDue, null))
          .rejects.toThrow("subscriptions_past_due_since_check")
        await expect(insert(SubscriptionStatus.Active, T0))
          .rejects.toThrow("subscriptions_past_due_since_check")
      },
    )
  })
})

Deno.test("when a subscription first paid and was canceled, against Postgres", async (t) => {
  await withSchema(async (sql) => {
    const billing = new PostgresBillingRepository(sql)
    const day = (n: number) => new Date(T0.getTime() + n * 24 * 60 * 60_000)
    /** A new group, a function that applies its customer's event on `day(n)`, and its dates. */
    async function subscriber(customerId: string) {
      const { groupId } = await seedGroup(sql)
      const apply = (id: string, status: SubscriptionStatus, n: number, subscriptionId?: string) =>
        billing.applyEvent(event({
          id,
          reference: groupId,
          customerId,
          subscriptionId,
          status,
          at: day(n),
          type: status === SubscriptionStatus.Canceled
            ? BillingEventType.SubscriptionCanceled
            : BillingEventType.SubscriptionUpdated,
        }))
      const dates = async () =>
        (await sql<{ activeSince: Date | null; canceledAt: Date | null }[]>`
          SELECT active_since, canceled_at FROM subscriptions WHERE group_id = ${groupId}
        `)[0]
      return { apply, dates }
    }
    const { Active, Canceled, Trialing } = SubscriptionStatus

    await t.step("a first active event records when it began paying", async () => {
      const { apply, dates } = await subscriber("cus_pd1")
      await apply("evt_pd1a", Active, 1)
      expect(await dates()).toEqual({ activeSince: day(1), canceledAt: null })
    })

    await t.step("a trial has not paid yet", async () => {
      const { apply, dates } = await subscriber("cus_pd2")
      await apply("evt_pd2a", Trialing, 0)
      expect(await dates()).toEqual({ activeSince: null, canceledAt: null })
    })

    await t.step("a trial that turns active pays from the active event", async () => {
      const { apply, dates } = await subscriber("cus_pd3")
      await apply("evt_pd3a", Trialing, 0)
      await apply("evt_pd3b", Active, 2)
      expect(await dates()).toEqual({ activeSince: day(2), canceledAt: null })
    })

    await t.step("a renewal keeps the first time it paid", async () => {
      const { apply, dates } = await subscriber("cus_pd4")
      await apply("evt_pd4a", Active, 1)
      await apply("evt_pd4b", Active, 3)
      expect(await dates()).toEqual({ activeSince: day(1), canceledAt: null })
    })

    await t.step("a second delivery of the same event writes neither date", async () => {
      const { apply, dates } = await subscriber("cus_pd5")
      await apply("evt_pd5a", Active, 1)
      expect(await apply("evt_pd5a", Canceled, 4)).toBe("duplicate")
      expect(await dates()).toEqual({ activeSince: day(1), canceledAt: null })
    })

    await t.step("a cancellation records when, and keeps when it began paying", async () => {
      const { apply, dates } = await subscriber("cus_pd6")
      await apply("evt_pd6a", Active, 1)
      await apply("evt_pd6b", Canceled, 4)
      expect(await dates()).toEqual({ activeSince: day(1), canceledAt: day(4) })
    })

    await t.step("a second canceled event keeps the first cancellation time", async () => {
      const { apply, dates } = await subscriber("cus_pd7")
      await apply("evt_pd7a", Active, 1)
      await apply("evt_pd7b", Canceled, 4)
      await apply("evt_pd7c", Canceled, 5)
      expect(await dates()).toEqual({ activeSince: day(1), canceledAt: day(4) })
    })

    await t.step("a later status of the same subscription clears the cancellation", async () => {
      const { apply, dates } = await subscriber("cus_pd10")
      await apply("evt_pd10a", Active, 1)
      await apply("evt_pd10b", Canceled, 4)
      await apply("evt_pd10c", Active, 5)
      expect(await dates()).toEqual({ activeSince: day(1), canceledAt: null })
    })

    await t.step("a new subscription after a canceled one pays from its own start", async () => {
      const { apply, dates } = await subscriber("cus_pd8")
      await apply("evt_pd8a", Active, 1, "sub_pd8_a")
      await apply("evt_pd8b", Canceled, 2, "sub_pd8_a")
      await apply("evt_pd8c", Active, 6, "sub_pd8_b")
      expect(await dates()).toEqual({ activeSince: day(6), canceledAt: null })
    })

    await t.step("an active event delivered after a newer one still records when", async () => {
      const { apply, dates } = await subscriber("cus_pd9")
      await apply("evt_pd9a", Trialing, 0)
      await apply("evt_pd9b", Trialing, 5)
      expect(await apply("evt_pd9c", Active, 3)).toBe("stale")
      expect(await dates()).toEqual({ activeSince: day(3), canceledAt: null })
    })
  })
})

/** A new user who signs in with `email`, proven unless `proven` is false, and the group they own. */
async function seedOwnerWithAddress(
  sql: postgres.Sql,
  email: string,
  proven = true,
): Promise<{ groupId: string; owner: number }> {
  const seeded = await seedGroup(sql)
  if (proven) {
    await sql`INSERT INTO auth_email_owners (email, user_id) VALUES (${email}, ${seeded.owner})`
  }
  await sql`
    INSERT INTO auth_keys (user_id, method, subject, email, secret, proven_at)
    VALUES (${seeded.owner}, 'password', ${email}, ${email}, 'hash', ${proven ? new Date() : null})
  `
  return seeded
}

/** A sender that keeps what it is given. */
function recordingSender(): EmailSender & { sent: EmailMessage[] } {
  const sent: EmailMessage[] = []
  return {
    sent,
    send(message: EmailMessage) {
      sent.push(message)
      return Promise.resolve({ ok: true as const, id: String(sent.length) })
    },
  } as unknown as EmailSender & { sent: EmailMessage[] }
}

Deno.test("billing notices reach the owner through the worker's queue", async (t) => {
  await withSchema(async (sql) => {
    const billing = new PostgresBillingRepository(sql)
    const DAY = 24 * 60 * 60_000
    const start = new Date()
    let tick = 0
    /** One webhook event for the group, a millisecond after the one before unless `at` is given. */
    const apply = (
      groupId: string,
      changes: {
        at?: Date
        subscriptionId?: string
        status?: SubscriptionStatus
        cancelAtPeriodEnd?: boolean
        trialEnd?: Date
        currentPeriodEnd?: Date
        price?: { priceId: string; planId: string; period: BillingPeriod }
      },
    ) =>
      billing.applyEvent(
        event({
          id: `evt_mail_${++tick}`,
          reference: groupId,
          customerId: `cus_${groupId}`,
          type: BillingEventType.SubscriptionUpdated,
          at: new Date(start.getTime() + tick),
          currentPeriodEnd: new Date(start.getTime() + 20 * DAY),
          ...changes,
        }),
      )

    await t.step(
      "sends each notice still in force when its job runs, and nothing for one that no longer is or for a deleted group",
      async () => {
        const trial = await seedOwnerWithAddress(sql, "trial@example.com")
        const ending = await seedOwnerWithAddress(sql, "ending@example.com")
        const failed = await seedOwnerWithAddress(sql, "failed@example.com")
        const renewal = await seedOwnerWithAddress(sql, "renewal@example.com")
        const undone = await seedOwnerWithAddress(sql, "undone@example.com")
        const moved = await seedOwnerWithAddress(sql, "moved@example.com")
        const silent = await seedOwnerWithAddress(sql, "silent@example.com", false)
        const gone = await seedOwnerWithAddress(sql, "gone@example.com")
        const trialEnd = new Date(start.getTime() + 10 * DAY)
        await apply(trial.groupId, { status: SubscriptionStatus.Trialing, trialEnd })
        await apply(ending.groupId, { cancelAtPeriodEnd: true })
        // A trial whose first charge fails never was active; a renewal that fails was.
        await apply(failed.groupId, { status: SubscriptionStatus.Trialing, trialEnd })
        await apply(failed.groupId, { status: SubscriptionStatus.PastDue, trialEnd })
        await apply(renewal.groupId, { status: SubscriptionStatus.Active })
        await apply(renewal.groupId, { status: SubscriptionStatus.PastDue })
        await apply(undone.groupId, { cancelAtPeriodEnd: true })
        await apply(undone.groupId, { cancelAtPeriodEnd: false })
        // The trial is cut short by a day: both jobs are due, and only the one for the new end mails.
        const movedEnd = new Date(start.getTime() + 9 * DAY)
        await apply(moved.groupId, { status: SubscriptionStatus.Trialing, trialEnd })
        await apply(moved.groupId, { status: SubscriptionStatus.Trialing, trialEnd: movedEnd })
        await apply(silent.groupId, { status: SubscriptionStatus.PastDue })
        await apply(gone.groupId, { status: SubscriptionStatus.PastDue })
        // The group is deleted after its payment failed: its owner is told nothing.
        await sql`UPDATE groups SET deleted_at = now() WHERE id = ${gone.groupId}`
        // #2635: Run now must deliver the current notices and still skip the superseded one.
        const op = await operatorUser(sql, UserRole.OPERATOR)
        const notices = await sql<{ id: string; aggregateVersion: string }[]>`
          SELECT id, aggregate_version::text FROM outbox_events
          WHERE event_kind = ${BILLING_NOTICE_JOBS[BillingNoticeKind.TrialEnding]}
        `
        expect(notices).toHaveLength(4)
        for (const { id, aggregateVersion } of notices) {
          expect(await sql.begin((tx) => runJobNow(tx, id, op, null))).toBe(
            AdminJobActionOutcome.Done,
          )
          expect(
            await sql`SELECT 1 FROM outbox_events
            WHERE id = ${id} AND aggregate_version = ${aggregateVersion}`,
          ).toHaveLength(1)
        }
        const sender = recordingSender()
        const { lines, log } = capturingLogger()
        const processor = loggingProcessor(
          sql,
          {
            store: createPostgresAuthStore(sql),
            sender,
            brand: { webAppUrl: "http://app.localhost" },
            log: () => {},
          },
          log,
          undefined,
          { graceDays: 7 },
        )

        const result = await processor.drainOnce()

        expect(result.failed).toBe(0)
        expect(sender.sent.map((mail) => [mail.to, mail.subject]).sort()).toEqual([
          [
            "ending@example.com",
            `Your ${PRO_NAME} plan ends on ${longDate(start.getTime() + 20 * DAY)}`,
          ],
          ["failed@example.com", `A payment for ${PRO_NAME} failed`],
          ["moved@example.com", `Your ${PRO_NAME} trial ends on ${longDate(movedEnd.getTime())}`],
          ["renewal@example.com", `A payment for ${PRO_NAME} failed`],
          ["trial@example.com", `Your ${PRO_NAME} trial ends on ${longDate(trialEnd.getTime())}`],
        ])
        const textTo = (to: string) => sender.sent.find((mail) => mail.to === to)?.text
        const endingMail = sender.sent.find((mail) => mail.to === "ending@example.com")!
        for (const body of [endingMail.text, endingMail.html!]) {
          expect(body).toContain("Renew it on the group")
          expect(body).toContain(`http://app.localhost/groups/${ending.groupId}/billing`)
        }
        expect(textTo("failed@example.com")).toContain("The group is now on the free plan.")
        const [{ pastDueSince }] = await sql<{ pastDueSince: Date }[]>`
          SELECT past_due_since FROM subscriptions WHERE group_id = ${renewal.groupId}
        `
        expect(textTo("renewal@example.com")).toContain(
          `You keep the plan until ${longDate(pastDueSince.getTime() + 7 * DAY)} while`,
        )
        expect(textTo("trial@example.com")).toContain(
          "Then the subscription starts and your card is charged.",
        )
        expect(sender.sent.find((mail) => mail.to === "trial@example.com")?.text)
          .toContain(`http://app.localhost/groups/${trial.groupId}`)
        expect(lines).toEqual([
          expect.objectContaining({
            level: "warn",
            msg: "a billing notice was not sent: the group's owner has no proven address",
          }),
        ])
      },
    )

    const pendingNotice = async (groupId: string, kind: BillingNoticeKind) => {
      const [job] = await sql`
        SELECT id, aggregate_id, aggregate_version FROM outbox_events
        WHERE aggregate_id = ${groupId} AND event_kind = ${BILLING_NOTICE_JOBS[kind]}
          AND processed_at IS NULL
      `
      return job as Parameters<JobHandler>[0]
    }

    // #3612: a delayed job must not mail about a later change of the same kind.
    for (
      const [kind, change] of [
        [BillingNoticeKind.PaymentFailed, { status: SubscriptionStatus.PastDue }],
        [BillingNoticeKind.PlanEnding, { cancelAtPeriodEnd: true }],
      ] as const
    ) {
      const name = BILLING_NOTICE_JOBS[kind]
      await t.step(
        `${name} sends only the current change and still sends the next one`,
        async () => {
          const { groupId } = await seedOwnerWithAddress(sql, `${kind}@example.com`)
          const sender = recordingSender()
          const mail = {
            store: createPostgresAuthStore(sql),
            sender,
            brand: { webAppUrl: "http://app.localhost" },
            log: () => {},
          }
          const worker = createOutboxProcessor({ sql, mail })
          await apply(groupId, change)
          const first = await pendingNotice(groupId, kind)
          await apply(groupId, {})
          const at = new Date(start.getTime() + tick + 1)
          await apply(groupId, { ...change, at })
          const current = await pendingNotice(groupId, kind)
          await apply(groupId, { ...change, at })
          expect((await pendingNotice(groupId, kind)).id).toBe(current.id)
          expect((await worker.drainOnce()).failed).toBe(0)
          expect(sender.sent).toHaveLength(1)

          // Replay the old job as if a worker had claimed it before the recovery.
          await billingNoticeMailJob(kind, { sql, ...mail })(first)
          expect(sender.sent).toHaveLength(1)
          await apply(groupId, { at })
          await apply(groupId, { ...change, at })
          expect((await worker.drainOnce()).failed).toBe(0)
          expect(sender.sent).toHaveLength(2)
        },
      )
    }

    await t.step("a replacement gets its own ending notice even if both plans end", async () => {
      const { groupId } = await seedOwnerWithAddress(sql, "replacement@example.com")
      const kind = BillingNoticeKind.PlanEnding
      await apply(groupId, { cancelAtPeriodEnd: true })
      await apply(groupId, { status: SubscriptionStatus.PastDue, cancelAtPeriodEnd: true })
      const first = await pendingNotice(groupId, kind)
      await apply(groupId, { subscriptionId: "sub_replacement", cancelAtPeriodEnd: true })
      const sender = recordingSender()
      const mail = {
        store: createPostgresAuthStore(sql),
        sender,
        brand: { webAppUrl: "http://app.localhost" },
        log: () => {},
      }
      await billingNoticeMailJob(kind, { sql, ...mail })(first)
      expect(sender.sent).toHaveLength(0)
      expect((await createOutboxProcessor({ sql, mail }).drainOnce()).failed).toBe(0)
      expect(sender.sent.map((message) => message.to)).toEqual(["replacement@example.com"])
    })

    const sender = recordingSender()
    const worker = () =>
      createOutboxProcessor({
        sql,
        mail: {
          store: createPostgresAuthStore(sql),
          sender,
          brand: { webAppUrl: "http://app.localhost" },
          log: () => {},
        },
      })
    const trialEnd = new Date(start.getTime() + 2 * DAY)
    const trial = { status: SubscriptionStatus.Trialing, trialEnd }
    const cancelled = { ...trial, cancelAtPeriodEnd: true }
    const warning = `Your ${PRO_NAME} trial ends on ${longDate(trialEnd.getTime())}`

    // #3599: the plan-ending mail replaces the trial warning until the owner resumes.
    await t.step(
      "resuming a cancelled trial restores the skipped charge warning once",
      async () => {
        const { groupId } = await seedOwnerWithAddress(sql, "resume@example.com")
        await apply(groupId, cancelled)
        expect((await worker().drainOnce()).failed).toBe(0)
        expect(sender.sent.map((mail) => mail.subject)).toEqual([
          `Your ${PRO_NAME} plan ends on ${longDate(trialEnd.getTime())}`,
        ])

        await apply(groupId, trial)
        await apply(groupId, trial)
        const drains = await Promise.all([worker().drainOnce(), worker().drainOnce()])
        expect(drains.map((result) => result.failed)).toEqual([0, 0])
        const warnings = sender.sent.filter((mail) => mail.subject === warning)
        expect(warnings.map((mail) => mail.to)).toEqual(["resume@example.com"])
        expect(warnings[0].text).toContain("your card is charged")

        await apply(groupId, cancelled)
        await apply(groupId, trial)
        expect((await worker().drainOnce()).failed).toBe(0)
        expect(sender.sent.filter((mail) => mail.subject === warning)).toHaveLength(1)
      },
    )

    await t.step("conversion before the restored warning runs suppresses it", async () => {
      const { groupId } = await seedOwnerWithAddress(sql, "converted@example.com")
      await apply(groupId, cancelled)
      expect((await worker().drainOnce()).failed).toBe(0)
      await apply(groupId, trial)
      await apply(groupId, { status: SubscriptionStatus.Active, trialEnd })
      expect((await worker().drainOnce()).failed).toBe(0)
      expect(sender.sent.filter((mail) => mail.to === "converted@example.com")).toHaveLength(1)
    })

    await t.step("resuming early keeps only the original reminder date", async () => {
      const { groupId } = await seedOwnerWithAddress(sql, "early@example.com")
      const end = new Date(start.getTime() + 10 * DAY)
      await apply(groupId, { ...cancelled, trialEnd: end })
      await apply(groupId, { ...trial, trialEnd: end })
      expect((await worker().drainOnce()).failed).toBe(0)
      expect(sender.sent.some((mail) => mail.to === "early@example.com")).toBe(false)
      const jobs = await sql<{ availableAt: Date }[]>`
        SELECT available_at FROM outbox_events WHERE aggregate_id = ${groupId}
          AND event_kind = ${BILLING_NOTICE_JOBS[BillingNoticeKind.TrialEnding]}
          AND processed_at IS NULL
      `
      expect(jobs.map((job) => job.availableAt)).toEqual([new Date(start.getTime() + 7 * DAY)])
    })

    // #2743: payment failure hides a cancellation until the subscription recovers.
    const due = { status: SubscriptionStatus.PastDue, cancelAtPeriodEnd: true }
    for (const drainFirst of [true, false]) {
      for (const status of [SubscriptionStatus.Active, SubscriptionStatus.Trialing]) {
        const timing = drainFirst ? "before" : "after"
        await t.step(
          `one plan mail when the worker runs ${timing} recovery to ${SubscriptionStatus[status]}`,
          async () => {
            const to = `retry-${timing}-${status}@example.com`
            const { groupId } = await seedOwnerWithAddress(sql, to)
            await apply(groupId, { status: SubscriptionStatus.PastDue })
            await apply(groupId, due)
            await apply(groupId, due)
            const subjects = () =>
              sender.sent.filter((mail) => mail.to === to).map((mail) => mail.subject)
            const failed = `A payment for ${PRO_NAME} failed`
            if (drainFirst) {
              expect((await worker().drainOnce()).failed).toBe(0)
              expect(subjects()).toEqual([failed])
            }
            const recovered = { status, cancelAtPeriodEnd: true, trialEnd }
            await apply(groupId, recovered)
            expect((await worker().drainOnce()).failed).toBe(0)
            // A later update must not send again after the first job has finished.
            await apply(groupId, recovered)
            expect((await worker().drainOnce()).failed).toBe(0)
            const end = status === SubscriptionStatus.Trialing
              ? trialEnd.getTime()
              : start.getTime() + 20 * DAY
            expect(subjects()).toEqual([
              ...(drainFirst ? [failed] : []),
              `Your ${PRO_NAME} plan ends on ${longDate(end)}`,
            ])
          },
        )
      }
    }

    await t.step("no plan job after cancellation is undone or the subscription ends", async () => {
      const { groupId } = await seedOwnerWithAddress(sql, "stopped@example.com")
      await apply(groupId, due)
      await apply(groupId, { cancelAtPeriodEnd: false })
      await apply(groupId, due)
      await apply(groupId, { status: SubscriptionStatus.Canceled, cancelAtPeriodEnd: true })
      expect(
        await sql`
          SELECT 1 FROM outbox_events WHERE aggregate_id = ${groupId}
            AND event_kind = ${BILLING_NOTICE_JOBS[BillingNoticeKind.PlanEnding]}
        `,
      ).toHaveLength(0)
    })

    await t.step(
      "with no grace days and trials without a card, the mails promise neither a grace nor a charge",
      async () => {
        await sql`DELETE FROM outbox_events WHERE aggregate_type = ${JOB_AGGREGATE}`
        const cardless = await seedOwnerWithAddress(sql, "cardless@example.com")
        const lapsed = await seedOwnerWithAddress(sql, "lapsed@example.com")
        const trialEnd = new Date(start.getTime() + 10 * DAY)
        await apply(cardless.groupId, { status: SubscriptionStatus.Trialing, trialEnd })
        // A renewal that fails after the plan was paid for: with a grace it would keep the plan.
        await apply(lapsed.groupId, { status: SubscriptionStatus.Active })
        await apply(lapsed.groupId, { status: SubscriptionStatus.PastDue })
        await sql`
          UPDATE outbox_events SET available_at = available_at - make_interval(days => 8)
          WHERE aggregate_type = ${JOB_AGGREGATE}
        `
        const sender = recordingSender()
        const processor = createOutboxProcessor({
          sql,
          mail: {
            store: createPostgresAuthStore(sql),
            sender,
            brand: { webAppUrl: "http://app.localhost" },
            log: () => {},
          },
          trialRequiresCard: false,
        })

        expect((await processor.drainOnce()).failed).toBe(0)

        const textTo = (to: string) => sender.sent.find((mail) => mail.to === to)?.text
        expect(textTo("lapsed@example.com")).toContain("The group is now on the free plan.")
        expect(textTo("lapsed@example.com")).not.toContain("is kept")
        expect(textTo("cardless@example.com")).toContain(
          "Without a card, the group moves to the free plan.",
        )
        expect(textTo("cardless@example.com")).not.toContain("To stop it, cancel before then")
      },
    )

    await t.step(
      "a failed payment on a cancelled plan names the end of the paid period when it comes before the grace ends",
      async () => {
        await sql`DELETE FROM outbox_events WHERE aggregate_type = ${JOB_AGGREGATE}`
        const leaving = await seedOwnerWithAddress(sql, "leaving@example.com")
        const periodEnd = new Date(start.getTime() + 3 * DAY)
        await apply(leaving.groupId, { status: SubscriptionStatus.Active })
        await apply(leaving.groupId, {
          status: SubscriptionStatus.PastDue,
          cancelAtPeriodEnd: true,
          currentPeriodEnd: periodEnd,
        })
        await sql`
          UPDATE outbox_events SET available_at = now() WHERE aggregate_type = ${JOB_AGGREGATE}
        `
        const sender = recordingSender()
        const processor = createOutboxProcessor({
          sql,
          mail: {
            store: createPostgresAuthStore(sql),
            sender,
            brand: { webAppUrl: "http://app.localhost" },
            log: () => {},
          },
          graceDays: 7,
        })

        expect((await processor.drainOnce()).failed).toBe(0)

        const failed = sender.sent.find((mail) =>
          mail.subject === `A payment for ${PRO_NAME} failed`
        )
        expect(failed?.to).toBe("leaving@example.com")
        expect(failed?.text).toContain(
          `You keep the plan until ${longDate(periodEnd.getTime())} while`,
        )
      },
    )

    await t.step(
      "keeps a failed payment's plan only when the catalog it is given sells it, which is PLANS unless a test passes its own",
      async () => {
        const { groupId } = await seedOwnerWithAddress(sql, "team@example.com")
        const price = { priceId: "price_team", planId: "team", period: BillingPeriod.Monthly }
        await apply(groupId, { status: SubscriptionStatus.Active, price })
        await apply(groupId, { status: SubscriptionStatus.PastDue, price })
        const sender = recordingSender()
        const job = await pendingNotice(groupId, BillingNoticeKind.PaymentFailed)
        const notice = (plans?: readonly Plan[]) =>
          billingNoticeMailJob(BillingNoticeKind.PaymentFailed, {
            sql,
            sender,
            brand: { webAppUrl: "http://app.localhost" },
            log: () => {},
            graceDays: 7,
            plans,
          })(job)

        await notice()
        await notice([...TEST_PLANS, { ...TEST_PRO_PLAN, id: "team" }])

        expect(sender.sent.map((mail) => mail.text?.includes("You keep the plan until")))
          .toEqual([false, true])
      },
    )
  })
})

function longDate(ms: number): string {
  return new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" }).format(
    new Date(ms),
  )
}

Deno.test("one billing trial per person against Postgres", async (t) => {
  await withSchema(async (sql) => {
    const billing = new PostgresBillingRepository(sql)

    await t.step(
      "two checkouts of two groups at once give the person's trial to one of them only",
      async () => {
        // A cold pool runs the two claims one after the other: open its connections first.
        await Promise.all(Array.from({ length: 10 }, () => sql`SELECT pg_sleep(0.05)`))

        for (let round = 0; round < 20; round++) {
          const { groupId: first, owner } = await seedGroup(sql)
          const second = uuidV7()
          await new PostgresGroupRepository(sql).create({ id: second, name: "Second" }, owner)

          const claims = await Promise.all([
            billing.claimTrial(owner, first),
            billing.claimTrial(owner, second),
          ])

          expect(claims.filter(Boolean)).toHaveLength(1)
          const winner = claims[0] ? first : second
          expect(await billing.claimTrial(owner, winner)).toBe(true)
          expect(await billing.claimTrial(owner, winner === first ? second : first)).toBe(false)
          expect(await billing.trialOf(owner)).toEqual({
            groupId: winner,
            groupName: winner === first ? "Team" : "Second",
          })
        }
      },
    )

    await t.step(
      "a group purged and created again with its old id gets no second trial",
      async () => {
        const { groupId, owner } = await seedGroup(sql)
        expect(await billing.claimTrial(owner, groupId)).toBe(true)
        // The trial was claimed long ago, and the group deleted past its restore window.
        await sql`UPDATE users SET trial_used_at = now() - interval '40 days' WHERE id = ${owner}`
        await sql`UPDATE groups SET deleted_at = now() - interval '31 days' WHERE id = ${groupId}`
        expect((await purgeDeletedGroups(sql)).removed).toBe(1)
        await new PostgresGroupRepository(sql).create({ id: groupId, name: "Team again" }, owner)

        expect(await billing.claimTrial(owner, groupId)).toBe(false)
        expect(await billing.trialOf(owner)).toEqual({ groupId: null, groupName: null })
      },
    )

    await t.step(
      "the trial's group keeps its trial when it was created in the claim's millisecond, rounded up",
      async () => {
        const { groupId, owner } = await seedGroup(sql)
        // `groups.created_at` keeps milliseconds, rounded: .0006 is stored as .001, after the
        // claim at .0008.
        await sql`
          UPDATE groups SET created_at = '2026-10-01T10:00:00.0006Z' WHERE id = ${groupId}
        `
        await sql`
          UPDATE users SET trial_group_id = ${groupId}, trial_used_at = '2026-10-01T10:00:00.0008Z'
          WHERE id = ${owner}
        `

        expect(await billing.claimTrial(owner, groupId)).toBe(true)
        expect(await billing.trialOf(owner)).toEqual({ groupId, groupName: "Team" })
      },
    )

    await t.step(
      "a deleted trial group still in its restore window still names the trial's group",
      async () => {
        const { groupId, owner } = await seedGroup(sql)
        expect(await billing.claimTrial(owner, groupId)).toBe(true)
        await sql`UPDATE groups SET deleted_at = now() WHERE id = ${groupId}`

        expect(await billing.trialOf(owner)).toEqual({ groupId, groupName: "Team" })
      },
    )

    await t.step(
      "a person who left the trial's group no longer reads its name, and their trial stays used",
      async () => {
        const { groupId, owner } = await seedGroup(sql)
        const { owner: newOwner } = await seedGroup(sql)
        expect(await billing.claimTrial(owner, groupId)).toBe(true)
        // Handed over: the group goes on with another member.
        await sql`
          UPDATE group_members SET user_id = ${newOwner}
          WHERE group_id = ${groupId} AND user_id = ${owner}
        `
        await sql`UPDATE groups SET name = 'Renamed since' WHERE id = ${groupId}`

        expect(await billing.trialOf(owner)).toEqual({ groupId, groupName: null })
      },
    )

    await t.step(
      "the admin sees no trial date before a claim and the stored one after",
      async () => {
        const { groupId, owner } = await seedGroup(sql)
        expect((await readAdminUserParts(sql, owner)).trialUsedAt).toBeNull()

        expect(await billing.claimTrial(owner, groupId)).toBe(true)

        const [row] = await sql<{ trialUsedAt: Date }[]>`
        SELECT trial_used_at FROM users WHERE id = ${owner}
      `
        expect((await readAdminUserParts(sql, owner)).trialUsedAt).toBe(
          row.trialUsedAt.toISOString(),
        )
      },
    )

    await t.step(
      "a person invited into a group whose trial is used still has their own",
      async () => {
        const { groupId: shared, owner } = await seedGroup(sql)
        const { groupId: own, owner: invited } = await seedGroup(sql)
        await sql`
          INSERT INTO group_members (group_id, user_id, role, added_by_user_id)
          VALUES (${shared}, ${invited}, ${GroupRole.ADMIN}, ${owner})
        `
        expect(await billing.claimTrial(owner, shared)).toBe(true)

        expect(await billing.trialOf(invited)).toBeNull()
        expect(await billing.claimTrial(invited, own)).toBe(true)
      },
    )
  })
})
