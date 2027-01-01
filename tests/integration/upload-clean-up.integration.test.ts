/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { cleanUpAttachments } from "@server/attachments/cleanup.ts"
import { cleanupSteps } from "@server/jobs/cleanup.ts"
import { PostgresNoteRepository } from "@server/notes/postgres-note-repository.ts"
import { wipeDatabase } from "../../apps/worker/demo/wipe.ts"
import { team, withSchema } from "./group-team.ts"

/**
 * The nightly clean-up and uploads whose file was moved to its final key with no row written, or
 * whose save answered with an error: a file no row uses is deleted, and a file a row uses never is.
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`); it fails
 * when they are missing rather than skipping.
 */

/** One row of the upload ledger, with its times as hours before now. */
async function upload(
  sql: postgres.Sql,
  userId: number,
  row: { kind?: string; recordId?: string; created?: number; settled?: number | null } = {},
): Promise<string> {
  const id = uuidV7()
  const { kind = null, recordId = null, created = 30, settled = 30 } = row
  await sql`
    INSERT INTO file_uploads (
      id, record_kind, record_id, user_id, staging_key, name, content_type, size_bytes,
      created_at, settled_at
    ) VALUES (
      ${id}, ${kind}, ${recordId}, ${userId}, ${`uploads/tmp/${id}`}, 'scan.pdf',
      'application/pdf', 100, now() - make_interval(hours => ${created}),
      now() - make_interval(hours => ${settled})
    )
  `
  return id
}

/** A group with a note, and ways to leave an upload with or without the row that uses it. */
async function setUp(sql: postgres.Sql) {
  await sql`DELETE FROM file_uploads`
  await sql`DELETE FROM file_deletions`
  const members = await team(sql)
  const note = (await new PostgresNoteRepository(sql).create(
    { groupId: members.groupId, id: uuidV7(), title: `Trip`, body: `` },
    members.owner,
    null,
  )).note
  const onNote = { kind: `note`, recordId: note.id }
  const attach = async (userId: number) => {
    const id = await upload(sql, userId, onNote)
    await sql`
      INSERT INTO note_attachments (
        id, note_id, object_key, name, content_type, size_bytes, created_by_user_id
      ) VALUES (
        ${id}, ${note.id}, ${`attachments/${id}`}, 'scan.pdf', 'application/pdf', 100, ${userId}
      )
    `
    return id
  }
  const deleted: string[] = []
  const cleanUp = async () => {
    deleted.length = 0
    await cleanUpAttachments(sql, {
      delete: (key) => {
        deleted.push(key)
        return Promise.resolve()
      },
      deleteOlderThan: () => Promise.resolve(0),
    })
    return [...deleted].sort()
  }
  const ledger = async () =>
    (await sql<{ id: string }[]>`SELECT id FROM file_uploads`).map((row) => row.id).sort()
  return { ...members, note, onNote, attach, cleanUp, ledger }
}

