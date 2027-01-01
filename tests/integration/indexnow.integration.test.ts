/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { JOB_AGGREGATE } from "@server/jobs/jobs.ts"
import { queueIndexNow } from "@server/jobs/indexnow.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

const KIND = `blog.indexnow`

/** Runs `body` against a database of its own, dropped afterwards. */
async function withSchema(body: (sql: postgres.Sql) => Promise<void>): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const schema = `indexnow_test_${uuidV7().replaceAll(`-`, ``)}`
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

/** Inserts a job row about `about` and answers its id. `version` is in epoch milliseconds. */
async function insertRow(
  sql: postgres.Sql,
  about: string,
  state: `waiting` | `claimed` | `processed`,
  options: { kind?: string; version?: number } = {},
): Promise<string> {
  const id = uuidV7()
  await sql`
    INSERT INTO outbox_events (
      id, event_kind, aggregate_type, aggregate_id, aggregate_version, available_at,
      claimed_at, processed_at
    ) VALUES (
      ${id}, ${options.kind ?? KIND}, ${JOB_AGGREGATE}, ${about},
      ${options.version ?? Date.now() - 60_000}, now(),
      ${state === `waiting` ? null : sql`now()`}, ${state === `processed` ? sql`now()` : null}
    )
  `
  return id
}

/** The versions of the rows of `KIND` about `about`, ascending. */
async function versions(sql: postgres.Sql, about: string, kind = KIND): Promise<number[]> {
  const rows = await sql<{ version: string }[]>`
    SELECT aggregate_version AS version FROM outbox_events
    WHERE aggregate_type = ${JOB_AGGREGATE} AND aggregate_id = ${about} AND event_kind = ${kind}
    ORDER BY aggregate_version
  `
  return rows.map((row) => Number(row.version))
}

/** A version at or above the database's current millisecond, the one a same-ms write would take. */
async function nowMs(sql: postgres.Sql): Promise<number> {
  const [row] = await sql<{ ms: string }[]>`SELECT (extract(epoch FROM now()) * 1000)::bigint AS ms`
  return Number(row.ms)
}

Deno.test(`indexnow queue: with no row, one is queued to run now`, async () => {
  await withSchema(async (sql) => {
    const about = uuidV7()
    await queueIndexNow(sql, KIND, about)
    expect(await versions(sql, about)).toHaveLength(1)
  })
})

Deno.test(`indexnow queue: a waiting row is reused and stays locked until the caller's transaction ends`, async () => {
  await withSchema(async (sql) => {
    const about = uuidV7()
    const id = await insertRow(sql, about, `waiting`)
    const claim = () =>
      sql<{ id: string }[]>`
        SELECT id FROM outbox_events
        WHERE id = ${id} AND processed_at IS NULL AND claimed_at IS NULL
        FOR UPDATE SKIP LOCKED
      `
    const release = new Error(`rollback`)
    let during: { id: string }[] = []
    await sql.begin(async (tx) => {
      await queueIndexNow(tx, KIND, about)
      during = await claim()
      throw release
    }).catch((error) => {
      if (error !== release) throw error
    })
    expect(during).toEqual([])
    expect(await versions(sql, about)).toHaveLength(1)

    await sql.begin(async (tx) => {
      await queueIndexNow(tx, KIND, about)
    })
    expect(await claim()).toHaveLength(1)
    expect(await versions(sql, about)).toHaveLength(1)
  })
})

Deno.test(`indexnow queue: a claimed row does not stop a new one, even in the same millisecond`, async () => {
  await withSchema(async (sql) => {
    const about = uuidV7()
    const claimed = (await nowMs(sql)) + 5_000
    await insertRow(sql, about, `claimed`, { version: claimed })
    await queueIndexNow(sql, KIND, about)
    expect(await versions(sql, about)).toEqual([claimed, claimed + 1])
  })
})

Deno.test(`indexnow queue: after processed rows only, the new version is one above the newest`, async () => {
  await withSchema(async (sql) => {
    const about = uuidV7()
    const newest = (await nowMs(sql)) + 5_000
    await insertRow(sql, about, `processed`, { version: newest - 100 })
    await insertRow(sql, about, `processed`, { version: newest })
    await queueIndexNow(sql, KIND, about)
    expect((await versions(sql, about)).at(-1)).toBe(newest + 1)
    expect(await versions(sql, about)).toHaveLength(3)
  })
})

Deno.test(`indexnow queue: rows of another kind or another aggregate are ignored`, async () => {
  await withSchema(async (sql) => {
    const about = uuidV7()
    const other = uuidV7()
    const future = (await nowMs(sql)) + 5_000
    await insertRow(sql, about, `waiting`, { kind: `catalog.indexnow`, version: future })
    await insertRow(sql, other, `waiting`, { version: future })
    await queueIndexNow(sql, KIND, about)
    expect(await versions(sql, about)).toHaveLength(1)
    expect((await versions(sql, about))[0]).toBeLessThan(future)
    expect(await versions(sql, about, `catalog.indexnow`)).toEqual([future])
    expect(await versions(sql, other)).toEqual([future])
  })
})
