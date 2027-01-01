/**
 * The worker's side of a person's data export (docs/data-export.md): building the ZIP,
 * storing it, telling the person, and deleting the file when its days are over.
 *
 * @module
 */

import type postgres from "postgres"
import { Zip, ZipDeflate } from "fflate"
import type { EmailSender } from "@spy4x/email/sender"
import { type CsvColumn, csvHeaderRow, csvRow } from "@spy4x/platform/universal/csv"
import { ONE_DAY_IN_MILLISECONDS } from "@spy4x/platform/universal/time-constants"
import { DATA_EXPORT_KEEP_DAYS } from "@domain/identity"
import { NotificationKind } from "@domain/notifications"
import { DATA_EXPORT_EXPIRE_JOB, DATA_EXPORT_PREFIX, dataExportKey } from "../auth/data-export.ts"
import type { ServerFiles } from "../files/files.ts"
import { dataExportReadyMail, type MailBrand } from "../mail/mail.ts"
import { readMailReader } from "../mail/reader.ts"
import { createNotification } from "../notifications/create-notification.ts"
import { DATA_EXPORT_SECTIONS, type DataExportSection } from "./data-export-sections.ts"
import { enqueueJob, type JobHandler } from "./jobs.ts"

export { DATA_EXPORT_BUILD_JOB, DATA_EXPORT_EXPIRE_JOB } from "../auth/data-export.ts"

/** The job that mails the person that the file is ready. Its `aboutId` is the export's id. */
export const DATA_EXPORT_MAIL_JOB = `account.data-export-mail`

/** The JSON file's `format`, so a reader knows what it holds. */
export const DATA_EXPORT_FORMAT = `seed.data-export`

/** Rows read from the database per round trip: the export never holds a whole table. */
const CURSOR_ROWS = 500

const README = `Your data, as this app keeps it.

data.json holds everything in one file. Each CSV file holds one kind of row: the same rows as the
section of data.json with its name. Dates and times are ISO 8601 in UTC. CSV files are UTF-8 with a
header row.
`

/** The README's part about notes, only in a file that holds them. */
const README_NOTES = `
Notes and tags are the ones you created in the groups you belong to. Other people's notes, and
their names and addresses, are not here.
`

/** The README's part about tags, in a file that holds tags but no notes (`NOTES=false`). */
const README_TAGS = `
Tags are the ones you created in the groups you belong to.
`

/** A cell as the export writes it: an ISO 8601 date, a JSON text for an object, or the value. */
function plain(value: unknown): string | number | boolean | null | object {
  if (value === null || value === undefined) return null
  if (value instanceof Date) return value.toISOString()
  if (typeof value === `bigint`) return value.toString()
  return value as string | number | boolean | object
}

/** One row with exactly the section's columns, in its order. */
function pick(section: DataExportSection, row: postgres.Row): Record<string, unknown> {
  return Object.fromEntries(section.columns.map((column) => {
    const value = row[column]
    if (value !== null && section.jsonColumns?.includes(column)) return [column, JSON.parse(value)]
    return [column, plain(value)]
  }))
}

function csvColumns(section: DataExportSection): CsvColumn<Record<string, unknown>>[] {
  return section.columns.map((column) => ({
    key: column,
    header: column,
    format: (value) =>
      value === null ? `` : typeof value === `object` ? JSON.stringify(value) : String(value),
  }))
}

/**
 * Streams user `userId`'s export as ZIP chunks into `write`: `README.txt`, `data.json` with every
 * section, and one CSV file per section. Every section is read twice, for the JSON and for its CSV
 * file, inside one read-only repeatable-read transaction, so both copies show the same moment. Rows
 * come by cursor and compressed chunks are flushed to `write` after each batch, so the export never
 * holds the whole ZIP in memory twice (and with a streaming store, never holds more than one upload
 * part). Returns the total byte count written.
 */
