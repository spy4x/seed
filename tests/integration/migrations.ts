/// <reference lib="deno.ns" />
import type postgres from "postgres"
import { compareMigrationFiles } from "@spy4x/server/db"

/**
 * The migrations as production applies them: every `.sql` file in the folder, in runner order.
 * A test that builds its schema from here gets a new migration without anyone editing the test.
 */

export const MIGRATIONS_DIR = "libs/server/db/migrations"

/** Every migration file name in the folder, sorted in the order the runner applies them. */
export function migrationNames(): string[] {
  return [...Deno.readDirSync(MIGRATIONS_DIR)]
    .filter((entry) => entry.isFile && entry.name.endsWith(".sql"))
    .map((entry) => entry.name)
    .sort(compareMigrationFiles)
}

/**
 * Runs the named migration files on `sql`, in the order given (every migration by default).
 *
 * An index is built without `CONCURRENTLY`: that build waits for every older transaction in the
 * database, so test files running side by side would wait for each other. The index is the same.
 */
export async function applyMigrations(
  sql: postgres.Sql,
  names: readonly string[] = migrationNames(),
): Promise<void> {
  for (const name of names) {
    const migration = await Deno.readTextFile(`${MIGRATIONS_DIR}/${name}`)
    await sql.unsafe(migration.replaceAll("INDEX CONCURRENTLY", "INDEX"))
  }
}
