/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import { cleanupSteps } from "@server/jobs/cleanup.ts"
import { readSearchInsights } from "@server/search-insights/admin-search.ts"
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

Deno.test("search insights: empty table returns zeros and empty lists", async () => {
  await withSchema(async (sql) => {
    const report = await readSearchInsights(sql, 30)
    expect(report).toEqual({
      days: 30,
      totalSessions: 0,
      totalEmpty: 0,
      totalPicked: 0,
      foundNothing: [],
      foundNothingTotal: 0,
      topSearches: [],
      topSearchesTotal: 0,
      pickedPositions: { first: 0, second: 0, third: 0, fourthPlus: 0 },
    })
  })
})

Deno.test("search insights: filters inclusive UTC day windows and orders rows deterministically", async () => {
  await withSchema(async (sql) => {
    const [{ today, yesterday, sixDaysAgo }] = await sql<
      { today: string; yesterday: string; sixDaysAgo: string }[]
    >`
      SELECT
        to_char(current_date, 'YYYY-MM-DD') AS today,
        to_char(current_date - 1, 'YYYY-MM-DD') AS yesterday,
        to_char(current_date - 6, 'YYYY-MM-DD') AS six_days_ago
    `
    await sql`
      INSERT INTO search_counts (day, query, sessions, empty, picked, picked_1, picked_2, picked_3, picked_4_plus)
      VALUES
        (current_date, 'picked-only', 3, 0, 2, 2, 0, 0, 0),
        (current_date, 'zebra', 3, 2, 1, 1, 0, 0, 0),
        (current_date, 'alpha', 3, 2, 1, 0, 1, 0, 0),
        (current_date - 1, 'middle', 5, 2, 2, 1, 0, 1, 0),
        (current_date - 6, 'edge7', 4, 4, 0, 0, 0, 0, 0),
        (current_date - 7, 'only30', 10, 10, 5, 0, 0, 0, 5),
        (current_date - 30, 'only90', 20, 20, 0, 0, 0, 0, 0)
    `

    const r7 = await readSearchInsights(sql, 7)
    expect(r7.totalSessions).toBe(18)
    expect(r7.totalEmpty).toBe(10)
    expect(r7.totalPicked).toBe(6)
    expect(r7.pickedPositions).toEqual({ first: 4, second: 1, third: 1, fourthPlus: 0 })
    // Found nothing: empty DESC, lastDay DESC, query ASC (picked-only has empty=0 so it stays out)
    expect(r7.foundNothing).toEqual([
      { query: `edge7`, count: 4, lastDay: sixDaysAgo },
      { query: `alpha`, count: 2, lastDay: today },
      { query: `zebra`, count: 2, lastDay: today },
      { query: `middle`, count: 2, lastDay: yesterday },
    ])
    expect(r7.foundNothingTotal).toBe(4)
    // Top searches: sessions DESC, query ASC
    expect(r7.topSearches).toEqual([
      { query: `middle`, count: 5, picked: 2 },
      { query: `edge7`, count: 4, picked: 0 },
      { query: `alpha`, count: 3, picked: 1 },
      { query: `picked-only`, count: 3, picked: 2 },
      { query: `zebra`, count: 3, picked: 1 },
    ])
    expect(r7.topSearchesTotal).toBe(5)

    const r30 = await readSearchInsights(sql, 30)
    expect(r30.totalSessions).toBe(28)
    expect(r30.pickedPositions.fourthPlus).toBe(5)
    expect(r30.foundNothingTotal).toBe(5)

    const r90 = await readSearchInsights(sql, 90)
    expect(r90.totalSessions).toBe(48)
    expect(r90.foundNothingTotal).toBe(6)
  })
})

Deno.test("search insights: caps both lists at 25 rows while returning total distinct counts", async () => {
  await withSchema(async (sql) => {
    for (let i = 1; i <= 28; i++) {
      const name = `term-${String(i).padStart(2, `0`)}`
      await sql`
        INSERT INTO search_counts (day, query, sessions, empty, picked)
        VALUES (current_date, ${name}, ${i}, ${i}, 0)
      `
    }

    const report = await readSearchInsights(sql, 30)
    expect(report.foundNothing).toHaveLength(25)
    expect(report.foundNothingTotal).toBe(28)
    expect(report.foundNothing[0].query).toBe(`term-28`)
    expect(report.topSearches).toHaveLength(25)
    expect(report.topSearchesTotal).toBe(28)
    expect(report.topSearches[0].query).toBe(`term-28`)
  })
})
