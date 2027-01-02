import { expect } from "@std/expect"
import type postgres from "postgres"
import { GROUP_IMPORT_PART_BYTES, GroupRole } from "@domain/groups"
import {
  IMPORT_FILE_MAX_BYTES,
  IMPORT_PENDING_BYTES_MAX,
  IMPORT_PENDING_MAX,
  ImportCancelCommand,
  ImportCheckQuery,
  ImportCommitCommand,
  ImportCreateCommand,
  ImportGetQuery,
  ImportOptionsCommand,
  ImportStatus,
  importUpload,
  ImportUploadCompleteCommand,
  ImportUploadDeleteCommand,
  ImportUploadPartCommand,
  ImportUploadStartCommand,
} from "@domain/imports"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { removeOldGroupImportUploads } from "@server/groups/purge-import-uploads.ts"
import { importKind, needsInput } from "@server/imports/import-kind.ts"
import { deleteStaleImports, importCommitJob, importReadJob } from "@server/imports/import-jobs.ts"
import { NOTE_IMPORT_MAX_ROWS, noteImportKind } from "@server/notes/note-import.ts"
import { team, withSchema } from "./group-team.ts"
import { actor, csv, handlers, job, KINDS, NO_BILLING } from "./import-helpers.ts"

/**
 * An import whose file was sent in parts, through the handlers and jobs against a real Postgres.
 * Needs `DB_*` (`test:integration:throwaway`); it fails when they are missing.
 */

const MAPPING = { title: 0, body: 1 }
const ROWS = NOTE_IMPORT_MAX_ROWS + 1_000

/** A notes CSV over every cap of a whole file; `last` is its last line. */
function largeFile(last = `Last,end`): Uint8Array {
  const body = `é`.repeat(500)
  const lines = Array.from({ length: ROWS - 1 }, (_, index) => `Note ${index},"${body}\n${index}"`)
  const file = new TextEncoder().encode(`title,body\n${lines.join(`\n`)}\n${last}\n`)
  expect(file.length).toBeGreaterThan(IMPORT_FILE_MAX_BYTES)
  return file
}

/** One person's imports in one group, in the steps the API takes. */
function person(sql: postgres.Sql, groupId: string, userId: number, kinds = KINDS) {
  const api = handlers(sql, kinds)
  const who = { actor: actor(userId), groupId }
  const target = { ...who, kind: `notes`, fileName: `notes.csv` }
  const steps = {
    api,
    start: (byteSize: number) =>
      api.startUpload(new ImportUploadStartCommand({ ...target, byteSize })),
    put: (uploadId: string, part: number, bytes: Uint8Array) =>
      api.putPart(new ImportUploadPartCommand({ ...who, uploadId, part, bytes })),
    complete: (uploadId: string) =>
      api.completeUpload(new ImportUploadCompleteCommand({ ...target, uploadId })),
    drop: (uploadId: string) =>
      api.deleteUpload(new ImportUploadDeleteCommand({ ...who, uploadId })),
    get: (importId: string) => api.get(new ImportGetQuery({ ...who, importId })),
    check: (importId: string, mapping: Record<string, number> = MAPPING) =>
      api.check(new ImportCheckQuery({ ...who, importId, mapping })),
    commit: (importId: string, mapping: Record<string, number> = MAPPING, keep?: number[]) =>
      api.commit(new ImportCommitCommand({ ...who, importId, mapping, keep })),
    cancel: (importId: string) => api.cancel(new ImportCancelCommand({ ...who, importId })),
    async send(file: Uint8Array) {
      const { id, partBytes } = await steps.start(file.length)
      for (let part = 0; part * partBytes < file.length; part++) {
        await steps.put(id, part, file.subarray(part * partBytes, (part + 1) * partBytes))
      }
      return id
    },
    /** Sends `file` and runs its read job: the import, read. */
    async read(file: Uint8Array) {
      const id = await steps.send(file)
      await steps.complete(id)
      await importReadJob(sql, kinds)(job(id))
      return await steps.get(id)
    },
  }
  return steps
}

