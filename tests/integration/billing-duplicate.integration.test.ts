/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import {
  BillingEventType,
  type BillingProvider,
  type CancelRequest,
  type PaidPayment,
  type RefundRequest,
  type SubscriptionEvent,
  SubscriptionStatus,
} from "@spy4x/billing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { PRO_PLAN_ID } from "@domain/billing"
import {
  DUPLICATE_SUBSCRIPTION_JOB,
  duplicateSubscriptionJob,
} from "@server/billing/duplicate-subscriptions.ts"
import { PostgresBillingRepository } from "@server/billing/postgres-billing-repository.ts"
import { PostgresGroupRepository } from "@server/groups/postgres-group-repository.ts"
import type { JobHandler } from "@server/jobs/jobs.ts"
import { createOutboxProcessor } from "@server/jobs/wiring.ts"
import { TEST_PLANS } from "../../libs/domain/billing/test-plans.ts"
import { insertUser, withSchema } from "./group-team.ts"
import { JOBS_ON_TEST_PLANS } from "./jobs-on-test-plans.ts"

/**
 * A second paying subscription of one group, such as two checkouts paid side by side,
 * against a real Postgres built from schema.sql: the webhook repository keeps the subscription the
 * group holds and records the newcomer, and the worker's job cancels and refunds it through a
 * provider that only records what it is asked. Needs "DB_HOST", "DB_USER", "DB_PASS" and
 * "DB_NAME" (`test:integration:throwaway`); it fails when they are missing.
 */

const T0 = new Date("2026-10-01T10:00:00Z")
let eventCount = 0

/** A webhook event of one subscription of `groupId`, one second after the last. */
function event(
  groupId: string,
  input: { subscriptionId: string; customerId: string; status?: SubscriptionStatus },
): SubscriptionEvent {
  eventCount++
  return {
    id: `evt_duplicate_${eventCount}`,
    type: BillingEventType.SubscriptionUpdated,
    occurredAt: new Date(T0.getTime() + eventCount * 1000),
    subscription: {
      id: input.subscriptionId,
      customerId: input.customerId,
      status: input.status ?? SubscriptionStatus.Active,
      planId: PRO_PLAN_ID,
      priceId: "price_pro",
      currentPeriodEnd: new Date("2026-11-01T10:00:00Z"),
      cancelAtPeriodEnd: false,
      trialEnd: null,
      quantity: 1,
      reference: groupId,
    },
  }
}

async function seedGroup(sql: postgres.Sql): Promise<string> {
  const groupId = uuidV7()
  await new PostgresGroupRepository(sql).create(
    { id: groupId, name: "Team" },
    await insertUser(sql),
  )
  return groupId
}

interface DuplicateRow extends postgres.Row {
  id: string
  groupId: string | null
  providerSubscriptionId: string
  providerCustomerId: string
  canceledAt: Date | null
  refundId: string | null
  refundedAt: Date | null
}

async function duplicates(sql: postgres.Sql, subscriptionId: string): Promise<DuplicateRow[]> {
  return await sql<DuplicateRow[]>`
    SELECT id, group_id, provider_subscription_id, provider_customer_id, canceled_at, refund_id,
      refunded_at
    FROM billing_duplicate_subscriptions WHERE provider_subscription_id = ${subscriptionId}
  `
}

/** The duplicate jobs queued for one row. */
async function jobsFor(sql: postgres.Sql, rowId: string): Promise<number> {
  return (await sql<{ count: number }[]>`
    SELECT count(*)::int AS count FROM outbox_events
    WHERE event_kind = ${DUPLICATE_SUBSCRIPTION_JOB} AND aggregate_id = ${rowId}
  `)[0].count
}

/** A payment of the subscription, as `readLastPayment` gives it. */
function paymentOf(subscriptionId: string, refunded = false): PaidPayment {
  return {
    id: `pi_${subscriptionId}`,
    invoiceId: `in_${subscriptionId}`,
    amount: 1000,
    currency: "EUR",
    decimals: 2,
    paidAt: T0,
    amountRefunded: refunded ? 1000 : 0,
    refunded,
  }
}

/**
 * A provider that records every cancel and refund. `payment` is what `readLastPayment` answers;
 * `fail` names the calls that answer with an error.
 */