export async function writeDataExport(
  sql: postgres.Sql,
  userId: number,
  now: Date,
  write: (chunk: Uint8Array) => void | Promise<void>,
  sections: readonly DataExportSection[] = DATA_EXPORT_SECTIONS,
): Promise<number> {
  let pending: Uint8Array[] = []
  let failure: Error | null = null
  let totalBytes = 0
  const zip = new Zip((error, chunk) => {
    if (error) failure = error
    else if (chunk.length > 0) pending.push(chunk)
  })
  const flush = async () => {
    if (failure) throw failure
    if (pending.length === 0) return
    const batch = pending
    pending = []
    for (const chunk of batch) {
      totalBytes += chunk.length
      await write(chunk)
    }
  }
  const encoder = new TextEncoder()
  const file = (name: string) => {
    const entry = new ZipDeflate(name, { level: 6 })
    entry.mtime = now
    zip.add(entry)
    return {
      write: (text: string) => entry.push(encoder.encode(text)),
      end: () => entry.push(new Uint8Array(0), true),
    }
  }

  const readme = file(`README.txt`)
  readme.write(README)
  const holds = (name: string) => sections.some((section) => section.name === name)
  if (holds(`notes`)) readme.write(README_NOTES)
  else if (holds(`tags`)) readme.write(README_TAGS)
  readme.end()
  await flush()

  await sql.begin(`ISOLATION LEVEL REPEATABLE READ READ ONLY`, async (tx) => {
    const json = file(`data.json`)
    json.write(
      `{"format":${JSON.stringify(DATA_EXPORT_FORMAT)},"version":1,` +
        `"exportedAt":${JSON.stringify(now.toISOString())},"sections":{`,
    )
    for (const [index, section] of sections.entries()) {
      json.write(`${index === 0 ? `` : `,`}${JSON.stringify(section.name)}:[`)
      let first = true
      for await (const rows of section.rows(tx, userId).cursor(CURSOR_ROWS)) {
        for (const row of rows) {
          json.write(`${first ? `` : `,`}${JSON.stringify(pick(section, row))}`)
          first = false
        }
        await flush()
      }
      json.write(`]`)
    }
    json.write(`}}\n`)
    json.end()
    await flush()

    for (const section of sections) {
      const columns = csvColumns(section)
      const csv = file(`${section.name}.csv`)
      csv.write(`\uFEFF${csvHeaderRow(columns)}\r\n`)
      for await (const rows of section.rows(tx, userId).cursor(CURSOR_ROWS)) {
        for (const row of rows) csv.write(`${csvRow(columns, pick(section, row))}\r\n`)
        await flush()
      }
      csv.end()
      await flush()
    }
  })
  zip.end()
  await flush()
  return totalBytes
}

/**
 * Builds user `userId`'s export as ZIP bytes into one growable buffer (never holding a chunk list
 * alongside a second full copy). Prefer {@link writeDataExport} when streaming straight to storage.
 */
export async function buildDataExport(
  sql: postgres.Sql,
  userId: number,
  now: Date,
  sections: readonly DataExportSection[] = DATA_EXPORT_SECTIONS,
): Promise<Uint8Array> {
  let buffer = new ArrayBuffer(64 * 1024)
  let view = new Uint8Array(buffer)
  let length = 0
  await writeDataExport(
    sql,
    userId,
    now,
    (chunk) => {
      if (chunk.length === 0) return
      const needed = length + chunk.length
      if (needed > buffer.byteLength) {
        let next = buffer.byteLength
        while (next < needed) next *= 2
        buffer = buffer.transfer(next)
        view = new Uint8Array(buffer)
      }
      view.set(chunk, length)
      length = needed
    },
    sections,
  )
  return new Uint8Array(buffer.transfer(length))
}

/** What the build job needs. */
export interface DataExportJobDeps {
  sql: postgres.Sql
  /** `null` when the worker has no file store settings: the job fails and is retried. */
  files: ServerFiles | null
  now?: () => Date
  /** What the file holds (`dataExportSectionsOf`); every section when left out. */
  sections?: readonly DataExportSection[]
}

/**
 * Builds the export the job names and stores it, then, in one transaction, marks it ready, tells
 * the person in the inbox, and queues the mail and the file's deletion. An export that is gone (the
 * account was deleted), already ready, or superseded by a newer request does nothing, so a retried
 * job after a re-ask never stores a second file; a build superseded or deleted while uploading
 * drops the file it just wrote.
 */
