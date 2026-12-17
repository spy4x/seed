/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { PublicAPICacheModel } from "@spy4x/platform/cache"
import { DbServiceBase, type Sql } from "@spy4x/server/db"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"

interface TransactionRow extends postgres.Row {
  id: number
  value: string
}

interface CountRow extends postgres.Row {
  count: number
}

class TransactionTestDb extends DbServiceBase {
  constructor(
    private tableName: string,
    private cache: PublicAPICacheModel<TransactionRow>,
    testSql: Sql,
  ) {
    super({ sql: testSql })
  }

  get rows() {
    return this.buildMethods<TransactionRow, { value: string }, { value: string }>(
      this.tableName,
      this.cache,
    )
  }
}

Deno.test("transaction-bound repository rolls back writes and cache effects", async () => {
  const tableName = `transaction_test_${uuidV7().replaceAll("-", "")}`
  const cachedIds: number[] = []
  const cache: PublicAPICacheModel<TransactionRow> = {
    key: (id) => `row_${id}`,
    ttl: 60,
    get: () => Promise.resolve(null),
    set: (id) => {
      cachedIds.push(id)
      return Promise.resolve()
    },
    delete: () => Promise.resolve(),
    wrap: (_id, fn) => fn(),
    wrapMany: (_prefix, fn) => fn(),
  }
  const testSql = postgres({
    ...buildPostgresOptions(requireDbConnection()),
    max: 1,
    transform: postgres.camel,
    connection: {
      application_name: "app-db-transaction-integration-test",
    },
  })
  const db = new TransactionTestDb(tableName, cache, testSql)

  try {
    await testSql`
      CREATE TABLE ${testSql(tableName)} (id SERIAL PRIMARY KEY, value TEXT NOT NULL)
    `

    await expect(
      db.begin(async (transaction) => {
        await transaction.rows.createOne({ data: { value: "must roll back" } })
        throw new Error("rollback")
      }),
    ).rejects.toThrow("rollback")

    const rows = await testSql<CountRow[]>`
      SELECT COUNT(*)::int AS count FROM ${testSql(tableName)}
    `
    expect(rows[0].count).toBe(0)
    expect(cachedIds).toEqual([])
  } finally {
    try {
      await testSql`DROP TABLE IF EXISTS ${testSql(tableName)}`
    } finally {
      await db.shutdown()
    }
  }
})

/** Queries queued on the two connections of a `max: 2` pool before the transaction starts. */
const BURST_QUERIES = 200

// https://github.com/spy4x/seed/issues/1306: postgres.js 3 could refuse a `BEGIN` queued behind
// other queries with `UNSAFE_TRANSACTION` and still hand its connection back to the pool inside
// the open transaction, so later writes on it were answered and lost. In 3.4.7 that happened to
// the `BEGIN` that filled a connection's pipeline to 100 queries (`max_pipeline`), which with two
// connections is the 201st query.
Deno.test("commits a transaction that starts behind 200 queued queries", async () => {
  const tableName = `burst_test_${uuidV7().replaceAll("-", "")}`
  const noCache: PublicAPICacheModel<TransactionRow> = {
    key: (id) => `row_${id}`,
    ttl: 60,
    get: () => Promise.resolve(null),
    set: () => Promise.resolve(),
    delete: () => Promise.resolve(),
    wrap: (_id, fn) => fn(),
    wrapMany: (_prefix, fn) => fn(),
  }
  // A connection of its own: it reads what the pool committed, and it cleans up after a pool
  // whose connection may still hold a transaction and a lock on the table.
  const observer = postgres({ ...buildPostgresOptions(requireDbConnection()), max: 1 })
  const pool = postgres({
    ...buildPostgresOptions(requireDbConnection()),
    max: 2,
    connection: { application_name: tableName },
  })
  const db = new TransactionTestDb(tableName, noCache, pool)
  try {
    await observer`CREATE TABLE ${observer(tableName)} (id SERIAL PRIMARY KEY, value TEXT NOT NULL)`
    // Both connections open first, so the burst is spread over both of them.
    await Promise.all([pool`SELECT pg_sleep(0.1)`, pool`SELECT pg_sleep(0.1)`])
    // A query is sent only once it is awaited or executed, so each is executed here: the `BEGIN`
    // below then queues behind all of them.
    const burst = Array.from({ length: BURST_QUERIES }, () => pool`SELECT pg_sleep(0)`.execute())
    const outcome = await db
      .begin((tx) => tx.rows.createOne({ data: { value: "written behind a burst" } }))
      .then(() => "committed", (error: unknown) => error)
    await Promise.all(burst)

    const open = await observer<{ pid: number }[]>`
      SELECT pid FROM pg_stat_activity
      WHERE application_name = ${tableName} AND state = 'idle in transaction'
    `
    const rows = await observer<{ id: number }[]>`SELECT id FROM ${observer(tableName)}`
    expect({
      outcome: outcome instanceof Error ? outcome.message : outcome,
      idleInTransaction: open.length,
      committedIds: rows.map((row) => row.id),
    }).toEqual({ outcome: "committed", idleInTransaction: 0, committedIds: [1] })
  } finally {
    // Ending the pool closes a connection left in a transaction, so the drop cannot wait on it.
    await pool.end({ timeout: 5 })
    await observer`DROP TABLE IF EXISTS ${observer(tableName)}`
    await observer.end()
  }
})