function recordingProvider(
  options: {
    payment?: (subscriptionId: string) => PaidPayment | null
    fail?: ("cancel" | "read" | "refund")[]
  } = {},
) {
  const cancels: CancelRequest[] = []
  const refunds: RefundRequest[] = []
  const failure = {
    ok: false,
    error: { code: "provider_error", message: "Stripe answered 500", status: 500 },
  }
  const fails = (call: "cancel" | "read" | "refund") => options.fail?.includes(call) ?? false
  const provider = {
    cancelNow(request: CancelRequest) {
      cancels.push(request)
      return Promise.resolve(fails("cancel") ? failure : { ok: true, value: {} })
    },
    readLastPayment(request: { subscriptionId: string }) {
      if (fails("read")) return Promise.resolve(failure)
      const payment = options.payment ?? ((id: string) => paymentOf(id))
      return Promise.resolve({ ok: true, value: payment(request.subscriptionId) })
    },
    refundPayment(request: RefundRequest) {
      refunds.push(request)
      return Promise.resolve(
        fails("refund") ? failure : { ok: true, value: { id: `re_${request.paymentId}` } },
      )
    },
  } as unknown as BillingProvider
  return { provider, cancels, refunds }
}

const NO_MAIL = {
  store: {} as never,
  sender: { send: () => Promise.reject(new Error("no mail in these tests")) },
  brand: { webAppUrl: "http://app.localhost" },
  log: () => {},
}

/** Runs the duplicate job once for `rowId` with `provider`, as the worker would. */
function runJob(
  sql: postgres.Sql,
  provider: BillingProvider,
  rowId: string,
  log: (line: string) => void = () => {},
): Promise<void> {
  const handler: JobHandler = duplicateSubscriptionJob({ sql, provider, log })
  return handler({
    id: uuidV7(),
    eventKind: DUPLICATE_SUBSCRIPTION_JOB,
    aggregateType: "job",
    aggregateId: rowId,
    aggregateVersion: "1",
    attemptCount: 1,
  })
}

/**
 * Two paying subscriptions of one group, the second recorded as a duplicate. Returns the
 * duplicate's row.
 */
async function paidTwice(
  sql: postgres.Sql,
  billing: PostgresBillingRepository,
  name: string,
): Promise<{ groupId: string; row: DuplicateRow }> {
  const groupId = await seedGroup(sql)
  await billing.applyEvent(
    event(groupId, { subscriptionId: `${name}_held`, customerId: `cus_${name}_held` }),
  )
  await billing.applyEvent(
    event(groupId, { subscriptionId: `${name}_second`, customerId: `cus_${name}` }),
  )
  const [row] = await duplicates(sql, `${name}_second`)
  if (!row) throw new Error(`the second subscription of ${name} was not recorded`)
  return { groupId, row }
}

