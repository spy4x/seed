import type postgres from "postgres"
import type { EmailTrace } from "@spy4x/email/message"
import { type OutboxSchedule, scheduleOutboxEvent } from "@spy4x/server/outbox"

/** The outbox rows that are jobs, not group changes, carry this aggregate type. */
export const JOB_AGGREGATE = "job"

/** A job row names no real thing, so every job of one kind points at the same fixed id. */
export const JOB_AGGREGATE_ID = "00000000-0000-7000-8000-000000000000"

/**
 * The fixed id job rows carried before {@link JOB_AGGREGATE_ID} took the version 7 shape. Stored
 * ids are never rewritten (docs/ids.md), and each nightly run copies its row's id to the next, so
 * a database started before the change keeps its cleanup chain on this id.
 */
export const LEGACY_JOB_AGGREGATE_ID = "00000000-0000-4000-8000-000000000000"

/** The nightly removal of old processed outbox rows. */
export const OUTBOX_CLEANUP_JOB = "outbox.cleanup"

/**
 * Processed outbox rows are kept this long, so a recent change can still be looked at; the nightly
 * cleanup removes older ones (`PostgresOutboxRepository.removeProcessed`). A row it keeps, such as
 * a job that failed for good, loses its client address after this time
 * ({@link clearOldJobTraceAddresses}).
 */
export const OUTBOX_RETENTION_DAYS = 7

export type { JobHandler } from "@spy4x/server/outbox"

/** When a job runs: at a moment, or a number of milliseconds from now on the database clock. */
export type JobWhen = OutboxSchedule

let requestIdSource: () => string | undefined = () => undefined

/**
 * Tells {@link enqueueJob} where to read the id of the request being handled, for a job queued
 * with no `trace`. The API calls it once at start-up; a process that never does (the worker,
 * tests) records no request id.
 */
export function traceJobsFrom(source: () => string | undefined): void {
  requestIdSource = source
}

/** The current request's id, or `undefined` outside a request or when the source throws. */
export function currentRequestId(): string | undefined {
  try {
    return requestIdSource()
  } catch {
    return undefined
  }
}

/**
 * Queues one run of the job `kind` about `aboutId`, the row its handler reads (docs/jobs.md). Pass
 * the transaction of the change that needs the job, so both commit together or neither does. The
 * row and its `trace` always commit together, even when you pass the pool. The
 * handler gets `aboutId` as `event.aggregateId` and reads everything else from the database: a job
 * row carries no payload. Returns the job's id.
 *
 * `trace` names the request that asked for the job; every mail a mail job sends carries it
 * ({@link jobTrace}, `createOutboxProcessor`), so the mail server's entry leads to that request.
 * Without a `trace`, a job queued during a request ({@link traceJobsFrom}) still records that
 * request's id, never its client address; the worker's log lines for the job carry the id.
 *
 * ```ts
 * await sql.begin(async (tx) => {
 *   await tx`INSERT INTO invoices (id) VALUES (${invoiceId})`
 *   await enqueueJob(tx, INVOICE_MAIL_JOB, invoiceId, { inMs: 0 })
 * })
 * ```
 *
 * @throws RangeError when `inMs` is negative or not finite, or `at` is not a valid date.
 */
export async function enqueueJob(
  sql: postgres.Sql | postgres.TransactionSql,
  kind: string,
  aboutId: string,
  when: JobWhen,
  trace?: EmailTrace,
): Promise<string> {
  const event = { eventKind: kind, aggregateType: JOB_AGGREGATE, aggregateId: aboutId }
  const requestId = trace?.requestId ?? currentRequestId()
  if (!trace && requestId === undefined) return await scheduleOutboxEvent(sql, event, when)
  // The trace is a statement after the library's insert, so both share one transaction (a
  // savepoint when `sql` is one): the worker never sees the row without its trace.
  // The cast only picks one of the two `begin` signatures, which TypeScript cannot call on a union.
  return await (sql as postgres.Sql).begin(async (tx) => {
    const id = await scheduleOutboxEvent(tx, event, when)
    await tx`
      UPDATE outbox_events SET request_id = ${requestId ?? null}, client_ip = ${trace?.ip ?? null}
      WHERE id = ${id}
    `
    return id
  })
}

/**
 * Clears the client address of every outbox row older than {@link OUTBOX_RETENTION_DAYS}, keeping
 * the row and its request id. The cleanup removes processed rows after that time; a job that
 * failed for good stays for the admin's Jobs page, and its address goes with the retention.
 * Returns the number of rows cleared.
 */
export async function clearOldJobTraceAddresses(sql: postgres.Sql): Promise<number> {
  const rows = await sql`
    UPDATE outbox_events SET client_ip = NULL
    WHERE client_ip IS NOT NULL
      AND created_at < now() - make_interval(days => ${OUTBOX_RETENTION_DAYS})
    RETURNING id
  `
  return rows.length
}

/** The trace {@link enqueueJob} stored for the job `id`, or `undefined` when it stored none. */
export async function jobTrace(sql: postgres.Sql, id: string): Promise<EmailTrace | undefined> {
  const [row] = await sql<{ requestId: string | null; clientIp: string | null }[]>`
    SELECT request_id, client_ip FROM outbox_events WHERE id = ${id}
  `
  if (!row || (row.requestId === null && row.clientIp === null)) return undefined
  return { requestId: row.requestId ?? undefined, ip: row.clientIp ?? undefined }
}
