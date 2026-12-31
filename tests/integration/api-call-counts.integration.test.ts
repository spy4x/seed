/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { OVERVIEW_RANGE_MAX_DAYS, overviewPeriods } from "@domain/groups"
import {
  API_CALL_RETENTION_DAYS,
  countApiCall,
  purgeOldApiCallCounts,
  readApiCallSeries,
} from "@server/api-tokens/api-call-counts.ts"
import { PostgresGroupRepository } from "@server/groups/postgres-group-repository.ts"
import { cleanupSteps } from "@server/jobs/cleanup.ts"
import { insertUser } from "./group-team.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * The token API's call counts per group and UTC day against a real Postgres, on a database built
 * from the migrations. Needs the `DB_*` values (`test:integration:throwaway`); it fails when they
 * are missing rather than skipping.
 */

async function withDatabase(body: (sql: postgres.Sql) => Promise<void>): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const database = `api_call_counts_test_${uuidV7().replaceAll("-", "")}`
  const sql = postgres({
    ...settings,
    max: 10,
    transform: postgres.camel,
    database,
    onnotice: () => {},
  })
  try {
    await createTestDatabase(admin, database)
    await body(sql)
  } finally {
    await sql.end({ timeout: 5 })
    await dropTestDatabase(admin, database)
    await admin.end({ timeout: 5 })
  }
}

/** Two groups of one owner. */
async function twoGroups(sql: postgres.Sql): Promise<[string, string]> {
  const repository = new PostgresGroupRepository(sql)
  const owner = await insertUser(sql)
  const one = await repository.create({ id: uuidV7(), name: "One" }, owner)
  const two = await repository.create({ id: uuidV7(), name: "Two" }, owner)
  return [one.group.id, two.group.id]
}

interface Row {
  groupId: string
  day: string
  calls: number
}

/** Every row, by group and day. */
async function rows(sql: postgres.Sql): Promise<Row[]> {
  return [
    ...await sql<Row[]>`
      SELECT group_id, day::text AS day, calls FROM api_calls_daily ORDER BY group_id, day
    `,
  ]
}

/** Today's date by the database clock in UTC, as `YYYY-MM-DD`. */
async function today(sql: postgres.Sql): Promise<string> {
  const [{ day }] = await sql<{ day: string }[]>`
    SELECT ((now() AT TIME ZONE 'UTC')::date)::text AS day
  `
  return day
}

Deno.test("a call adds one to its group's row for today, and a second call makes it two", async () => {
  await withDatabase(async (sql) => {
    const [group] = await twoGroups(sql)
    const day = await today(sql)

    await countApiCall(sql, group)
    expect(await rows(sql)).toEqual([{ groupId: group, day, calls: 1 }])

    await countApiCall(sql, group)
    expect(await rows(sql)).toEqual([{ groupId: group, day, calls: 2 }])
  })
})

Deno.test("calls of two groups get one row each", async () => {
  await withDatabase(async (sql) => {
    const [one, two] = await twoGroups(sql)
    const day = await today(sql)

    await countApiCall(sql, one)
    await countApiCall(sql, two)
    await countApiCall(sql, two)

    expect(await rows(sql)).toEqual(
      [{ groupId: one, day, calls: 1 }, { groupId: two, day, calls: 2 }]
        .sort((a, b) => a.groupId.localeCompare(b.groupId)),
    )
  })
})

Deno.test("two calls of one group at the same moment both count", async () => {
  await withDatabase(async (sql) => {
    const [group] = await twoGroups(sql)

    await Promise.all([countApiCall(sql, group), countApiCall(sql, group)])

    expect((await rows(sql)).map((row) => row.calls)).toEqual([2])
  })
})

Deno.test("the purge keeps twice the overview's longest range and deletes older days", async () => {
  await withDatabase(async (sql) => {
    const [group] = await twoGroups(sql)
    expect(API_CALL_RETENTION_DAYS).toBe(2 * OVERVIEW_RANGE_MAX_DAYS)
    for (const ago of [API_CALL_RETENTION_DAYS + 1, API_CALL_RETENTION_DAYS, 1, 0]) {
      await sql`
        INSERT INTO api_calls_daily (group_id, day, calls)
        VALUES (${group}, (now() AT TIME ZONE 'UTC')::date - ${ago}::int, ${ago + 1})
      `
    }

    expect(await purgeOldApiCallCounts(sql)).toBe(1)

    // The day exactly at the limit stays until the next night.
    expect((await rows(sql)).map((row) => row.calls)).toEqual([
      API_CALL_RETENTION_DAYS + 1,
      2,
      1,
    ])
    expect(await purgeOldApiCallCounts(sql)).toBe(0)
  })
})