Deno.test("a group's second paying subscription is cancelled and refunded", async (t) => {
  await withSchema(async (sql) => {
    const billing = new PostgresBillingRepository(sql, TEST_PLANS)

    await t.step("a group's first paying subscription applies as before", async () => {
      const groupId = await seedGroup(sql)

      const outcome = await billing.applyEvent(
        event(groupId, { subscriptionId: "sub_first", customerId: "cus_first" }),
      )

      expect(outcome).toBe("applied")
      expect((await billing.get(groupId))?.providerSubscriptionId).toBe("sub_first")
      expect(await billing.customerOf(groupId)).toBe("cus_first")
    })

    await t.step("a later event of the held subscription applies as before", async () => {
      const groupId = await seedGroup(sql)
      const held = { subscriptionId: "sub_same", customerId: "cus_same" }
      await billing.applyEvent(event(groupId, { ...held, status: SubscriptionStatus.Trialing }))

      const outcome = await billing.applyEvent(event(groupId, held))

      expect(outcome).toBe("applied")
      expect(await billing.get(groupId)).toMatchObject({
        providerSubscriptionId: "sub_same",
        status: SubscriptionStatus.Active,
      })
      expect(await duplicates(sql, "sub_same")).toEqual([])
    })

    await t.step("a paying subscription replaces a cancelled one as before", async () => {
      const groupId = await seedGroup(sql)
      await billing.applyEvent(event(groupId, {
        subscriptionId: "sub_ended",
        customerId: "cus_ended",
        status: SubscriptionStatus.Canceled,
      }))

      const outcome = await billing.applyEvent(
        event(groupId, { subscriptionId: "sub_after_end", customerId: "cus_after_end" }),
      )

      expect(outcome).toBe("applied")
      expect((await billing.get(groupId))?.providerSubscriptionId).toBe("sub_after_end")
      expect(await billing.customerOf(groupId)).toBe("cus_after_end")
      expect(await duplicates(sql, "sub_after_end")).toEqual([])
    })

    await t.step(
      "a second paying subscription keeps the held one and its customer, and queues one refund",
      async () => {
        const groupId = await seedGroup(sql)
        await billing.applyEvent(event(groupId, {
          subscriptionId: "sub_tab_1",
          customerId: "cus_tab_1",
          status: SubscriptionStatus.Trialing,
        }))

        const outcome = await billing.applyEvent(
          event(groupId, { subscriptionId: "sub_tab_2", customerId: "cus_tab_2" }),
        )

        expect(outcome).toBe("canceling")
        expect(await billing.get(groupId)).toMatchObject({
          providerSubscriptionId: "sub_tab_1",
          status: SubscriptionStatus.Trialing,
        })
        expect(await billing.customerOf(groupId)).toBe("cus_tab_1")
        const rows = await duplicates(sql, "sub_tab_2")
        expect(rows).toMatchObject([{
          groupId,
          providerCustomerId: "cus_tab_2",
          canceledAt: null,
          refundId: null,
        }])
        expect(await jobsFor(sql, rows[0].id)).toBe(1)
      },
    )

    await t.step(
      "a resent or later event of a recorded duplicate writes no second row and no second job",
      async () => {
        const { groupId, row } = await paidTwice(sql, billing, "resent")
        const second = event(groupId, { subscriptionId: "resent_second", customerId: "cus_resent" })
        await billing.applyEvent(second)

        const again = await billing.applyEvent(second)
        const later = await billing.applyEvent(
          event(groupId, { subscriptionId: "resent_second", customerId: "cus_resent" }),
        )

        expect([again, later]).toEqual(["duplicate", "canceling"])
        expect(await duplicates(sql, "resent_second")).toHaveLength(1)
        expect(await jobsFor(sql, row.id)).toBe(1)
        expect((await billing.get(groupId))?.providerSubscriptionId).toBe("resent_held")
      },
    )

    await t.step(
      "after a transfer of ownership, the new owner's paying subscription replaces the old one",
      async () => {
        const groupId = await seedGroup(sql)
        await billing.applyEvent(
          event(groupId, { subscriptionId: "sub_old_owner", customerId: "cus_old_owner" }),
        )
        await sql`
          INSERT INTO billing_handed_over_customers (provider_customer_id, group_id)
          VALUES ('cus_old_owner', ${groupId})
        `

        const outcome = await billing.applyEvent(event(groupId, {
          subscriptionId: "sub_new_owner",
          customerId: "cus_new_owner",
          status: SubscriptionStatus.Trialing,
        }))

        expect(outcome).toBe("applied")
        expect((await billing.get(groupId))?.providerSubscriptionId).toBe("sub_new_owner")
        expect(await billing.customerOf(groupId)).toBe("cus_new_owner")
        expect(await duplicates(sql, "sub_new_owner")).toEqual([])

        const renewal = await billing.applyEvent(
          event(groupId, { subscriptionId: "sub_old_owner", customerId: "cus_old_owner" }),
        )

        expect(renewal).toBe("refused")
        expect(await duplicates(sql, "sub_old_owner")).toEqual([])
      },
    )

    await t.step("a paying subscription replaces a past-due one as before", async () => {
      const groupId = await seedGroup(sql)
      await billing.applyEvent(event(groupId, {
        subscriptionId: "sub_unpaid",
        customerId: "cus_unpaid",
        status: SubscriptionStatus.PastDue,
      }))

      const outcome = await billing.applyEvent(
        event(groupId, { subscriptionId: "sub_paid", customerId: "cus_paid" }),
      )

      expect(outcome).toBe("applied")
      expect((await billing.get(groupId))?.providerSubscriptionId).toBe("sub_paid")
      expect(await duplicates(sql, "sub_paid")).toEqual([])
    })

    await t.step("a second subscription that does not pay changes nothing, as before", async () => {
      const groupId = await seedGroup(sql)
      await billing.applyEvent(event(groupId, { subscriptionId: "sub_live", customerId: "cus_l" }))

      const outcome = await billing.applyEvent(event(groupId, {
        subscriptionId: "sub_incomplete",
        customerId: "cus_incomplete",
        status: SubscriptionStatus.Incomplete,
      }))

      expect(outcome).toBe("stale")
      expect((await billing.get(groupId))?.providerSubscriptionId).toBe("sub_live")
      expect(await duplicates(sql, "sub_incomplete")).toEqual([])
    })

    await t.step("the worker cancels the duplicate at once and refunds its payment", async () => {
      const { groupId, row } = await paidTwice(sql, billing, "worker")
      const { provider, cancels, refunds } = recordingProvider()
      const processor = createOutboxProcessor(
        sql,
        NO_MAIL,
        provider,
        null,
        0,
        true,
        null,
        JOBS_ON_TEST_PLANS,
      )

      expect((await processor.drainOnce()).failed).toBe(0)

      // The duplicates of the earlier steps are queued too; this one's calls are counted alone.
      expect(cancels.filter((call) => call.subscriptionId === "worker_second")).toEqual([
        { subscriptionId: "worker_second", idempotencyKey: `duplicate-cancel:${row.id}` },
      ])
      expect(refunds.filter((call) => call.paymentId === "pi_worker_second")).toEqual([
        { paymentId: "pi_worker_second", idempotencyKey: `duplicate-refund:${row.id}` },
      ])
      const [done] = await duplicates(sql, "worker_second")
      expect(done.canceledAt).toBeInstanceOf(Date)
      expect(done.refundId).toBe("re_pi_worker_second")
      expect(done.refundedAt).toBeInstanceOf(Date)
      expect((await billing.get(groupId))?.providerSubscriptionId).toBe("worker_held")
    })

    await t.step("a duplicate with no payment yet, as in a trial, is only cancelled", async () => {
      const { row } = await paidTwice(sql, billing, "trial")
      const { provider, cancels, refunds } = recordingProvider({ payment: () => null })

      await runJob(sql, provider, row.id)

      expect(cancels).toHaveLength(1)
      expect(refunds).toEqual([])
      expect((await duplicates(sql, "trial_second"))[0]).toMatchObject({ refundId: null })
    })

    await t.step("a duplicate whose payment is refunded already is only cancelled", async () => {
      const { row } = await paidTwice(sql, billing, "refunded")
      const { provider, cancels, refunds } = recordingProvider({
        payment: (id) => paymentOf(id, true),
      })

      await runJob(sql, provider, row.id)

      expect(cancels).toHaveLength(1)
      expect(refunds).toEqual([])
    })

    await t.step(
      "a failed provider call throws, and the retry skips the step already done",
      async () => {
        const { row } = await paidTwice(sql, billing, "retry")
        const down = recordingProvider({ fail: ["refund"] })

        await expect(runJob(sql, down.provider, row.id)).rejects.toThrow("refunding duplicate")
        expect((await duplicates(sql, "retry_second"))[0].canceledAt).toBeInstanceOf(Date)

        const up = recordingProvider()
        await runJob(sql, up.provider, row.id)

        expect(up.cancels).toEqual([])
        expect(up.refunds).toEqual([
          { paymentId: "pi_retry_second", idempotencyKey: `duplicate-refund:${row.id}` },
        ])

        await runJob(sql, up.provider, row.id)
        expect(up.refunds).toHaveLength(1)
      },
    )

    await t.step("a cancel or payment read the provider refuses throws for a retry", async () => {
      const { row } = await paidTwice(sql, billing, "refused")

      await expect(runJob(sql, recordingProvider({ fail: ["cancel"] }).provider, row.id))
        .rejects.toThrow("cancelling duplicate")
      expect((await duplicates(sql, "refused_second"))[0].canceledAt).toBeNull()
      await expect(runJob(sql, recordingProvider({ fail: ["read"] }).provider, row.id))
        .rejects.toThrow("reading the payment")
    })

    await t.step(
      "a provider that cannot cancel or refund logs an error and changes nothing",
      async () => {
        const { row } = await paidTwice(sql, billing, "unable")
        const lines: string[] = []
        const provider = { createCheckout: () => {} } as unknown as BillingProvider

        await runJob(sql, provider, row.id, (line) => lines.push(line))

        expect(lines).toEqual([expect.stringContaining("error: duplicate subscription unable_")])
        expect((await duplicates(sql, "unable_second"))[0].canceledAt).toBeNull()
      },
    )

    await t.step(
      "a group deleted before the job runs still gets its duplicate refunded",
      async () => {
        const { groupId, row } = await paidTwice(sql, billing, "deleted")
        await sql`DELETE FROM groups WHERE id = ${groupId}`
        const { provider, cancels, refunds } = recordingProvider()

        await runJob(sql, provider, row.id)

        expect(cancels).toHaveLength(1)
        expect(refunds).toHaveLength(1)
        expect((await duplicates(sql, "deleted_second"))[0]).toMatchObject({
          groupId: null,
          refundId: "re_pi_deleted_second",
        })
      },
    )
  })
})
