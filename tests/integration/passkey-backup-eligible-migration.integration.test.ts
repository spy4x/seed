/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { applyMigrations, migrationNames } from "./migrations.ts"

/**
 * The migration that adds a passkey's backup-eligible flag, on a database that already holds
 * passkeys. Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`); it
 * fails when they are missing rather than skipping.
 */

const BACKUP_ELIGIBLE_MIGRATION = "2026_12_25_0001_passkey_backup_eligible.sql"

Deno.test("a backed-up passkey stored before the migration becomes backup eligible, and any other stays unknown", async () => {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const schema = `passkey_be_test_${uuidV7().replaceAll("-", "")}`
  const sql = postgres({
    ...settings,
    max: 1,
    connection: { options: `-c search_path=${schema}` },
    onnotice: () => {},
  })
  try {
    await admin`CREATE SCHEMA ${admin(schema)}`
    const names = migrationNames()
    const at = names.indexOf(BACKUP_ELIGIBLE_MIGRATION)
    expect(at).toBeGreaterThan(0)
    await applyMigrations(sql, names.slice(0, at))

    const [{ id: userId }] = await sql<{ id: number }[]>`
      INSERT INTO auth_users DEFAULT VALUES RETURNING id`
    for (const [subject, backedUp] of [["synced", true], ["device-bound", false]] as const) {
      await sql`
        WITH key AS (
          INSERT INTO auth_keys (user_id, method, subject) VALUES (${userId}, 'passkey', ${subject})
          RETURNING id, user_id
        )
        INSERT INTO auth_passkeys (key_id, user_id, public_key, backed_up, name)
        SELECT id, user_id, '\\x01'::bytea, ${backedUp}, ${subject} FROM key`
    }

    await applyMigrations(sql, names.slice(at))

    expect(
      await sql`SELECT name, backup_eligible FROM auth_passkeys ORDER BY name`,
    ).toEqual([
      { name: "device-bound", backup_eligible: null },
      { name: "synced", backup_eligible: true },
    ])
  } finally {
    await sql.end({ timeout: 5 })
    await admin`DROP SCHEMA IF EXISTS ${admin(schema)} CASCADE`
    await admin.end({ timeout: 5 })
  }
})