Deno.test(`API count cleanup logs only when it removes expired counts`, async () => {
  await withDatabase(async (sql) => {
    const [group] = await twoGroups(sql)
    const ago = API_CALL_RETENTION_DAYS + 1
    await sql`
      INSERT INTO api_calls_daily (group_id, day, calls)
      VALUES (${group}, (now() AT TIME ZONE 'UTC')::date - ${ago}::int, 3)
    `
    const lines: string[] = []
    const [, purge] = cleanupSteps(sql, null, (line) => lines.push(line)).find(([name]) =>
      name === `purge old API call counts`
    )!

    await purge()
    expect(lines).toEqual([`Removed 1 API call count(s) past their retention`])
    await purge()
    expect(lines).toHaveLength(1)
  })
})

Deno.test("a deleted group's counts go with it", async () => {
  await withDatabase(async (sql) => {
    const [gone, kept] = await twoGroups(sql)
    await countApiCall(sql, gone)
    await countApiCall(sql, kept)

    await sql`DELETE FROM groups WHERE id = ${gone}`

    expect((await rows(sql)).map((row) => row.groupId)).toEqual([kept])
  })
})

const periods = overviewPeriods({ from: "2024-02-28", to: "2024-03-01" })!

Deno.test("API call series includes both bounds in UTC order and fills gaps", async () => {
  await withDatabase(async (sql) => {
    const [group] = await twoGroups(sql)
    await sql`UPDATE groups SET created_at = '2024-02-25 23:59:59+00' WHERE id = ${group}`
    await sql`INSERT INTO api_calls_daily (group_id, day, calls) VALUES
      (${group}, '2024-03-02', 99), (${group}, '2024-03-01', 4),
      (${group}, '2024-02-28', 3), (${group}, '2024-02-27', 2),
      (${group}, '2024-02-25', 1), (${group}, '2024-02-24', 99)`
    expect(await readApiCallSeries(sql, group, periods)).toEqual({
      days: ["2024-02-28", "2024-02-29", "2024-03-01"],
      current: [3, 0, 4],
      previous: [1, 0, 2],
    })
  })
})

Deno.test("API call series ignores other groups even when this group has no calls", async () => {
  await withDatabase(async (sql) => {
    const [group, other] = await twoGroups(sql)
    await sql`UPDATE groups SET created_at = '2024-02-01', deleted_at = now() WHERE id = ${group}`
    await sql`INSERT INTO api_calls_daily (group_id, day, calls)
      VALUES (${other}, '2024-02-25', 5), (${other}, '2024-03-01', 6)`
    expect(await readApiCallSeries(sql, group, periods)).toEqual({
      days: ["2024-02-28", "2024-02-29", "2024-03-01"],
      current: [0, 0, 0],
      previous: [0, 0, 0],
    })
  })
})

Deno.test("API call series omits a comparison if the group missed the first day", async () => {
  await withDatabase(async (sql) => {
    const [group] = await twoGroups(sql)
    await sql`UPDATE groups SET created_at = '2024-02-26 00:00:00+00' WHERE id = ${group}`
    expect((await readApiCallSeries(sql, group, periods))?.previous).toBeNull()
  })
})

Deno.test("API call series returns null for a missing group", async () => {
  await withDatabase(async (sql) => {
    expect(await readApiCallSeries(sql, uuidV7(), periods)).toBeNull()
  })
})

Deno.test("API call series propagates database failures", async () => {
  await withDatabase(async (sql) => {
    const [group] = await twoGroups(sql)
    await sql`ALTER TABLE api_calls_daily RENAME TO unavailable`
    await expect(readApiCallSeries(sql, group, periods)).rejects.toThrow("api_calls_daily")
  })
})