export function dataExportBuildJob(deps: DataExportJobDeps): JobHandler {
  const now = deps.now ?? (() => new Date())
  return async (event) => {
    const id = event.aggregateId
    const [row] = await deps.sql<{
      userId: number
      readyAt: Date | null
      superseded: boolean
    }[]>`
      SELECT
        user_id AS "userId",
        ready_at AS "readyAt",
        EXISTS (
          SELECT 1 FROM data_exports newer
          WHERE newer.user_id = data_exports.user_id
            AND (newer.requested_at, newer.id) > (data_exports.requested_at, data_exports.id)
        ) AS superseded
      FROM data_exports
      WHERE id = ${id}
    `
    if (!row || row.readyAt) return
    const key = dataExportKey(id)
    if (row.superseded) {
      if (deps.files) await deps.files.delete(key)
      return
    }
    if (!deps.files) throw new Error(`the worker has no file store settings`)
    const at = now()
    const sizeBytes = deps.files.putStream
      ? await deps.files.putStream(
        key,
        async (push) => {
          await writeDataExport(deps.sql, row.userId, at, push, deps.sections)
        },
        `application/zip`,
      )
      : await (async () => {
        const bytes = await buildDataExport(deps.sql, row.userId, at, deps.sections)
        await deps.files!.put(key, bytes)
        return bytes.length
      })()
    const expiresAt = new Date(at.getTime() + DATA_EXPORT_KEEP_DAYS * ONE_DAY_IN_MILLISECONDS)
    let dropUploaded = false
    await deps.sql.begin(async (tx) => {
      await tx`SELECT 1 FROM users WHERE id = ${row.userId} FOR UPDATE`
      const [current] = await tx<{ readyAt: Date | null; superseded: boolean }[]>`
        SELECT
          ready_at AS "readyAt",
          EXISTS (
            SELECT 1 FROM data_exports newer
            WHERE newer.user_id = data_exports.user_id
              AND (newer.requested_at, newer.id) > (data_exports.requested_at, data_exports.id)
          ) AS superseded
        FROM data_exports
        WHERE id = ${id}
        FOR UPDATE
      `
      if (!current || current.superseded) {
        dropUploaded = true
        return
      }
      if (current.readyAt) return
      await tx`
        UPDATE data_exports
        SET ready_at = ${at}, expires_at = ${expiresAt}, size_bytes = ${sizeBytes}
        WHERE id = ${id}
      `
      await createNotification(tx, {
        userId: row.userId,
        kind: NotificationKind.DataExportReady,
        payload: { expiresAt: expiresAt.toISOString() },
        link: `/profile/account`,
      })
      await enqueueJob(tx, DATA_EXPORT_MAIL_JOB, id, { inMs: 0 })
      await enqueueJob(tx, DATA_EXPORT_EXPIRE_JOB, id, { at: expiresAt })
    })
    if (dropUploaded) await deps.files.delete(key)
  }
}

/** What the ready mail job needs. */
export interface DataExportMailDeps {
  sql: postgres.Sql
  /** `null` when mail is off: nothing is sent. */
  sender: EmailSender | null
  brand: MailBrand
  /** Told when a send fails or there is no proven address; gets no address. */
  log: (line: string) => void
}

/**
 * Mails the person's first proven address that their export is ready, while it still is. An
 * address nobody proved gets nothing, as for the account mails; the inbox notice still tells them.
 * A failed send throws, so the job is retried.
 */
export function dataExportMailJob(deps: DataExportMailDeps): JobHandler {
  return async (event) => {
    if (!deps.sender) return
    const [found] = await deps.sql<{ expiresAt: Date; email: string | null; userId: number }[]>`
      SELECT data_exports.expires_at, data_exports.user_id AS "userId", (
        SELECT auth_keys.proven_email FROM auth_keys
        WHERE auth_keys.user_id = data_exports.user_id AND auth_keys.proven_email IS NOT NULL
        ORDER BY auth_keys.id
        LIMIT 1
      ) AS email
      FROM data_exports
      WHERE data_exports.id = ${event.aggregateId} AND data_exports.expired_at IS NULL
        AND data_exports.expires_at > now()
    `
    if (!found) return
    if (!found.email) {
      deps.log(`warn: a data export mail was not sent: the account has no proven address`)
      return
    }
    const result = await deps.sender.send(
      dataExportReadyMail(deps.brand, {
        to: found.email,
        expiresAt: found.expiresAt,
        reader: await readMailReader(deps.sql, found.userId),
      }),
    )
    if (!result.ok) {
      deps.log(`error: a data export mail was not sent and will be retried`)
      throw new Error(`data export mail not sent`)
    }
  }
}

/**
 * Deletes the export's file and marks the row expired. The key is deleted even when the row is
 * gone, so a deleted account's file goes on time too.
 */
export function dataExportExpireJob(deps: DataExportJobDeps): JobHandler {
  return async (event) => {
    if (!deps.files) throw new Error(`the worker has no file store settings`)
    await deps.files.delete(dataExportKey(event.aggregateId))
    await deps.sql`
      UPDATE data_exports SET expired_at = now()
      WHERE id = ${event.aggregateId} AND expired_at IS NULL
    `
  }
}

/**
 * The nightly safety net: deletes every export file older than its days and a day more, and marks
 * the rows past `expires_at` expired. It catches a file whose expiry job was lost, such as after
 * the public demo's wipe. Without a file store it does nothing.
 */
export async function removeExpiredDataExports(
  sql: postgres.Sql,
  files: ServerFiles | null,
  now: Date = new Date(),
): Promise<number> {
  if (!files) return 0
  const removed = await files.deleteOlderThan(
    DATA_EXPORT_PREFIX,
    new Date(now.getTime() - (DATA_EXPORT_KEEP_DAYS + 1) * ONE_DAY_IN_MILLISECONDS),
  )
  await sql`
    UPDATE data_exports SET expired_at = now()
    WHERE expired_at IS NULL AND expires_at <= ${now}
  `
  return removed
}
