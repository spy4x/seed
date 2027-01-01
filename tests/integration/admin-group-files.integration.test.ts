/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import {
  ADMIN_AUDIT_NO_FILTER,
  ADMIN_FILE_DOWNLOADED_KIND,
  ADMIN_FILE_OPENED_KIND,
  UserRole,
} from "@domain/identity"
import { listAdminAudit } from "@server/auth/admin-audit.ts"
import { writeAuditEvent } from "@server/groups/audit.ts"
import { PostgresGroupActivityRepository } from "@server/groups/postgres-activity-repository.ts"
import {
  AdminGroupActOutcome,
  adminGroupRows,
  OPERATOR_DETAIL,
} from "@server/groups/admin-groups.ts"
import { operatorUser, team, withSchema } from "./group-team.ts"

/**
 * The operator area's group files against a real Postgres built from schema.sql: the file list's
 * names, notes, search and paging, an operator's removal of a file, and the audit rows of an
 * operator's open or download.
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`). It fails when
 * they are missing rather than skipping.
 */

/** Text that must never leave the API: every string written inside the group carries it. */
const SECRET = `TOP-SECRET`

/** The grace days of a past-due subscription the plan reads pass in. */
const GRACE_DAYS = 3

Deno.test(`an operator sees a group's files with their names and notes, searches and pages them, and removes one, from the trash too`, async () => {
  await withSchema(async (sql) => {
    const { groupId, owner, editor } = await team(sql)
    const operator = { id: await operatorUser(sql, UserRole.OPERATOR), role: UserRole.OPERATOR }
    const live = uuidV7()
    const trashed = uuidV7()
    await sql`
      INSERT INTO notes (id, group_id, title, body, change_sequence, deleted_at) VALUES
        (${live}, ${groupId}, 'Trip receipts', ${`${SECRET} body`}, 1, NULL),
        (${trashed}, ${groupId}, 'Taxes', ${`${SECRET} old`}, 2, now())
    `
    const [first, second] = [uuidV7(), uuidV7()]
    await sql`
      INSERT INTO note_attachments (
        id, note_id, object_key, name, content_type, size_bytes, created_by_user_id, created_at
      ) VALUES
        (${first}, ${live}, ${`attachments/${first}`}, 'Receipt-March.pdf', 'application/pdf', 700,
          ${editor}, now() - interval '1 hour'),
        (${second}, ${trashed}, ${`attachments/${second}`}, 'IMG_0001.png', 'image/png', 300,
          ${owner}, now())
    `
    const rows = adminGroupRows(sql)
    const every = { query: ``, page: 1 }

    const files = await rows.files(groupId, every, 25)
    expect(JSON.stringify(files)).not.toContain(SECRET)
    expect(
      files?.files.map((
        file,
      ) => [file.id, file.name, file.kind, file.recordTitle, file.recordDeleted]),
    ).toEqual([
      [second, `IMG_0001.png`, `note`, `Taxes`, true],
      [first, `Receipt-March.pdf`, `note`, `Trip receipts`, false],
    ])
    expect(files?.files.map((file) => file.uploader?.id)).toEqual([owner, editor])
    expect([files?.total, files?.all, files?.bytes]).toEqual([2, 2, 1000])
    expect((await rows.find(groupId, GRACE_DAYS))?.counts).toMatchObject({
      files: 2,
      fileBytes: 1000,
    })

    // Any part of the name, any case; a pattern character matches only itself.
    const found = await rows.files(groupId, { query: `receipt`, page: 1 }, 25)
    expect(found?.files.map((file) => file.id)).toEqual([first])
    expect([found?.total, found?.all, found?.bytes]).toEqual([1, 2, 1000])
    expect((await rows.files(groupId, { query: `%`, page: 1 }, 25))?.total).toBe(0)
    expect((await rows.files(groupId, { query: `_0001`, page: 1 }, 25))?.total).toBe(1)
    // One file a page: the second page holds the older file.
    const older = await rows.files(groupId, { query: ``, page: 2 }, 1)
    expect(older?.files.map((file) => file.id)).toEqual([first])
    expect(older?.total).toBe(2)

    expect(await rows.removeFile(operator, groupId, second)).toBe(AdminGroupActOutcome.Done)
    expect(await rows.removeFile(operator, groupId, second)).toBe(AdminGroupActOutcome.NotFound)
    expect(await rows.removeFile(operator, uuidV7(), first)).toBe(AdminGroupActOutcome.NotFound)
    const [audit] = await sql<{ actorUserId: number; details: Record<string, unknown> }[]>`
      SELECT actor_user_id, details FROM audit_events
      WHERE group_id = ${groupId} AND event_kind = 'note.attachment.removed'
    `
    expect(audit.actorUserId).toBe(operator.id)
    expect(audit.details[OPERATOR_DETAIL]).toBe(1)
    const queued =
      await sql`SELECT 1 FROM file_deletions WHERE object_key = ${`attachments/${second}`}`
    expect(queued).toHaveLength(1)

    await sql`UPDATE groups SET deleted_at = now() WHERE id = ${groupId}`
    expect(await rows.removeFile(operator, groupId, first)).toBe(AdminGroupActOutcome.GroupDeleted)
    expect((await rows.files(groupId, every, 25))?.total).toBe(1)
    expect(await rows.files(uuidV7(), every, 25)).toBe(null)
  })
})

