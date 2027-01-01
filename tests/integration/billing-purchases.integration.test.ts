/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { BillingEventType, type PurchaseEvent } from "@spy4x/billing"
import {
  BillingStatus,
  CREDITS_PRODUCT_ID,
  PLANS,
  PRO_PLAN_ID,
  type Product,
  PURCHASE_LIST_LIMIT,
} from "@domain/billing"
import { recordPurchaseRefund } from "@server/billing/owned-plans.ts"
import { PostgresBillingRepository } from "@server/billing/postgres-billing-repository.ts"
import { readPurchasesOf } from "@server/billing/purchases.ts"
import { readAdminGroup } from "@server/groups/admin-groups.ts"
import { PostgresGroupRepository } from "@server/groups/postgres-group-repository.ts"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { expectVersion7Ids } from "./ids.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * One-time purchases applied to a real Postgres built from the migrations. Needs `DB_HOST`,
 * `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`); it fails when they are missing
 * rather than skipping.
 */

async function withSchema(body: (sql: postgres.Sql) => Promise<void>): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const schema = `purchase_test_${uuidV7().replaceAll("-", "")}`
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

/** A new user and the group they own, with the provider's customer when one is named. */
async function seedGroup(sql: postgres.Sql, customerId?: string): Promise<string> {
  const owner = (await sql<{ id: number }[]>`
    WITH auth_user AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id)
    INSERT INTO users (id) SELECT id FROM auth_user RETURNING id
  `)[0].id
  const groupId = uuidV7()
  await new PostgresGroupRepository(sql).create({ id: groupId, name: "Team" }, owner)
  if (customerId) {
    await sql`
      INSERT INTO billing_customers (group_id, provider_customer_id) VALUES (${groupId}, ${customerId})
    `
  }
  return groupId
}

function purchase(
  input: {
    id: string
    checkoutId?: string
    reference?: string | null
    customerId?: string | null
    productId?: string
    paymentId?: string
  },
): PurchaseEvent {
  return {
    id: input.id,
    type: BillingEventType.PurchaseCompleted,
    occurredAt: new Date("2026-12-01T10:00:00Z"),
    purchase: {
      checkoutId: input.checkoutId ?? "cs_1",
      productId: input.productId ?? CREDITS_PRODUCT_ID,
      quantity: 3,
      customerId: input.customerId ?? null,
      paymentId: input.paymentId ?? "pi_1",
      reference: input.reference ?? null,
      amount: 1500,
      currency: "eur",
      decimals: 2,
    },
  }
}

interface PurchaseRow extends postgres.Row {
  id: string
  groupId: string
  checkoutId: string
  productId: string
  quantity: number
  customerId: string | null
  paymentId: string | null
  amount: string
  currency: string
  decimals: number
  purchasedAt: Date
}

async function purchases(sql: postgres.Sql): Promise<PurchaseRow[]> {
  return await sql<PurchaseRow[]>`
    SELECT id, group_id, checkout_id, product_id, quantity, customer_id, payment_id,
      amount::text AS amount, currency, decimals, purchased_at
    FROM billing_purchases ORDER BY id
  `
}

/** The actor of each recorded purchase's change, the hint an open page reloads on. */
async function purchaseChanges(sql: postgres.Sql, groupId: string): Promise<number[]> {
  const rows = await sql<{ actorUserId: number }[]>`
    SELECT actor_user_id FROM outbox_events
    WHERE group_id = ${groupId} AND event_kind = 'group.purchase.recorded' ORDER BY id
  `
  return rows.map((row) => row.actorUserId)
}

async function nextSequence(sql: postgres.Sql, groupId: string): Promise<number> {
  const [row] = await sql<{ next: number }[]>`
    SELECT next_change_sequence::int AS next FROM groups WHERE id = ${groupId}
  `
  return row.next
}

const PLAN_PRODUCTS: Product[] = [
  { id: CREDITS_PRODUCT_ID, amount: 500, currency: "EUR" },
  { id: "pro-launch", amount: 4900, currency: "EUR", grantsPlan: PRO_PLAN_ID },
  { id: "pro-once", amount: 9900, currency: "EUR", grantsPlan: PRO_PLAN_ID },
]

