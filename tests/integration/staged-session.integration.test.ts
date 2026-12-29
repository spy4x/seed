/// <reference lib="deno.ns" />
/** The staged API's database session, against a real Postgres. */
import { expect } from "@std/expect"
import { requireDbConnection } from "@spy4x/server/db/testing"
import postgres from "postgres"
import { stagedPoolOptions } from "../../apps/api/staged.ts"
import { postgresEnv } from "../../libs/server/db/postgres-env.ts"

Deno.test(`the staged API's session is refused a write by Postgres`, async () => {
  // Fails loudly, naming the variable, when there is no database to test against.
  requireDbConnection()
  const sql = postgres(stagedPoolOptions(postgresEnv()))
  try {
    const [session] = await sql`
      SELECT current_setting('application_name') AS name,
        current_setting('default_transaction_read_only') AS read_only
    `
    expect(session.name).toBe(`app-staged`)
    expect(session.read_only).toBe(`on`)
    await expect(sql`CREATE TABLE staged_session_write (id INT4)`).rejects.toThrow(
      `read-only transaction`,
    )
  } finally {
    await sql.end({ timeout: 5 })
  }
})
