import type postgres from "postgres"
import { createLogger, type Logger } from "@spy4x/platform/universal/logger"
import {
  attemptFailureLine,
  ensureScheduledOutboxEvent,
  type JobHandler,
  JobPublisher,
  type OutboxAttemptFailure,
  type OutboxKindFilter,
  OutboxProcessor,
  PostgresOutboxRepository,
} from "@spy4x/server/outbox"
import { nextCronRun } from "@spy4x/time/cron"
import type { BillingProvider } from "@spy4x/billing"
import { SeatSyncPublisher } from "../billing/seat-sync.ts"
import { GroupChangeNotifier } from "../groups/group-change-notify.ts"
import type { StarterDataPlan } from "./starter-data.ts"
import type { PasswordResetMailDeps } from "./password-reset-mail.ts"
import { PUSH_NOTIFICATION_JOB } from "./push-notification.ts"
import type { SubscribersSetup } from "../subscribers/subscribers.ts"
import { JOB_RETRY } from "./job-failures.ts"
import { JOB_AGGREGATE, JOB_AGGREGATE_ID, jobTrace, LEGACY_JOB_AGGREGATE_ID } from "./jobs.ts"
import type { EmailMessage, EmailTrace } from "@spy4x/email/message"
import {
  BULK_JOB_KINDS,
  type JobDefinition,
  type JobDeps,
  JOBS,
  SLOW_JOB_KINDS,
} from "./registry.ts"
import type { ServerFiles } from "../files/files.ts"
import { NOTES_ON } from "../notes/setup.ts"

/**
 * The worker's outbox lanes, one processor each (docs/jobs.md, "Lanes"): the image jobs, the bulk
 * jobs, every other row, group changes included, and the web pushes. Each lane runs one row at a
 * time, so a batch of photos, a newsletter send or a slow push service never holds a sign-in code
 * back. Together they claim every kind exactly once.
 */
export const OUTBOX_LANES: readonly OutboxKindFilter[] = [
  { only: SLOW_JOB_KINDS },
  { only: BULK_JOB_KINDS },
  { except: [...SLOW_JOB_KINDS, ...BULK_JOB_KINDS, PUSH_NOTIFICATION_JOB] },
  { only: [PUSH_NOTIFICATION_JOB] },
]

/** Dependencies and settings for one outbox processor. */
interface OutboxProcessorOptions {
  sql: postgres.Sql
  mail: Omit<PasswordResetMailDeps, "sql">
  provider?: BillingProvider | null
  subscribers?: SubscribersSetup | null
  graceDays?: number
  trialRequiresCard?: boolean
  sampleData?: StarterDataPlan["sampleData"]
  jobs?: readonly JobDefinition[]
  files?: ServerFiles | null
  telegram?: JobDeps["telegram"]
  operatorNotifier?: JobDeps["operatorNotifier"]
  imageScratch?: JobDeps["imageScratch"]
  indexNow?: JobDeps["indexNow"]
  crosspost?: JobDeps["crosspost"]
  fetcher?: JobDeps["fetch"]
  shareResults?: JobDeps["shareResults"]
  autoPost?: JobDeps["autoPost"]
  catalogPages?: JobDeps["catalogPages"]
  notes?: JobDeps["notes"]
  push?: JobDeps["push"]
  lane?: OutboxKindFilter
  log?: Logger
  videoSenders?: JobDeps["videoSenders"]
  referrals?: JobDeps["referrals"]
  leaseSeconds?: number
  leaseRenewIntervalMs?: number
}

