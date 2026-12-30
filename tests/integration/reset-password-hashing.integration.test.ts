/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { Hono } from "hono"
import postgres from "postgres"
import { AppDbBase } from "../../apps/api/services/db-base.ts"
import { createSignIn } from "../../apps/api/services/sign-in.ts"
import type { APIContext } from "../../apps/api/_types.ts"
import {
  issuePasswordReset,
  PASSWORD_RESET_PURPOSE,
  PASSWORD_RESET_TTL_MINUTES,
} from "../../libs/server/auth/password-reset.ts"
import { createPasswordHasher } from "@spy4x/server/sign-in"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * When a password reset hashes the new password: only for a live token, and outside every
 * transaction. Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (recipe in docs/handoff.md);
 * it fails when they are missing rather than skipping.
 */

// Test-only secrets, long enough for the package's 32-character minimum.
const PEPPER = "integration-test-only-pepper-0123456789"
const COOKIE_SECRET = "integration-test-only-cookie-secret-0123456789"
const PASSWORD = "Passw0rd!"
const NEW_PASSWORD = "N3w-Passw0rd"
const UMA = "uma@example.com"

/** A database with Uma signed up, and a sign-in whose hasher records what it hashes. */
async function withUma(
  body: (app: Awaited<ReturnType<typeof buildApp>>) => Promise<void>,
): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const database = `reset_hashing_test_${uuidV7().replaceAll("-", "")}`
  const sql = postgres({
    ...settings,
    max: 10,
    transform: postgres.camel,
    database,
    // Named after the database, so a query on `pg_stat_activity` sees this test's connections only.
    connection: { application_name: database },
    onnotice: () => {},
  })
  try {
    await createTestDatabase(admin, database)
    await body(await buildApp(sql))
  } finally {
    await sql.end({ timeout: 5 })
    await dropTestDatabase(admin, database)
    await admin.end({ timeout: 5 })
  }
}