const codeOf = (promise: Promise<unknown>) =>
  promise.then(() => `done`, (error) => (error as { code: string }).code)

const counts = async (sql: postgres.Sql) => {
  const [row] = await sql<Record<string, number>[]>`
    SELECT (SELECT count(*) FROM notes)::int AS notes,
      (SELECT count(*) FROM imports)::int AS imports,
      (SELECT count(*) FROM import_records)::int AS records,
      (SELECT count(*) FROM group_import_upload_parts)::int AS parts,
      (SELECT count(*) FROM outbox_events WHERE event_kind = 'imports.read')::int AS jobs
  `
  return { ...row }
}

Deno.test("import uploads: a notes file over every cap is checked and saved once, one part per query", async () => {
  await withSchema(async (sql, queries) => {
    const { groupId, editor } = await team(sql)
    const own = person(sql, groupId, editor)
    const file = largeFile(`,No title`)
    const read = await own.read(file)
    expect(read).toMatchObject({
      status: ImportStatus.READY,
      rowCount: ROWS,
      fileSize: file.length,
      preview: { columns: [`title`, `body`], mapping: MAPPING },
    })
    expect(read.preview?.sample).toHaveLength(20)
    const [{ stored }] = await sql`SELECT count(file)::int AS stored FROM imports`
    expect(stored).toBe(0)

    const start = queries.length
    const checked = await own.check(read.id)
    expect(checked).toMatchObject({ rowCount: ROWS, valid: ROWS - 1, withErrors: 1 })
    expect(checked.rows[0].row).toBe(ROWS)
    const partReads = queries.slice(start).filter((query) => query.includes(`SELECT parts.data`))
    // One part for its byte-order mark, then the file twice: for its encoding and for its rows.
    expect(partReads.length).toBe(1 + 2 * Math.ceil(file.length / GROUP_IMPORT_PART_BYTES))

    const beforeSave = queries.length
    await own.commit(read.id)
    expect(queries.slice(beforeSave).some((query) => query.includes(`parts.data`))).toBe(false)
    const save = importCommitJob(sql, NO_BILLING)
    await save(job(read.id))
    await save(job(read.id))
    expect(await own.get(read.id)).toMatchObject({
      status: ImportStatus.COMMITTED,
      savedCount: ROWS - 1,
      errorCount: 1,
      skippedCount: 0,
    })
    expect(await counts(sql)).toMatchObject({ notes: ROWS - 1, records: ROWS - 1, parts: 0 })

    // Every batch took its own sequences, and the group's counter is past them all.
    const [pages] = await sql<{ widest: number; past: boolean }[]>`
      SELECT max(size)::int AS widest,
        max(change_sequence) < (SELECT next_change_sequence FROM groups WHERE id = ${groupId}) AS past
      FROM (SELECT change_sequence, count(*) AS size FROM notes GROUP BY change_sequence) AS pages
    `
    expect({ ...pages }).toEqual({ widest: 25, past: true })
  })
})

Deno.test("import uploads: a fault in the last batch rolls every batch back, and the retry saves once", async () => {
  await withSchema(async (sql) => {
    const { groupId, editor } = await team(sql)
    const own = person(sql, groupId, editor)
    const read = await own.read(largeFile())
    await own.commit(read.id)
    let batches = 0
    const failing = importKind({
      ...noteImportKind,
      commit: async (tx, values, context) => {
        const ids = await noteImportKind.commit(tx, values, context)
        if (++batches === 6) throw new Error(`lost the database`)
        return ids
      },
    })
    await expect(importCommitJob(sql, { ...NO_BILLING, kinds: [failing] })(job(read.id)))
      .rejects.toThrow(`lost the database`)
    expect(batches).toBe(6)
    expect(await counts(sql)).toMatchObject({ notes: 0, records: 0 })
    await importCommitJob(sql, NO_BILLING)(job(read.id))
    expect(await counts(sql)).toMatchObject({ notes: ROWS, records: ROWS, parts: 0 })
  })
})

