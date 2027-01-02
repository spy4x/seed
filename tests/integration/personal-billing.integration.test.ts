/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import {
  BillingEventType,
  BillingPeriod,
  type SubscriptionEvent,
  SubscriptionStatus,
} from "@spy4x/billing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { personalReference, PRO_PLAN_ID } from "@domain/billing"
import { DUPLICATE_SUBSCRIPTION_JOB } from "@server/billing/duplicate-subscriptions.ts"
import { PostgresPersonalBillingRepository } from "@server/billing/personal-billing.ts"
import { PostgresBillingRepository } from "@server/billing/postgres-billing-repository.ts"
import { PostgresGroupRepository } from "@server/groups/postgres-group-repository.ts"
import { buildDataExport } from "@server/jobs/data-export.ts"
import { TEST_USER_PLAN } from "../../libs/domain/billing/test-plans.ts"
import { unzip } from "./data-export-zip.ts"
import { insertUser, withSchema } from "./group-team.ts"

/**
 * A person's own subscription against a real Postgres built from schema.sql: which account a
 * webhook event lands on, in which order events count, and the one trial a person shares with their
 * groups. Needs "DB_HOST", "DB_USER", "DB_PASS" and "DB_NAME" (`test:integration:throwaway`); it
 * fails when they are missing.
 */

const T0 = new Date("2026-10-01T10:00:00Z")
const after = (seconds: number) => new Date(T0.getTime() + seconds * 1000)

const { Trialing, Active, PastDue, Canceled } = SubscriptionStatus

/** A webhook event about one subscription, of a new event id unless the test names one. */
function event(
  reference: string | null,
  at: Date,
  status: SubscriptionStatus,
  subscription: Partial<SubscriptionEvent["subscription"]> = {},
  { id = uuidV7(), type = BillingEventType.SubscriptionUpdated }: {
    id?: string
    type?: SubscriptionEvent["type"]
  } = {},
): SubscriptionEvent {
  return {
    id,
    type,
    occurredAt: at,
    subscription: {
      id: "sub_1",
      customerId: "cus_1",
      status,
      planId: TEST_USER_PLAN.id,
      priceId: "price_personal",
      period: BillingPeriod.Monthly,
      currentPeriodEnd: new Date("2026-11-01T10:00:00Z"),
      cancelAtPeriodEnd: false,
      trialEnd: null,
      quantity: 1,
      reference,
      ...subscription,
    },
  }
}

/** A person of this app with the two repositories, and the row their subscription is kept in. */
async function person(sql: postgres.Sql) {
  const userId = await insertUser(sql)
  return {
    userId,
    reference: personalReference(userId),
    billing: new PostgresBillingRepository(sql),
    personal: new PostgresPersonalBillingRepository(sql),
    row: async () =>
      (await sql<postgres.Row[]>`SELECT * FROM user_subscriptions WHERE user_id = ${userId}`)[0],
  }
}

async function groupOf(sql: postgres.Sql, owner: number): Promise<string> {
  const id = uuidV7()
  await new PostgresGroupRepository(sql).create({ id, name: "Team" }, owner)
  return id
}

async function rowCount(sql: postgres.Sql, table: string): Promise<number> {
  return (await sql<{ count: number }[]>`SELECT count(*)::int AS count FROM ${sql(table)}`)[0].count
}

Deno.test("a paid personal checkout is stored on the person's account, and on no group of theirs", async () => {
  await withSchema(async (sql) => {
    const { userId, reference, billing, personal } = await person(sql)
    const groupId = await groupOf(sql, userId)

    const outcome = await billing.applyEvent(event(reference, T0, Active))

    expect(outcome).toBe("applied")
    expect(await personal.get(userId)).toEqual({
      providerSubscriptionId: "sub_1",
      planId: TEST_USER_PLAN.id,
      status: Active,
      currentPeriodEnd: new Date("2026-11-01T10:00:00Z"),
      cancelAtPeriodEnd: false,
      cancelAt: null,
      pastDueSince: null,
      trialEnd: null,
      quantity: 1,
      period: BillingPeriod.Monthly,
      everActive: true,
      hasPaid: true,
    })
    expect(await personal.customerOf(userId)).toBe("cus_1")
    expect([await billing.get(groupId), await billing.customerOf(groupId)]).toEqual([null, null])
  })
})

Deno.test("a group's event leaves its owner's personal subscription as it was", async () => {
  await withSchema(async (sql) => {
    const { userId, reference, billing, personal } = await person(sql)
    const groupId = await groupOf(sql, userId)
    await billing.applyEvent(event(reference, T0, Active))

    const outcome = await billing.applyEvent(
      event(groupId, after(1), Trialing, {
        id: "sub_group",
        customerId: "cus_group",
        planId: PRO_PLAN_ID,
      }),
    )

    expect(outcome).toBe("applied")
    expect((await billing.get(groupId))?.providerSubscriptionId).toBe("sub_group")
    expect((await personal.get(userId))?.providerSubscriptionId).toBe("sub_1")
    expect([await billing.customerOf(groupId), await personal.customerOf(userId)])
      .toEqual(["cus_group", "cus_1"])
  })
})

