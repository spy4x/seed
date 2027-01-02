import postgres from "postgres"
import { createSqlFromEnv } from "@spy4x/server/db"
import { postgresEnv } from "../../libs/server/db/postgres-env.ts"
import { exitProcess, processEnv, readEnvRecord } from "@spy4x/platform/server/process"
import { runtimeFileSystem } from "@spy4x/platform/server/runtime-fs"
import { createLogger } from "@spy4x/platform/universal/logger"
import { createOutboxProcessor, OUTBOX_LANES, startRepeatingJobs } from "@server/jobs/wiring.ts"
import type { OutboxKindFilter } from "@spy4x/server/outbox"
import { TelegramClient } from "@spy4x/integrations/telegram"
import { readTelegramSetup } from "@server/telegram/setup.ts"
import { readWebPushService } from "@server/push/web-push-service.ts"
import { readOperatorNotifier } from "@server/signals/notify.ts"
import { createPushTokenStore } from "@server/push/push-token-store.ts"
import { vapidKeysPath } from "@server/push/web-push-service.ts"
import { queueDueBlogJobs } from "@server/blog/blog-publish-job.ts"
import { readIndexNowSetup } from "@server/jobs/indexnow.ts"
import type { JobDeps } from "@server/jobs/registry.ts"
import { readCatalogSetup } from "@server/catalog/setup.ts"
import { readCatalogItemPath } from "@server/catalog/tracking.ts"
import { readCrosspostSetup } from "@server/blog/blog-crosspost-job.ts"
import { readShareResultsSetup } from "@server/blog/blog-share-results-job.ts"
import { readNotesSetup } from "@server/notes/setup.ts"
import type { AutoPostSetup } from "@server/blog/auto-post.ts"
import { telegramPoster } from "@server/blog/blog-post-telegram-job.ts"
import { telegramVideoSender } from "@server/blog/blog-video-telegram.ts"
import { readYoutubeVideoSender } from "@server/blog/blog-video-youtube.ts"
import { readMastodonPoster } from "@server/blog/blog-post-mastodon-job.ts"
import { readBlueskyPoster } from "@server/blog/blog-post-bluesky-job.ts"
import { readHashnodePoster } from "@server/blog/blog-post-hashnode-job.ts"
import { readLinkedinPoster } from "@server/blog/blog-post-linkedin-job.ts"
import { loadBlogPostFiles, loadsBlogPostFiles } from "@server/blog/seed-posts.ts"
import { PostgresIdempotencyStore } from "@spy4x/server/idempotency"
import { startIdempotencySweep } from "./idempotency-sweep.ts"
import { waitForDatabase } from "./wait-for-db.ts"
import { startIntervalRunner } from "@spy4x/platform/server/interval-runner"
import { saveStrategyReports } from "@server/signals/strategy.ts"
import { shutdownSignal, ShutdownSignalError } from "@spy4x/platform/server/shutdown-signal"
import { createPostgresAuthStore } from "@spy4x/server/auth/postgres"
import { createMailSender, mailOffWarning, readMailSetup } from "@server/mail/mail.ts"
import {
  readSiteUrl,
  readSubscribersSetup,
  subscribersOffWarning,
} from "@server/subscribers/subscribers.ts"
// The API's own reading of the billing variables, so both processes run one provider.
import { readBillingSetup } from "@server/billing/setup.ts"
import { postgresFakeFirstPayments } from "@server/billing/fake-payments.ts"
import { demoDataSeed } from "./demo/reset.ts"
import { isDemoSeeded, resetDemo } from "./demo/run.ts"
import { DEMO_ADMIN_ENV_NAMES, type DemoAdmins, readDemoAdmins } from "./demo/options.ts"
import { seedWorkspace } from "./demo/seed.ts"
import { wireWorkerDemo } from "./demo/wiring.ts"
import { s3ServerFiles } from "@server/files/files.ts"
import { isFilesOn, readServerFilesSetup } from "@server/files/settings.ts"
import type { ImageScratch } from "@server/files/images.ts"

