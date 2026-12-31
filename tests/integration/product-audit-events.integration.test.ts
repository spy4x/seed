/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { applyMigrations, migrationNames } from "./migrations.ts"

/**
 * The account audit event numbers a product built on Seed may use: 1000 and up. Needs `DB_HOST`,
 * `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`); it fails when they are missing
 * rather than skipping.
 */

const PRODUCT_EVENTS_MIGRATION = "2027_02_10_0028_product_audit_events.sql"

Deno.test("a product's audit events from 1000 up survive every later migration, and 999 is refused", async () => {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const schema = `product_events_test_${uuidV7().replaceAll("-", "")}`
  const sql = postgres({
    ...settings,
    max: 1,
    connection: { options: `-c search_path=${schema}` },
    onnotice: () => {},
  })
  try {
    await admin`CREATE SCHEMA ${admin(schema)}`
    const names = migrationNames()
    const at = names.indexOf(PRODUCT_EVENTS_MIGRATION)
    expect(at).toBeGreaterThan(0)
    await applyMigrations(sql, names.slice(0, at + 1))

    const [{ id: userId }] = await sql<{ id: number }[]>`
      WITH a AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id)
      INSERT INTO users (id) SELECT id FROM a RETURNING id`
    const record = (eventType: number) =>
      sql`INSERT INTO auth_audits (user_id, event_type) VALUES (${userId}, ${eventType})`
    // 57 is Seed's own highest number; 32767 is the highest the column holds.
    for (const eventType of [57, 1000, 32767]) await record(eventType)

    // A later migration that drops the range fails here if it validates the check, and at the
    // insert below if it does not.
    await applyMigrations(sql, names.slice(at + 1))
    await record(1000)

    await expect(record(999)).rejects.toMatchObject({ code: "23514" })
    expect(await sql`SELECT event_type FROM auth_audits ORDER BY event_type`).toEqual(
      [57, 1000, 1000, 32767].map((event_type) => ({ event_type })),
    )
  } finally {
    await sql.end({ timeout: 5 })
    await admin`DROP SCHEMA IF EXISTS ${admin(schema)} CASCADE`
    await admin.end({ timeout: 5 })
  }
})
