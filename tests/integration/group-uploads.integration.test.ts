import { expect } from "@std/expect"
import type postgres from "postgres"
import { PlanError } from "@domain/billing"
import {
  GROUP_EXPORT_FORMAT,
  GROUP_EXPORT_VERSION,
  GROUP_IMPORT_MAX_BYTES,
  GROUP_IMPORT_PART_BYTES,
  GroupError,
  GroupImportError,
} from "@domain/groups"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { removeOldGroupImportUploads } from "@server/groups/purge-import-uploads.ts"
import { PostgresGroupPorter } from "@server/groups/postgres-group-porter.ts"
import { PostgresGroupUploads } from "@server/groups/postgres-group-uploads.ts"
import { jobParts, PostgresJobUploads } from "@server/imports/postgres-import-parts.ts"
import type { PortableAggregate } from "@server/groups/portable.ts"
import { PORTABLE_AGGREGATES } from "@server/db/db-base.ts"
import { insertUser, withSchema } from "./group-team.ts"

/**
 * The import of a file uploaded in parts, against a real Postgres. Needs `DB_*`
 * (`test:integration:throwaway`); it fails when they are missing.
 */

const NO_CAP = { maxNotes: null }
const at = "2026-10-01T09:00:00.000Z"
const TAG_ID = uuidV7()

/** A file of `count` notes of 6 KiB each, all tagged, with the notes before the tags. */
function exportFile(count: number, last: Record<string, unknown> = {}): Uint8Array {
  const notes = Array.from({ length: count }, (_, index) => ({
    id: uuidV7(),
    title: `Note ${index}`,
    body: "x".repeat(6 * 1024),
    tagIds: [TAG_ID],
    createdAt: at,
    updatedAt: at,
    ...(index === count - 1 && last),
  }))
  const tags = [{ id: TAG_ID, name: "home", color: "#b91c1c", createdAt: at, updatedAt: at }]
  return new TextEncoder().encode(JSON.stringify({
    format: GROUP_EXPORT_FORMAT,
    version: GROUP_EXPORT_VERSION,
    exportedAt: at,
    group: { name: "Home", description: "", color: null, emoji: null },
    aggregates: { notes, tags },
  }))
}

async function upload(uploads: PostgresGroupUploads, userId: number, file: Uint8Array) {
  const { id, partBytes } = await uploads.start(userId, file.length)
  for (let part = 0; part * partBytes < file.length; part++) {
    await uploads.putPart(
      userId,
      id,
      part,
      file.subarray(part * partBytes, (part + 1) * partBytes),
    )
  }
  return id
}

const written = async (sql: postgres.Sql) => {
  const [row] = await sql<Record<string, number>[]>`
    SELECT
      (SELECT count(*) FROM groups)::int AS groups,
      (SELECT count(*) FROM notes)::int AS notes,
      (SELECT count(*) FROM tags)::int AS tags,
      (SELECT count(*) FROM note_tags)::int AS links,
      (SELECT count(*) FROM group_import_uploads WHERE result IS NOT NULL)::int AS results
  `
  return { ...row }
}
const NOTHING = { groups: 0, notes: 0, tags: 0, links: 0, results: 0 }

const run = (uploads: PostgresGroupUploads, userId: number, uploadId: string) =>
  uploads.importUpload({ uploadId, name: null }, userId, NO_CAP)

/** Reads a job upload in the transaction that claims it, as an import does. */
const readJob = (
  sql: postgres.Sql,
  jobs: PostgresJobUploads,
  userId: number,
  uploadId: string,
  consume: (parts: AsyncGenerator<Uint8Array>) => Promise<void>,
) =>
  sql.begin(async (tx) => {
    const byteSize = await jobs.claim(tx, userId, uploadId)
    await consume(jobParts(tx, userId, uploadId, byteSize))
  })

const reasonOf = (promise: Promise<unknown>) =>
  promise.then(() => "done", (error) => (error as GroupError).code)