Deno.test("an event about nobody of this app is stored and ignored", async () => {
  await withSchema(async (sql) => {
    const { billing } = await person(sql)

    for (const reference of ["user:2147483647", "user:0", "user:1x", "user:99999999999", null]) {
      expect(await billing.applyEvent(event(reference, T0, Active))).toBe("ignored")
    }
    expect([await rowCount(sql, "user_subscriptions"), await rowCount(sql, "billing_events")])
      .toEqual([0, 5])
  })
})

Deno.test("an event with no reference, or one that names nobody, finds the person by their customer", async () => {
  await withSchema(async (sql) => {
    const { userId, reference, billing, personal } = await person(sql)
    await billing.applyEvent(event(reference, T0, Active))
    const references = [null, "user:0", "user:1x", "user:99999999999"]

    for (const [index, unnamed] of references.entries()) {
      const status = index % 2 === 0 ? PastDue : Active
      expect(await billing.applyEvent(event(unnamed, after(index + 1), status))).toBe("applied")
      expect((await personal.get(userId))?.status).toBe(status)
    }
  })
})

Deno.test("a repeated personal event is a duplicate and changes nothing", async () => {
  await withSchema(async (sql) => {
    const { reference, billing, row } = await person(sql)
    await billing.applyEvent(event(reference, T0, Active, {}, { id: "evt_1" }))
    const held = await row()
    expect(held.status).toBe(Active)

    // The same id with another content, so applying it a second time would show.
    const again = event(reference, after(5), PastDue, {}, { id: "evt_1" })

    expect(await billing.applyEvent(again)).toBe("duplicate")
    expect(await row()).toEqual(held)
  })
})

Deno.test("an older personal event that arrives after a newer one changes nothing", async () => {
  await withSchema(async (sql) => {
    const { reference, billing, row } = await person(sql)
    await billing.applyEvent(event(reference, after(10), Canceled))
    const held = await row()

    expect(await billing.applyEvent(event(reference, after(9), Trialing))).toBe("stale")
    expect(await row()).toEqual(held)
  })
})

Deno.test("personal events of one second count as created, then updated, then canceled", async () => {
  await withSchema(async (sql) => {
    const { reference, billing, row } = await person(sql)
    const { SubscriptionCreated, SubscriptionUpdated, SubscriptionCanceled } = BillingEventType
    const apply = (type: SubscriptionEvent["type"], status: SubscriptionStatus) =>
      billing.applyEvent(event(reference, T0, status, {}, { type }))

    expect(await apply(SubscriptionUpdated, Trialing)).toBe("applied")
    expect(await apply(SubscriptionCreated, SubscriptionStatus.Incomplete)).toBe("stale")
    expect((await row()).status).toBe(Trialing)
    expect(await apply(SubscriptionCanceled, Canceled)).toBe("applied")
    expect(await apply(SubscriptionUpdated, Trialing)).toBe("stale")
    expect((await row()).status).toBe(Canceled)
  })
})

Deno.test("a late active event still proves that the personal subscription paid", async () => {
  await withSchema(async (sql) => {
    const { reference, billing, row } = await person(sql)
    await billing.applyEvent(event(reference, after(10), PastDue))

    expect(await billing.applyEvent(event(reference, T0, Active))).toBe("stale")
    expect(await row()).toMatchObject({ status: PastDue, everActive: true, activeSince: T0 })
  })
})

Deno.test("a failed personal payment keeps its first date until one succeeds", async () => {
  await withSchema(async (sql) => {
    const { reference, billing, row } = await person(sql)
    await billing.applyEvent(event(reference, T0, Active))
    await billing.applyEvent(event(reference, after(1), PastDue))
    await billing.applyEvent(event(reference, after(2), PastDue))
    expect(await row()).toMatchObject({ status: PastDue, pastDueSince: after(1) })

    await billing.applyEvent(event(reference, after(3), Active))

    expect(await row()).toMatchObject({ status: Active, pastDueSince: null, activeSince: T0 })
  })
})

Deno.test("a new personal subscription takes over once the old one ended", async () => {
  await withSchema(async (sql) => {
    const { reference, billing, row } = await person(sql)
    await billing.applyEvent(event(reference, T0, Active))
    await billing.applyEvent(event(reference, after(1), Canceled))

    const outcome = await billing.applyEvent(event(reference, after(2), Active, { id: "sub_2" }))

    expect(outcome).toBe("applied")
    expect(await row()).toMatchObject({
      providerSubscriptionId: "sub_2",
      status: Active,
      activeSince: after(2),
      canceledAt: null,
    })
    expect(await rowCount(sql, "billing_duplicate_subscriptions")).toBe(0)
  })
})

