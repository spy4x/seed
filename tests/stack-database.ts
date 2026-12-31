/// <reference lib="deno.ns" />
/**
 * A database of its own for one run of a script that starts the whole stack (`e2e/mpa/run.sh`,
 * `e2e/spa/run.sh`, `infra/scripts/e2e-local.sh`, `tests/runtimes/smoke.sh`), so two runs on one
 * Postgres never touch each other's database. Connects with `DB_HOST`, `DB_PORT`, `DB_USER`,
 * `DB_PASS` and `DB_NAME`.
 *
 *     deno run --allow-net --allow-env tests/stack-database.ts create <prefix>   # prints the name
 *     deno run --allow-net --allow-env tests/stack-database.ts drop <name>
 */

import postgres from "postgres"
import { uuidV7 } from "@spy4x/platform/universal/uuid"

const IDENTIFIER = /^[a-z][a-z0-9_]*$/
/** Postgres cuts an identifier longer than this. */
const MAX_LENGTH = 63

/** `prefix_<32 hex digits>`, unique per call. Throws when the prefix is not a safe identifier. */
export function stackDatabaseName(prefix: string): string {
  checkIdentifier(prefix, `prefix`)
  return checkIdentifier(`${prefix}_${uuidV7().replaceAll(`-`, ``)}`, `name`)
}

/** Returns `value` when it is a lowercase identifier within Postgres's length, else throws. */
export function checkIdentifier(value: string, what: string): string {
  if (!IDENTIFIER.test(value) || value.length > MAX_LENGTH) {
    throw new Error(
      `The ${what} must match ${IDENTIFIER} and be at most ${MAX_LENGTH} characters (tests/stack-database.ts).`,
    )
  }
  return value
}

/** Creates the database `prefix_<id>` and returns its name. */
export async function createStackDatabase(sql: postgres.Sql, prefix: string): Promise<string> {
  const name = stackDatabaseName(prefix)
  await sql`CREATE DATABASE ${sql(name)}`
  return name
}

/** Drops `name`, with the sessions still connected to it; no error when it does not exist. */
export async function dropStackDatabase(sql: postgres.Sql, name: string): Promise<void> {
  checkIdentifier(name, `name`)
  await sql`DROP DATABASE IF EXISTS ${sql(name)} WITH (FORCE)`
}

if (import.meta.main) {
  const [command, argument = ``] = Deno.args
  const sql = postgres({
    host: Deno.env.get(`DB_HOST`),
    port: Number(Deno.env.get(`DB_PORT`)),
    user: Deno.env.get(`DB_USER`),
    password: Deno.env.get(`DB_PASS`),
    database: Deno.env.get(`DB_NAME`),
    max: 1,
    onnotice: () => {},
  })
  try {
    if (command === `create`) console.log(await createStackDatabase(sql, argument))
    else if (command === `drop`) await dropStackDatabase(sql, argument)
    else throw new Error(`Usage: stack-database.ts create <prefix> | drop <name>`)
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    Deno.exitCode = 1
  } finally {
    await sql.end()
  }
}