Deno.test("a group export over 5 MiB restores note bodies and tag links", async () => {
  await withSchema(async (sql) => {
    const userId = await insertUser(sql)
    const uploads = new PostgresGroupUploads(sql, PORTABLE_AGGREGATES)
    const source = await run(uploads, userId, await upload(uploads, userId, exportFile(900)))
    const porter = new PostgresGroupPorter(sql, PORTABLE_AGGREGATES)
    const file = await porter.exportGroup(source.group.id, userId)
    let text = ""
    for await (const chunk of file.chunks) text += chunk
    const bytes = new TextEncoder().encode(text)
    expect(bytes.length).toBeGreaterThan(GROUP_IMPORT_MAX_BYTES)

    const id = await upload(uploads, userId, bytes)
    const preview = await uploads.check(userId, id, NO_CAP)
    const copy = await run(uploads, userId, id)
    expect(copy.parts).toEqual(preview.parts)
    expect(copy.group.id).not.toBe(source.group.id)
    const [{ count }] = await sql`
      SELECT count(DISTINCT n.id)::int AS count FROM notes n
      JOIN note_tags nt ON nt.note_id = n.id
      JOIN tags t ON t.id = nt.tag_id AND t.group_id = n.group_id
      WHERE n.group_id = ${copy.group.id} AND n.body = repeat('x', 6144) AND t.name = 'home'
    `
    expect(count).toBe(900)
  })
})

Deno.test("a file over 5 MiB is uploaded, checked and imported once, tags linked", async () => {
  await withSchema(async (sql) => {
    const userId = await insertUser(sql)
    const uploads = new PostgresGroupUploads(sql, PORTABLE_AGGREGATES)
    const file = exportFile(1_100)
    expect(file.length).toBeGreaterThan(6 * GROUP_IMPORT_PART_BYTES)
    const id = await upload(uploads, userId, file)

    const summary = await uploads.check(userId, id, NO_CAP)
    expect(summary.parts.map((part) => [part.kind, part.count])).toEqual([
      ["notes", 1_100],
      ["tags", 1],
    ])
    expect(await written(sql)).toEqual(NOTHING)

    const both = await Promise.allSettled([run(uploads, userId, id), run(uploads, userId, id)])
    expect(both.map((one) => one.status)).toEqual(["fulfilled", "rejected"])
    const again = await run(uploads, userId, id)
    const [first] = both as PromiseFulfilledResult<typeof again>[]
    expect(JSON.parse(JSON.stringify(again))).toEqual(JSON.parse(JSON.stringify(first.value)))
    expect(await uploads.finished(userId, id)).toEqual(again)
    expect(await reasonOf(uploads.putPart(userId, id, 0, file))).toBe("IMPORT_UPLOAD_FINISHED")
    expect(await written(sql)).toEqual({
      groups: 1,
      notes: 1_100,
      tags: 1,
      links: 1_100,
      results: 1,
    })
    const [{ count }] = await sql`SELECT count(*)::int AS count FROM group_import_upload_parts`
    expect(count).toBe(0)
  })
})

Deno.test("a retried preview reads no parts, freezes the file and still checks caps at import", async () => {
  await withSchema(async (sql, queries) => {
    const userId = await insertUser(sql)
    const uploads = new PostgresGroupUploads(sql, PORTABLE_AGGREGATES)
    const file = exportFile(2)
    const id = await upload(uploads, userId, file)
    const summary = await uploads.check(userId, id, NO_CAP)
    const start = queries.length
    expect(await uploads.check(userId, id, NO_CAP)).toEqual(summary)
    expect(queries.slice(start).some((query) => query.includes("group_import_upload_parts"))).toBe(
      false,
    )
    expect(await reasonOf(uploads.putPart(userId, id, 0, exportFile(2)))).toBe("INVALID_REQUEST")
    await expect(uploads.importUpload({ uploadId: id, name: null }, userId, { maxNotes: 1 }))
      .rejects.toThrow(PlanError)
    expect(await written(sql)).toEqual(NOTHING)
    expect((await run(uploads, userId, id)).parts).toEqual(summary.parts)
  })
})