/**
 * The worker's outbox processor: group changes go to the notifier, and jobs to the handlers of
 * {@link JOBS} (`registry.ts`, docs/jobs.md), each built here from the worker's dependencies. A job
 * that repeats every so many milliseconds writes its next run once it has succeeded or been given
 * up. The nightly cleanup is such a job (`cleanup.ts`). Every mail job, the owner's billing notices
 * included, shares one sender and brand.
 *
 * With a billing `provider`, a change to a group's members queues a seat sync, which sets a
 * per-member subscription's quantity to the member count, and the nightly cleanup queues one for
 * every group whose stored quantity has drifted. It also queues a cancel for every group whose
 * subscription still renews for a plan it owns. Without one, a seat sync left in the table
 * does nothing.
 *
 * With a `provider`, the welcome note of a new account respects the group's and its current
 * owner's combined plan cap, counting both plans with `graceDays`; without one, nothing caps it.
 * The billing notice mails say what `graceDays` and `trialRequiresCard` make true. `sampleData`
 * adds to a new account's starter data (`StarterDataPlan`).
 *
 * A row that fails is retried by {@link JOB_RETRY}; every failed attempt is logged through `log`
 * with the row's kind and the error's name, and the last one as abandoned. Every line of a run,
 * that one and the job's own (`JobDeps.log`), carries the row's `jobId`, its `kind` and the
 * `requestId` of the request that queued it (`log` is the worker's base logger). A row that
 * is given up is closed, so the cleanup removes it a week later with the other processed rows. A
 * cleanup step that throws stops no other step, and a cleanup that is given up still writes the
 * next night's run.
 *
 * With `subscribers`, the subscriber jobs sign and mail confirm links, welcomes and issues. Without
 * it, they drop what they find.
 *
 * `jobs` is {@link JOBS} unless a test passes its own list. `files` is where the data export jobs
 * keep the person's file; without it they fail and are retried (docs/data-export.md). With
 * `telegram`, a notification also goes to the person's linked Telegram chat; without it,
 * those jobs send nothing. With `operatorNotifier`, the operators are told when a chargeback opens
 * or closes; without it, that job only logs a warning. With `push`, a notification written with `{ push: true }` goes to every
 * device of its person; without it, those jobs send nothing. `imageScratch` is where image processing writes its files;
 * without it, those jobs fail and are retried. With `indexNow`, the `blog.indexnow` job tells
 * IndexNow that a post's addresses changed, and the `catalog.indexnow` job those of an item, named
 * as `catalogPages` says; without it, those jobs send nothing. With
 * `crosspost`, a live post is cross-posted to Dev.to once; without it, it is skipped.
 * `fetcher` is how `blog.publish` asks the website whether a post is live; tests pass a fake.
 * With `shareResults`, the hourly `blog.share-results` job reads each posted copy's numbers;
 * without it, that job reads nothing. With `notes` off (`NOTES=false`), a data export holds no
 * notes, attachments or tags, and a new account gets no welcome note. With `referrals` off, no
 * referral is rewarded.
 *
 * `lane` limits the rows this processor claims to one of {@link OUTBOX_LANES}, so the worker runs
 * one processor per lane side by side. Without it, the processor claims every row.
 *
 * @throws Error when two jobs share a kind: one handler would silently replace the other.
 */
export function createOutboxProcessor({
  sql,
  mail,
  provider = null,
  subscribers = null,
  graceDays = 0,
  trialRequiresCard = true,
  sampleData = null,
  jobs = JOBS,
  files = null,
  telegram = null,
  operatorNotifier = null,
  imageScratch = null,
  indexNow = null,
  crosspost = null,
  fetcher = globalThis.fetch,
  shareResults = null,
  autoPost,
  catalogPages,
  notes = NOTES_ON,
  push = null,
  lane,
  log = createLogger({ fields: { service: `worker` } }),
  videoSenders,
  referrals = false,
  leaseSeconds,
  leaseRenewIntervalMs,
}: OutboxProcessorOptions): OutboxProcessor {
  const notifier = new GroupChangeNotifier(sql)
  const deps: JobDeps = {
    sql,
    log,
    mail,
    provider,
    subscribers,
    graceDays,
    trialRequiresCard,
    sampleData,
    files,
    telegram,
    operatorNotifier,
    push,
    imageScratch,
    indexNow,
    crosspost,
    shareResults,
    autoPost,
    catalogPages,
    notes,
    videoSenders,
    referrals,
    fetch: fetcher,
  }
  const kinds = jobs.map((job) => job.kind)
  const twice = kinds.filter((kind, index) => kinds.indexOf(kind) !== index)
  if (twice.length > 0) throw new Error(`Two jobs share a kind: ${[...new Set(twice)].join(`, `)}`)
  const { repeatEveryMs, repeatCron } = repeatSchedules(jobs)
  return new OutboxProcessor(
    new PostgresOutboxRepository(sql, { kinds: lane }),
    new JobPublisher({
      aggregateType: JOB_AGGREGATE,
      handlers: Object.fromEntries(
        jobs.map((job) => [job.kind, tracedJob(job, deps)]),
      ),
      fallback: provider ? new SeatSyncPublisher(sql, notifier) : notifier,
    }),
    {
      repeatEveryMs,
      repeatCron,
      repeatAfterGiveUp: true,
      onAttemptFailed: (failure) => logAttemptFailure(sql, log, failure),
      ...JOB_RETRY,
      ...(leaseSeconds === undefined ? {} : { leaseSeconds }),
      ...(leaseRenewIntervalMs === undefined ? {} : { leaseRenewIntervalMs }),
    },
  )
}

/** The fields of a run's log lines: its row, and the request that queued it when one did. */
function jobFields(event: { id: string; eventKind: string }, trace?: EmailTrace) {
  return { requestId: trace?.requestId, jobId: event.id, kind: event.eventKind }
}

