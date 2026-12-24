/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { PostgresOAuthStore } from "@spy4x/server/mcp-oauth/postgres-store"
import { withSchema } from "./demo.ts"

Deno.test("MCP OAuth grants and revocations persist across Postgres pools", async () => {
  await withSchema(async (sql) => {
    const writer = new PostgresOAuthStore({ sql })
    const createdAt = Date.now()
    const grant = {
      grantId: uuidV7(),
      clientId: "https://client.example.org/client.json",
      resource: "https://api.example.org/mcp",
      scope: "notes:read",
      createdAt,
      expiresAt: createdAt + 3_600_000,
    }
    expect(await writer.listGrants()).toEqual([])
    expect(await writer.saveGrant(grant)).toBe(true)

    const pool = postgres({
      ...buildPostgresOptions(requireDbConnection()),
      database: sql.options.database ?? undefined,
      transform: postgres.camel,
    })
    try {
      const other = new PostgresOAuthStore({ sql: pool })
      expect(await other.listGrants()).toEqual([grant])
      await other.revokeGrant(grant.grantId, grant.expiresAt)
      expect(await writer.listGrants()).toEqual([])
      expect(await writer.saveGrant(grant)).toBe(false)
    } finally {
      await pool.end({ timeout: 5 })
    }
  })
})