/** The worker's own lines and every job's: one JSON line each, with `service: worker`. */
const log = createLogger({ fields: { service: `worker` } })

const sql = createSqlFromEnv(postgresEnv(), {
  transform: postgres.camel,
  applicationName: "app-backend",
  // In Compose these are connections to PgBouncer, which holds the connections to Postgres
  // (docs/stack.md, "Database connections"). 10 is the driver's own default
  // (postgres@4.3.0 src/index.js:528), kept explicitly over the package's 15.
  max: 10,
})
if (!sql) {
  log.error("❌ Missing environment variable: DB_HOST")
  exitProcess(1)
}

// Aborts once, on the first SIGINT or SIGTERM, and removes both listeners itself.
const signal = shutdownSignal()

log.info("Worker started")

// Mail goes out from here, never from the API: a reset code is made and sent in one step.
const domain = processEnv.get("DOMAIN")
if (!domain) {
  log.error("❌ Missing environment variable: DOMAIN")
  exitProcess(1)
}
const mailSetup = readMailSetup(processEnv)
const mailWarning = mailOffWarning(mailSetup)
if (mailWarning) log.warn(mailWarning)

// The worker signs the subscriber links it mails; the API checks them with the same secrets.
const subscribersSetup = readSubscribersSetup(
  processEnv,
  processEnv.get("ENV") === "dev" ? "dev" : "prod",
)
const subscribersWarning = subscribersOffWarning(subscribersSetup)
if (subscribersWarning) log.warn(subscribersWarning)

// A per-member subscription's quantity is changed from here, through the outbox, so a provider
// that is down never holds a new member back. A setup that cannot run stops the worker, as it stops
// the API. The worker verifies no webhook, so it neither needs nor reads the webhook secret.
const billingSetup = readBillingSetup(
  processEnv,
  processEnv.get("ENV") === "dev" ? "dev" : "prod",
  {
    webhooks: false,
    // Only the development provider reads it: the referral rewards then follow the app's own rows.
    fakeFirstPayments: postgresFakeFirstPayments(sql),
  },
)

// A person's data export (docs/data-export.md) is built here and kept in the file store, and the
// nightly clean-up deletes removed attachments and abandoned uploads from it. Without its settings
// the export jobs fail and are retried, so a fixed env file still delivers them. With
// `FILES=false` nothing is read and nothing is warned: the API asks for no export then.
const filesSetup = isFilesOn(processEnv) ? readServerFilesSetup(processEnv) : null
if (filesSetup && !filesSetup.success) log.warn(filesSetup.error)
const files = filesSetup?.success ? s3ServerFiles(filesSetup.output) : null
// With `NOTES=false` the demo's seed and sample data write no notes, tags or attachments.
const notes = readNotesSetup(processEnv)

// Image processing runs `vips` on files: each run gets a folder of its own under the one
// directory the worker may read and write (`--allow-read`/`--allow-write` in compose), and removes
// it when done.
const IMAGE_SCRATCH_ROOT = `/tmp/images`
const imageScratch: ImageScratch = {
  async open(bytes) {
    await runtimeFileSystem.mkdirp(IMAGE_SCRATCH_ROOT)
    const dir = await runtimeFileSystem.makeTempDir!(IMAGE_SCRATCH_ROOT)
    const input = `${dir}/original`
    await runtimeFileSystem.writeBytes!(input, bytes)
    return { dir, input }
  },
  async read(path) {
    const bytes = await runtimeFileSystem.readBytes!(path)
    if (bytes === null) throw new Error(`No file at ${path}`)
    return bytes
  },
  close: (dir) => runtimeFileSystem.removeTree!(dir),
}

