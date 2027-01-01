/**
 * Applies every pending migration under `libs/server/db/migrations` to Postgres.
 *
 * The deploy checks the staged image first and repeats the guard at apply time. The mechanics
 * (locking, checksums, history table) live in the package. It runs on Deno, Node and Bun: the
 * Node and Bun images run it from a bundle (`apps/api/dockerfile.node`, `apps/api/dockerfile.bun`).
 */
import {
  createSqlFromEnv,
  PostgresMigrationDriver,
  PostgresMigrationLockTimeoutError,
  runMigrations,
} from "@spy4x/server/db"
import { exitProcess, processEnv } from "@spy4x/platform/server/process"
import { postgresEnv } from "../../libs/server/db/postgres-env.ts"

const migrationsFolder = "./libs/server/db/migrations"

const sql = createSqlFromEnv(postgresEnv())
if (!sql) {
  console.error("❌ Missing environment variable: DB_HOST")
  exitProcess(1)
}

// Throwing from beforeApply releases the lock without running any pending SQL.
const checked = new Error("Migration check complete")
try {
  const driver = new PostgresMigrationDriver({
    sql,
    statementLockTimeoutMs: 2_000,
    statementLockRetries: 2,
  })
  const report = await runMigrations(driver, {
    folder: migrationsFolder,
    beforeApply({ missing, pending }) {
      if (missing.length) {
        const names = missing.map((name) => JSON.stringify(name)).join("\n")
        console.error(`Recorded migrations missing from this release:\n${names}`)
        if (processEnv.get("MIGRATION_ROLLBACK") !== "reviewed") {
          throw new Error(
            "Restore the missing files or review rollback safety before deploying with --allow-missing-migrations.",
          )
        }
      }
      if (processEnv.get("MIGRATION_CHECK_ONLY") === "1") {
        console.log(`MIGRATION_PENDING_COUNT=${pending.length}`)
        throw checked
      }
      return Promise.resolve()
    },
  })

  if (report.applied.length) {
    console.log(`Applied ${report.applied.length} migration(s):`)
    for (const name of report.applied) {
      console.log("- " + name)
    }
  } else {
    console.log("✅ No new migrations to apply.")
  }

  console.log("\n✅ Migrations successfully applied.")
} catch (err) {
  if (err === checked) {
    console.log("Migration check passed. No pending migrations applied.")
  } else {
    console.error("\n❌ Failed to apply migrations\n", err)
    if (err instanceof PostgresMigrationLockTimeoutError) {
      console.error(
        `Check whether the backup (pg_dump) holds the lock. If so, wait for it to finish before retrying.`,
      )
    }
    exitProcess(1)
  }
} finally {
  await sql.end({ timeout: 5 })
}