async function buildApp(sql: postgres.Sql) {
  const db = new AppDbBase({ sql })
  const real = createPasswordHasher({ pepper: PEPPER })
  const hashed: string[] = []
  /** Runs before a password other than Uma's first one is hashed. */
  const hook = { beforeHash: async () => {} }
  const signIn = createSignIn({
    db,
    pepper: PEPPER,
    cookieSecret: COOKIE_SECRET,
    secureCookie: false,
    sessionMinutes: 60,
    totpIssuer: "example.test",
    hasher: {
      hash: async (password) => {
        hashed.push(password)
        if (password.startsWith(NEW_PASSWORD)) await hook.beforeHash()
        return await real.hash(password)
      },
      verify: (password, stored) => real.verify(password, stored),
    },
  })
  const app = new Hono<APIContext>()
  app.post("/sign-up", async (c) => c.json(!!(await signIn.signUp(c, UMA, PASSWORD))))
  app.post(
    "/sign-in",
    async (c) => c.json(!!(await signIn.signIn(c, UMA, (await c.req.json()).password))),
  )
  const answer = async (path: string, body: unknown): Promise<boolean> => {
    const response = await app.request(`http://local${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    })
    expect(response.status).toBe(200)
    return await response.json()
  }
  expect(await answer("/sign-up", {})).toBe(true)
  return {
    sql,
    hook,
    /** How often `password` was hashed. */
    hashesOf: (password: string) => hashed.filter((one) => one === password).length,
    issue: async (now = new Date()) => (await issuePasswordReset(db.authStore, UMA, now))!.code,
    reset: (token: string, password = NEW_PASSWORD, email = UMA) =>
      signIn.resetPassword(email, token, password),
    signsIn: (password: string) => answer("/sign-in", { password }),
    /** The wrong guesses counted on each live or expired reset token. */
    attempts: async () =>
      (await sql<{ attempts: number }[]>`
        SELECT attempts FROM auth_challenges WHERE purpose = ${PASSWORD_RESET_PURPOSE}
      `).map((row) => row.attempts),
  }
}

Deno.test("an invalid reset token is refused without hashing the new password", async (t) => {
  await withUma(async ({ issue, reset, hashesOf, signsIn }) => {
    const refused = async (token: string, email = UMA) => {
      expect(await reset(token, NEW_PASSWORD, email)).toBe(false)
      expect(hashesOf(NEW_PASSWORD)).toBe(0)
      expect(await signsIn(PASSWORD)).toBe(true)
    }
    await t.step("expired", async () => {
      const issuedAt = new Date(Date.now() - (PASSWORD_RESET_TTL_MINUTES + 1) * 60_000)
      await refused(await issue(issuedAt))
    })
    await t.step("replaced by a newer one", async () => {
      const replaced = await issue()
      await issue()
      await refused(replaced)
    })
    await t.step("wrong", () => refused("not-the-token"))
    await t.step("empty", () => refused(""))
    await t.step(
      "for an address without an account",
      async () => refused(await issue(), "nobody@example.com"),
    )
  })
})

Deno.test("a wrong reset token counts once, and the right one then works once", async () => {
  await withUma(async ({ issue, reset, hashesOf, attempts, signsIn }) => {
    const token = await issue()

    expect(await reset("not-the-token")).toBe(false)
    expect(await attempts()).toEqual([1])
    expect(hashesOf(NEW_PASSWORD)).toBe(0)

    expect(await reset(token)).toBe(true)
    expect(await signsIn(NEW_PASSWORD)).toBe(true)
    expect(await signsIn(PASSWORD)).toBe(false)

    const another = `${NEW_PASSWORD}-again`
    expect(await reset(token, another)).toBe(false)
    expect(hashesOf(another)).toBe(0)
    expect(await signsIn(NEW_PASSWORD)).toBe(true)
  })
})

Deno.test("a wrong reset token counts even with a password the hasher refuses", async () => {
  await withUma(async ({ issue, reset, hashesOf, attempts }) => {
    await issue()
    expect(await reset("not-the-token", "")).toBe(false)
    expect(await attempts()).toEqual([1])
    expect(hashesOf("")).toBe(0)
  })
})

Deno.test("a password the hasher refuses leaves the reset token working", async () => {
  await withUma(async ({ issue, reset, attempts, signsIn }) => {
    const token = await issue()
    expect(await reset(token, "")).toBe(false)
    expect(await attempts()).toEqual([0])
    expect(await signsIn(PASSWORD)).toBe(true)
    expect(await reset(token)).toBe(true)
    expect(await signsIn(NEW_PASSWORD)).toBe(true)
  })
})

Deno.test("of two resets that hash with the same token, exactly one sets its password", async () => {
  await withUma(async ({ hook, issue, reset, attempts, signsIn }) => {
    const token = await issue()
    const both = Promise.withResolvers<void>()
    const timer = setTimeout(
      () => both.reject(new Error("the two resets did not both reach the hash within 30 s")),
      30_000,
    )
    let waiting = 0
    hook.beforeHash = () => {
      if (++waiting === 2) both.resolve()
      return both.promise
    }
    const passwords = [`${NEW_PASSWORD}-1`, `${NEW_PASSWORD}-2`]
    try {
      const results = await Promise.all(passwords.map((password) => reset(token, password)))
      expect(results.filter(Boolean)).toHaveLength(1)
      for (const [index, won] of results.entries()) {
        expect(await signsIn(passwords[index])).toBe(won)
      }
      expect(await attempts()).toEqual([])
    } finally {
      clearTimeout(timer)
    }
  })
})

Deno.test("a reset hashes the password with no transaction open and no row locked", async () => {
  await withUma(async ({ sql, hook, issue, reset, hashesOf }) => {
    const token = await issue()
    hook.beforeHash = async () => {
      const open = await sql`
        SELECT state, query FROM pg_stat_activity
        WHERE application_name = current_setting('application_name')
          AND pid <> pg_backend_pid() AND xact_start IS NOT NULL
      `
      expect([...open]).toEqual([])
      const challenges = await sql`
        SELECT 1 FROM auth_challenges WHERE purpose = ${PASSWORD_RESET_PURPOSE} FOR UPDATE NOWAIT
      `
      expect(challenges).toHaveLength(1)
      expect(await sql`SELECT 1 FROM auth_users FOR UPDATE NOWAIT`).toHaveLength(1)
      expect(await sql`SELECT 1 FROM auth_keys FOR UPDATE NOWAIT`).toHaveLength(1)
    }
    expect(await reset(token)).toBe(true)
    expect(hashesOf(NEW_PASSWORD)).toBe(1)
  })
})

Deno.test("a reset token that expires while the password is hashed is refused", async () => {
  await withUma(async ({ sql, hook, issue, reset, signsIn }) => {
    const token = await issue()
    hook.beforeHash = async () => {
      // Later than any time read before the hash, and over long before the hash ends.
      await sql`
        UPDATE auth_challenges SET expires_at = ${new Date(Date.now() + 1)}
        WHERE purpose = ${PASSWORD_RESET_PURPOSE}
      `
    }
    expect(await reset(token)).toBe(false)
    expect(await signsIn(PASSWORD)).toBe(true)
  })
})