// Notifications also go to a linked Telegram chat (docs/telegram.md) while the bot is on. The
// worker only sends, so it needs no webhook secret.
const telegramSetup = readTelegramSetup(
  processEnv,
  processEnv.get("ENV") === "dev" ? "dev" : "prod",
  {
    webhook: false,
  },
)
const telegram = telegramSetup
  ? new TelegramClient({ token: telegramSetup.token, apiBaseUrl: telegramSetup.apiBaseUrl })
  : null

// Chargeback alerts (docs/billing-operator.md) go to the operators' channel, `SIGNALS_NOTIFY`.
const operatorNotifier = readOperatorNotifier(
  processEnv,
  globalThis.fetch,
  (line) => log.warn(line),
)

// IndexNow (docs/blog.md): with `INDEXNOW_KEY` and `MPA_DOMAIN`, a blog post that goes live,
// changes, moves or leaves is announced to the search engines. A malformed key stops the worker.
const indexNow = readIndexNowSetup(processEnv, processEnv.get("ENV") === "dev" ? "dev" : "prod")
if (!indexNow && processEnv.get("INDEXNOW_KEY")?.trim()) {
  log.warn("IndexNow is off: INDEXNOW_KEY is set, but MPA_DOMAIN is not")
}
// A catalog item is announced at the addresses the website and the tracking links use
// (docs/catalog.md#indexnow): `CATALOG_ITEM_PATH` in each of `CATALOG_LANGUAGES`. A bad one stops
// the worker, as it stops the API.
const catalogPages = {
  itemPath: readCatalogItemPath(processEnv),
  languages: readCatalogSetup(processEnv).settings.languages,
}

// The Dev.to cross-post (docs/blog.md): with `DEVTO_API_KEY` and `MPA_DOMAIN`, a live post
// is posted to Dev.to once ever, with its canonical address on the website. The key stays in the
// client and is never logged.
const crosspost = readCrosspostSetup(processEnv, processEnv.get("ENV") === "dev" ? "dev" : "prod")
if (!crosspost && processEnv.get("DEVTO_API_KEY")?.trim()) {
  log.warn("The Dev.to cross-post is off: DEVTO_API_KEY is set, but MPA_DOMAIN is not")
}

// Sharing results (docs/blog.md): every hour, the numbers of each copy posted to Dev.to, Reddit,
// Hacker News, Mastodon, Bluesky, Hashnode or YouTube in the last 90 days are read when due.
// Dev.to reads with `DEVTO_API_KEY`; Dev.to and Reddit need `MPA_DOMAIN`; YouTube reads with
// `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET` and `YOUTUBE_REFRESH_TOKEN`; the others read public
// numbers.
const shareResults = readShareResultsSetup(
  processEnv,
  processEnv.get("ENV") === "dev" ? "dev" : "prod",
)

// Automatic posts (docs/blog.md): each sharing channel with "Post automatically" on gets every
// post that goes live, while its kind's keys are set. Without them its rows stay manual, and each
// post logs one line. The keys stay in the clients and are never logged.
const autoPost: AutoPostSetup = {
  siteUrl: readSiteUrl(processEnv, processEnv.get("ENV") === "dev" ? "dev" : "prod"),
  posters: {
    telegram: telegram && telegramSetup ? telegramPoster(telegram, telegramSetup.token) : null,
    mastodon: readMastodonPoster(processEnv),
    bluesky: readBlueskyPoster(processEnv),
    hashnode: readHashnodePoster(processEnv),
    linkedin: readLinkedinPoster(processEnv),
  },
}

// Approved Shorts go to Telegram and approved long videos go to YouTube (docs/blog.md, "Approval")
// while file storage, the website's address and each kind's own keys are set.
const youtubeVideo = files && autoPost.siteUrl
  ? readYoutubeVideoSender(processEnv, {
    files,
    siteUrl: autoPost.siteUrl,
    log: (line) => log.warn(line),
  })
  : null