Deno.test("import uploads: a file malformed at its end fails in words, writes no note and frees its parts", async () => {
  await withSchema(async (sql) => {
    const { groupId, editor } = await team(sql)
    const read = await person(sql, groupId, editor).read(largeFile(`Last,"open`))
    expect(read.status).toBe(ImportStatus.FAILED)
    expect(read.failure).toContain(`never closed`)
    expect(await counts(sql)).toMatchObject({ notes: 0, parts: 0 })
  })
})

Deno.test("import uploads: titles repeated in one file are all saved, and a second file skips them", async () => {
  await withSchema(async (sql) => {
    const { groupId, editor } = await team(sql)
    const own = person(sql, groupId, editor)
    const file = csv(...Array.from({ length: 1_500 }, (_, index) => `T${index % 1_000}`))
    const first = await own.read(file)
    await own.commit(first.id)
    await importCommitJob(sql, NO_BILLING)(job(first.id))
    expect(await own.get(first.id)).toMatchObject({ savedCount: 1_500, skippedCount: 0 })

    const second = await own.read(file)
    expect((await own.check(second.id)).reviews?.every(({ skip }) => skip !== null)).toBe(true)
    await own.commit(second.id, MAPPING, [1_200])
    await importCommitJob(sql, NO_BILLING)(job(second.id))
    expect(await own.get(second.id)).toMatchObject({ savedCount: 1, skippedCount: 1_499 })
  })
})

Deno.test("import uploads: missing parts start no job, and completing twice makes one import", async () => {
  await withSchema(async (sql) => {
    const { groupId, editor } = await team(sql)
    const own = person(sql, groupId, editor)
    const bytes = new Uint8Array(GROUP_IMPORT_PART_BYTES + 1).fill(65)
    const { id, partBytes } = await own.start(bytes.length)
    await own.put(id, 1, bytes.subarray(partBytes))
    expect(await codeOf(own.complete(id))).toBe(`IMPORT_UPLOAD_INCOMPLETE`)
    expect(await counts(sql)).toMatchObject({ imports: 0, jobs: 0 })

    await own.put(id, 0, bytes.subarray(0, partBytes))
    const both = await Promise.all([own.complete(id), own.complete(id)])
    const again = await own.complete(id)
    expect([...both, again].map((one) => one.id)).toEqual([id, id, id])
    expect(await counts(sql)).toMatchObject({ imports: 1, jobs: 1 })

    // The import has the file now: no part, no new upload and no delete of the upload changes it.
    expect(await codeOf(own.put(id, 1, Uint8Array.of(66)))).toBe(`UPLOAD_NOT_FOUND`)
    await own.drop(id)
    await own.start(1)
    expect((await counts(sql)).parts).toBe(2)
  })
})

Deno.test("import uploads: only the uploader completes, where their role allows, and a cancelled upload never does", async () => {
  await withSchema(async (sql) => {
    const { groupId, owner, editor } = await team(sql)
    const own = person(sql, groupId, editor)
    const other = person(sql, groupId, owner)
    const file = csv(`Milk`)
    const id = await own.send(file)
    expect(await codeOf(other.complete(id))).toBe(`UPLOAD_NOT_FOUND`)
    expect(await codeOf(other.put(id, 0, file))).toBe(`UPLOAD_NOT_FOUND`)
    await other.drop(id)
    expect(await codeOf(person(sql, uuidV7(), editor).complete(id))).toBe(`GROUP_NOT_FOUND`)
    await sql`
      UPDATE group_members SET role = ${GroupRole.VIEWER}
      WHERE group_id = ${groupId} AND user_id = ${editor}
    `
    expect(await codeOf(own.complete(id))).toBe(`ROLE_INSUFFICIENT`)
    await sql`
      UPDATE group_members SET role = ${GroupRole.EDITOR}
      WHERE group_id = ${groupId} AND user_id = ${editor}
    `
    await own.drop(id)
    expect(await codeOf(own.complete(id))).toBe(`UPLOAD_NOT_FOUND`)
    expect(await codeOf(own.complete(`nonsense`))).toBe(`UPLOAD_NOT_FOUND`)
    expect(await counts(sql)).toMatchObject({ imports: 0, jobs: 0, parts: 0 })

    const read = await own.read(file)
    expect(await codeOf(other.complete(read.id))).toBe(`UPLOAD_NOT_FOUND`)
    await own.cancel(read.id)
    expect(await codeOf(own.complete(read.id))).toBe(`UPLOAD_NOT_FOUND`)
    expect(await counts(sql)).toMatchObject({ imports: 0, parts: 0 })
  })
})

