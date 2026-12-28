/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { type Context, Hono } from "hono"
import postgres from "postgres"
import { createOutboxProcessor } from "@server/jobs/wiring.ts"
import { createPostgresAuthStore } from "@spy4x/server/auth/postgres"
import { DEV_SUBSCRIBERS_SECRET } from "@server/subscribers/subscribers.ts"
import { AppDbBase } from "../../apps/api/services/db-base.ts"
import { createSignIn } from "../../apps/api/services/sign-in.ts"
import { type DemoSeedOptions, seedWorkspace } from "../../apps/worker/demo/seed.ts"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { SessionStatus } from "@spy4x/server/sign-in"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { migrationNames } from "./migrations.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * What the public demo's integration tests share (docs/demo.md): a migrated database of its own, the
 * seed's options, and readers of what it wrote. The tests are in four files because the tests of
 * one file run one after another, and these are the slowest of the folder.
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`). It fails when
 * they are missing rather than skipping.
 */

// Test-only secrets, long enough for the package's 32-character minimum.
export const PEPPER = "integration-test-only-pepper-0123456789"
export const COOKIE_SECRET = "integration-test-only-cookie-secret-0123456789"
export const PASSWORD = "Passw0rd!"
export const SUBSCRIBERS = { secret: DEV_SUBSCRIBERS_SECRET, previousSecrets: [] }
/** The moment the seed's history counts back from: now, so the database's own clock agrees. */
export const NOW = new Date()
export const OPTIONS: DemoSeedOptions = {
  pepper: PEPPER,
  adminPassword: null,
  dataSeed: 7,
  subscribers: SUBSCRIBERS,
  now: NOW,
}
/** What `deno task db:seed` passes in development: the administrator too. */
export const DEV_OPTIONS: DemoSeedOptions = { ...OPTIONS, adminPassword: PASSWORD }
/** A day whose fake data the reset picks: the demo's date there is 2026-10-20. */
export const DAY = new Date("2026-10-20T12:00:00Z")

const databaseName = () => `demo_test_${uuidV7().replaceAll("-", "")}`

function connect(options: postgres.Options<Record<string, never>>) {
  const settings = buildPostgresOptions(requireDbConnection())
  return postgres({ ...settings, ...options, onnotice: () => {} })
}

/** Runs `body` with a connection to the server and a pool on `database`, and closes both. */
async function connected(
  database: string,
  body: (admin: postgres.Sql, sql: postgres.Sql) => Promise<void>,
): Promise<void> {
  const admin = connect({ max: 1 })
  const sql = connect({
    max: 10,
    transform: postgres.camel,
    database,
    // Names the connections so a lock count sees only this test's.
    connection: { application_name: database },
  })
  try {
    await body(admin, sql)
  } finally {
    await sql.end({ timeout: 5 })
    await admin.end({ timeout: 5 })
  }
}

async function createMigrated(admin: postgres.Sql, sql: postgres.Sql, database: string) {
  await createTestDatabase(admin, database)
  const names = migrationNames()
  // What the migration runner keeps in a migrated database; the wipe must leave it alone.
  await sql`CREATE TABLE migrations (name text PRIMARY KEY)`
  await sql`INSERT INTO migrations ${sql(names.map((name) => ({ name })))}`
}

/** Runs `body` against a database of its own that `create` makes, and drops it after. */
async function withDatabase(
  create: (admin: postgres.Sql, sql: postgres.Sql, database: string) => Promise<void>,
  body: (sql: postgres.Sql) => Promise<void>,
): Promise<void> {
  const database = databaseName()
  await connected(database, async (admin, sql) => {
    try {
      await create(admin, sql, database)
      await body(sql)
    } finally {
      await sql.end({ timeout: 5 })
      await dropTestDatabase(admin, database)
    }
  })
}

/** Runs `body` against a fresh database with every migration applied, and drops it after. */
export async function withSchema(body: (sql: postgres.Sql) => Promise<void>): Promise<void> {
  await withDatabase(createMigrated, body)
}

/**
 * A `withSchema` whose databases start as copies of one that `populate` filled. It is filled once
 * per test file, on the first run. Call it at the top level of a test file.
 *
 * Not for a test of the seed, a reset, a wipe, a rerun or a failure: that test seeds for itself.
 */
export function populatedOnce(populate: (sql: postgres.Sql) => Promise<unknown>) {
  const source = databaseName()
  let built: Promise<void> | undefined
  Deno.test.afterAll(async () => {
    if (!built) return
    await connected(source, (admin) => dropTestDatabase(admin, source))
  })
  // Its pool is closed before the first copy: Postgres refuses to copy a database in use.
  const build = () =>
    connected(source, async (admin, sql) => {
      await createMigrated(admin, sql, source)
      await populate(sql)
    })
  return async (body: (sql: postgres.Sql) => Promise<void>): Promise<void> => {
    await withDatabase(async (admin, _sql, database) => {
      await (built ??= build())
      await admin`CREATE DATABASE ${admin(database)} TEMPLATE ${admin(source)}`
    }, body)
  }
}

export interface Counts extends postgres.Row {
  users: number
  groups: number
  members: number
  notes: number
  tags: number
  invitations: number
  subscribers: number
  activeSessions: number
  passkeys: number
  /** Rows of `api_calls_daily`: one per group and day with token API calls. */
  apiCallDays: number
}

export async function count(sql: postgres.Sql): Promise<Counts> {
  const [row] = await sql<Counts[]>`
    SELECT
      (SELECT COUNT(*)::int FROM users) AS users,
      (SELECT COUNT(*)::int FROM groups) AS groups,
      (SELECT COUNT(*)::int FROM group_members) AS members,
      (SELECT COUNT(*)::int FROM notes) AS notes,
      (SELECT COUNT(*)::int FROM tags) AS tags,
      (SELECT COUNT(*)::int FROM group_invitations) AS invitations,
      (SELECT COUNT(*)::int FROM subscribers) AS subscribers,
      (SELECT COUNT(*)::int FROM auth_sessions WHERE status = ${SessionStatus.Active})
        AS active_sessions,
      (SELECT COUNT(*)::int FROM auth_passkeys) AS passkeys,
      (SELECT COUNT(*)::int FROM api_calls_daily) AS api_call_days
  `
  return row
}

/** Runs `run` inside a request to the API's own sign-in, as its routes do. */
export async function inRequest<T>(
  sql: postgres.Sql,
  run: (signIn: ReturnType<typeof createSignIn>, c: Context) => Promise<T>,
): Promise<T> {
  const signIn = createSignIn({
    db: new AppDbBase({ sql }),
    pepper: PEPPER,
    cookieSecret: COOKIE_SECRET,
    secureCookie: false,
    sessionMinutes: 60,
    totpIssuer: "example.test",
  })
  let result: T | undefined
  let failure: unknown = null
  const app = new Hono().post("/", async (c) => {
    try {
      result = await run(signIn, c)
    } catch (error) {
      failure = error
    }
    return c.body(null, 204)
  })
  await app.request("/", { method: "POST" })
  if (failure) throw failure
  return result as T
}

/** Signs in through the API's own sign-in, as `POST /api/auth/password/check` does. */
export async function canSignIn(
  sql: postgres.Sql,
  login: string,
  password: string,
): Promise<boolean> {
  return await inRequest(
    sql,
    async (signIn, c) => (await signIn.signIn(c, login, password)) !== null,
  )
}

/** Signs a visitor up through the API's own sign-up, which queues their starter data. */
export async function signUpVisitor(sql: postgres.Sql, email: string): Promise<number> {
  const user = await inRequest(sql, (signIn, c) => signIn.signUp(c, email, PASSWORD))
  if (!user) throw new Error(`sign-up refused ${email}`)
  return user.user.id
}

/** A file store that keeps what the seed puts in a map, by key. Nothing opens a socket. */
export function fakeFiles() {
  const stored = new Map<string, string>()
  return {
    stored,
    delete(key: string) {
      stored.delete(key)
      return Promise.resolve()
    },
    put: (key: string, bytes: Uint8Array) => {
      stored.set(key, String(bytes.length))
      return Promise.resolve()
    },
  }
}

/** Runs the worker's queued jobs once, with the demo's sample groups on, as the worker does. */
export async function drainJobs(
  sql: postgres.Sql,
  dataSeed = OPTIONS.dataSeed,
  files = fakeFiles(),
): Promise<void> {
  const mail = {
    store: createPostgresAuthStore(sql),
    sender: null,
    brand: { webAppUrl: "http://app.localhost" },
    log: () => {},
  }
  const processor = createOutboxProcessor(
    sql,
    mail,
    null,
    null,
    0,
    true,
    (userId) => seedWorkspace(sql, userId, dataSeed, new Date(), files),
  )
  // One batch at a time, until every queued job ran: the population queues theirs too.
  for (;;) {
    const result = await processor.drainOnce()
    expect(result.failed).toBe(0)
    if (result.claimed === 0) return
  }
}

/** What a visitor holds: their groups by name and role, their notes, tags and invitations. */
export async function workspaceOf(sql: postgres.Sql, userId: number) {
  const groups = await sql<{ name: string; role: number; notes: number; tags: number }[]>`
    SELECT g.name, m.role,
      (SELECT COUNT(*)::int FROM notes n WHERE n.group_id = g.id) AS notes,
      (SELECT COUNT(*)::int FROM tags t WHERE t.group_id = g.id) AS tags
    FROM group_members m JOIN groups g ON g.id = m.group_id
    WHERE m.user_id = ${userId}
    ORDER BY g.created_at, g.id
  `
  const [selected] = await sql<{ name: string }[]>`
    SELECT g.name FROM user_settings s JOIN groups g ON g.id = s.selected_group_id
    WHERE s.user_id = ${userId}
  `
  return { groups, selected: selected?.name ?? null }
}

/** The role, proven time and second factor of the person whose password key names `address`. */
export async function accountOf(sql: postgres.Sql, address: string) {
  const [row] = await sql<{ role: number; provenAt: Date | null; mfa: number }[]>`
    SELECT u.role, k.proven_at, u.mfa FROM users u
    JOIN auth_keys k ON k.user_id = u.id AND k.email = ${address}
  `
  return row
}
