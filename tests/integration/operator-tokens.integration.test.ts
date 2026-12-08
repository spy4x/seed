/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { encodeHex } from "@std/encoding/hex"
import postgres from "postgres"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { ApiTokenAccess } from "@domain/api-tokens"
import { AuthAuditEventType, UserRole } from "@domain/identity"
import { operatorTokenRows } from "@server/api-tokens/operator-tokens.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * Operator tokens (#1299) against a real Postgres: what the rows keep and audit, the role cap on
 * create, and who a token still acts for. Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME`
 * (recipe in docs/handoff.md); it fails when they are missing rather than skipping.
 */

const DAY_MS = 24 * 60 * 60 * 1000
const REQUEST = { ip: `192.0.2.1`, userAgent: `curl/8` }

async function withSchema(body: (sql: postgres.Sql) => Promise<void>): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const schema = `operator_tokens_test_${uuidV7().replaceAll(`-`, ``)}`
  const sql = postgres({
    ...settings,
    max: 5,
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

async function user(sql: postgres.Sql, role = UserRole.OPERATOR): Promise<number> {
  const [{ id }] = await sql<{ id: number }[]>`
    WITH auth_user AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id)
    INSERT INTO users (id, first_name, last_name, role)
    SELECT id, 'Maya', 'Chen', ${role} FROM auth_user RETURNING id
  `
  return id
}

/** The stored hash of the token labelled `label`: 64 hex characters, as the table requires. */
async function hashOf(label: string): Promise<string> {
  return encodeHex(await crypto.subtle.digest(`SHA-256`, new TextEncoder().encode(label)))
}

async function mint(
  sql: postgres.Sql,
  createdBy: number,
  label: string,
  role = UserRole.OPERATOR,
) {
  return await operatorTokenRows(sql).create({
    id: uuidV7(),
    createdBy,
    name: `Support agent`,
    hash: await hashOf(label),
    role,
    access: ApiTokenAccess.READ,
    expiresAt: new Date(Date.now() + 30 * DAY_MS),
  }, REQUEST)
}

async function auditsOf(sql: postgres.Sql, userId: number) {
  return await sql<{ eventType: number; identifier: string; ip: string }[]>`
    SELECT event_type, identifier, ip FROM auth_audits WHERE user_id = ${userId} ORDER BY id
  `
}

Deno.test("operator token rows", async (t) => {
  await withSchema(async (sql) => {
    const tokens = operatorTokenRows(sql)
    const find = async (label: string) => await tokens.find(await hashOf(label))

    await t.step(
      "create with the maker's own role writes the token, only its hash, and its audit row",
      async () => {
        const supervisor = await user(sql, UserRole.SUPERVISOR)
        const token = await mint(sql, supervisor, `hash-create`, UserRole.SUPERVISOR)

        expect(token?.role).toBe(UserRole.SUPERVISOR)
        expect(token).not.toHaveProperty(`tokenHash`)
        const [stored] = await sql<{ tokenHash: string }[]>`
          SELECT token_hash FROM operator_tokens WHERE id = ${token!.id}`
        expect(stored.tokenHash).toBe(await hashOf(`hash-create`))
        expect(await auditsOf(sql, supervisor)).toEqual([{
          eventType: AuthAuditEventType.OPERATOR_TOKEN_CREATED,
          identifier: `${token!.id} role=supervisor access=read name=Support agent`,
          ip: REQUEST.ip,
        }])
        const listed = (await tokens.listLive()).find((row) => row.id === token!.id)
        expect(listed).toEqual(token)
        expect(JSON.stringify(listed)).not.toContain(await hashOf(`hash-create`))
      },
    )

    // One row per maker who may not make the token: the maker's role, and the token's.
    const CAPPED: { name: string; maker: UserRole; role: UserRole }[] = [
      { name: `a role above the maker's`, maker: UserRole.OPERATOR, role: UserRole.SUPERVISOR },
      { name: `a maker who is a viewer`, maker: UserRole.VIEWER, role: UserRole.OPERATOR },
    ]
    for (const row of CAPPED) {
      await t.step(`create with ${row.name} writes no token and no audit row`, async () => {
        const maker = await user(sql, row.maker)

        expect(await mint(sql, maker, `hash-${uuidV7()}`, row.role)).toBeNull()
        expect(await sql`SELECT 1 FROM operator_tokens WHERE created_by = ${maker}`).toEqual([])
        expect(await auditsOf(sql, maker)).toEqual([])
      })
    }

    await t.step(
      "revokeOne revokes once with the operator named, then already-revoked, and not-found",
      async () => {
        const operator = await user(sql)
        const revoker = await user(sql)
        const token = (await mint(sql, operator, `hash-revoke`))!

        expect(await tokens.revokeOne(token.id, `operator:${revoker}`, REQUEST)).toBe(`revoked`)
        expect(await tokens.revokeOne(token.id, `operator:${revoker}`, REQUEST))
          .toBe(`already-revoked`)
        expect(await tokens.revokeOne(uuidV7(), `operator:${revoker}`)).toBe(`not-found`)
        const revokes = (await auditsOf(sql, operator))
          .filter((row) => row.eventType === AuthAuditEventType.OPERATOR_TOKEN_REVOKED)
        expect(revokes.map((row) => row.identifier)).toEqual([
          `${token.id} reason=operator:${revoker} role=operator access=read name=Support agent`,
        ])
        expect((await tokens.listLive()).some((row) => row.id === token.id)).toBe(false)
      },
    )

    await t.step("find answers a live token with what it acts as, and no refusal", async () => {
      const operator = await user(sql)
      const token = (await mint(sql, operator, `hash-live`))!

      expect(await find(`hash-live`)).toEqual({
        token: {
          id: token.id,
          createdBy: operator,
          role: UserRole.OPERATOR,
          access: ApiTokenAccess.READ,
          name: `Support agent`,
        },
        refused: null,
      })
      expect(await find(`hash-nobody-has`)).toBeNull()
    })

    // One row per refusal: what happens to the token or its maker, and the reason `find` gives.
    const REFUSED: {
      name: string
      role?: UserRole
      maker?: UserRole
      change: (sql: postgres.Sql, maker: number, token: string) => Promise<unknown>
      refused: string
    }[] = [
      {
        name: `the token is revoked`,
        change: (sql, _maker, token) =>
          sql`UPDATE operator_tokens SET revoked_at = now() WHERE id = ${token}`,
        refused: `revoked`,
      },
      {
        name: `the token is expired`,
        change: (sql, _maker, token) =>
          sql`UPDATE operator_tokens SET expires_at = now() - interval '1 second' WHERE id = ${token}`,
        refused: `expired`,
      },
      {
        name: `the maker is demoted below the token's role`,
        role: UserRole.SUPERVISOR,
        maker: UserRole.SUPERVISOR,
        change: (sql, maker) =>
          sql`UPDATE users SET role = ${UserRole.OPERATOR} WHERE id = ${maker}`,
        refused: `role`,
      },
      {
        name: `the maker is demoted to viewer`,
        change: (sql, maker) => sql`UPDATE users SET role = ${UserRole.VIEWER} WHERE id = ${maker}`,
        refused: `role`,
      },
      {
        name: `the maker is blocked`,
        change: (sql, maker) => sql`UPDATE users SET blocked_at = now() WHERE id = ${maker}`,
        refused: `blocked`,
      },
    ]
    for (const row of REFUSED) {
      await t.step(`find refuses the token with ${row.refused} when ${row.name}`, async () => {
        const maker = await user(sql, row.maker)
        const label = `hash-${uuidV7()}`
        const token = (await mint(sql, maker, label, row.role))!
        await row.change(sql, maker, token.id)

        expect(await find(label)).toEqual({
          token: expect.objectContaining({ id: token.id }),
          refused: row.refused,
        })
      })
    }

    // One row per way the maker's account goes: the token then answers as no token does.
    const GONE: { name: string; change: (sql: postgres.Sql, id: number) => Promise<unknown> }[] = [
      {
        name: `is deleted`,
        change: (sql, id) => sql`UPDATE users SET deleted_at = now() WHERE id = ${id}`,
      },
      {
        name: `is erased, and the token with it`,
        change: (sql, id) => sql`DELETE FROM users WHERE id = ${id}`,
      },
    ]
    for (const row of GONE) {
      await t.step(`find answers as no token does when the maker ${row.name}`, async () => {
        const operator = await user(sql)
        const label = `hash-${uuidV7()}`
        await mint(sql, operator, label)
        await row.change(sql, operator)

        expect(await find(label)).toBeNull()
      })
    }

    await t.step(
      "revokeAllOf revokes only that operator's live tokens, each with its audit row",
      async () => {
        const operator = await user(sql)
        const other = await user(sql)
        await mint(sql, operator, `hash-all-1`)
        await mint(sql, operator, `hash-all-2`)
        await mint(sql, other, `hash-other`)

        expect(await tokens.revokeAllOf(operator, `password-change`, REQUEST)).toBe(2)
        expect(await tokens.revokeAllOf(operator, `password-change`, REQUEST)).toBe(0)
        expect((await find(`hash-all-1`))?.refused).toBe(`revoked`)
        expect((await find(`hash-other`))?.refused).toBeNull()
        const revokes = (await auditsOf(sql, operator))
          .filter((row) => row.eventType === AuthAuditEventType.OPERATOR_TOKEN_REVOKED)
        expect(revokes.map((row) => row.identifier.split(` `)[1]))
          .toEqual([`reason=password-change`, `reason=password-change`])
      },
    )

    await t.step(
      "audit names the token and the detail, and writes nothing for a token that is gone",
      async () => {
        const operator = await user(sql)
        const token = (await mint(sql, operator, `hash-audit`))!
        await tokens.audit(token.id, AuthAuditEventType.OPERATOR_TOKEN_REFUSED, `reason=expired`)
        await tokens.audit(uuidV7(), AuthAuditEventType.OPERATOR_TOKEN_REFUSED, null)

        expect((await auditsOf(sql, operator)).map((row) => row.identifier)).toEqual([
          `${token.id} role=operator access=read name=Support agent`,
          `${token.id} reason=expired role=operator access=read name=Support agent`,
        ])
      },
    )

    await t.step("touch records a use at most once in the resolution window", async () => {
      const operator = await user(sql)
      const token = (await mint(sql, operator, `hash-touch`))!
      const first = new Date()
      await tokens.touch(token.id, first)
      await tokens.touch(token.id, new Date(first.getTime() + 1000))

      const [row] = await sql<{ lastUsedAt: Date }[]>`
        SELECT last_used_at FROM operator_tokens WHERE id = ${token.id}`
      expect(row.lastUsedAt.getTime()).toBe(first.getTime())
    })
  })
})