Deno.test("import uploads: a mapping past the file's widest row is refused by a check and a save", async () => {
  await withSchema(async (sql) => {
    const { groupId, editor } = await team(sql)
    const own = person(sql, groupId, editor)
    const read = await own.read(new TextEncoder().encode(`title\nA\nB,wide\n`))
    await own.check(read.id, { title: 0, body: 1 })
    for (const mapping of [{ title: 2 }, { body: 0 }] as Record<string, number>[]) {
      expect(await codeOf(own.check(read.id, mapping))).toBe(`INVALID_REQUEST`)
      expect(await codeOf(own.commit(read.id, mapping))).toBe(`INVALID_REQUEST`)
    }
  })
})

Deno.test("import uploads: they count towards the group's waiting imports, not their bytes", async () => {
  await withSchema(async (sql) => {
    const { groupId, editor } = await team(sql)
    const own = person(sql, groupId, editor)
    const ids: string[] = []
    for (let index = 0; index < IMPORT_PENDING_MAX; index++) {
      ids.push(await own.send(csv(`N${index}`)))
      await own.complete(ids[index])
    }
    await sql`UPDATE imports SET file_size = 3000000000`
    expect((await own.get(ids[0])).fileSize).toBe(3_000_000_000)
    const late = await own.send(new Uint8Array(IMPORT_PENDING_BYTES_MAX + 1))
    expect(await codeOf(own.complete(late))).toBe(`UPLOADS_PENDING`)
    await sql`DELETE FROM imports WHERE id = ${ids[0]}`
    const whole = await own.api.create(
      new ImportCreateCommand({
        actor: actor(editor),
        groupId,
        kind: `notes`,
        fileName: `notes.csv`,
        file: await importUpload(csv(`Whole`)),
      }),
    )
    expect(whole.status).toBe(ImportStatus.READING)
    await sql`DELETE FROM imports WHERE id = ${whole.id}`
    expect((await own.complete(late)).id).toBe(late)
  })
})

Deno.test("import uploads: nightly cleanup keeps a claimed upload until its import goes", async () => {
  await withSchema(async (sql) => {
    const { groupId, editor } = await team(sql)
    const own = person(sql, groupId, editor)
    const read = await own.read(csv(`Milk`))
    await own.send(csv(`Unfinished`))
    await sql`UPDATE group_import_uploads SET updated_at = now() - interval '25 hours'`
    expect(await removeOldGroupImportUploads(sql)).toBe(1)
    expect((await own.check(read.id)).valid).toBe(1)
    await sql`UPDATE imports SET created_at = now() - interval '25 hours'`
    expect(await deleteStaleImports(sql)).toBe(1)
    expect(await counts(sql)).toMatchObject({ imports: 0, parts: 0 })
  })
})

Deno.test("import uploads: a read that asks for input keeps its parts and reads them again with the answer", async () => {
  await withSchema(async (sql) => {
    const { groupId, editor } = await team(sql)
    const asking = importKind({
      ...noteImportKind,
      readStream: (open, context) =>
        context.options === null
          ? Promise.resolve(needsInput(`header`))
          : noteImportKind.readStream!(open, context),
    })
    const own = person(sql, groupId, editor, [asking])
    const asked = await own.read(csv(`Milk`))
    expect(asked).toMatchObject({ status: ImportStatus.NEEDS_INPUT, input: { reason: `header` } })
    await own.api.options(
      new ImportOptionsCommand({
        actor: actor(editor),
        groupId,
        importId: asked.id,
        options: { header: `false` },
      }),
    )
    await importReadJob(sql, [asking])(job(asked.id))
    expect(await own.get(asked.id)).toMatchObject({ status: ImportStatus.READY, rowCount: 2 })
  })
})