const videoSenders: JobDeps["videoSenders"] = files && autoPost.siteUrl
  ? {
    ...(telegram && telegramSetup
      ? {
        telegram: telegramVideoSender({
          client: telegram,
          files,
          siteUrl: autoPost.siteUrl,
          token: telegramSetup.token,
        }),
      }
      : {}),
    ...(youtubeVideo ? { youtube: youtubeVideo } : {}),
  }
  : undefined

// The demo's administrators: the visitors' public one, and the owner's private one when
// `DEMO_ADMIN_PASSWORD` is set. A bad value stops the worker here.
let demoAdmins: DemoAdmins | null = null
try {
  demoAdmins = readDemoAdmins(readEnvRecord(DEMO_ADMIN_ENV_NAMES))
} catch (error) {
  // A SeedConfigError: it names the variable, never its value.
  log.error(`❌ ${(error as Error).message}`)
  exitProcess(1)
}
// The public demo (docs/demo.md) gives every new account its own sample groups and wipes and
// seeds the database again at midnight on the US west coast.
const demo = wireWorkerDemo(readEnvRecord([`DEMO_MODE`]), {
  signal,
  seedUser: (userId) =>
    seedWorkspace(
      sql,
      userId,
      demoDataSeed(new Date()),
      new Date(),
      files,
      notes,
    ),
  isSeeded: () =>
    isDemoSeeded(sql, new Date(), {
      privateAdmin: demoAdmins?.privatePassword != null,
      publicAdmin: demoAdmins !== null,
    }),
  reset: async () => {
    await resetDemo(sql, {
      subscribers: subscribersSetup,
      admins: demoAdmins,
      notes,
      files,
      fs: runtimeFileSystem,
    })
    log.info("Demo wiped and seeded again")
  },
  now: () => new Date(),
  onError: (error) => log.error("Demo reset failed, retrying next minute", { error }),
})

// A notification written with `{ push: true }` goes to every device of its person
// (docs/aggregate-extras.md), signed with the API's keys file, which compose mounts here too. A
// missing file, or no DEV_EMAIL to sign as, stops the worker, as it stops the API.
const devEmail = processEnv.get("DEV_EMAIL")
if (!devEmail) {
  log.error("❌ Missing environment variable: DEV_EMAIL")
  exitProcess(1)
}
const push = await readWebPushService(
  runtimeFileSystem,
  vapidKeysPath({ VAPID_KEYS_PATH: processEnv.get("VAPID_KEYS_PATH") }),
  { subject: `mailto:${devEmail}` },
  createPushTokenStore(sql),
  log,
)

// A committed group change is announced on a Postgres channel; the API process, which holds the
// sockets, turns it into a hint for the group's members. The same table holds jobs: a row that
// belongs to no group and runs when its time has come.
const outboxLane = (kinds: OutboxKindFilter) =>
  createOutboxProcessor({
    sql,
    mail: {
      store: createPostgresAuthStore(sql),
      sender: createMailSender(mailSetup, sql),
      // The API's own rule (apps/api/services/config.ts): plain HTTP only in development.
      brand: { webAppUrl: `http${processEnv.get("ENV") === "dev" ? "" : "s"}://${domain}` },
      log: (line) => log.error(line),
    },
    provider: billingSetup.provider,
    subscribers: subscribersSetup,
    graceDays: billingSetup.graceDays,
    trialRequiresCard: billingSetup.trialRequiresCard,
    sampleData: demo.sampleData,
    files,
    telegram,
    operatorNotifier,
    imageScratch,
    indexNow,
    crosspost,
    shareResults,
    autoPost,
    catalogPages,
    // The API reads the same switch: with the notes off, no import job creates a note, and a data
    // export holds no notes.
    notes: readNotesSetup(processEnv),
    push,
    lane: kinds,
    log,
    videoSenders,
    referrals: billingSetup.referrals,
  })