Deno.test("a late payment for a replaced personal subscription queues no refund", async () => {
  await withSchema(async (sql) => {
    const { reference, billing, row } = await person(sql)
    await billing.applyEvent(event(reference, T0, Active))
    await billing.applyEvent(event(reference, after(2), Canceled))
    expect(await billing.applyEvent(event(reference, after(1), Trialing, { id: "sub_2" })))
      .toBe("applied")
    await billing.applyEvent(event(reference, after(4), Canceled, { id: "sub_2" }))
    expect(await billing.applyEvent(event(reference, after(5), Active))).toBe("stale")
    expect((await row()).providerSubscriptionId).toBe("sub_2")
    await billing.applyEvent(event(reference, after(6), Active, { id: "sub_3" }))

    expect(await billing.applyEvent(event(reference, after(1), Active))).toBe("stale")
    expect(await rowCount(sql, "billing_duplicate_subscriptions")).toBe(0)
    expect(await sql`SELECT 1 FROM outbox_events WHERE event_kind = ${DUPLICATE_SUBSCRIPTION_JOB}`)
      .toHaveLength(0)

    const concurrent = event(reference, after(5), Active, { id: "sub_4" })
    expect(await billing.applyEvent(concurrent)).toBe("canceling")
    expect(await billing.applyEvent(concurrent)).toBe("duplicate")
    expect(await billing.applyEvent(event(reference, after(6), Active, { id: "sub_4" })))
      .toBe("canceling")
    expect(await rowCount(sql, "billing_duplicate_subscriptions")).toBe(1)
    expect(await sql`SELECT 1 FROM outbox_events WHERE event_kind = ${DUPLICATE_SUBSCRIPTION_JOB}`)
      .toHaveLength(1)
    expect((await row()).providerSubscriptionId).toBe("sub_3")
    await billing.applyEvent(event(reference, after(8), Canceled, { id: "sub_3" }))
    expect(await billing.applyEvent(event(reference, after(9), Active, { id: "sub_4" })))
      .toBe("canceling")
    expect((await row()).providerSubscriptionId).toBe("sub_3")
  })
})

Deno.test("two personal checkouts paid side by side keep one and queue the other for its refund", async () => {
  await withSchema(async (sql) => {
    const { userId, reference, billing, personal } = await person(sql)
    const paid = (id: string) => event(reference, T0, Active, { id, customerId: `cus_${id}` })

    // Both first events at once: the person's row is locked, so one waits for the other.
    const outcomes = await Promise.all([
      billing.applyEvent(paid("sub_a")),
      billing.applyEvent(paid("sub_b")),
    ])

    expect(outcomes.toSorted()).toEqual(["applied", "canceling"])
    const [kept, second] = outcomes[0] === "applied" ? ["sub_a", "sub_b"] : ["sub_b", "sub_a"]
    expect((await personal.get(userId))?.providerSubscriptionId).toBe(kept)
    expect(await personal.customerOf(userId)).toBe(`cus_${kept}`)
    const duplicates = await sql<postgres.Row[]>`
      SELECT duplicate.user_id, duplicate.group_id, duplicate.provider_subscription_id,
        job.event_kind
      FROM billing_duplicate_subscriptions AS duplicate
      JOIN outbox_events AS job ON job.aggregate_id = duplicate.id
    `
    expect([...duplicates]).toEqual([{
      userId,
      groupId: null,
      providerSubscriptionId: second,
      eventKind: DUPLICATE_SUBSCRIPTION_JOB,
    }])
  })
})

Deno.test("a price in no plan keeps the personal plan held, and its event can be resent", async () => {
  await withSchema(async (sql) => {
    const { reference, billing, row } = await person(sql)
    await billing.applyEvent(event(reference, T0, Trialing))
    const unknown = event(reference, after(1), Active, { planId: null })
    const mapped = { ...unknown.subscription, planId: "personal-plus" }

    expect(await billing.applyEvent(unknown)).toBe("unknown_price")
    expect(await row()).toMatchObject({ status: Active, planId: TEST_USER_PLAN.id })
    // The provider resends the same event once the price is in the settings.
    expect(await billing.applyEvent({ ...unknown, subscription: mapped })).toBe("applied")
    expect(await row()).toMatchObject({ status: Active, planId: "personal-plus" })
  })
})

