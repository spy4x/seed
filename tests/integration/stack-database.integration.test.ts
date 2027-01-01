/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { createStackDatabase, dropStackDatabase } from "../stack-database.ts"

Deno.test(`stack databases are created, listed and dropped, also when already gone`, async () => {
  const sql = postgres({ ...buildPostgresOptions(requireDbConnection()), max: 1 })
  const exists = async (name: string) =>
    (await sql`SELECT 1 FROM pg_database WHERE datname = ${name}`).length === 1
  const names: string[] = []
  try {
    names.push(await createStackDatabase(sql, `seed_it_stackdb`))
    names.push(await createStackDatabase(sql, `seed_it_stackdb`))
    expect(names[0]).not.toBe(names[1])
    expect(await exists(names[0])).toBe(true)
    expect(await exists(names[1])).toBe(true)
    await dropStackDatabase(sql, names[0])
    expect(await exists(names[0])).toBe(false)
    expect(await exists(names[1])).toBe(true)
    await dropStackDatabase(sql, names[0])
  } finally {
    for (const name of names) await dropStackDatabase(sql, name)
    await sql.end()
  }
})
