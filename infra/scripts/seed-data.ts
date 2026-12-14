/// <reference lib="deno.ns" />
/**
 * Seeds a database with the demo's population (docs/demo.md): fake people with months of history,
 * groups, tags, notes, invitations, subscriptions and the newsletter. In development (`ENV=dev`) it
 * also adds `admin@example.com`, an administrator who signs in to the admin app with
 * `SEED_PASSWORD` and no second factor, with what an operator did, a finished backup, and a draft
 * and a scheduled blog post by them (`libs/server/blog/sample-posts.ts`). Both in development and
 * with `DEMO_MODE=true` it loads Seed's own blog posts from their files
 * (`libs/server/blog/seed-posts/`). The public demo's worker runs the same seed after its nightly
 * wipe, without the administrator or the sample posts, and loads the posts at every start.
 *
 * Usage, after `deno task db:migrate`, with the same `DB_*` values:
 * `ENV=dev DB_HOST=127.0.0.1 DB_PORT=5432 DB_USER=… DB_PASS=… DB_NAME=… AUTH_PEPPER=…
 * SEED_PASSWORD=… deno task db:seed`
 *
 * - `AUTH_PEPPER` must be the API's own, or the administrator cannot sign in: it is part of every
 *   password hash.
 * - `SEED_PASSWORD` is the administrator's password, 8 to 50 characters like any sign-up.
 * - `SUBSCRIBERS_SECRET`, when set, keys the fake subscribers; development uses its own default.
 *
 * Running it again writes nothing but the administrator's role and proven address. It runs only
 * when `ENV` is `dev` or `DEMO_MODE` is `true` (`readSeedOptions`), so no product's database gets
 * an account with a published password.
 *
 * @module
 */

import postgres from "postgres"
import { createSqlFromEnv } from "@spy4x/server/db"
import { readSubscribersSetup, type SubscribersSetup } from "@server/subscribers/subscribers.ts"
import { DEV_ADMIN_EMAIL } from "@server/auth/demo-accounts.ts"
import { denoFileSystem } from "@spy4x/platform/server/deno-fs"
import { seedSamplePosts } from "@server/blog/sample-posts.ts"
import { seedSampleSharing } from "@server/blog/sample-sharing.ts"
import { readSeedPosts, upsertSeedPosts } from "@server/blog/seed-posts.ts"
import { seedSampleContactLinks } from "@server/contact-links/sample-links.ts"
import { type NotesSetup, readNotesSetup } from "@server/notes/setup.ts"
import { AppDbBase } from "../../apps/api/services/db-base.ts"
import { readSeedOptions, type SeedOptions } from "../../apps/worker/demo/options.ts"
import { seedDemo, SeedRefusedError } from "../../apps/worker/demo/seed.ts"

export { readSeedOptions, SeedConfigError } from "../../apps/worker/demo/options.ts"

/** The fake data a development seed uses, so every developer sees the same names. */
export const DEV_DATA_SEED = 1

/** What {@link seedDatabase} needs besides the database connection. */
export interface SeedDatabaseOptions {
  /** `true` in development (`ENV=dev`), `false` on the public demo. */
  dev: boolean
  options: SeedOptions
  subscribers: SubscribersSetup | null
  notes: NotesSetup
  now?: Date
}

/**
 * Seeds `sql` with the demo's population, Seed's own blog posts and, in development, the
 * administrator, sample blog posts, sample contact links and sample sharing rows. Answers whether
 * the fake population was newly created.
 */
export async function seedDatabase(
  sql: postgres.Sql,
  { dev, options, subscribers, notes, now }: SeedDatabaseOptions,
): Promise<boolean> {
  const created = await seedDemo(new AppDbBase({ sql }), sql, {
    pepper: options.pepper,
    // The public demo has no administrator: its password would be public (docs/demo.md).
    adminPassword: dev ? options.password : null,
    dataSeed: DEV_DATA_SEED,
    subscribers,
    notes,
    now,
  })
  // Seed's own posts: the seed runs only in development or the demo (`readSeedOptions`).
  await upsertSeedPosts(sql, await readSeedPosts(denoFileSystem), now)
  if (dev) {
    const [key] = await sql<{ userId: number }[]>`
      SELECT user_id FROM auth_keys WHERE method = 'password' AND subject = ${DEV_ADMIN_EMAIL}
    `
    if (key) await seedSamplePosts(sql, key.userId, now)
    await seedSampleContactLinks(sql)
    await seedSampleSharing(sql)
  }
  return created
}

async function main(): Promise<void> {
  const env = Deno.env.toObject()
  let options: SeedOptions
  try {
    options = readSeedOptions(env)
  } catch (error) {
    console.error(`❌ ${error instanceof Error ? error.message : error}`)
    Deno.exit(1)
  }
  // Column names are camelCase in code, as in apps/api/services/db.ts.
  const sql = createSqlFromEnv(env, { transform: postgres.camel, max: 2 })
  if (!sql) {
    console.error(`❌ Missing environment variable: DB_HOST`)
    Deno.exit(1)
  }
  try {
    const dev = env.ENV === `dev`
    const created = await seedDatabase(sql, {
      dev,
      options,
      subscribers: readSubscribersSetup(Deno.env, dev ? `dev` : `prod`),
      notes: readNotesSetup(Deno.env),
    })
    const admin = dev ? `"${DEV_ADMIN_EMAIL}" is ready. ` : ``
    console.log(`✅ ${admin}${created ? `Seeded the fake data.` : `The fake data exists already.`}`)
  } catch (error) {
    if (!(error instanceof SeedRefusedError)) throw error
    console.error(`❌ ${error.message}`)
    Deno.exitCode = 1
  } finally {
    await sql.end({ timeout: 5 })
  }
}

if (import.meta.main) await main()