/**
 * Turns a logger into the line logger the job functions take: a line starting `error: ` is logged
 * as an error, `warn: ` or `warning: ` as a warning, any other line as info, each without its
 * prefix (Seed's convention for a plain text line's level).
 */
function lineLogger(log: Logger): (line: string) => void {
  return (line) => {
    const [, level, rest] = line.match(/^(error|warn|warning): (.*)$/s) ?? []
    if (level === `error`) log.error(rest)
    else if (level) log.warn(rest)
    else log.info(line)
  }
}

/**
 * A job's handler, built for each run with the run's logger (`JobDeps.log`), which carries the id
 * of the request that queued the run (`enqueueJob`), the row's id and its kind. The run's
 * `mail.log` lines go through that logger too (`lineLogger`), for every job. A mail job also gets
 * a sender that stamps every mail with that request's trace. A run no request queued logs without
 * a `requestId` and sends without a trace, and the SMTP sender makes a request id of its own.
 */
function tracedJob(job: JobDefinition, deps: JobDeps): JobHandler {
  const { sender } = deps.mail
  return async (event) => {
    const trace = await jobTrace(deps.sql, event.id)
    const log = deps.log.child(jobFields(event, trace))
    const run: JobDeps = { ...deps, log, mail: { ...deps.mail, log: lineLogger(log) } }
    if (job.sendsMail) {
      const traced = sender &&
        { send: (message: EmailMessage) => sender.send({ ...message, trace }) }
      run.mail = { ...run.mail, sender: traced }
    }
    await job.handler(run)(event)
  }
}

/**
 * Logs one failed attempt of a row (`attemptFailureLine`'s text, never the error's message) through
 * the worker's logger as a warning, or an error for the last attempt, with the row's `jobId`,
 * `kind` and the `requestId` that queued it. A row whose trace cannot be read logs without one.
 */
async function logAttemptFailure(
  sql: postgres.Sql,
  log: Logger,
  failure: OutboxAttemptFailure,
): Promise<void> {
  const trace = await jobTrace(sql, failure.event.id).catch(() => undefined)
  const line = attemptFailureLine(failure).replace(/^(warn|error): /, ``)
  log.child(jobFields(failure.event, trace))[failure.lastAttempt ? `error` : `warn`](line)
}

/** The repeating jobs' schedules, split the way the processor takes them. */
export function repeatSchedules(jobs: readonly JobDefinition[]): {
  repeatEveryMs: Record<string, number>
  repeatCron: Record<string, string>
} {
  const repeatEveryMs: Record<string, number> = {}
  const repeatCron: Record<string, string> = {}
  for (const { kind, repeat } of jobs) {
    if (!repeat) continue
    if (`cron` in repeat) repeatCron[kind] = repeat.cron
    else repeatEveryMs[kind] = repeat.everyMs
  }
  return { repeatEveryMs, repeatCron }
}

/**
 * Starts the chain of every repeating job unless a run of it is already waiting, under
 * `JOB_AGGREGATE_ID` or `LEGACY_JOB_AGGREGATE_ID`, so the worker calls it at every start and two
 * workers starting together still leave one chain. A job repeating every so many milliseconds
 * first runs at once; a cron job at its next matching minute, so the nightly
 * cleanup at the next 03:00 UTC. The processor
 * closes a row it gives up and writes the next run itself, so a chain never stays stopped; one an
 * operator cancelled starts again here. A row an older worker gave up was closed by migration
 * `2026_11_01_0001_close_given_up_outbox_rows.sql`, and this then writes a fresh one.
 */
export async function startRepeatingJobs(
  sql: postgres.Sql,
  now = new Date(),
  jobs: readonly JobDefinition[] = JOBS,
): Promise<void> {
  for (const { kind, repeat } of jobs) {
    if (!repeat) continue
    // A chain started under the old id is still this job: a second one would run beside it.
    const legacy = await sql`
      SELECT 1 FROM outbox_events
      WHERE event_kind = ${kind}
        AND aggregate_type = ${JOB_AGGREGATE}
        AND aggregate_id = ${LEGACY_JOB_AGGREGATE_ID}
        AND processed_at IS NULL
      LIMIT 1
    `
    if (legacy.length > 0) continue
    await ensureScheduledOutboxEvent(
      sql,
      { eventKind: kind, aggregateType: JOB_AGGREGATE, aggregateId: JOB_AGGREGATE_ID },
      `cron` in repeat ? { at: nextCronRun(repeat.cron, now) } : { inMs: 0 },
    )
  }
}
