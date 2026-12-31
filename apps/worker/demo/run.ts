import type postgres from "postgres"
import { PASSWORD_METHOD } from "@spy4x/server/auth/password"
import { randomBase64Url } from "@spy4x/platform/tokens"
import { ADMIN_MIN_ROLE, UserRole } from "@domain/identity"
import { DEV_ADMIN_EMAIL, PUBLIC_DEMO_ADMIN } from "@server/auth/demo-accounts.ts"
import { startRepeatingJobs } from "@server/jobs/wiring.ts"
import { queueDueBlogJobs } from "@server/blog/blog-publish-job.ts"
import { queueUnfinishedBlogImages } from "@server/blog/blog-images.ts"
import type { SubscribersSetup } from "@server/subscribers/subscribers.ts"
import type { NotesSetup } from "@server/notes/setup.ts"
import type { ServerFiles } from "@server/files/files.ts"
import type { FileSystemPort } from "@spy4x/platform/server"
import { AppDbBase } from "../../api/services/db-base.ts"
import type { DemoAdmins } from "./options.ts"
import { seedCatalogPhotos } from "./catalog-photos.ts"
import { demoDataSeed } from "./reset.ts"
import { createAdmin, seedDemo } from "./seed.ts"
import { seedDemoVideos } from "./videos.ts"
import { wipeDatabase } from "./wipe.ts"

/** Which administrators the demo must have (docs/demo.md); every other operator is unwanted. */
export interface DemoAccounts {
  /** The owner's private administrator, {@link DEV_ADMIN_EMAIL} (`DEMO_ADMIN_PASSWORD` is set). */
  privateAdmin: boolean
  /** The visitors' administrator, {@link PUBLIC_DEMO_ADMIN}. */
  publicAdmin: boolean
}

/**
 * Whether the demo is seeded for the demo's date at `now`: the reset's last step, the `demo_seeds`
 * row of that date's data seed, exists, each administrator `accounts` names is an administrator,
 * and nobody else holds an operator role or higher. Any other operator (an account left by an
 * older seed, or one a visitor promoted) makes the worker wipe and seed again on its next check.
 */
export async function isDemoSeeded(
  sql: postgres.Sql,
  now = new Date(),
  accounts: DemoAccounts = { privateAdmin: false, publicAdmin: false },
): Promise<boolean> {
  const admins = [
    ...(accounts.privateAdmin ? [DEV_ADMIN_EMAIL] : []),
    ...(accounts.publicAdmin ? [PUBLIC_DEMO_ADMIN.email] : []),
  ]
  // An empty string is no address, so with no administrator nobody is set apart.
  const allowed = admins.length > 0 ? admins : [``]
  const rows = await sql`
    SELECT
      EXISTS (
        SELECT 1 FROM demo_seeds WHERE data_seed = ${demoDataSeed(now)}
      ) AS "seeded",
      EXISTS (
        SELECT 1 FROM users u WHERE u.role >= ${ADMIN_MIN_ROLE} AND NOT EXISTS (
          SELECT 1 FROM auth_keys k
          WHERE k.user_id = u.id AND k.method = ${PASSWORD_METHOD} AND k.subject IN ${sql(allowed)}
        )
      ) AS "operator",
      (
        SELECT COUNT(DISTINCT k.subject)::int FROM users u JOIN auth_keys k ON k.user_id = u.id
        WHERE k.method = ${PASSWORD_METHOD} AND k.subject IN ${sql(allowed)}
          AND u.role = ${UserRole.ADMIN}
      ) AS "admins"
  `
  const [row] = rows
  return row.seeded === true && row.operator === false && row.admins === admins.length
}

/**
 * Whether the reset may wipe the database: it has no account, or it holds a fake person of any
 * day's demo, a password on an `example.com` address other than {@link DEV_ADMIN_EMAIL}.
 * `example.com` takes no mail, so no real account sits there. A server that holds real accounts and
 * runs with `DEMO_MODE=true` by mistake therefore keeps its data.
 */
export async function mayWipeForDemo(sql: postgres.Sql): Promise<boolean> {
  const [row] = await sql`
    SELECT
      NOT EXISTS (SELECT 1 FROM users)
      OR EXISTS (
        SELECT 1 FROM auth_keys
        WHERE method = ${PASSWORD_METHOD} AND subject LIKE '%@example.com'
          AND subject <> ${DEV_ADMIN_EMAIL}
      ) AS "may"
  `
  return row.may === true
}

/**
 * Wipes the database and seeds the demo again, with fake data picked by the demo's date, so each
 * day looks a little different. With `admins`, the visitors' administrator ({@link PUBLIC_DEMO_ADMIN})
 * is created first, and the owner's private one when its password is set, each hashed with the
 * API's pepper so it signs in; the seed adds no operator history or backup for them, so the admin
 * panel shows the demo as it is. The wipe drops recurring jobs, so
 * the nightly cleanup is scheduled again. A failure part-way is tried again on the next check. The
 * last step writes the `demo_seeds` row of the date's data seed, so a worker that restarts in
 * between finds no row and seeds again at once ({@link isDemoSeeded}). With `notes` off
 * (`NOTES=false`), the seed writes no notes, tags or attachments; on by default.
 */
export async function resetDemo(
  sql: postgres.Sql,
  options: {
    subscribers: SubscribersSetup | null
    admins: DemoAdmins | null
    notes?: NotesSetup
    /**
     * The file store for the demo's catalog photos and video, and the file system the video is
     * read from; without a store, neither.
     */
    files?: Pick<ServerFiles, `put` | `delete`> | null
    fs?: Pick<FileSystemPort, `readBytes`>
  },
  now = new Date(),
): Promise<void> {
  if (!(await mayWipeForDemo(sql))) {
    throw new Error(
      `Refusing to wipe the database: it has accounts and none of the demo's fake people. ` +
        `DEMO_MODE=true belongs only on the demo's own database (docs/demo.md); a ` +
        `demo starts on an empty database.`,
    )
  }
  await wipeDatabase(sql)
  const db = new AppDbBase({ sql })
  // A visitor cannot take a seeded address in between: every way in that claims one waits for a
  // code or a link mailed to it, or for Google or GitHub to vouch for it, and `example.com` takes
  // no mail (docs/demo.md).
  const { admins } = options
  if (admins) {
    await createAdmin(db, sql, admins.pepper, PUBLIC_DEMO_ADMIN.password, PUBLIC_DEMO_ADMIN)
    if (admins.privatePassword) await createAdmin(db, sql, admins.pepper, admins.privatePassword)
  }
  await seedDemo(sql, {
    // Nobody signs in as a fake person, so the pepper that hashes their passwords is random too.
    pepper: randomBase64Url(32),
    adminPassword: null,
    dataSeed: demoDataSeed(now),
    subscribers: options.subscribers,
    now,
    notes: options.notes,
  })
  if (options.files) await seedCatalogPhotos(sql, options.files)
  if (options.files && options.fs) await seedDemoVideos(sql, options.files, options.fs)
  await startRepeatingJobs(sql, now)
  // Fill gaps without duplicating the publishing jobs the wipe preserved.
  await queueDueBlogJobs(sql)
  // Image processing jobs are shared with demo data and need to be queued again.
  await queueUnfinishedBlogImages(sql)
  await sql`INSERT INTO demo_seeds (data_seed) VALUES (${demoDataSeed(now)}) ON CONFLICT DO NOTHING`
}
