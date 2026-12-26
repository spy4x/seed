/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { applyMigrations, migrationNames } from "./migrations.ts"

/**
 * The migration that records which subscription a handed-over customer paid for, on a database that
 * already holds transferred groups. Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME`
 * (`test:integration:throwaway`); it fails when they are missing rather than skipping.
 */

const MIGRATION = "2027_02_06_0001_handed_over_subscription.sql"

Deno.test("a customer handed over before the migration gets the subscription its group still holds, and any other none", async () => {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const schema = `handover_test_${uuidV7().replaceAll("-", "")}`
  const sql = postgres({
    ...settings,
    max: 1,
    connection: { options: `-c search_path=${schema}` },
    onnotice: () => {},
  })
  try {
    await admin`CREATE SCHEMA ${admin(schema)}`
    const names = migrationNames()
    const at = names.indexOf(MIGRATION)
    expect(at).toBeGreaterThan(0)
    await applyMigrations(sql, names.slice(0, at))

    const [{ id: userId }] = await sql<{ id: number }[]>`
      WITH auth_user AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id)
      INSERT INTO users (id) SELECT id FROM auth_user RETURNING id`
    // One group still holds its old owner's subscription, the other already has its new owner's.
    for (const [name, customer] of [["held", "cus_held"], ["replaced", "cus_new"]] as const) {
      const groupId = uuidV7()
      await sql`INSERT INTO groups (id, name, owner_user_id) VALUES (${groupId}, ${name}, ${userId})`
      await sql`
        INSERT INTO subscriptions (group_id, provider_subscription_id, plan_id, status,
          provider_event_at, provider_event_rank, provider_customer_id)
        VALUES (${groupId}, ${`sub_${name}`}, 'pro', 2, now(), 1, ${customer})`
      await sql`
        INSERT INTO billing_handed_over_customers (provider_customer_id, group_id)
        VALUES (${`cus_${name}`}, ${groupId})`
    }

    await applyMigrations(sql, names.slice(at))

    expect(
      await sql`
        SELECT provider_customer_id, provider_subscription_id FROM billing_handed_over_customers
        ORDER BY provider_customer_id`,
    ).toEqual([
      { provider_customer_id: "cus_held", provider_subscription_id: "sub_held" },
      { provider_customer_id: "cus_replaced", provider_subscription_id: null },
    ])
  } finally {
    await sql.end({ timeout: 5 })
    await admin`DROP SCHEMA IF EXISTS ${admin(schema)} CASCADE`
    await admin.end({ timeout: 5 })
  }
})