Deno.test("job parts replay over 5 MiB twice in order, one query per requested part", async () => {
  await withSchema(async (sql, queries) => {
    const owner = await insertUser(sql)
    const jobs = new PostgresJobUploads(sql)
    const { id, partBytes } = await jobs.start(owner, 5 * GROUP_IMPORT_PART_BYTES + 1)
    await jobs.putPart(owner, id, 5, Uint8Array.of(99))
    await jobs.putPart(owner, id, 5, Uint8Array.of(5))
    expect(await reasonOf(readJob(sql, jobs, owner, id, async () => {}))).toBe(
      "IMPORT_UPLOAD_INCOMPLETE",
    )
    for (let index = 4; index >= 0; index--) {
      await jobs.putPart(owner, id, index, new Uint8Array(partBytes).fill(index))
    }
    for (let pass = 0; pass < 2; pass++) {
      const start = queries.length
      await readJob(sql, jobs, owner, id, async (parts) => {
        let index = 0
        for await (const part of parts) {
          expect(queries.slice(start).filter((q) => q.includes("SELECT parts.data")).length)
            .toBe(index + 1)
          expect(part.length).toBe(index === 5 ? 1 : partBytes)
          expect(part.every((byte) => byte === index)).toBe(true)
          index++
        }
        expect(index).toBe(6)
      })
    }
    expect(await written(sql)).toEqual(NOTHING)
  })
})

Deno.test("job parts and group uploads coexist and reject other owners and purposes", async () => {
  await withSchema(async (sql) => {
    const owner = await insertUser(sql)
    const stranger = await insertUser(sql)
    const jobs = new PostgresJobUploads(sql)
    const groups = new PostgresGroupUploads(sql, PORTABLE_AGGREGATES)
    const file = exportFile(1)
    const groupId = await upload(groups, owner, file)
    const { id } = await jobs.start(owner, file.length)
    await jobs.putPart(owner, id, 0, file)
    for (const [user, key] of [[stranger, id], [owner, groupId]] as const) {
      expect(await reasonOf(readJob(sql, jobs, user, key, async () => {}))).toBe("UPLOAD_NOT_FOUND")
      expect(await reasonOf(jobs.putPart(user, key, 0, file))).toBe("UPLOAD_NOT_FOUND")
      await jobs.remove(user, key)
    }
    expect(await reasonOf(groups.finished(owner, id))).toBe("UPLOAD_NOT_FOUND")
    expect(await reasonOf(groups.check(owner, id, NO_CAP))).toBe("UPLOAD_NOT_FOUND")
    expect(await reasonOf(run(groups, owner, id))).toBe("UPLOAD_NOT_FOUND")
    expect(await reasonOf(groups.putPart(owner, id, 0, file))).toBe("UPLOAD_NOT_FOUND")
    await groups.remove(owner, id)
    await groups.check(owner, groupId, NO_CAP)
    await groups.start(owner, 1)
    await readJob(sql, jobs, owner, id, async (parts) => {
      expect(new Uint8Array((await parts.next()).value)).toEqual(file)
    })
    expect(await written(sql)).toEqual(NOTHING)
  })
})

