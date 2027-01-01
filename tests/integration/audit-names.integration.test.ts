/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { ADMIN_FILE_DOWNLOADED_KIND, ADMIN_FILE_OPENED_KIND, UserRole } from "@domain/identity"
import { attachmentEvents, type PendingAttachmentUpload } from "@domain/attachments"
import { NOTE_EVENTS } from "@domain/notes"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { PostgresAttachmentRepository } from "@server/attachments/postgres-attachment-repository.ts"
import { AdminGroupActOutcome, adminGroupRows } from "@server/groups/admin-groups.ts"
import { noteAttachmentKind } from "@server/notes/attachment-kind.ts"
import { PostgresNoteRepository } from "@server/notes/postgres-note-repository.ts"
import { auditRows, operatorUser, team, withSchema } from "./group-team.ts"

/**
 * The activity log keeps the first 100 characters of a title or a name. A cut that leaves half an
 * emoji makes Postgres refuse the row, and with it the whole action.
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`). It fails when
 * they are missing rather than skipping.
 */

/** The emoji is the 100th character and the 100th and 101st UTF-16 units. */
const NAME = `${`a`.repeat(99)}😀tail`
const KEPT = `${`a`.repeat(99)}😀`

const ADDED = attachmentEvents(`note`).added
const REMOVED = attachmentEvents(`note`).removed

/** The `details` of the group's one audit row of `kind`. */
async function details(sql: postgres.Sql, groupId: string, kind: string) {
  const rows = await auditRows(sql, groupId, kind)
  expect(rows.length).toBe(1)
  return rows[0].details
}

Deno.test(`creating, deleting and restoring a note keeps an emoji title whole in the log`, async () => {
  await withSchema(async (sql) => {
    const { groupId, owner } = await team(sql)
    const notes = new PostgresNoteRepository(sql)
    const id = uuidV7()
    const { note } = await notes.create({ groupId, id, title: NAME, body: `` }, owner, null)
    await notes.delete({ groupId, id, expectedVersion: note.version }, owner)
    await notes.restore({ groupId, id }, owner, null)

    for (const kind of [NOTE_EVENTS.created, NOTE_EVENTS.deleted, NOTE_EVENTS.restored]) {
      expect((await details(sql, groupId, kind)).title).toBe(KEPT)
    }
  })
})

Deno.test(`adding and removing a file keeps an emoji name and title whole in the log`, async () => {
  await withSchema(async (sql) => {
    const { groupId, owner } = await team(sql)
    const notes = new PostgresNoteRepository(sql)
    // The long title arrives by an edit, which logs nothing, so the file's rows are the first cut.
    const { note } = await notes.create(
      { groupId, id: uuidV7(), title: `Trip`, body: `` },
      owner,
      null,
    )
    await notes.update(
      { groupId, id: note.id, title: NAME, body: ``, expectedVersion: note.version },
      owner,
    )
    const attachments = new PostgresAttachmentRepository(sql, noteAttachmentKind, [
      noteAttachmentKind,
    ])
    const id = uuidV7()
    const upload: PendingAttachmentUpload = {
      id,
      recordId: note.id,
      userId: owner,
      stagingKey: `uploads/tmp/${id}`,
      name: NAME,
      contentType: `application/pdf`,
      size: 100,
    }
    const caps = { maxFiles: null, maxBytes: null, maxPerRecord: 10 }
    await sql`
      INSERT INTO file_uploads (
        id, record_kind, record_id, user_id, staging_key, name, content_type, size_bytes,
        settled_at
      ) VALUES (
        ${upload.id}, 'note', ${upload.recordId}, ${upload.userId}, ${upload.stagingKey},
        ${upload.name}, ${upload.contentType}, ${upload.size}, now()
      )
    `
    await attachments.add(groupId, upload, `attachments/${id}`, caps, owner)
    await attachments.remove(groupId, id, owner)

    for (const kind of [ADDED, REMOVED]) {
      expect(await details(sql, groupId, kind)).toMatchObject({ name: KEPT, title: KEPT })
    }
  })
})

Deno.test(`renaming a group to and from an emoji name keeps it whole in the log`, async () => {
  await withSchema(async (sql) => {
    const { repository, groupId, owner } = await team(sql)
    // 100 characters, a legal group name, and 101 UTF-16 units.
    await repository.rename(groupId, KEPT, owner)
    await repository.rename(groupId, `Team`, owner)

    const rows = await auditRows(sql, groupId, `group.renamed`)
    expect(rows.map((row) => row.details)).toEqual([
      { from: `Team`, to: KEPT },
      { from: KEPT, to: `Team` },
    ])
  })
})

Deno.test(`an operator opens, downloads and removes a file with an emoji name`, async () => {
  await withSchema(async (sql) => {
    const { groupId, owner } = await team(sql)
    const [noteId, fileId] = [uuidV7(), uuidV7()]
    // Inserted directly, so the operator's rows are the first to cut the name.
    await sql`
      INSERT INTO notes (id, group_id, title, body, change_sequence)
      VALUES (${noteId}, ${groupId}, 'Trip', '', 1)
    `
    await sql`
      INSERT INTO note_attachments (
        id, note_id, object_key, name, content_type, size_bytes, created_by_user_id
      ) VALUES (
        ${fileId}, ${noteId}, ${`attachments/${fileId}`}, ${NAME}, 'application/pdf', 100, ${owner}
      )
    `
    const operator = { id: await operatorUser(sql, UserRole.OPERATOR), role: UserRole.OPERATOR }
    const rows = adminGroupRows(sql)
    const file = (await rows.file(groupId, fileId))!

    await rows.recordFileAccess(operator, groupId, file, `open`, null)
    await rows.recordFileAccess(operator, groupId, file, `download`, null)
    expect(await rows.removeFile(operator, groupId, fileId)).toBe(AdminGroupActOutcome.Done)

    for (const kind of [ADMIN_FILE_OPENED_KIND, ADMIN_FILE_DOWNLOADED_KIND, REMOVED]) {
      expect((await details(sql, groupId, kind)).name).toBe(KEPT)
    }
  })
})
