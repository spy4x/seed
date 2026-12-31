/// <reference lib="deno.ns" />
import postgres from "postgres"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { applyMigrations, migrationNames, MIGRATIONS_DIR } from "./migrations.ts"

/**
 * A database per test, copied from a template. Running every migration costs Postgres over a second
 * of CPU; copying a database that already has them costs about a tenth of that.
 *
 * A template is named after a hash of its SQL, so it is built once per server and SQL, and the next
 * run uses it again. Building one drops the templates of other SQL; a run that still needed one
 * finds it missing and builds it again.
 */

export type TemplateSource = "migrations" | "schema.sql"

const PREFIX = "seed_it_template_"
const BUILDING = `seed_it_building_`
const BUILD_MAX_AGE_MS = 60 * 60 * 1000
const SCHEMA_FILE = "libs/server/db/schema.sql"
/** The Postgres error codes: no such database, a session is connected to it, its name is taken. */
const MISSING = "3D000"
const IN_USE = "55006"
const TAKEN = new Set(["42P04", "23505"])
/**
 * The advisory lock that lets one connection build or drop templates at a time. Postgres keeps
 * advisory locks per database, so a run with another `DB_NAME` can build the same template too.
 */
const LOCK = 7_331_001

const hashes = new Map<TemplateSource, Promise<string>>()

/** The template's name for `source`: its kind and a hash of the SQL it is built from. */
async function templateName(source: TemplateSource): Promise<string> {
  const kind = source === "migrations" ? "migrations_" : "schema_"
  let hash = hashes.get(source)
  if (!hash) hashes.set(source, hash = hashOf(source))
  return PREFIX + kind + await hash
}

async function hashOf(source: TemplateSource): Promise<string> {
  const files = source === "migrations"
    ? migrationNames().map((name) => `${MIGRATIONS_DIR}/${name}`)
    : [SCHEMA_FILE]
  const texts = await Promise.all(
    files.map(async (file) => `${file}\n${await Deno.readTextFile(file)}`),
  )
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(texts.join("\n")),
  )
  return [...new Uint8Array(digest).slice(0, 8)]
    .map((byte) => byte.toString(16).padStart(2, "0")).join("")
}

/**
 * Drops the builds a killed run left. A run with another `DB_NAME` may be building now, so only a
 * build whose name's UUID v7 time is over an hour old goes: a build takes seconds.
 */
export async function dropOldBuilds(admin: postgres.Sql): Promise<void> {
  const builds = await admin<{ datname: string }[]>`
    SELECT datname FROM pg_database WHERE starts_with(datname, ${BUILDING})
  `
  for (const { datname } of builds) {
    const time = /^seed_it_building_([0-9a-f]{12})[0-9a-f]{20}$/.exec(datname)?.[1]
    if (!time || Date.now() - parseInt(time, 16) < BUILD_MAX_AGE_MS) continue
    await admin`DROP DATABASE IF EXISTS ${admin(datname)}`.catch((error) => {
      // A session is connected to it: the next build drops it.
      if (error.code !== IN_USE) throw error
    })
  }
}

/** Builds the template `name` unless another connection already did. */
async function buildTemplate(
  admin: postgres.Sql,
  name: string,
  source: TemplateSource,
): Promise<void> {
  await admin`SELECT pg_advisory_lock(${LOCK})`
  try {
    const [found] = await admin`SELECT 1 FROM pg_database WHERE datname = ${name}`
    if (found) return
    const kind = name.slice(0, name.lastIndexOf("_") + 1)
    const stale = await admin<{ datname: string }[]>`
      SELECT datname FROM pg_database WHERE starts_with(datname, ${kind})
    `
    for (const { datname } of stale) {
      await admin`DROP DATABASE IF EXISTS ${admin(datname)}`.catch((error) => {
        // A session is connected to it: the next build drops it.
        if (error.code !== IN_USE) throw error
      })
    }
    await dropOldBuilds(admin)
    // Built under another name, so a build that stops half-way is never copied.
    const building = `${BUILDING}${uuidV7().replaceAll("-", "")}`
    await admin`CREATE DATABASE ${admin(building)}`
    try {
      const sql = postgres({
        ...buildPostgresOptions(requireDbConnection()),
        database: building,
        max: 1,
        onnotice: () => {},
      })
      try {
        if (source === "migrations") await applyMigrations(sql)
        else await sql.unsafe(await Deno.readTextFile(SCHEMA_FILE))
      } finally {
        await sql.end({ timeout: 5 })
      }
      await admin`ALTER DATABASE ${admin(building)} RENAME TO ${admin(name)}`.catch(
        async (error) => {
          // A run with another `DB_NAME` finished the same template first: use that one.
          if (!TAKEN.has(error.code)) throw error
          await admin`DROP DATABASE ${admin(building)}`
        },
      )
    } catch (error) {
      await admin`DROP DATABASE IF EXISTS ${admin(building)} WITH (FORCE)`
      throw error
    }
  } finally {
    await admin`SELECT pg_advisory_unlock(${LOCK})`
  }
}

/** Creates `database` with the schema of `source` in it. `admin` is a pool of one connection. */
export async function createTestDatabase(
  admin: postgres.Sql,
  database: string,
  source: TemplateSource = "migrations",
): Promise<void> {
  const template = await templateName(source)
  for (let attempt = 1;; attempt++) {
    try {
      await admin`CREATE DATABASE ${admin(database)} TEMPLATE ${admin(template)}`
      return
    } catch (error) {
      if ((error as { code?: string }).code !== MISSING || attempt === 3) throw error
      await buildTemplate(admin, template, source)
    }
  }
}

/** Drops what `createTestDatabase` made, and closes connections a test left open to it. */
export async function dropTestDatabase(admin: postgres.Sql, database: string): Promise<void> {
  await admin`DROP DATABASE IF EXISTS ${admin(database)} WITH (FORCE)`
}
