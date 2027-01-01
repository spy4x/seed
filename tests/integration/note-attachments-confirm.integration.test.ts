/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { GroupRole } from "@domain/groups"
import {
  ATTACHMENT_UPLOAD_BUDGET,
  AttachmentConfirmCommand,
  AttachmentSignCommand,
} from "@domain/attachments"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { StorageError } from "@spy4x/server/storage"
import { PostgresAttachmentRepository } from "@server/attachments/postgres-attachment-repository.ts"
import { cleanUpAttachments } from "@server/attachments/cleanup.ts"
import { createFileStore, type ObjectStore } from "@server/files/files.ts"
import { noteAttachmentKind } from "@server/notes/attachment-kind.ts"
import { PostgresNoteRepository } from "@server/notes/postgres-note-repository.ts"
import {
  createAttachmentConfirmHandler,
  createAttachmentSignHandler,
} from "../../apps/api/features/attachments/attachments.ts"
import { team, withSchema } from "./group-team.ts"

async function queued(sql: postgres.Sql): Promise<string[]> {
  return (await sql<{ objectKey: string }[]>`SELECT object_key FROM file_deletions`)
    .map((row) => row.objectKey).sort()
}

Deno.test(`note attachment confirm clean-up against Postgres`, async (t) => {
  await withSchema(async (sql) => {
    await t.step(
      `a store failure after the copy in attachment confirm queues the copied object for clean-up (#1602)`,
      async () => {
        await sql`DELETE FROM file_deletions`
        const members = await team(sql)
        const notes = new PostgresNoteRepository(sql)
        const attachments = new PostgresAttachmentRepository(sql, noteAttachmentKind, [
          noteAttachmentKind,
        ])
        const note = (await notes.create(
          { groupId: members.groupId, id: uuidV7(), title: `Trip`, body: `` },
          members.owner,
          null,
        )).note
        const objects = new Map<string, { bytes: Uint8Array; contentType: string }>()
        let downAfterCopy = false
        const store = {
          presignPut: (_bucket: string, key: string) =>
            Promise.resolve(`https://files.example.test/${key}`),
          head: (_bucket: string, key: string) => {
            if (downAfterCopy) {
              return Promise.reject(new StorageError(`request_failed`, `head failed`))
            }
            const found = objects.get(key)
            return Promise.resolve(
              found ? { size: found.bytes.length, contentType: found.contentType } : null,
            )
          },
          copy: (_bucket: string, from: string, to: string) => {
            const found = objects.get(from)!
            objects.set(to, { ...found, bytes: found.bytes.slice() })
            downAfterCopy = true
            return Promise.resolve()
          },
          delete: (_bucket: string, key: string) => {
            if (downAfterCopy) {
              return Promise.reject(new StorageError(`request_failed`, `delete failed`))
            }
            objects.delete(key)
            return Promise.resolve()
          },
        } as unknown as ObjectStore
        const files = createFileStore(store, store, `files`)
        const dependencies = {
          kinds: [noteAttachmentKind],
          attachments: () => attachments,
          files,
          groups: { roleOf: () => Promise.resolve(GroupRole.EDITOR) },
          plans: {
            of: () =>
              Promise.resolve({
                limits: { maxAttachments: null, storageBytes: null } as never,
                rules: { maxFileBytes: 2 * 1024 * 1024, maxPerRecord: 10 },
              }),
          },
          budget: ATTACHMENT_UPLOAD_BUDGET,
        }
        const sign = createAttachmentSignHandler(dependencies)
        const confirm = createAttachmentConfirmHandler(dependencies)
        const actor = { userId: members.editor } as never
        const pdf = new TextEncoder().encode(`%PDF-1.7\n`)
        const signed = await sign(
          new AttachmentSignCommand({
            kind: `note`,
            actor,
            groupId: members.groupId,
            recordId: note.id,
            name: `scan.pdf`,
            contentType: `application/pdf`,
            size: pdf.length,
          }),
        )
        const stagingKey = new URL(signed.url).pathname.slice(1)
        objects.set(stagingKey, { bytes: pdf, contentType: `application/pdf` })

        await expect(
          confirm(
            new AttachmentConfirmCommand({
              kind: `note`,
              actor,
              groupId: members.groupId,
              id: signed.id,
            }),
          ),
        ).rejects.toBeInstanceOf(StorageError)

        const key = `attachments/${signed.id}`
        expect(await attachments.list(members.groupId, note.id)).toEqual([])
        expect(objects.has(key)).toBe(true)
        expect(await queued(sql)).toEqual([key])

        downAfterCopy = false
        const cleaned = await cleanUpAttachments(sql, {
          delete: (objectKey) => {
            objects.delete(objectKey)
            return Promise.resolve()
          },
          deleteOlderThan: () => Promise.resolve(0),
        })
        expect(cleaned.deleted).toBe(1)
        expect(objects.has(key)).toBe(false)
        expect(await queued(sql)).toEqual([])
      },
    )

    await t.step(
      `adding without a file_uploads row or with a cancelled one is refused`,
      async () => {
        const members = await team(sql)
        const notes = new PostgresNoteRepository(sql)
        const attachments = new PostgresAttachmentRepository(sql, noteAttachmentKind, [
          noteAttachmentKind,
        ])
        const note = (await notes.create(
          { groupId: members.groupId, id: uuidV7(), title: `Trip`, body: `` },
          members.owner,
          null,
        )).note
        const caps = { maxFiles: null, maxBytes: null, maxPerRecord: 10 }
        const makePending = () => {
          const id = uuidV7()
          return {
            id,
            recordId: note.id,
            userId: members.editor,
            stagingKey: `uploads/tmp/${id}`,
            name: `scan.pdf`,
            contentType: `application/pdf`,
            size: 100,
          }
        }

        const missing = makePending()
        await expect(
          attachments.add(
            members.groupId,
            missing,
            `attachments/${missing.id}`,
            caps,
            members.editor,
          ),
        ).rejects.toMatchObject({ code: `UPLOAD_NOT_FOUND` })
        expect(await attachments.list(members.groupId, note.id)).toEqual([])

        const cancelled = makePending()
        await sql`
          INSERT INTO file_uploads (
            id, record_kind, record_id, user_id, staging_key, name, content_type, size_bytes,
            cancelled_at, settled_at
          ) VALUES (
            ${cancelled.id}, 'note', ${cancelled.recordId}, ${cancelled.userId},
            ${cancelled.stagingKey}, ${cancelled.name}, ${cancelled.contentType}, ${cancelled.size},
            now(), now()
          )
        `
        await expect(
          attachments.add(
            members.groupId,
            cancelled,
            `attachments/${cancelled.id}`,
            caps,
            members.editor,
          ),
        ).rejects.toMatchObject({ code: `UPLOAD_NOT_FOUND` })
        expect(await attachments.list(members.groupId, note.id)).toEqual([])
      },
    )
  })
})
