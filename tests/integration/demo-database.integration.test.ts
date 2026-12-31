/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import { populatedOnce } from "./demo.ts"

/** The databases the demo's tests run against (`demo.ts`), against a real Postgres. */

async function databaseAndRows(sql: postgres.Sql) {
  const [{ name }] = await sql<{ name: string }[]>`SELECT current_database() AS name`
  const rows = await sql<{ word: string }[]>`SELECT word FROM words ORDER BY word`
  return { name, words: rows.map((row) => row.word) }
}

let populations = 0
const withWords = populatedOnce(async (sql) => {
  populations++
  await sql`CREATE TABLE words (word text PRIMARY KEY)`
  await sql`INSERT INTO words VALUES ('populated')`
})

Deno.test("each run gets its own copy of a database populated once", async () => {
  const names: string[] = []
  await withWords(async (sql) => {
    names.push((await databaseAndRows(sql)).name)
    await sql`DELETE FROM words`
    await sql`INSERT INTO words VALUES ('written')`
  })
  await withWords(async (sql) => {
    const { name, words } = await databaseAndRows(sql)
    names.push(name)
    expect(words).toEqual(["populated"])
  })
  expect(populations).toBe(1)
  expect(names[1]).not.toBe(names[0])
})

const failure = new Error("populate failed")
let failedPopulations = 0
const withFailure = populatedOnce(() => {
  failedPopulations++
  return Promise.reject(failure)
})

Deno.test("a failed populate rejects every run, concurrent or later, and runs no body", async () => {
  let bodies = 0
  const run = () =>
    withFailure(() => {
      bodies++
      return Promise.resolve()
    })
  const concurrent = await Promise.allSettled([run(), run()])
  expect(concurrent).toEqual([
    { status: "rejected", reason: failure },
    { status: "rejected", reason: failure },
  ])
  await expect(run()).rejects.toBe(failure)
  expect(failedPopulations).toBe(1)
  expect(bodies).toBe(0)
})
