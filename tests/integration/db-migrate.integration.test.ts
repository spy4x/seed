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

const CHECK = { MIGRATION_CHECK_ONLY: "1" }
const COUNT = /^MIGRATION_PENDING_COUNT=.*$/gm
const APPROVED = { MIGRATION_ROLLBACK: "reviewed" }
const FIRST = "2026_01_01_0001_first.sql"
const SECOND = "2026_01_01_0002_second.sql"
const PRODUCT = "2026_01_01_0003_product.sql"

/** Start with two recorded migrations, then stage a new product migration. */
async function withProduct(
  test: (
    folder: string,
    run: (options?: Record<string, string>) => Promise<Run>,
    applied: () => Promise<boolean>,
    database: postgres.Sql,
  ) => Promise<void>,
) {
  const dir = await Deno.makeTempDir()
  const folder = `${dir}/libs/server/db/migrations`
  try {
    await Deno.mkdir(folder, { recursive: true })
    await Deno.writeTextFile(`${folder}/${FIRST}`, "SELECT 1;")
    await Deno.writeTextFile(`${folder}/${SECOND}`, "SELECT 2;")
    await withDatabase(async (env, database) => {
      const run = (options = {}) =>
        runMigrate(dir, { ...env, MIGRATION_CHECK_ONLY: "", MIGRATION_ROLLBACK: "", ...options })
      expect((await run()).code).toBe(0)
      await Deno.writeTextFile(`${folder}/${PRODUCT}`, "CREATE TABLE product(id int);")
      await test(folder, run, async () => {
        const [row] = await database`SELECT to_regclass('product') IS NOT NULL AS applied`
        return row.applied
      }, database)
    })
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
}

Deno.test("a rollback names every missing file before any pending SQL runs", async () => {
  await withProduct(async (folder, run, applied) => {
    await Deno.remove(`${folder}/${FIRST}`)
    await Deno.remove(`${folder}/${SECOND}`)
    for (const options of [CHECK, undefined, { MIGRATION_ROLLBACK: "true" }]) {
      const refusal = await run(options)
      expect(refusal.code).toBe(1)
      expect(refusal.stdout).not.toContain(`MIGRATION_PENDING_COUNT=`)
      expect(refusal.stderr).toContain("2026_01_01_0001_first")
      expect(refusal.stderr).toContain("2026_01_01_0002_second")
      expect(refusal.stderr).toContain("--allow-missing-migrations")
      expect(await applied()).toBe(false)
    }
  })
})

Deno.test("a product sync reports the pending count before and after apply", async () => {
  await withProduct(async (folder, run, applied) => {
    await Deno.writeTextFile(`${folder}/2026_01_01_0004_other.sql`, `SELECT 4;`)
    const check = await run(CHECK)
    expect(check.code).toBe(0)
    expect(check.stdout.match(COUNT)).toEqual([`MIGRATION_PENDING_COUNT=2`])
    expect(await applied()).toBe(false)
    const apply = await run()
    expect(apply.code).toBe(0)
    expect(apply.stdout).not.toContain(`MIGRATION_PENDING_COUNT=`)
    expect(await applied()).toBe(true)
    const current = await run(CHECK)
    expect(current.code).toBe(0)
    expect(current.stdout.match(COUNT)).toEqual([`MIGRATION_PENDING_COUNT=0`])
  })
})

Deno.test("a reviewed rollback still checks without applying and approval lasts one run", async () => {
  await withProduct(async (folder, run, applied) => {
    await Deno.remove(`${folder}/${FIRST}`)
    const check = await run({ ...CHECK, ...APPROVED })
    expect(check.code).toBe(0)
    expect(check.stdout.match(COUNT)).toEqual([`MIGRATION_PENDING_COUNT=1`])
    expect(await applied()).toBe(false)
    expect((await run(APPROVED)).code).toBe(0)
    expect(await applied()).toBe(true)
    expect((await run()).code).toBe(1)
  })
})

Deno.test("apply refuses history added since a successful check", async () => {
  await withProduct(async (folder, run, applied) => {
    expect((await run(CHECK)).code).toBe(0)
    const other = `${folder}/2026_01_01_0004_other.sql`
    await Deno.remove(`${folder}/${PRODUCT}`)
    await Deno.writeTextFile(other, "SELECT 4;")
    expect((await run()).code).toBe(0)
    await Deno.remove(other)
    await Deno.writeTextFile(`${folder}/${PRODUCT}`, "CREATE TABLE product(id int);")
    expect((await run()).code).toBe(1)
    expect(await applied()).toBe(false)
  })
})

Deno.test("approval cannot bypass a renamed or edited migration", async () => {
  await withProduct(async (folder, run, applied) => {
    const original = `${folder}/${FIRST}`
    const renamed = `${folder}/2026_01_01_0001_renamed.sql`
    await Deno.remove(original)
    await Deno.writeTextFile(renamed, "SELECT 1;")
    for (const options of [APPROVED, { ...CHECK, ...APPROVED }]) {
      const rename = await run(options)
      expect(rename.code).toBe(1)
      expect(rename.stdout).not.toContain(`MIGRATION_PENDING_COUNT=`)
      expect(rename.stderr).toContain("MigrationRenamedError")
    }
    await Deno.remove(renamed)
    await Deno.writeTextFile(original, "SELECT 5;")
    for (const options of [APPROVED, { ...CHECK, ...APPROVED }]) {
      const edit = await run(options)
      expect(edit.code).toBe(1)
      expect(edit.stdout).not.toContain(`MIGRATION_PENDING_COUNT=`)
      expect(edit.stderr).toContain("MigrationEditedError")
    }
    expect(await applied()).toBe(false)
  })
})

Deno.test(`db-migrate retries a backup lock, then advises checking pg_dump before a rerun`, async () => {
  await withProduct(async (folder, run, applied, database) => {
    await database`CREATE TABLE inventory(id int)`
    // Bound the wait even if the runner stops setting lock_timeout.
    const [db] = await database`SELECT current_database() AS name`
    await database`ALTER DATABASE ${database(db.name)} SET lock_timeout = '8s'`
    await Deno.writeTextFile(
      `${folder}/${PRODUCT}`,
      `CREATE TABLE product(id int); ALTER TABLE inventory ADD COLUMN price int;`,
    )
    await database.begin(async (tx) => {
      await tx`LOCK TABLE inventory IN ACCESS SHARE MODE`
      const blocked = await run()
      expect(blocked.code).toBe(1)
      expect(blocked.stderr).toContain(`after 3 attempt(s)`)
      expect(blocked.stderr).toContain(`2026_01_01_0003_product`)
      expect(blocked.stderr).toContain(`backup`)
      expect(blocked.stderr).toContain(`pg_dump`)
    })
    expect(await applied()).toBe(false)
    const [history] = await database`SELECT count(*)::int AS n FROM migrations`
    expect(history.n).toBe(2)
    expect((await run()).code).toBe(0)
    expect(await applied()).toBe(true)
  })
})

Deno.test(`db-migrate lets SQL run longer than its lock wait limit`, async () => {
  await withProduct(async (folder, run, applied, database) => {
    await Deno.writeTextFile(
      `${folder}/${PRODUCT}`,
      `CREATE TABLE product AS SELECT current_setting('lock_timeout')::interval AS wait
       FROM pg_sleep(3);`,
    )
    expect((await run()).code).toBe(0)
    expect(await applied()).toBe(true)
    const [row] = await database`SELECT extract(epoch FROM wait)::int AS seconds FROM product`
    expect(row.seconds).toBe(2)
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
      expect(run.stderr).not.toContain(`pg_dump`)
    })
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
})

Deno.test("db-migrate applies legacy counter files before UTC files in era order", async () => {
  const dir = await Deno.makeTempDir()
  const folder = `${dir}/libs/server/db/migrations`
  try {
    await Deno.mkdir(folder, { recursive: true })
    await Deno.writeTextFile(
      `${folder}/2027_02_11_0005_legacy.sql`,
      `CREATE TABLE applied_order (pos serial PRIMARY KEY, name text NOT NULL);
       INSERT INTO applied_order (name) VALUES ('legacy');`,
    )
    await Deno.writeTextFile(
      `${folder}/2027_01_01_180000_probe.sql`,
      `INSERT INTO applied_order (name) VALUES ('utc');`,
    )
    await withDatabase(async (env, database) => {
      const run = await runMigrate(dir, env)
      expect(run.code).toBe(0)
      const rows = await database`SELECT name FROM applied_order ORDER BY pos`
      expect(rows.map((row) => row.name)).toEqual([`legacy`, `utc`])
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
