/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { BillingEventType, type PurchaseEvent } from "@spy4x/billing"
import { CREDITS_PRODUCT_ID } from "@domain/billing"
import { PostgresBillingRepository } from "@server/billing/postgres-billing-repository.ts"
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
  input: { id: string; checkoutId?: string; reference?: string | null; customerId?: string | null },
): PurchaseEvent {
  return {
    id: input.id,
    type: BillingEventType.PurchaseCompleted,
    occurredAt: new Date("2026-12-01T10:00:00Z"),
    purchase: {
      checkoutId: input.checkoutId ?? "cs_1",
      productId: CREDITS_PRODUCT_ID,
      quantity: 3,
      customerId: input.customerId ?? null,
      paymentId: "pi_1",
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
})