Deno.test("a customer another person pays with stays theirs", async () => {
  await withSchema(async (sql) => {
    const first = await person(sql)
    const second = await person(sql)
    await first.billing.applyEvent(event(first.reference, T0, Active))

    const outcome = await second.billing.applyEvent(
      event(second.reference, after(1), Active, { id: "sub_2" }),
    )

    expect(outcome).toBe("applied")
    expect((await second.personal.get(second.userId))?.providerSubscriptionId).toBe("sub_2")
    expect(await first.personal.customerOf(first.userId)).toBe("cus_1")
    expect(await second.personal.customerOf(second.userId)).toBeNull()
  })
})

Deno.test("a group's customer never becomes a person's, nor a person's a group's", async () => {
  await withSchema(async (sql) => {
    const { userId, reference, billing, personal } = await person(sql)
    const [paying, other] = [await groupOf(sql, userId), await groupOf(sql, userId)]
    const group = (id: string, customerId: string) =>
      event(id, T0, Active, { id: `sub_${id}`, customerId, planId: PRO_PLAN_ID })
    await billing.applyEvent(group(paying, "cus_group"))

    await billing.applyEvent(event(reference, T0, Active, { customerId: "cus_group" }))
    expect(await personal.customerOf(userId)).toBeNull()

    // A former owner's, which the group gave up when it changed hands.
    await sql`
      INSERT INTO billing_handed_over_customers (provider_customer_id, group_id)
      VALUES ('cus_former', ${paying})
    `
    await billing.applyEvent(event(reference, T0, Active, { customerId: "cus_former" }))
    expect(await personal.customerOf(userId)).toBeNull()

    await billing.applyEvent(event(reference, after(1), Active, { customerId: "cus_own" }))
    await billing.applyEvent(group(other, "cus_own"))
    expect(await billing.customerOf(other)).toBeNull()
    expect(await billing.customerOf(paying)).toBe("cus_group")
    expect(await personal.customerOf(userId)).toBe("cus_own")
  })
})

Deno.test("a person's trial goes to a group or to their own plan, never to both", async () => {
  await withSchema(async (sql) => {
    const own = await person(sql)
    const ownGroup = await groupOf(sql, own.userId)
    expect(await own.personal.claimTrial(own.userId)).toBe(true)
    expect(await own.billing.claimTrial(own.userId, ownGroup)).toBe(false)
    expect(await own.billing.trialOf(own.userId)).toEqual({ groupId: null, groupName: null })

    const other = await person(sql)
    const otherGroup = await groupOf(sql, other.userId)
    expect(await other.billing.claimTrial(other.userId, otherGroup)).toBe(true)
    expect(await other.personal.claimTrial(other.userId)).toBe(false)
  })
})

Deno.test("a personal trial can be claimed again, and keeps the time of its first claim", async () => {
  await withSchema(async (sql) => {
    const { userId, personal } = await person(sql)
    const usedAt = async () =>
      (await sql<postgres.Row[]>`SELECT trial_used_at FROM users WHERE id = ${userId}`)[0]
        .trialUsedAt
    await personal.claimTrial(userId)
    const first = await usedAt()

    expect(await personal.claimTrial(userId)).toBe(true)
    expect(first).toBeInstanceOf(Date)
    expect(await usedAt()).toEqual(first)
  })
})

Deno.test("a person's data export lists their own plan, and nobody else's", async () => {
  await withSchema(async (sql) => {
    const { userId, reference, billing } = await person(sql)
    const other = await person(sql)
    await billing.applyEvent(event(reference, T0, PastDue))

    const files = unzip(await buildDataExport(sql, userId, new Date()))
    const theirs = unzip(await buildDataExport(sql, other.userId, new Date()))

    expect(JSON.parse(files[`data.json`]).sections.personal_subscription).toEqual([{
      planId: TEST_USER_PLAN.id,
      status: `past due`,
      trialEnd: null,
      currentPeriodEnd: `2026-11-01T10:00:00.000Z`,
      cancelAtPeriodEnd: false,
      cancelAt: null,
    }])
    expect(Object.values(files).join(`\n`)).not.toContain(`cus_1`)
    expect(JSON.parse(theirs[`data.json`]).sections.personal_subscription).toEqual([])
  })
})

Deno.test("a group's and a personal claim at once: exactly one gets the trial", async () => {
  await withSchema(async (sql) => {
    // A cold pool runs the two claims one after the other: open its connections first.
    await Promise.all(Array.from({ length: 10 }, () => sql`SELECT pg_sleep(0.05)`))
    for (let round = 0; round < 20; round++) {
      const { userId, billing, personal } = await person(sql)
      const groupId = await groupOf(sql, userId)

      const claims = await Promise.all([
        billing.claimTrial(userId, groupId),
        personal.claimTrial(userId),
      ])

      expect(claims.filter(Boolean)).toHaveLength(1)
    }
  })
})