Deno.test("the nightly clean-up and uploads with no row", async (t) => {
  await withSchema(async (sql) => {
    await t.step("a moved file that never got its row is deleted, once", async () => {
      const { onNote, editor, cleanUp, ledger } = await setUp(sql)
      const attachment = await upload(sql, editor, onNote)
      const picture = await upload(sql, editor)

      expect(await cleanUp()).toEqual([`attachments/${attachment}`, `pictures/${picture}`])
      expect(await ledger()).toEqual([])
      expect(await cleanUp()).toEqual([])
    })

    await t.step("a file whose row uses it is kept, a trashed record's too", async () => {
      const { attach, note, editor, cleanUp, ledger } = await setUp(sql)
      await attach(editor)
      const picture = await upload(sql, editor)
      await sql`
        UPDATE users SET picture_id = ${picture}, picture_type = 'image/webp', picture_state = 1
        WHERE id = ${editor}
      `

      expect(await cleanUp()).toEqual([])
      await attach(editor)
      await sql`UPDATE notes SET deleted_at = now() WHERE id = ${note.id}`
      expect(await cleanUp()).toEqual([])
      expect(await ledger()).toEqual([])
    })

    await t.step("an upload confirmed a minute ago is kept, however long it waited", async () => {
      const { onNote, editor, cleanUp, ledger } = await setUp(sql)
      const id = await upload(sql, editor, { ...onNote, created: 25, settled: 0 })

      expect(await cleanUp()).toEqual([])
      expect(await ledger()).toEqual([id])
    })

    await t.step("an old upload that was never confirmed is forgotten, nothing more", async () => {
      const { onNote, editor, cleanUp, ledger } = await setUp(sql)
      await upload(sql, editor, { ...onNote, settled: null })
      await upload(sql, editor, { settled: null })

      expect(await cleanUp()).toEqual([])
      expect(await ledger()).toEqual([])
    })

    await t.step("an upload of a kind the clean-up does not know is not deleted", async () => {
      const { editor, cleanUp, ledger } = await setUp(sql)
      await upload(sql, editor, { kind: `ghost`, recordId: uuidV7() })

      expect(await cleanUp()).toEqual([])
      expect(await ledger()).toEqual([])
    })

    await t.step(
      "with storage off, cleanUpAttachments forgets stale and deleted-account rows and queues orphans without draining them",
      async () => {
        const { onNote, editor, onlyHere, ledger } = await setUp(sql)
        const staleUnsettled = await upload(sql, editor, { ...onNote, settled: null })
        const staleSettled = await upload(sql, editor, onNote)
        const fresh = await upload(sql, editor, { ...onNote, created: 0, settled: null })
        const deletedAccount = await upload(sql, onlyHere, { ...onNote, created: 0, settled: null })
        await sql`DELETE FROM auth_users WHERE id = ${onlyHere}`

        const result = await cleanUpAttachments(sql, null)
        expect(result).toEqual({ uploads: 3, staging: 0, deleted: 0 })
        const remaining = await ledger()
        expect(remaining).toEqual([fresh])
        expect(remaining).not.toContain(staleUnsettled)
        expect(remaining).not.toContain(staleSettled)
        expect(remaining).not.toContain(deletedAccount)

        const queued = (await sql<{ objectKey: string }[]>`
          SELECT object_key FROM file_deletions
        `).map((row) => row.objectKey)
        expect(queued).toEqual([`attachments/${staleSettled}`])
      },
    )

    await t.step(
      "with storage off, the cleanupSteps attachments step forgets stale and deleted-account rows and logs the count",
      async () => {
        const { onNote, editor, onlyHere, ledger } = await setUp(sql)
        await upload(sql, editor, { ...onNote, settled: null })
        const fresh = await upload(sql, editor, { ...onNote, created: 0, settled: null })
        await upload(sql, onlyHere, { ...onNote, created: 0, settled: null })
        await sql`DELETE FROM auth_users WHERE id = ${onlyHere}`

        const lines: string[] = []
        const step = cleanupSteps(sql, null, (line) => lines.push(line)).find(([name]) =>
          name === "clean up attachments"
        )
        expect(step).toBeDefined()
        await step![1]()

        expect(await ledger()).toEqual([fresh])
        expect(lines).toEqual([
          "Forgot 2 upload(s), deleted 0 staging object(s) and 0 queued file(s)",
        ])
      },
    )

    await t.step(
      "a deleted account's stranded file is deleted at once, its saved file in a group kept",
      async () => {
        const { onNote, attach, onlyHere, cleanUp, ledger } = await setUp(sql)
        const saved = await attach(onlyHere)
        const stranded = await upload(sql, onlyHere, { ...onNote, created: 0, settled: 0 })

        await sql`DELETE FROM auth_users WHERE id = ${onlyHere}`

        expect(await cleanUp()).toEqual([`attachments/${stranded}`])
        expect(await ledger()).toEqual([])
        expect(await sql`SELECT 1 FROM note_attachments WHERE id = ${saved}`).toHaveLength(1)
      },
    )

    await t.step("the demo's wipe queues the file of every confirmed upload", async () => {
      const { onNote, editor } = await setUp(sql)
      const attachment = await upload(sql, editor, onNote)
      const picture = await upload(sql, editor)
      const waiting = await upload(sql, editor, { settled: null })

      await wipeDatabase(sql)

      const rows = await sql<{ objectKey: string }[]>`SELECT object_key FROM file_deletions`
      const queued = rows.map((row) => row.objectKey)
      expect(queued).toContain(`attachments/${attachment}`)
      expect(queued).toContain(`pictures/${picture}`)
      expect(queued).not.toContain(`pictures/${waiting}`)
    })
  })
})
