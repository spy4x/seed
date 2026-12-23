/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"
import postgres from "postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { dropTestDatabase } from "./test-database.ts"
import { migrationNames } from "./migrations.ts"

const REPO = fromFileUrl(new URL(`../../`, import.meta.url))

interface Run {
  code: number
  stdout: string
  stderr: string
}

/** Runs `infra/scripts/db-migrate.ts` as production does, in `cwd`, with `env` on top of ours. */
async function runMigrate(cwd: string, env: Record<string, string>): Promise<Run> {
  const output = await new Deno.Command(`deno`, {
    args: [
      `run`,
      `--no-prompt`,
      `--config=${REPO}deno.jsonc`,
      `-E`,
      `-N`,
      `-R=./libs/server/db/migrations`,
      `${REPO}infra/scripts/db-migrate.ts`,
    ],
    cwd,
    env,
    stdout: `piped`,
    stderr: `piped`,
  }).output()
  const decoder = new TextDecoder()
  return {
    code: output.code,
    stdout: decoder.decode(output.stdout),
    stderr: decoder.decode(output.stderr),
  }
}

/** Runs `body` with a fresh database's name and connection variables, and drops it after. */
async function withDatabase(
  body: (env: Record<string, string>, database: postgres.Sql) => Promise<void>,
): Promise<void> {
  const { connection: c } = requireDbConnection()
  const name = `migrate_${uuidV7().replaceAll(`-`, ``).slice(-12)}`
  const admin = postgres({ ...c, database: c.database, max: 1 })
  const env = {
    DB_HOST: c.host,
    DB_PORT: String(c.port),
    DB_USER: c.user,
    DB_PASS: c.password,
    DB_NAME: name,
  }
  try {
    await admin`CREATE DATABASE ${admin(name)}`
    try {
      const database = postgres({ ...c, database: name, max: 1 })
      try {
        await body(env, database)
      } finally {
        await database.end({ timeout: 5 })
      }
    } finally {
      await dropTestDatabase(admin, name)
    }
  } finally {
    await admin.end({ timeout: 5 })
  }
}

Deno.test("db-migrate applies every migration to an empty database, then finds nothing new", async () => {
  const names = migrationNames()
  await withDatabase(async (env, database) => {
    const first = await runMigrate(REPO, env)
    expect(first.code).toBe(0)
    expect(first.stdout).toContain(`Applied ${names.length} migration(s)`)
    const [row] = await database`SELECT count(*)::int AS n FROM migrations`
    expect(row.n).toBe(names.length)

    const second = await runMigrate(REPO, env)
    expect(second.code).toBe(0)
    expect(second.stdout).toContain(`No new migrations to apply.`)
  })
})

Deno.test("db-migrate exits non-zero and says so when a migration fails", async () => {
  const dir = await Deno.makeTempDir()
  try {
    await Deno.mkdir(`${dir}/libs/server/db/migrations`, { recursive: true })
    await Deno.writeTextFile(
      `${dir}/libs/server/db/migrations/2026_01_01_0001_broken.sql`,
      `THIS IS NOT SQL;`,
    )
    await withDatabase(async (env) => {
      const run = await runMigrate(dir, env)
      expect(run.code).not.toBe(0)
      expect(run.stderr).toContain(`Failed to apply migrations`)
    })
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
})

Deno.test("db-migrate exits 1 and names DB_HOST when it is unset", async () => {
  const run = await runMigrate(REPO, { DB_HOST: `` })
  expect(run.code).toBe(1)
  expect(run.stderr).toContain(`DB_HOST`)
})