Deno.test(`a file is found only through its own group, and an operator's open or download is audited outside the group's activity`, async () => {
  await withSchema(async (sql) => {
    const { groupId, owner } = await team(sql)
    const other = await team(sql)
    const operator = { id: await operatorUser(sql, UserRole.OPERATOR), role: UserRole.OPERATOR }
    const noteId = uuidV7()
    const fileId = uuidV7()
    await sql`
      INSERT INTO notes (id, group_id, title, body, change_sequence)
      VALUES (${noteId}, ${groupId}, 'Trip', '', 1)
    `
    await sql`
      INSERT INTO note_attachments (
        id, note_id, object_key, name, content_type, size_bytes, created_by_user_id
      ) VALUES (${fileId}, ${noteId}, ${`attachments/${fileId}`}, 'IMG_0001.png', 'image/png', 300,
        ${owner})
    `
    const rows = adminGroupRows(sql)

    expect(await rows.file(other.groupId, fileId)).toBe(null)
    expect(await rows.file(groupId, uuidV7())).toBe(null)
    const file = await rows.file(groupId, fileId)
    expect(file).toEqual({
      id: fileId,
      name: `IMG_0001.png`,
      contentType: `image/png`,
      objectKey: `attachments/${fileId}`,
      kind: `note`,
      recordId: noteId,
    })

    const before = (await rows.find(groupId, GRACE_DAYS))!
    await rows.recordFileAccess(operator, groupId, file!, `open`, uuidV7())
    await rows.recordFileAccess(operator, groupId, file!, `download`, uuidV7())

    const audits = await sql<
      { kind: string; actorUserId: number; details: Record<string, unknown> }[]
    >`
      SELECT event_kind AS kind, actor_user_id, details FROM audit_events
      WHERE group_id = ${groupId} AND event_kind LIKE 'operator.%' ORDER BY id
    `
    expect(audits.map((row) => [row.kind, row.actorUserId, row.details.name])).toEqual([
      [ADMIN_FILE_OPENED_KIND, operator.id, `IMG_0001.png`],
      [ADMIN_FILE_DOWNLOADED_KIND, operator.id, `IMG_0001.png`],
    ])
    expect(audits.every((row) => row.details[OPERATOR_DETAIL] === 1)).toBe(true)

    // The operator area's audit log names the file and the group.
    const log = await listAdminAudit(sql, ADMIN_AUDIT_NO_FILTER, 10, null)
    expect(log.entries.slice(0, 2).map((entry) => [entry.event, entry.fileName, entry.group?.id]))
      .toEqual([
        [`activity:${ADMIN_FILE_DOWNLOADED_KIND}`, `IMG_0001.png`, groupId],
        [`activity:${ADMIN_FILE_OPENED_KIND}`, `IMG_0001.png`, groupId],
      ])
    // A read changes nothing in the group: not its activity, not its last activity.
    const after = (await rows.find(groupId, GRACE_DAYS))!
    expect(after.activity).toEqual(before.activity)
    expect(after.group.lastActivityAt).toBe(before.group.lastActivityAt)
    const members = await new PostgresGroupActivityRepository(sql).list(groupId, { limit: 50 })
    expect(members.events.map((event) => event.kind)).not.toContain(ADMIN_FILE_OPENED_KIND)
    expect(members.events.map((event) => event.kind)).not.toContain(ADMIN_FILE_DOWNLOADED_KIND)
  })
})

