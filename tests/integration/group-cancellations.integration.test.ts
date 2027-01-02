/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import {
  type BillingEvent,
  BillingEventType,
  BillingPeriod,
  type SubscriptionEvent,
  SubscriptionStatus,
} from "@spy4x/billing"
import { personalReference, PRO_PLAN_ID } from "@domain/billing"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { groupStats } from "@server/auth/admin-group-stats.ts"
import { PostgresBillingRepository } from "@server/billing/postgres-billing-repository.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * The dashboard's paying, new paying and cancelled groups after one subscription replaced another:
 * provider events go in, and the dashboard's query is read. Needs `DB_HOST`, `DB_USER`, `DB_PASS`
 * and `DB_NAME` (`test:integration:throwaway`); it fails when they are missing rather than skipping.
 */

const NOW = new Date(`2026-07-15T12:00:00.000Z`)
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000)
const { Active, Canceled, Trialing } = SubscriptionStatus

async function withSchema(body: (sql: postgres.Sql) => Promise<void>): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const schema = `group_cancellations_test_${uuidV7().replaceAll(`-`, ``)}`
  const sql = postgres({
    ...settings,
    max: 4,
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

/** Makes the only group; `event` builds the event `days` ago of its subscription `name`. */
async function onlyGroup(sql: postgres.Sql, { guest = false } = {}) {
  await sql`DELETE FROM groups`
  const [{ id: owner }] = await sql<{ id: number }[]>`
    WITH auth_user AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id)
    INSERT INTO users (id, guest_since) SELECT id, ${guest ? NOW : null} FROM auth_user
    RETURNING id
  `
  const groupId = uuidV7()
  await sql`INSERT INTO groups (id, name, owner_user_id) VALUES (${groupId}, 'Team', ${owner})`
  const event = (
    name: string,
    status: SubscriptionStatus,
    days: number,
    reference = groupId,
  ): SubscriptionEvent => ({
    id: uuidV7(),
    type: status === Canceled
      ? BillingEventType.SubscriptionCanceled
      : BillingEventType.SubscriptionUpdated,
    occurredAt: daysAgo(days),
    subscription: {
      id: `sub_${name}_${groupId}`,
      customerId: `cus_${reference}`,
      status,
      planId: PRO_PLAN_ID,
      priceId: `price_pro`,
      period: BillingPeriod.Monthly,
      currentPeriodEnd: daysAgo(-30),
      cancelAtPeriodEnd: false,
      trialEnd: null,
      quantity: 1,
      reference,
    },
  })
  return { owner, groupId, event }
}

Deno.test(`the dashboard's paying numbers after a group subscribed again`, async (t) => {
  await withSchema(async (sql) => {
    const billing = new PostgresBillingRepository(sql)
    /** Delivers events that must all be stored. */
    const deliver = async (...events: BillingEvent[]) => {
      for (const event of events) expect(await billing.applyEvent(event)).toBe(`applied`)
    }
    const numbers = async () => {
      const { paying, newPaying, cancelled } = await groupStats(sql, NOW)
      return { paying, newPaying, cancelled }
    }

    await t.step(`a cancellation ten days ago stays in the previous week`, async () => {
      const { event } = await onlyGroup(sql)
      const cancel = event(`old`, Canceled, 10)
      const start = event(`new`, Active, 1)
      await deliver(event(`old`, Active, 30), cancel, start)
      const expected = {
        paying: 1,
        newPaying: { current: 1, previous: 0 },
        cancelled: { current: 0, previous: 1 },
      }
      expect(await numbers()).toEqual(expected)

      // The provider delivers both again, then reports the old end once more under a new event id.
      expect(await billing.applyEvent(cancel)).toBe(`duplicate`)
      expect(await billing.applyEvent(start)).toBe(`duplicate`)
      expect(await billing.applyEvent(event(`old`, Canceled, 0.5))).toBe(`stale`)
      expect(await numbers()).toEqual(expected)
    })

    await t.step(`a cancellation this week stays in this week`, async () => {
      const { event } = await onlyGroup(sql)
      await deliver(
        event(`old`, Active, 30),
        event(`old`, Canceled, 3),
        event(`new`, Active, 1),
      )
      expect(await numbers()).toEqual({
        paying: 1,
        newPaying: { current: 1, previous: 0 },
        cancelled: { current: 1, previous: 0 },
      })
    })

    await t.step(`a group stays new paying in the week its replaced plan began`, async () => {
      const { event } = await onlyGroup(sql)
      await deliver(
        event(`old`, Active, 10),
        event(`old`, Canceled, 3),
        event(`new`, Active, 1),
      )
      expect(await numbers()).toEqual({
        paying: 1,
        newPaying: { current: 1, previous: 1 },
        cancelled: { current: 1, previous: 0 },
      })
    })

    await t.step(`two starts and two cancellations in one week count the group once`, async () => {
      const { event } = await onlyGroup(sql)
      await deliver(
        event(`first`, Active, 13),
        event(`first`, Canceled, 12),
        event(`second`, Active, 11),
        event(`second`, Canceled, 9),
        event(`third`, Active, 1),
      )
      expect(await numbers()).toEqual({
        paying: 1,
        newPaying: { current: 1, previous: 1 },
        cancelled: { current: 0, previous: 1 },
      })
    })

    await t.step(`a cancellation in each week counts the group once in each`, async () => {
      const { event } = await onlyGroup(sql)
      await deliver(
        event(`old`, Active, 30),
        event(`old`, Canceled, 10),
        event(`new`, Active, 8),
        event(`new`, Canceled, 2),
      )
      expect(await numbers()).toEqual({
        paying: 0,
        newPaying: { current: 0, previous: 1 },
        cancelled: { current: 1, previous: 1 },
      })
    })

    await t.step(`a replaced trial that never paid is no cancellation`, async () => {
      const { event } = await onlyGroup(sql)
      await deliver(
        event(`old`, Trialing, 20),
        event(`old`, Canceled, 10),
        event(`new`, Active, 1),
      )
      expect(await numbers()).toEqual({
        paying: 1,
        newPaying: { current: 1, previous: 0 },
        cancelled: { current: 0, previous: 0 },
      })
    })

    await t.step(`a replaced subscription charged nothing counts nowhere`, async () => {
      const { event } = await onlyGroup(sql)
      const start = event(`old`, Active, 12)
      await deliver(start)
      const invoice: BillingEvent = {
        id: uuidV7(),
        type: BillingEventType.PaymentSucceeded,
        occurredAt: start.occurredAt,
        payment: {
          invoiceId: `in_${start.id}`,
          customerId: start.subscription.customerId,
          subscriptionId: start.subscription.id,
          amount: 0,
          currency: `EUR`,
          decimals: 2,
        },
      }
      expect(await billing.applyEvent(invoice)).toBe(`ignored`)
      await deliver(event(`old`, Canceled, 10), event(`new`, Active, 1))
      expect(await numbers()).toEqual({
        paying: 1,
        newPaying: { current: 1, previous: 0 },
        cancelled: { current: 0, previous: 0 },
      })
    })

    await t.step(`the same subscription active again is no longer cancelled`, async () => {
      const { event } = await onlyGroup(sql)
      await deliver(
        event(`old`, Active, 30),
        event(`old`, Canceled, 10),
        event(`old`, Active, 1),
      )
      expect(await numbers()).toEqual({
        paying: 1,
        newPaying: { current: 0, previous: 0 },
        cancelled: { current: 0, previous: 0 },
      })
    })

    await t.step(`a guest's group counts nowhere`, async () => {
      const { event } = await onlyGroup(sql, { guest: true })
      await deliver(
        event(`old`, Active, 12),
        event(`old`, Canceled, 10),
        event(`new`, Active, 1),
      )
      expect(await numbers()).toEqual({
        paying: 0,
        newPaying: { current: 0, previous: 0 },
        cancelled: { current: 0, previous: 0 },
      })
    })

    await t.step(`a person's replaced own subscription counts for no group`, async () => {
      const { owner, event } = await onlyGroup(sql)
      const own = personalReference(owner)
      await deliver(
        event(`old`, Active, 12, own),
        event(`old`, Canceled, 10, own),
        event(`new`, Active, 1, own),
      )
      expect(await sql`SELECT user_id FROM billing_replaced_subscriptions WHERE user_id = ${owner}`)
        .toHaveLength(1)
      expect(await numbers()).toEqual({
        paying: 0,
        newPaying: { current: 0, previous: 0 },
        cancelled: { current: 0, previous: 0 },
      })
    })

    await t.step(`a replacement recorded before its dates were kept is not counted`, async () => {
      const { groupId, event } = await onlyGroup(sql)
      await deliver(event(`new`, Active, 1))
      await sql`INSERT INTO billing_replaced_subscriptions (group_id, provider_subscription_id)
        VALUES (${groupId}, 'sub_before')`
      expect(await numbers()).toEqual({
        paying: 1,
        newPaying: { current: 1, previous: 0 },
        cancelled: { current: 0, previous: 0 },
      })
    })
  })
})