Deno.test("job parts stay locked during reads and survive a failed reader until expiry", async () => {
  await withSchema(async (sql) => {
    const owner = await insertUser(sql)
    const jobs = new PostgresJobUploads(sql)
    const { id } = await jobs.start(owner, 1)
    await jobs.putPart(owner, id, 0, Uint8Array.of(7))
    await sql`UPDATE group_import_uploads SET updated_at = now() - interval '25 hours'`
    await expect(readJob(sql, jobs, owner, id, async (parts) => {
      expect(await reasonOf(jobs.start(owner, 1))).toBe("IMPORT_BUSY")
      expect(await reasonOf(jobs.putPart(owner, id, 0, Uint8Array.of(8)))).toBe("IMPORT_BUSY")
      expect(await removeOldGroupImportUploads(sql)).toBe(0)
      expect((await parts.next()).value[0]).toBe(7)
      throw new Error("reader failed")
    })).rejects.toThrow("reader failed")
    await readJob(sql, jobs, owner, id, async (parts) => {
      expect((await parts.next()).value[0]).toBe(7)
    })
    expect(await removeOldGroupImportUploads(sql)).toBe(1)
    expect(await sql`SELECT part FROM group_import_upload_parts`).toHaveLength(0)
  })
})

Deno.test("cancelling a job upload removes its parts", async () => {
  await withSchema(async (sql) => {
    const owner = await insertUser(sql)
    const jobs = new PostgresJobUploads(sql)
    const { id } = await jobs.start(owner, 1)
    await jobs.putPart(owner, id, 0, Uint8Array.of(1))
    await jobs.remove(owner, id)
    expect(await reasonOf(readJob(sql, jobs, owner, id, async () => {}))).toBe("UPLOAD_NOT_FOUND")
    expect(await sql`SELECT part FROM group_import_upload_parts`).toHaveLength(0)
  })
})

Deno.test("part storage refuses empty files and invalid indexes or lengths", async () => {
  await withSchema(async (sql) => {
    const owner = await insertUser(sql)
    const uploads = new PostgresGroupUploads(sql, PORTABLE_AGGREGATES)
    for (const size of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
      expect(await reasonOf(uploads.start(owner, size))).toBe("INVALID_REQUEST")
    }
    const { id, partBytes } = await uploads.start(owner, GROUP_IMPORT_PART_BYTES + 1)
    for (const index of [-1, 0.5, 2, NaN]) {
      expect(await reasonOf(uploads.putPart(owner, id, index, new Uint8Array(partBytes))))
        .toBe("INVALID_REQUEST")
    }
    for (const length of [0, 2, partBytes]) {
      expect(await reasonOf(uploads.putPart(owner, id, 1, new Uint8Array(length))))
        .toBe("INVALID_REQUEST")
    }
  })
})

Deno.test("an upload can hold the last part of a file with the largest safe size", async () => {
  await withSchema(async (sql) => {
    const userId = await insertUser(sql)
    const uploads = new PostgresGroupUploads(sql, PORTABLE_AGGREGATES)
    const size = Number.MAX_SAFE_INTEGER
    const { id, partBytes } = await uploads.start(userId, size)
    await uploads.putPart(
      userId,
      id,
      Math.floor(size / partBytes),
      new Uint8Array(size % partBytes),
    )
    expect(await reasonOf(uploads.check(userId, id, NO_CAP))).toBe("IMPORT_UPLOAD_INCOMPLETE")
  })
})

Deno.test("two processes importing one upload at once make one group", async () => {
  await withSchema(async (sql) => {
    const userId = await insertUser(sql)
    const uploads = new PostgresGroupUploads(sql, PORTABLE_AGGREGATES)
    const id = await upload(uploads, userId, exportFile(1))
    // The other process's transaction, holding the row as an import does.
    await sql.begin(async (other) => {
      await other`SELECT id FROM group_import_uploads WHERE id = ${id} FOR UPDATE`
      expect(await reasonOf(uploads.check(userId, id, NO_CAP))).toBe("IMPORT_BUSY")
      expect(await reasonOf(uploads.putPart(userId, id, 0, exportFile(1)))).toBe("IMPORT_BUSY")
      expect(await reasonOf(run(uploads, userId, id))).toBe("IMPORT_BUSY")
    })
    // The busy flag is free again.
    await run(uploads, userId, id)
    expect((await written(sql)).groups).toBe(1)
  })
})

