import type postgres from "postgres"
import {
  attemptFailureLine,
  ensureScheduledOutboxEvent,
  type JobHandler,
  JobPublisher,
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
import type { SubscribersSetup } from "../subscribers/subscribers.ts"
import { JOB_RETRY } from "./job-failures.ts"
import { JOB_AGGREGATE, JOB_AGGREGATE_ID, jobTrace, LEGACY_JOB_AGGREGATE_ID } from "./jobs.ts"
import type { EmailMessage } from "@spy4x/email/message"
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
 * jobs, and every other row, group changes included. Each lane runs one row at a time, so a batch
 * of photos or a newsletter send never holds a sign-in code back. Together they claim every kind
 * exactly once.
 */
export const OUTBOX_LANES: readonly OutboxKindFilter[] = [
  { only: SLOW_JOB_KINDS },
  { only: BULK_JOB_KINDS },
  { except: [...SLOW_JOB_KINDS, ...BULK_JOB_KINDS] },
]

/**
 * The worker's outbox processor: group changes go to the notifier, and jobs to the handlers of
 * {@link JOBS} (`registry.ts`, docs/jobs.md), each built here from the worker's dependencies. A job
 * that repeats every so many milliseconds writes its next run once it has succeeded or been given
 * up. The nightly cleanup is such a job (`cleanup.ts`). Every mail job, the owner's billing notices
 * included, shares one sender and brand.
 *
 * With a billing `provider`, a change to a group's members queues a seat sync, which sets a
 * per-member subscription's quantity to the member count, and the nightly cleanup queues one for
 * every group whose stored quantity has drifted. Without one, a seat sync left in the table does
 * nothing.
 *
 * With a `provider`, the welcome note of a new account respects the group's plan cap, counting the
 * plan with `graceDays`; without one, nothing caps it. The billing notice mails say what
 * `graceDays` and `trialRequiresCard` make true. `sampleData` adds to a new account's starter data
 * (`StarterDataPlan`).
 *
 * A row that fails is retried by {@link JOB_RETRY}; every failed attempt is logged through
 * `mail.log` with the row's kind and the error's name, and the last one as abandoned. A row that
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
 * those jobs send nothing. With `push`, a notification written with `{ push: true }` goes to every
 * device of its person; without it, those jobs send nothing. `imageScratch` is where image processing writes its files;
 * without it, those jobs fail and are retried. With `indexNow`, the `blog.indexnow` job tells
 * IndexNow that a post's addresses changed, and the `catalog.indexnow` job those of an item, named
 * as `catalogPages` says; without it, those jobs send nothing. With
 * `crosspost`, a live post is cross-posted to Dev.to once; without it, it is skipped.
 * `fetcher` is how `blog.publish` asks the website whether a post is live; tests pass a fake.
 * With `shareResults`, the hourly `blog.share-results` job reads each posted copy's numbers;
 * without it, that job reads nothing. With `notes` off (`NOTES=false`), a data export holds no
 * notes, attachments or tags, and a new account gets no welcome note.
 *
 * `lane` limits the rows this processor claims to one of {@link OUTBOX_LANES}, so the worker runs
 * one processor per lane side by side. Without it, the processor claims every row.
 *
 * @throws Error when two jobs share a kind: one handler would silently replace the other.
 */
export function createOutboxProcessor(
  sql: postgres.Sql,
  mail: Omit<PasswordResetMailDeps, "sql">,
  provider: BillingProvider | null = null,
  subscribers: SubscribersSetup | null = null,
  graceDays = 0,
  trialRequiresCard = true,
  sampleData: StarterDataPlan["sampleData"] = null,
  jobs: readonly JobDefinition[] = JOBS,
  files: ServerFiles | null = null,
  telegram: JobDeps["telegram"] = null,
  imageScratch: JobDeps["imageScratch"] = null,
  indexNow: JobDeps["indexNow"] = null,
  crosspost: JobDeps["crosspost"] = null,
  fetcher: JobDeps["fetch"] = globalThis.fetch,
  shareResults: JobDeps["shareResults"] = null,
  autoPost: JobDeps["autoPost"] = undefined,
  catalogPages: JobDeps["catalogPages"] = undefined,
  notes: JobDeps["notes"] = NOTES_ON,
  push: JobDeps["push"] = null,
  lane?: OutboxKindFilter,
): OutboxProcessor {
  const notifier = new GroupChangeNotifier(sql)
  const deps: JobDeps = {
    sql,
    mail,
    provider,
    subscribers,
    graceDays,
    trialRequiresCard,
    sampleData,
    files,
    telegram,
    push,
    imageScratch,
    indexNow,
    crosspost,
    shareResults,
    autoPost,
    catalogPages,
    notes,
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
        jobs.map((job) => [job.kind, job.sendsMail ? tracedMailJob(job, deps) : job.handler(deps)]),
      ),
      fallback: provider ? new SeatSyncPublisher(sql, notifier) : notifier,
    }),
    {
      repeatEveryMs,
      repeatCron,
      repeatAfterGiveUp: true,
      onAttemptFailed: (failure) => mail.log(attemptFailureLine(failure)),
      ...JOB_RETRY,
    },
  )
}

/**
 * A mail job's handler, built for each run with a sender that stamps every mail with the trace of
 * the request that queued the run (`enqueueJob`'s `trace`). A run no request queued sends without
 * one, and the SMTP sender makes a request id of its own.
 */
function tracedMailJob(job: JobDefinition, deps: JobDeps): JobHandler {
  const { sender } = deps.mail
  return async (event) => {
    const trace = await jobTrace(deps.sql, event.id)
    const traced = sender && { send: (message: EmailMessage) => sender.send({ ...message, trace }) }
    await job.handler({ ...deps, mail: { ...deps.mail, sender: traced } })(event)
  }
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
