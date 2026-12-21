/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { dropOldBuilds } from "./test-database.ts"

/** A build name whose UUID v7 time is `ageMs` ago; `tail` is the rest of the 32 hex digits. */
function buildName(ageMs: number, tail: string): string {
  const time = (Date.now() - ageMs).toString(16).padStart(12, `0`)
  return `seed_it_building_${time}${tail}`
}

Deno.test("dropOldBuilds drops old builds and keeps fresh, unparseable and in-use ones", async () => {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const tail = () => uuidV7().replaceAll(`-`, ``).slice(12)
  const old = buildName(2 * 60 * 60 * 1000, tail())
  const fresh = buildName(1000, tail())
  const unparseable = `seed_it_building_zz${tail()}`
  const inUse = buildName(2 * 60 * 60 * 1000, tail())
  const names = [old, fresh, unparseable, inUse]
  let held: postgres.Sql | undefined
  try {
    for (const name of names) await admin`CREATE DATABASE ${admin(name)}`
    held = postgres({ ...settings, database: inUse, max: 1, onnotice: () => {} })
    await held`SELECT 1`
    await dropOldBuilds(admin)
    const left = await admin<{ datname: string }[]>`
      SELECT datname FROM pg_database WHERE datname IN ${admin(names)}
    `
    expect(left.map((row) => row.datname).sort()).toEqual([fresh, inUse, unparseable].sort())
  } finally {
    await held?.end({ timeout: 5 })
    for (const name of names) {
      await admin`DROP DATABASE IF EXISTS ${admin(name)} WITH (FORCE)`
    }
    await admin.end({ timeout: 5 })
  }
})