Deno.test(`an operator's repeated file read under one request id writes one audit row`, async () => {
  await withSchema(async (sql) => {
    const { groupId, owner } = await team(sql)
    const operator = { id: await operatorUser(sql, UserRole.OPERATOR), role: UserRole.OPERATOR }
    const other = { id: await operatorUser(sql, UserRole.OPERATOR), role: UserRole.OPERATOR }
    const noteId = uuidV7()
    await sql`
      INSERT INTO notes (id, group_id, title, body, change_sequence)
      VALUES (${noteId}, ${groupId}, 'Trip', '', 1)
    `
    const files = []
    // https://github.com/spy4x/seed/issues/2514: two attachments on one note can share a name.
    for (const name of [`a.png`, `a.png`]) {
      const id = uuidV7()
      await sql`
        INSERT INTO note_attachments (
          id, note_id, object_key, name, content_type, size_bytes, created_by_user_id
        ) VALUES (${id}, ${noteId}, ${`attachments/${id}`}, ${name}, 'image/png', 300, ${owner})
      `
      files.push((await adminGroupRows(sql).file(groupId, id))!)
    }
    const [a, b] = files
    const rows = adminGroupRows(sql)
    const once = uuidV7()
    const count = async (kind: string) =>
      (await sql`SELECT 1 FROM audit_events WHERE group_id = ${groupId} AND event_kind = ${kind}`)
        .length

    // The same download arriving twice, as Chromium sends it, and even at the same moment.
    await rows.recordFileAccess(operator, groupId, a, `download`, once)
    await Promise.all([
      rows.recordFileAccess(operator, groupId, a, `download`, once),
      rows.recordFileAccess(operator, groupId, a, `download`, once),
    ])
    expect(await count(ADMIN_FILE_DOWNLOADED_KIND)).toBe(1)

    // A new id is a new download; so is the same id for an open, another file or another operator.
    await rows.recordFileAccess(operator, groupId, a, `download`, uuidV7())
    expect(await count(ADMIN_FILE_DOWNLOADED_KIND)).toBe(2)
    await rows.recordFileAccess(operator, groupId, a, `open`, once)
    expect(await count(ADMIN_FILE_OPENED_KIND)).toBe(1)
    await rows.recordFileAccess(operator, groupId, b, `download`, once)
    const reads = await sql`
      SELECT details->>'fileId' AS file_id FROM audit_events
      WHERE actor_user_id = ${operator.id} AND request_id = ${once}
        AND event_kind = ${ADMIN_FILE_DOWNLOADED_KIND}
      ORDER BY id
    `
    expect(reads.map((row) => row.fileId)).toEqual([a.id, b.id])
    await rows.recordFileAccess(other, groupId, a, `download`, once)
    expect(await count(ADMIN_FILE_DOWNLOADED_KIND)).toBe(4)

    // Without an id nothing counts as a repeat.
    await rows.recordFileAccess(operator, groupId, a, `download`, null)
    await rows.recordFileAccess(operator, groupId, a, `download`, null)
    expect(await count(ADMIN_FILE_DOWNLOADED_KIND)).toBe(6)

    // Any other audit kind keeps every row, whatever request id it carries.
    for (let i = 0; i < 2; i++) {
      await writeAuditEvent(sql, {
        eventKind: `note.attachment.removed`,
        actorId: operator.id,
        groupId,
        requestId: once,
        entityType: `note`,
        entityId: noteId,
        details: { fileId: a.id, name: `a.png`, [OPERATOR_DETAIL]: 1 },
      })
    }
    expect(await count(`note.attachment.removed`)).toBe(2)
  })
})
