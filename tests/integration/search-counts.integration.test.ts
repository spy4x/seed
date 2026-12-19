/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import { cleanupSteps } from "@server/jobs/cleanup.ts"
import { purgeSearchCounts, recordSearch } from "@server/search-insights/search-counts.ts"
import { withSchema } from "./group-team.ts"

/**
 * The daily search counts against a real Postgres built from schema.sql: events of one day add up
 * in one row, each pick lands in its position's bucket, and the worker's cleanup deletes rows past
 * 90 days. Needs "DB_HOST", "DB_USER", "DB_PASS" and "DB_NAME" (`test:integration:throwaway`); it
 * fails when they are missing.
 */

async function rows(sql: postgres.Sql, query: string) {
  return await sql`SELECT * FROM search_counts WHERE query = ${query} ORDER BY day`
}

Deno.test("search counts: two events of one day add up in one row, and a pick lands in its bucket", async () => {
  await withSchema(async (sql) => {
    await recordSearch(sql, `invoice`, { results: 0 })
    await recordSearch(sql, `invoice`, { results: 5, chosenPosition: 1 })
    await recordSearch(sql, `invoice`, { results: 5, chosenPosition: 5 })
    await recordSearch(sql, `invoice`, { results: 5, chosenPosition: 3 })
    await recordSearch(sql, `other`, { results: 1 })

    const [row, ...more] = await rows(sql, `invoice`)

    expect(more).toEqual([])
    expect({
      sessions: row.sessions,
      empty: row.empty,
      picked: row.picked,
      picked1: row.picked1,
      picked2: row.picked2,
      picked3: row.picked3,
      picked4Plus: row.picked4Plus,
    }).toEqual({
      sessions: 4,
      empty: 1,
      picked: 3,
      picked1: 1,
      picked2: 0,
      picked3: 1,
      picked4Plus: 1,
    })
    expect((await rows(sql, `other`))[0].sessions).toBe(1)
  })
})

Deno.test("search counts: a query of 65 characters is refused by the table", async () => {
  await withSchema(async (sql) => {
    await expect(recordSearch(sql, `a`.repeat(65), { results: 1 })).rejects.toThrow()
    await expect(recordSearch(sql, ``, { results: 1 })).rejects.toThrow()
  })
})

Deno.test("search counts: the nightly cleanup deletes a row 91 days old and keeps one 89 and 90 days old", async () => {
  await withSchema(async (sql) => {
    for (const age of [91, 90, 89, 0]) {
      await sql`INSERT INTO search_counts (day, query, sessions) VALUES (current_date - ${age}::int, ${`age ${age}`}, 1)`
    }

    expect(await purgeSearchCounts(sql)).toBe(1)

    const left = await sql`SELECT query FROM search_counts ORDER BY query`
    expect(left.map((row) => row.query)).toEqual([`age 0`, `age 89`, `age 90`])

    await sql`INSERT INTO search_counts (day, query, sessions) VALUES (current_date - 100, 'old', 1)`
    const step = cleanupSteps(sql, null, () => {}).find(([name]) =>
      name === `purge old search counts`
    )
    await step![1]()
    expect((await sql`SELECT query FROM search_counts`).map((row) => row.query).sort())
      .toEqual([`age 0`, `age 89`, `age 90`])
  })
})