Deno.test("a bad last note or a failure in the last batch writes nothing and keeps the upload", async () => {
  await withSchema(async (sql) => {
    const userId = await insertUser(sql)
    const uploads = new PostgresGroupUploads(sql, PORTABLE_AGGREGATES)
    const bad = await upload(uploads, userId, exportFile(1_100, { title: 5 }))
    await expect(run(uploads, userId, bad)).rejects.toThrow(GroupImportError)
    expect(await written(sql)).toEqual(NOTHING)

    const good = await upload(uploads, userId, exportFile(1_100))
    let calls = 0
    const failing = new PostgresGroupUploads(
      sql,
      PORTABLE_AGGREGATES.map((aggregate): PortableAggregate =>
        aggregate.kind !== "notes" ? aggregate : {
          ...aggregate,
          async write(transaction, entries, context) {
            const ids = await aggregate.write(transaction, entries, context)
            if (++calls === 2) await transaction`SELECT 1 / 0`
            return ids
          },
        }
      ),
    )
    await expect(run(failing, userId, good)).rejects.toThrow("division by zero")
    expect(calls).toBe(2)
    expect(await written(sql)).toEqual(NOTHING)
    await run(uploads, userId, good)
    expect((await written(sql)).notes).toBe(1_100)
  })
})

Deno.test("another person's upload does not exist, and a wrong part is refused", async () => {
  await withSchema(async (sql) => {
    const owner = await insertUser(sql)
    const stranger = await insertUser(sql)
    const uploads = new PostgresGroupUploads(sql, PORTABLE_AGGREGATES)
    const file = exportFile(1)
    const id = await upload(uploads, owner, file)

    for (
      const attempt of [
        () => uploads.putPart(stranger, id, 0, file),
        () => uploads.check(stranger, id, NO_CAP),
        () => uploads.finished(stranger, id),
        () => run(uploads, stranger, id),
        () => uploads.check(owner, "nonsense", NO_CAP),
      ]
    ) expect(await reasonOf(attempt())).toBe("UPLOAD_NOT_FOUND")
    await uploads.remove(stranger, id)

    expect(await reasonOf(uploads.putPart(owner, id, 0, file.subarray(1)))).toBe("INVALID_REQUEST")
    expect(await reasonOf(uploads.putPart(owner, id, 1, file))).toBe("INVALID_REQUEST")
    await uploads.check(owner, id, NO_CAP)
  })
})

Deno.test("cleanup skips locked uploads and waits a day after each part, preview and import", async () => {
  await withSchema(async (sql) => {
    const userId = await insertUser(sql)
    const uploads = new PostgresGroupUploads(sql, PORTABLE_AGGREGATES)
    const first = await upload(uploads, userId, exportFile(1))
    const file = exportFile(1)
    const { id } = await uploads.start(userId, file.length)
    expect(await reasonOf(uploads.finished(userId, first))).toBe("UPLOAD_NOT_FOUND")
    expect(await reasonOf(uploads.check(userId, id, NO_CAP))).toBe("IMPORT_UPLOAD_INCOMPLETE")

    expect(await removeOldGroupImportUploads(sql)).toBe(0)
    const age = () => sql`UPDATE group_import_uploads SET updated_at = now() - interval '25 hours'`
    await age()
    await uploads.putPart(userId, id, 0, file)
    expect(await removeOldGroupImportUploads(sql)).toBe(0)
    await age()
    await uploads.check(userId, id, NO_CAP)
    expect(await removeOldGroupImportUploads(sql)).toBe(0)
    await age()
    const result = await run(uploads, userId, id)
    expect(await removeOldGroupImportUploads(sql)).toBe(0)
    expect((await uploads.finished(userId, id))?.group.id).toBe(result.group.id)
    await age()
    await sql.begin(async (other) => {
      await other`SELECT id FROM group_import_uploads WHERE id = ${id} FOR UPDATE`
      expect(await removeOldGroupImportUploads(sql)).toBe(0)
    })
    expect(await removeOldGroupImportUploads(sql)).toBe(1)
  })
})