/** Records `count` distinct credit purchases for `groupId` so earlier rows leave the 20-row list. */
async function seedCredits(
  billing: PostgresBillingRepository,
  groupId: string,
  count: number,
): Promise<void> {
  for (let i = 1; i <= count; i++) {
    await billing.applyEvent(
      purchase({
        id: `evt_c_${i}`,
        checkoutId: `cs_c_${i}`,
        paymentId: `pi_c_${i}`,
        reference: groupId,
      }),
    )
  }
}

Deno.test("one-time purchases against Postgres", async (t) => {
  await t.step("records a purchase for the group its reference names", async () => {
    await withSchema(async (sql) => {
      const groupId = await seedGroup(sql)
      const billing = new PostgresBillingRepository(sql)

      const outcome = await billing.applyEvent(purchase({ id: "evt_1", reference: groupId }))

      expect(outcome).toBe("applied")
      const rows = await purchases(sql)
      expectVersion7Ids(rows)
      expect(rows.map(({ id: _, ...row }) => row)).toEqual([{
        groupId,
        checkoutId: "cs_1",
        productId: CREDITS_PRODUCT_ID,
        quantity: 3,
        customerId: null,
        paymentId: "pi_1",
        amount: "1500",
        currency: "eur",
        decimals: 2,
        purchasedAt: new Date("2026-12-01T10:00:00Z"),
      }])
    })
  })

  await t.step("finds the group by its customer when the purchase names no group", async () => {
    await withSchema(async (sql) => {
      const groupId = await seedGroup(sql, "cus_known")
      const billing = new PostgresBillingRepository(sql)

      const outcome = await billing.applyEvent(purchase({ id: "evt_1", customerId: "cus_known" }))

      expect(outcome).toBe("applied")
      expect((await purchases(sql)).map((row) => [row.groupId, row.customerId])).toEqual([
        [groupId, "cus_known"],
      ])
    })
  })

  await t.step("ignores a purchase whose reference and customer are unknown", async () => {
    await withSchema(async (sql) => {
      await seedGroup(sql, "cus_known")
      const billing = new PostgresBillingRepository(sql)

      const outcome = await billing.applyEvent(
        purchase({ id: "evt_1", reference: uuidV7(), customerId: "cus_other" }),
      )

      expect(outcome).toBe("ignored")
      expect(await purchases(sql)).toEqual([])
    })
  })

  await t.step("never stores the customer of a purchase as the group's customer", async () => {
    await withSchema(async (sql) => {
      const groupId = await seedGroup(sql)
      const billing = new PostgresBillingRepository(sql)

      await billing.applyEvent(purchase({ id: "evt_1", reference: groupId, customerId: "cus_new" }))

      expect(await sql`SELECT 1 FROM billing_customers`).toHaveLength(0)
    })
  })

  await t.step("answers duplicate to the same event sent twice", async () => {
    await withSchema(async (sql) => {
      const groupId = await seedGroup(sql)
      const billing = new PostgresBillingRepository(sql)

      await billing.applyEvent(purchase({ id: "evt_1", reference: groupId }))
      const again = await billing.applyEvent(purchase({ id: "evt_1", reference: groupId }))

      expect(again).toBe("duplicate")
      expect(await purchases(sql)).toHaveLength(1)
    })
  })

  await t.step("records a checkout once when a second event reports it", async () => {
    await withSchema(async (sql) => {
      const groupId = await seedGroup(sql)
      const billing = new PostgresBillingRepository(sql)

      // Stripe reports a delayed payment's checkout as completed, then as paid.
      await billing.applyEvent(purchase({ id: "evt_completed", reference: groupId }))
      const paid = await billing.applyEvent(purchase({ id: "evt_paid", reference: groupId }))

      expect(paid).toBe("duplicate")
      expect(await purchases(sql)).toHaveLength(1)
    })
  })

  await t.step(
    "tells the group's open pages about a purchase once, as its owner's change",
    async () => {
      await withSchema(async (sql) => {
        const groupId = await seedGroup(sql)
        const billing = new PostgresBillingRepository(sql)
        const before = await nextSequence(sql, groupId)

        await billing.applyEvent(purchase({ id: "evt_completed", reference: groupId }))
        await billing.applyEvent(purchase({ id: "evt_paid", reference: groupId }))

        const [{ ownerUserId }] = await sql`SELECT owner_user_id FROM groups WHERE id = ${groupId}`
        expect(await purchaseChanges(sql, groupId)).toEqual([ownerUserId])
        expect(await nextSequence(sql, groupId)).toBe(before + 1)
      })
    },
  )

  await t.step(
    "records a purchase paid for after the group was deleted, change included",
    async () => {
      await withSchema(async (sql) => {
        const groupId = await seedGroup(sql)
        await sql`UPDATE groups SET deleted_at = now() WHERE id = ${groupId}`
        const billing = new PostgresBillingRepository(sql)

        const outcome = await billing.applyEvent(purchase({ id: "evt_1", reference: groupId }))

        expect(outcome).toBe("applied")
        expect(await billing.purchasesOf(groupId)).toHaveLength(1)
        expect(await purchaseChanges(sql, groupId)).toHaveLength(1)
      })
    },
  )

  await t.step(
    "lists the group's newest 20 purchases, the last recorded first, without the provider's ids",
    async () => {
      await withSchema(async (sql) => {
        const groupId = await seedGroup(sql)
        const otherId = await seedGroup(sql)
        const billing = new PostgresBillingRepository(sql)
        await billing.applyEvent(
          purchase({ id: "evt_other", checkoutId: "cs_other", reference: otherId }),
        )
        for (let i = 1; i <= 21; i++) {
          await billing.applyEvent(
            purchase({
              id: `evt_${i}`,
              checkoutId: `cs_${i}`,
              reference: groupId,
              customerId: "cus_1",
            }),
          )
        }

        const listed = await billing.purchasesOf(groupId)

        const recorded = (await purchases(sql)).filter((row) => row.groupId === groupId)
        expect(PURCHASE_LIST_LIMIT).toBe(20)
        expect(listed.map((row) => row.id)).toEqual(
          recorded.slice(1).reverse().map((row) => row.id),
        )
        expect(listed[0]).toEqual({
          id: recorded[20].id,
          productId: CREDITS_PRODUCT_ID,
          quantity: 3,
          amount: 1500,
          currency: "eur",
          purchasedAt: "2026-12-01T10:00:00.000Z",
          refundedAt: null,
        })
        expect(await billing.purchasesOf(uuidV7())).toEqual([])
      })
    },
  )

  await t.step(
    "shows an operator the purchases on the group's page only while it has no billing page",
    async () => {
      await withSchema(async (sql) => {
        const groupId = await seedGroup(sql)
        const billing = new PostgresBillingRepository(sql)
        await billing.applyEvent(purchase({ id: "evt_1", reference: groupId }))

        const free = await readAdminGroup(sql, groupId, 0)
        await sql`
        INSERT INTO subscriptions (
          group_id, provider_subscription_id, plan_id, status, provider_event_at, provider_event_rank
        ) VALUES (${groupId}, 'sub_1', ${PRO_PLAN_ID}, ${BillingStatus.Active}, now(), 2)
      `
        const paying = await readAdminGroup(sql, groupId, 0)

        expect(free?.purchases).toEqual(await billing.purchasesOf(groupId))
        expect(free?.purchases).toHaveLength(1)
        expect(paying?.billing).not.toBeNull()
        expect(paying?.purchases).toBeNull()
      })
    },
  )

  await t.step("falls back to the customer when the referenced group is gone", async () => {
    await withSchema(async (sql) => {
      const gone = await seedGroup(sql)
      await sql`DELETE FROM groups WHERE id = ${gone}`
      const groupId = await seedGroup(sql, "cus_known")
      const billing = new PostgresBillingRepository(sql)

      const outcome = await billing.applyEvent(
        purchase({ id: "evt_1", reference: gone, customerId: "cus_known" }),
      )
      const orphan = await billing.applyEvent(
        purchase({ id: "evt_2", checkoutId: "cs_2", reference: gone }),
      )

      expect([outcome, orphan]).toEqual(["applied", "ignored"])
      expect((await purchases(sql)).map((row) => row.groupId)).toEqual([groupId])
    })
  })

  await t.step("marks only the later unrefunded duplicate across two product ids", async () => {
    await withSchema(async (sql) => {
      const groupId = await seedGroup(sql)
      const billing = new PostgresBillingRepository(sql)
      await billing.applyEvent(
        purchase({
          id: "evt_1",
          checkoutId: "cs_1",
          paymentId: "pi_1",
          productId: "pro-launch",
          reference: groupId,
        }),
      )
      await billing.applyEvent(
        purchase({
          id: "evt_2",
          checkoutId: "cs_2",
          paymentId: "pi_2",
          productId: "pro-once",
          reference: groupId,
        }),
      )

      const list = await readPurchasesOf(sql, groupId, PLANS, PLAN_PRODUCTS)

      expect(list.map((row) => [row.productId, row.boughtTwice ?? false])).toEqual([
        ["pro-once", true],
        ["pro-launch", false],
      ])
      expect("boughtTwice" in list[1]).toBe(false)
    })
  })

  await t.step(
    "marks a newer plan purchase when an older unrefunded one is outside the 20-row window",
    async () => {
      await withSchema(async (sql) => {
        const groupId = await seedGroup(sql)
        const billing = new PostgresBillingRepository(sql)
        await billing.applyEvent(
          purchase({
            id: "evt_old",
            checkoutId: "cs_old",
            paymentId: "pi_old",
            productId: "pro-launch",
            reference: groupId,
          }),
        )
        await seedCredits(billing, groupId, PURCHASE_LIST_LIMIT - 1)
        await billing.applyEvent(
          purchase({
            id: "evt_new",
            checkoutId: "cs_new",
            paymentId: "pi_new",
            productId: "pro-once",
            reference: groupId,
          }),
        )

        const list = await readPurchasesOf(sql, groupId, PLANS, PLAN_PRODUCTS)

        expect(list).toHaveLength(PURCHASE_LIST_LIMIT)
        expect(list[0].productId).toBe("pro-once")
        expect(list[0].boughtTwice).toBe(true)
        expect(list.slice(1).filter((row) => "boughtTwice" in row)).toEqual([])
      })
    },
  )

  await t.step(
    "leaves a newer plan purchase unmarked when an older one outside the 20-row window is refunded",
    async () => {
      await withSchema(async (sql) => {
        const groupId = await seedGroup(sql)
        const billing = new PostgresBillingRepository(sql)
        await billing.applyEvent(
          purchase({
            id: "evt_old",
            checkoutId: "cs_old",
            paymentId: "pi_old",
            productId: "pro-launch",
            reference: groupId,
          }),
        )
        const refundOutcome = await sql.begin((tx) =>
          recordPurchaseRefund(tx, "pi_old", new Date("2026-12-02T10:00:00Z"))
        )
        expect(refundOutcome).toBe("applied")
        await seedCredits(billing, groupId, PURCHASE_LIST_LIMIT - 1)
        await billing.applyEvent(
          purchase({
            id: "evt_new",
            checkoutId: "cs_new",
            paymentId: "pi_new",
            productId: "pro-once",
            reference: groupId,
          }),
        )

        const list = await readPurchasesOf(sql, groupId, PLANS, PLAN_PRODUCTS)

        expect(list).toHaveLength(PURCHASE_LIST_LIMIT)
        expect(list[0].productId).toBe("pro-once")
        expect("boughtTwice" in list[0]).toBe(false)
        expect(list.filter((row) => "boughtTwice" in row)).toEqual([])
      })
    },
  )

  await t.step(
    "flags nothing extra when only non-plan purchases fall outside the 20-row window",
    async () => {
      await withSchema(async (sql) => {
        const groupId = await seedGroup(sql)
        const billing = new PostgresBillingRepository(sql)
        await seedCredits(billing, groupId, PURCHASE_LIST_LIMIT + 1)
        await billing.applyEvent(
          purchase({
            id: "evt_new",
            checkoutId: "cs_new",
            paymentId: "pi_new",
            productId: "pro-once",
            reference: groupId,
          }),
        )

        const list = await readPurchasesOf(sql, groupId, PLANS, PLAN_PRODUCTS)

        expect(list).toHaveLength(PURCHASE_LIST_LIMIT)
        expect(list[0].productId).toBe("pro-once")
        expect(list.filter((row) => "boughtTwice" in row)).toEqual([])
      })
    },
  )
})
