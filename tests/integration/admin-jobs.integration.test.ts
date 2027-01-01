/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import {
  ADMIN_JOB_CANCELLED_KIND,
  ADMIN_JOB_NO_FILTER,
  ADMIN_JOB_RETRIED_KIND,
  ADMIN_JOB_RUN_NOW_KIND,
  AdminJobActionOutcome,
  AdminJobState,
  UserRole,
} from "@domain/identity"
import { JOB_AGGREGATE, JOB_AGGREGATE_ID, OUTBOX_CLEANUP_JOB } from "@server/jobs/jobs.ts"
import { JOBS } from "@server/jobs/registry.ts"
import { listJobs, readJob, readJobPhotos, readRepeatingRuns } from "@server/jobs/admin-jobs.ts"
import { chosenScans, fillJobHistory, type Statement } from "./query-plan.ts"
import { PostgresCatalog } from "@server/catalog/postgres-catalog.ts"
import { catalogPhotoObjectKey } from "@domain/catalog"
import { createOutboxProcessor, startRepeatingJobs } from "@server/jobs/wiring.ts"
import { createPostgresAuthStore } from "@spy4x/server/auth/postgres"
import { AppDbBase } from "../../apps/api/services/db-base.ts"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * The operator area's Jobs module against a real Postgres with every migration applied: the
 * state each row reads as, the list's counts and search, and run again, run now and cancel with
 * their guards and audit rows.
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`). It fails when
 * they are missing rather than skipping.
 */

async function withSchema(
  body: (sql: postgres.Sql, sent: Statement[]) => Promise<void>,
): Promise<void> {
  const sent: Statement[] = []
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const schema = `admin_jobs_test_${uuidV7().replaceAll("-", "")}`
  const sql = postgres({
    ...settings,
    max: 4,
    transform: postgres.camel,
    database: schema,
    onnotice: () => {},
    debug: (_connection, query, parameters) => sent.push({ query, parameters }),
  })
  try {
    await createTestDatabase(admin, schema)
    await body(sql, sent)
  } finally {
    await sql.end({ timeout: 5 })
    await dropTestDatabase(admin, schema)
    await admin.end({ timeout: 5 })
  }
}

async function operator(sql: postgres.Sql): Promise<number> {
  const [{ id }] = await sql<{ id: number }[]>`
    WITH auth_user AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id)
    INSERT INTO users (id, role) SELECT id, ${UserRole.OPERATOR} FROM auth_user RETURNING id
  `
  return id
}

interface Row {
  kind?: string
  type?: string
  aggregateId?: string
  version?: number
  available?: string
  claimed?: string | null
  processed?: string | null
  cancelled?: string | null
  error?: string | null
  attempts?: number
}

/** One outbox row; times are SQL intervals from now, such as `-10 minutes`. */
async function outbox(sql: postgres.Sql, row: Row = {}): Promise<string> {
  const id = uuidV7()
  const at = (offset: string | null | undefined) =>
    offset == null ? null : sql`now() + ${offset}::interval`
  await sql`
    INSERT INTO outbox_events (
      id, event_kind, aggregate_type, aggregate_id, aggregate_version, available_at, claimed_at,
      processed_at, cancelled_at, last_error_code, attempt_count
    ) VALUES (
      ${id}, ${row.kind ?? "auth.password-reset-mail"}, ${row.type ?? JOB_AGGREGATE},
      ${row.aggregateId ?? uuidV7()}, ${row.version ?? 1}, ${at(row.available ?? "0 seconds")},
      ${at(row.claimed)}, ${at(row.processed)}, ${at(row.cancelled)}, ${row.error ?? null},
      ${row.attempts ?? 0}
    )
  `
  return id
}

/** A row the worker gave up: closed with its error's name. */
const failed: Row = { processed: "-1 hour", error: "MailSendError", attempts: 20 }
/** A row a worker holds: claimed now, hidden for exactly one lease. */
const running: Row = { claimed: "0 seconds", available: "60 seconds", attempts: 1 }

async function state(sql: postgres.Sql, id: string) {
  return (await readJob(sql, id))?.state
}

async function audits(sql: postgres.Sql) {
  return await sql`
    SELECT event_kind, actor_user_id, request_id, entity_type, entity_id, details
    FROM audit_events ORDER BY id
  `
}

Deno.test("jobs: hide a decode marker only while the worker holds the lease", async () => {
  await withSchema(async (sql) => {
    const db = new AppDbBase({ sql })
    const image = { ...running, kind: "files.image-process", error: "ImageDecodeLost1" }
    const rows: [Row, AdminJobState, string | null][] = [
      [image, AdminJobState.Running, null],
      [
        { ...image, kind: "files.image-widths", error: "ImageDecodeLost2" },
        AdminJobState.Running,
        null,
      ],
      [
        { ...image, claimed: "-2 minutes", available: "-1 minute" },
        AdminJobState.Retrying,
        image.error,
      ],
      [{ ...image, available: "2 minutes" }, AdminJobState.Retrying, image.error],
      [{ ...image, processed: "0 seconds" }, AdminJobState.Failed, image.error],
      [{ ...image, error: "Boom" }, AdminJobState.Running, "Boom"],
      [{ ...running, error: image.error }, AdminJobState.Running, image.error],
    ]
    for (const [row, state, errorCode] of rows) {
      const id = await outbox(sql, row)
      const { jobs } = await db.adminJobs.list(ADMIN_JOB_NO_FILTER, null)
      expect(jobs.find((job) => job.id === id)).toMatchObject({ state, errorCode })
      expect(await readJob(sql, id)).toMatchObject({ state, errorCode })
    }
  })
})

Deno.test("jobs: reads each row's state from its columns", async () => {
  await withSchema(async (sql) => {
    const rows: [Row, AdminJobState][] = [
      [{ available: "1 day" }, AdminJobState.Scheduled],
      [{ available: "-1 minute" }, AdminJobState.Due],
      [running, AdminJobState.Running],
      // A retry's back-off is no lease, even when it lies in the future after a claim.
      [
        { claimed: "-1 minute", available: "2 minutes", error: "Boom", attempts: 2 },
        AdminJobState.Retrying,
      ],
      // A claim whose lease ran out with no answer is due again.
      [{ claimed: "-2 minutes", available: "-1 minute", attempts: 1 }, AdminJobState.Due],
      [failed, AdminJobState.Failed],
      // An older worker gave up without closing the row.
      [{ attempts: 20, error: "Boom", available: "-1 hour" }, AdminJobState.Failed],
      [{ processed: "-1 hour" }, AdminJobState.Done],
      [{ processed: "-1 hour", cancelled: "-1 hour" }, AdminJobState.Cancelled],
    ]
    for (const [row, expected] of rows) {
      expect({ row, state: await state(sql, await outbox(sql, row)) }).toEqual({
        row,
        state: expected,
      })
    }
  })
})

Deno.test("jobs: lists job rows newest first with each chip's count, never a group change", async () => {
  await withSchema(async (sql) => {
    const db = new AppDbBase({ sql })
    await outbox(sql, failed)
    await outbox(sql, { kind: "outbox.cleanup", available: "1 day" })
    await outbox(sql, { available: "-1 minute" })
    await outbox(sql, { kind: "note.created", type: "note", ...failed })
    const newest = await outbox(sql, { processed: "-1 minute" })

    const all = await db.adminJobs.list(ADMIN_JOB_NO_FILTER, null)
    expect(all.jobs.map((job) => job.id)[0]).toBe(newest)
    expect(all.total).toBe(4)
    expect(all.counts).toEqual({
      all: 4,
      failed: 1,
      retrying: 0,
      scheduled: 2,
      running: 0,
      done: 1,
      cancelled: 0,
    })
    // Only these columns leave the store: never a payload or an error message.
    expect(Object.keys(all.jobs[0]).sort()).toEqual([
      "aggregateId",
      "attempts",
      "createdAt",
      "dueAt",
      "errorCode",
      "finishedAt",
      "id",
      "kind",
      "maxAttempts",
      "startedAt",
      "state",
    ])

    const failedOnly = await db.adminJobs.list({ ...ADMIN_JOB_NO_FILTER, state: "failed" }, null)
    expect(failedOnly.jobs.map((job) => job.errorCode)).toEqual(["MailSendError"])
    const searched = await db.adminJobs.list(
      { ...ADMIN_JOB_NO_FILTER, query: "clean" },
      { kinds: [], text: "clean" },
    )
    expect(searched.jobs.map((job) => job.kind)).toEqual(["outbox.cleanup"])
    expect(searched.counts.all).toBe(1)
    // A search's wildcards are text.
    const literal = await db.adminJobs.list(ADMIN_JOB_NO_FILTER, { kinds: [], text: "%" })
    expect(literal.total).toBe(0)
  })
})

Deno.test("jobs: each filter lists its own rows newest first, and each chip counts them", async () => {
  await withSchema(async (sql) => {
    const db = new AppDbBase({ sql })
    const empty = {
      all: 0,
      failed: 0,
      retrying: 0,
      scheduled: 0,
      running: 0,
      done: 0,
      cancelled: 0,
    }
    expect((await db.adminJobs.list(ADMIN_JOB_NO_FILTER, null)).counts).toEqual(empty)

    const closed = await outbox(sql, failed)
    const exhausted = await outbox(sql, { error: "Boom", attempts: 20 })
    const retrying = await outbox(sql, { error: "Boom", attempts: 2, available: "1 hour" })
    const scheduled = await outbox(sql, { available: "1 day" })
    const due = await outbox(sql, { available: "-1 minute" })
    const held = await outbox(sql, running)
    const done = await outbox(sql, { processed: "-1 minute" })
    const cancelled = await outbox(sql, { processed: "-1 minute", cancelled: "-1 minute" })
    const other = await outbox(sql, { kind: "outbox.cleanup", ...failed })
    await outbox(sql, { kind: "note.created", type: "note", ...failed })

    const wanted = {
      all: [other, cancelled, done, held, due, scheduled, retrying, exhausted, closed],
      failed: [other, exhausted, closed],
      retrying: [retrying],
      scheduled: [due, scheduled],
      running: [held],
      done: [done],
      cancelled: [cancelled],
    }
    const counts = Object.fromEntries(Object.entries(wanted).map(([k, v]) => [k, v.length]))
    for (const [state, ids] of Object.entries(wanted)) {
      const page = await db.adminJobs.list(
        { ...ADMIN_JOB_NO_FILTER, state: state as keyof typeof wanted },
        null,
      )
      expect([state, page.jobs.map((job) => job.id)]).toEqual([state, ids])
      expect(page.counts).toEqual(counts)
      expect(page.total).toBe(ids.length)
    }

    const searched = await db.adminJobs.list(
      { ...ADMIN_JOB_NO_FILTER, state: "failed" },
      { kinds: [], text: "cleanup" },
    )
    expect(searched.jobs.map((job) => job.id)).toEqual([other])
    expect(searched.counts).toEqual({ ...empty, all: 1, failed: 1 })
    const none = await db.adminJobs.list(ADMIN_JOB_NO_FILTER, { kinds: [], text: "nothing" })
    expect(none.counts).toEqual(empty)
  })
})

Deno.test("jobs: reads a long history's counts, failed runs and repeating jobs through indexes", async () => {
  await withSchema(async (sql, sent) => {
    await fillJobHistory(sql)
    /** The plans of every statement `read` sent, in order. */
    const plans = async (read: () => Promise<unknown>) => {
      sent.length = 0
      await read()
      const statements = sent.filter((statement) => statement.query.includes("outbox_events"))
      const scans: string[] = []
      for (const statement of statements) {
        const chosen = await chosenScans(sql, statement)
        expect(chosen.filter((scan) => scan.includes("Seq Scan"))).toEqual([])
        scans.push(chosen.join())
      }
      return scans
    }

    const [counts, failedPage] = await plans(() =>
      listJobs(sql, { ...ADMIN_JOB_NO_FILTER, state: "failed" }, null)
    )
    expect(counts).toContain("idx_outbox_events_closed_unsuccessful")
    expect(counts).toContain("idx_outbox_events_available")
    expect(counts).toMatch(/Index Only Scan idx_outbox_events_job_(kind|created)/)
    expect(failedPage).toContain("idx_outbox_events_closed_unsuccessful")
    expect(failedPage).not.toContain("idx_outbox_events_job_created")

    const [, scheduledPage] = await plans(() =>
      listJobs(sql, { ...ADMIN_JOB_NO_FILTER, state: "scheduled" }, null)
    )
    expect(scheduledPage).toContain("idx_outbox_events_available")

    const [repeating] = await plans(() => readRepeatingRuns(sql, [OUTBOX_CLEANUP_JOB]))
    expect(repeating).toContain("idx_outbox_events_job_kind")
  })
})

Deno.test("jobs: cancels a waiting job once, with its audit row, and never a running one", async () => {
  await withSchema(async (sql) => {
    const op = await operator(sql)
    const db = new AppDbBase({ sql })
    const cancel = (id: string) => db.begin((tx) => tx.adminJobs.cancel(id, op, "req-1"))
    const waiting = await outbox(sql, { available: "1 day" })
    const busy = await outbox(sql, running)
    const done = await outbox(sql, { processed: "-1 hour" })
    const change = await outbox(sql, { type: "note", available: "1 day" })

    expect(await cancel(waiting)).toBe(AdminJobActionOutcome.Done)
    expect(await state(sql, waiting)).toBe(AdminJobState.Cancelled)
    expect(await cancel(waiting)).toBe(AdminJobActionOutcome.NotFound)
    expect(await cancel(busy)).toBe(AdminJobActionOutcome.NotFound)
    expect(await cancel(done)).toBe(AdminJobActionOutcome.NotFound)
    expect(await cancel(change)).toBe(AdminJobActionOutcome.NotFound)
    expect(await state(sql, busy)).toBe(AdminJobState.Running)
    expect(await audits(sql)).toEqual([{
      eventKind: ADMIN_JOB_CANCELLED_KIND,
      actorUserId: op,
      requestId: "req-1",
      entityType: "job",
      entityId: waiting,
      details: { kind: "auth.password-reset-mail" },
    }])
  })
})

Deno.test("jobs: runs a waiting job now by moving its time, writing no second row", async () => {
  await withSchema(async (sql) => {
    const op = await operator(sql)
    const db = new AppDbBase({ sql })
    const runNow = (id: string) => db.begin((tx) => tx.adminJobs.runNow(id, op, null))
    const waiting = await outbox(sql, { kind: "outbox.cleanup", available: "1 day" })
    const busy = await outbox(sql, running)
    const processed = await outbox(sql, { processed: "-1 hour" })
    const exhausted = await outbox(sql, { attempts: 20 })

    expect(await runNow(waiting)).toBe(AdminJobActionOutcome.Done)
    expect(await state(sql, waiting)).toBe(AdminJobState.Due)
    expect(await sql`SELECT 1 FROM outbox_events WHERE id = ${waiting} AND aggregate_version = 1`)
      .toHaveLength(0)
    for (const id of [busy, processed, exhausted, uuidV7()]) {
      expect(await runNow(id)).toBe(AdminJobActionOutcome.NotFound)
    }
    expect(await sql`SELECT 1 FROM outbox_events`).toHaveLength(4)
    expect((await audits(sql)).map((row) => row.eventKind)).toEqual([ADMIN_JOB_RUN_NOW_KIND])
  })
})

Deno.test("jobs: runs a repeating job now on its one chain, and starts a cancelled chain again", async () => {
  await withSchema(async (sql) => {
    const op = await operator(sql)
    const db = new AppDbBase({ sql })
    const runNow = () => db.begin((tx) => tx.adminJobs.runRepeatingNow("outbox.cleanup", op, null))
    const chain = { kind: "outbox.cleanup", aggregateId: JOB_AGGREGATE_ID }
    const next = await outbox(sql, { ...chain, available: "1 day" })

    expect(await runNow()).toEqual({ outcome: AdminJobActionOutcome.Done, id: next })
    expect(await runNow()).toEqual({ outcome: AdminJobActionOutcome.Done, id: next })
    expect(await sql`SELECT 1 FROM outbox_events`).toHaveLength(1)

    await sql`UPDATE outbox_events SET processed_at = now(), cancelled_at = now()`
    const started = await runNow()
    expect(started.outcome).toBe(AdminJobActionOutcome.Done)
    expect(started.id).not.toBe(next)
    expect(await sql`SELECT 1 FROM outbox_events WHERE processed_at IS NULL`).toHaveLength(1)

    // While a worker holds the run, nothing moves and nothing is written.
    await sql`UPDATE outbox_events SET claimed_at = now(), available_at = now() + interval '60 seconds'
      WHERE processed_at IS NULL`
    expect((await runNow()).outcome).toBe(AdminJobActionOutcome.Superseded)
    expect(await sql`SELECT 1 FROM outbox_events`).toHaveLength(2)
    expect(await audits(sql)).toHaveLength(3)
  })
})

Deno.test("jobs: two presses of run now on a stopped repeating job start one chain", async () => {
  await withSchema(async (sql) => {
    const op = await operator(sql)
    const db = new AppDbBase({ sql })
    const runNow = (tx: AppDbBase) => tx.adminJobs.runRepeatingNow("outbox.cleanup", op, null)
    let second: Promise<{ outcome: AdminJobActionOutcome; id: string | null }> | null = null
    let first: string | null = null
    await db.begin(async (tx) => {
      first = (await runNow(tx)).id
      // The second press looks for a waiting run while the first's is not committed yet.
      second = db.begin(runNow)
      await new Promise((resolve) => setTimeout(resolve, 300))
    })

    expect(await second).toEqual({ outcome: AdminJobActionOutcome.Done, id: first })
    expect(await sql`SELECT 1 FROM outbox_events WHERE processed_at IS NULL`).toHaveLength(1)
  })
})

Deno.test("jobs: the nightly cleanup run now, or cancelled and restarted, waits for the next 03:00 UTC", async () => {
  await withSchema(async (sql) => {
    const op = await operator(sql)
    const db = new AppDbBase({ sql })
    const mail = { store: createPostgresAuthStore(sql), sender: null, brand: { webAppUrl: `` } }
    const processor = createOutboxProcessor({ sql, mail: { ...mail, log: () => {} } })
    const waiting = () =>
      sql<{ id: string; kind: string; at3: boolean; ahead: boolean }[]>`
        SELECT id, event_kind AS kind,
          to_char(available_at AT TIME ZONE 'UTC', 'HH24:MI') = '03:00' AS at3,
          available_at > now() AS ahead
        FROM outbox_events WHERE processed_at IS NULL
      `
    const cleanup = { id: expect.any(String), kind: "outbox.cleanup", at3: true, ahead: true }
    // Only the cleanup: another job falling due mid-test would change the drain counts.
    const jobs = JOBS.filter((job) => job.kind === OUTBOX_CLEANUP_JOB)
    await startRepeatingJobs(sql, new Date(), jobs)
    expect(await waiting()).toEqual([cleanup])

    await db.begin((tx) => tx.adminJobs.runRepeatingNow("outbox.cleanup", op, null))
    expect(await processor.drainOnce()).toEqual({ claimed: 1, published: 1, failed: 0 })
    const next = await waiting()
    expect(next).toEqual([cleanup])

    // Cancelled before it ran, the chain starts again at the worker's next start.
    expect(await db.begin((tx) => tx.adminJobs.cancel(next[0].id, op, null)))
      .toBe(AdminJobActionOutcome.Done)
    await startRepeatingJobs(sql, new Date(), jobs)
    const restarted = await waiting()
    expect(restarted).toEqual([cleanup])

    // Run now from the run's own page does the same.
    expect(await db.begin((tx) => tx.adminJobs.runNow(restarted[0].id, op, null)))
      .toBe(AdminJobActionOutcome.Done)
    expect(await processor.drainOnce()).toEqual({ claimed: 1, published: 1, failed: 0 })
    expect(await waiting()).toEqual([cleanup])
  })
})

Deno.test("jobs: running a failed job again resets it and writes the operator's audit row", async () => {
  await withSchema(async (sql) => {
    const op = await operator(sql)
    const id = await outbox(sql, { ...failed, claimed: "-1 hour" })
    const db = new AppDbBase({ sql })
    const outcome = await db.begin((tx) => tx.adminJobs.retry(id, op, "req-9"))

    expect(outcome).toBe(AdminJobActionOutcome.Done)
    const [row] = await sql`
      SELECT processed_at, claimed_at, last_error_code, attempt_count,
        available_at <= now() AS due
      FROM outbox_events WHERE id = ${id}
    `
    expect(row).toEqual({
      processedAt: null,
      claimedAt: null,
      lastErrorCode: null,
      attemptCount: 0,
      due: true,
    })
    expect(await audits(sql)).toEqual([{
      eventKind: ADMIN_JOB_RETRIED_KIND,
      actorUserId: op,
      requestId: "req-9",
      entityType: "job",
      entityId: id,
      details: { kind: "auth.password-reset-mail" },
    }])
    // Run again already: the second press finds no failed job and writes nothing.
    expect(await db.begin((tx) => tx.adminJobs.retry(id, op, null))).toBe(
      AdminJobActionOutcome.NotFound,
    )
    expect(await audits(sql)).toHaveLength(1)
  })
})

Deno.test("jobs: refuses to run again a group change, a live, done, cancelled or superseded job", async () => {
  await withSchema(async (sql) => {
    const op = await operator(sql)
    const db = new AppDbBase({ sql })
    const retry = (id: string) => db.begin((tx) => tx.adminJobs.retry(id, op, null))
    const change = await outbox(sql, { ...failed, type: "note" })
    const live = await outbox(sql)
    const done = await outbox(sql, { processed: "-1 hour" })
    const cancelled = await outbox(sql, { ...failed, cancelled: "-1 hour" })
    const chain = uuidV7()
    const superseded = await outbox(sql, { ...failed, aggregateId: chain })
    await outbox(sql, { aggregateId: chain, version: 2, available: "1 day" })

    expect(await retry(change)).toBe(AdminJobActionOutcome.NotFound)
    expect(await retry(live)).toBe(AdminJobActionOutcome.NotFound)
    expect(await retry(done)).toBe(AdminJobActionOutcome.NotFound)
    expect(await retry(cancelled)).toBe(AdminJobActionOutcome.NotFound)
    expect(await retry(uuidV7())).toBe(AdminJobActionOutcome.NotFound)
    expect(await retry(superseded)).toBe(AdminJobActionOutcome.Superseded)
    expect(await audits(sql)).toEqual([])
    const [row] = await sql`SELECT processed_at FROM outbox_events WHERE id = ${superseded}`
    expect(row.processedAt).not.toBeNull()
  })
})

Deno.test("jobs: a second run again while the first is uncommitted waits, then finds nothing", async () => {
  await withSchema(async (sql) => {
    const op = await operator(sql)
    const db = new AppDbBase({ sql })
    const id = await outbox(sql, failed)
    let second: Promise<AdminJobActionOutcome> | null = null
    await db.begin(async (tx) => {
      expect(await tx.adminJobs.retry(id, op, null)).toBe(AdminJobActionOutcome.Done)
      // The second press reads the row while the first has not committed yet.
      second = db.begin((other) => other.adminJobs.retry(id, op, null))
      await new Promise((resolve) => setTimeout(resolve, 300))
    })

    expect(await second).toBe(AdminJobActionOutcome.NotFound)
    expect(await audits(sql)).toHaveLength(1)
  })
})

Deno.test("jobs: bulk retry searches failures before limiting the batch", async () => {
  await withSchema(async (sql) => {
    const op = await operator(sql)
    const db = new AppDbBase({ sql })
    const mail = await outbox(sql, failed)
    const kind = "outbox.cleanup"
    await outbox(sql, { ...failed, kind })
    await outbox(sql, { ...failed, kind })
    const active = await outbox(sql, { ...running, kind })

    const match = { kinds: [kind], text: "nightly" }
    expect(await db.begin((tx) => tx.adminJobs.retryAll(op, null, 1, match))).toBe(1)
    expect(await state(sql, mail)).toBe(AdminJobState.Failed)
    expect(await audits(sql)).toHaveLength(1)
    const literal = { kinds: [], text: "%" }
    expect(await db.begin((tx) => tx.adminJobs.retryAll(op, null, 500, literal))).toBe(0)
    const text = { kinds: [], text: "CLEAN" }
    expect(await db.begin((tx) => tx.adminJobs.retryAll(op, null, 500, text))).toBe(1)
    expect(await state(sql, active)).toBe(AdminJobState.Running)
    expect(await audits(sql)).toHaveLength(2)
  })
})

Deno.test("jobs: runs every failed job again once, one per chain, with an audit row each", async () => {
  await withSchema(async (sql) => {
    const op = await operator(sql)
    const db = new AppDbBase({ sql })
    const chain = uuidV7()
    await outbox(sql, failed)
    await outbox(sql, { attempts: 20, error: "Boom", available: "-1 hour" })
    await outbox(sql, { ...failed, aggregateId: chain })
    await outbox(sql, { ...failed, aggregateId: chain, version: 2 })

    expect(await db.begin((tx) => tx.adminJobs.retryAll(op, null, 500))).toBe(3)
    expect(await audits(sql)).toHaveLength(3)
    expect(await db.begin((tx) => tx.adminJobs.retryAll(op, null, 500))).toBe(0)
  })
})

Deno.test("jobs: names the person a job is about through its request row", async () => {
  await withSchema(async (sql) => {
    const db = new AppDbBase({ sql })
    const person = await operator(sql)
    await sql`UPDATE users SET first_name = 'Ada', last_name = 'Lovelace' WHERE id = ${person}`
    const request = uuidV7()
    await sql`INSERT INTO starter_data_requests (id, user_id) VALUES (${request}, ${person})`

    expect(await db.adminJobs.user("starter_data_requests", request)).toEqual({
      id: person,
      name: "Ada Lovelace",
    })
    expect(await db.adminJobs.user("starter_data_requests", uuidV7())).toBeNull()
  })
})

Deno.test("jobs: an image job's photo names its item in the catalog's default language, and its place", async () => {
  await withSchema(async (sql) => {
    const actor = { userId: await operator(sql), requestId: null }
    const catalog = new PostgresCatalog(sql)
    const item = await catalog.createItem(uuidV7(), {
      slug: `zip-jacket`,
      categoryId: null,
      name: { vi: `Áo khoác`, en: `Zip jacket` },
      description: {},
      material: {},
      fit: {},
      care: {},
      price: 1000,
      colours: [],
      sizes: [],
      soldOut: [],
    }, actor)
    const [waiting, shown] = [uuidV7(), uuidV7()]
    for (const id of [waiting, shown]) {
      await catalog.addPhoto(item.id, id, catalogPhotoObjectKey(id, id), actor)
    }
    await sql`
      INSERT INTO image_variants (object_key, image_id, content_type, width, height)
      VALUES (${`${
      catalogPhotoObjectKey(shown, shown)
    }/480.webp`}, ${shown}, 'image/webp', 480, 640)
    `
    // An image that is no catalog photo, such as a profile picture's.
    const picture = uuidV7()
    await sql`INSERT INTO images (id, object_key) VALUES (${picture}, ${`pictures/${picture}`})`

    const photos = await readJobPhotos(sql, [waiting, shown, picture], [`en`, `vi`])

    expect(photos.get(waiting)).toEqual({
      id: waiting,
      ready: false,
      itemId: item.id,
      itemName: `Zip jacket`,
      position: 0,
    })
    expect(photos.get(shown)?.ready).toBe(true)
    // The second photo added sits after the cover.
    expect(photos.get(shown)?.position).toBe(1)
    expect(photos.has(picture)).toBe(false)
    expect((await readJobPhotos(sql, [shown], [`vi`, `en`])).get(shown)?.itemName).toBe(`Áo khoác`)
  })
})