// Each lane runs one row at a time, so image processing (about ten seconds a photo), bulk work (a
// newsletter send, a data export) and web pushes get a lane each, beside every other job and group
// change: a batch of photos, a long send or a slow push service never holds a sign-in code back.
const lanes = OUTBOX_LANES.map(outboxLane)

/** How often the outbox is looked at when it is empty; the delay before a push. */
const OUTBOX_IDLE_MS = 250
const SWEEP_INTERVAL_MS = 60 * 60_000

const idempotencyKeys = new PostgresIdempotencyStore(sql)

/** Removes idempotency keys past their retention. */
async function sweepIdempotencyKeys(): Promise<void> {
  const removed = await idempotencyKeys.sweep()
  if (removed > 0) log.info(`Swept ${removed} expired idempotency key(s)`)
}

function reportSweepFailure(error: unknown): void {
  log.error("Idempotency sweep failed, retrying next interval", { error })
}

let failed = false
try {
  // PgBouncer stays up while Postgres restarts during cold backups; wait for a real connection
  // before seeding repeating jobs, loading blog post files or starting the outbox lanes.
  await waitForDatabase({
    probe: () => sql`SELECT 1`,
    signal,
    log,
  })
  // Starts the nightly chain the first time; a restart finds the waiting row and adds nothing. A run
  // that is given up is closed by the processor, which writes the next night's run itself.
  await startRepeatingJobs(sql)
  // The public demo, and a product with `BLOG_POST_FILES=true`, show the blog posts kept as files
  // (libs/server/blog/seed-posts/), so a deploy brings their latest version. A broken file is logged
  // and leaves the blog as it was: `deno task check` refuses one before it ships.
  try {
    await loadBlogPostFiles(sql, {
      enabled: loadsBlogPostFiles(readEnvRecord([`DEMO_MODE`, `BLOG_POST_FILES`])),
      fs: runtimeFileSystem,
      log,
    })
  } catch (error) {
    log.error("The blog's post files were not loaded", { error })
  }
  // A scheduled post whose job was lost (a restored backup, the demo's wipe) gets it back.
  await queueDueBlogJobs(sql)

  // The public demo (docs/demo.md): wiped and seeded again at midnight on the US west coast.
  demo.startReset()

  const stopReports = startIntervalRunner({
    task: () =>
      saveStrategyReports(
        sql,
        new Date(),
        billingSetup.provider !== null || demo.sampleData !== null,
      ),
    runFirstTickNow: demo.sampleData === null,
    intervalMs: SWEEP_INTERVAL_MS,
    onError: (error) => log.error("Strategy report failed, retrying next hour", { error }),
  })
  signal.addEventListener("abort", stopReports, { once: true })
  startIdempotencySweep({
    signal,
    sweep: sweepIdempotencyKeys,
    onError: reportSweepFailure,
    intervalMs: SWEEP_INTERVAL_MS,
  })
  // On shutdown or a lane failure, wait for each lane to finish its current job and release
  // unstarted claims before closing the connection. Compose can still kill a job that outlasts the
  // worker's `stop_grace_period`, which covers a whole video send.
  const stopLanes = new AbortController()
  const lanesSignal = AbortSignal.any([signal, stopLanes.signal])
  const ends = await Promise.allSettled(
    lanes.map((lane) =>
      lane.run(lanesSignal, OUTBOX_IDLE_MS).catch((error) => {
        stopLanes.abort()
        throw error
      })
    ),
  )
  const failure = ends.find((end) => end.status === `rejected`)
  if (failure) throw failure.reason
} catch (error) {
  if (!(signal.aborted && signal.reason instanceof ShutdownSignalError)) {
    failed = true
    log.error("Worker failed", { error })
  }
} finally {
  await sql.end({ timeout: 5 })
  const reason = signal.reason instanceof ShutdownSignalError ? ` on ${signal.reason.signal}` : ""
  log.info(`Worker stopped${reason}`)
}
if (failed) exitProcess(1)
