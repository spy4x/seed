/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import { ATTACHMENT_UPLOAD_BUDGET } from "@domain/attachments"
import { AuthAuditEventType, PictureConfirmCommand, PictureSignCommand } from "@domain/identity"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { StorageError } from "@spy4x/server/storage"
import { anyPicture, readablePicture, setUserPicture } from "@server/auth/profile-pictures.ts"
import { cleanUpAttachments } from "@server/attachments/cleanup.ts"
import { createFileStore, type ObjectStore } from "@server/files/files.ts"
import {
  cancelUpload,
  type LedgerUpload,
  reserveUpload,
  settleUpload,
  unclaimUpload,
  uploadsInLastHour,
} from "@server/files/upload-ledger.ts"
import { PostgresAttachmentRepository } from "@server/attachments/postgres-attachment-repository.ts"
import { noteAttachmentKind } from "@server/notes/attachment-kind.ts"
import { PostgresNoteRepository } from "@server/notes/postgres-note-repository.ts"
import {
  createPictureConfirmHandler,
  createPictureSignHandler,
  createPictureStore,
} from "../../apps/api/features/profile/picture.ts"
import { AppDbBase } from "../../apps/api/services/db-base.ts"
import { insertUser, team, withSchema } from "./group-team.ts"

const WEBP = `image/webp`

/** The object keys queued for deletion, sorted. */
async function queued(sql: postgres.Sql): Promise<string[]> {
  const rows = await sql<{ objectKey: string }[]>`SELECT object_key FROM file_deletions`
  return rows.map((row) => row.objectKey).sort()
}

/** Gives `userId` a new picture and answers its id. */
async function givePicture(sql: postgres.Sql, userId: number): Promise<string> {
  const id = uuidV7()
  await sql.begin((tx) => setUserPicture(tx, userId, { id, contentType: WEBP }))
  return id
}

/** Marks picture `id` processed into one WebP width, as the worker would. */
async function processed(sql: postgres.Sql, id: string) {
  await sql`UPDATE images SET processed_at = now() WHERE id = ${id}`
  await sql`
    INSERT INTO image_variants (object_key, image_id, content_type, width, height)
    VALUES (${`pictures/${id}/480.webp`}, ${id}, ${WEBP}, 480, 480)
  `
  return { id, contentType: WEBP, objectKey: `pictures/${id}/480.webp` }
}

function pictureUpload(userId: number, size = 1000): LedgerUpload {
  const id = uuidV7()
  return {
    id,
    recordKind: null,
    recordId: null,
    userId,
    stagingKey: `uploads/tmp/${id}`,
    name: `picture`,
    contentType: WEBP,
    size,
  }
}

Deno.test("profile pictures against Postgres", async (t) => {
  await withSchema(async (sql) => {
    await t.step("shows a picture to its owner and group mates, never to a stranger", async () => {
      const { owner, editor, stranger, groupId } = await team(sql)
      const picture = await givePicture(sql, editor)
      const shown = await processed(sql, picture)

      expect(await readablePicture(sql, picture, editor)).toEqual(shown)
      expect(await readablePicture(sql, picture, owner)).toEqual(shown)
      expect(await readablePicture(sql, picture, stranger)).toBe(null)
      expect(await readablePicture(sql, uuidV7(), editor)).toBe(null)

      await sql`UPDATE groups SET deleted_at = now() WHERE id = ${groupId}`
      expect(await readablePicture(sql, picture, owner)).toBe(null)
      expect(await readablePicture(sql, picture, editor)).not.toBe(null)
    })

    await t.step("hides the picture of a deleted account, from the operator area too", async () => {
      const { owner, viewer } = await team(sql)
      const picture = await givePicture(sql, viewer)
      const shown = await processed(sql, picture)
      expect(await anyPicture(sql, picture)).toEqual(shown)

      await sql`UPDATE users SET deleted_at = now() WHERE id = ${viewer}`
      expect(await readablePicture(sql, picture, owner)).toBe(null)
      expect(await anyPicture(sql, picture)).toBe(null)
    })

    await t.step(
      "queues the old object when a picture is replaced or removed, and with the account",
      async () => {
        await sql`DELETE FROM file_deletions`
        const { admin } = await team(sql)
        const first = await givePicture(sql, admin)
        expect(await queued(sql)).toEqual([])

        const second = await givePicture(sql, admin)
        expect(await queued(sql)).toEqual([`pictures/${first}`])

        const removed = await sql.begin((tx) => setUserPicture(tx, admin, null))
        expect(removed?.previous).toBe(second)
        expect(removed?.user.pictureId).toBe(null)
        expect(await queued(sql)).toEqual([`pictures/${first}`, `pictures/${second}`].sort())

        // A person who owns no group, so nothing holds their row back.
        const alone = await insertUser(sql)
        const third = await givePicture(sql, alone)
        await sql`DELETE FROM users WHERE id = ${alone}`
        expect(await queued(sql)).toContain(`pictures/${third}`)
      },
    )

    await t.step("writes nothing when a picture is removed from someone with none", async () => {
      const person = await insertUser(sql)
      const updatedAt = () =>
        sql<{ updatedAt: Date }[]>`SELECT updated_at FROM users WHERE id = ${person}`
          .then(([row]) => row.updatedAt)
      const before = await updatedAt()

      const removed = await sql.begin((tx) => setUserPicture(tx, person, null))
      expect(removed?.previous).toBe(null)
      expect(removed?.user.id).toBe(person)
      expect(await updatedAt()).toEqual(before)
    })

    await t.step(
      "audits a picture change and removal in Postgres, and writes no audit row when removing none (#1623)",
      async () => {
        const person = await insertUser(sql)
        const store = createPictureStore(new AppDbBase({ sql }))
        const audits = () =>
          sql<{ eventType: number; identifier: string | null; ip: string | null }[]>`
            SELECT event_type, identifier, ip
            FROM auth_audits
            WHERE user_id = ${person}
            ORDER BY id
          `

        await store.set(person, null, { ip: `192.0.2.10` })
        expect(await audits()).toEqual([])

        const pictureId = uuidV7()
        await store.set(person, { id: pictureId, contentType: WEBP }, { ip: `192.0.2.11` })
        await store.set(person, null, { ip: `192.0.2.12` })
        await store.set(person, null, { ip: `192.0.2.13` })

        expect(await audits()).toEqual([
          {
            eventType: AuthAuditEventType.PROFILE_UPDATED,
            identifier: `picture`,
            ip: `192.0.2.11`,
          },
          {
            eventType: AuthAuditEventType.PROFILE_UPDATED,
            identifier: `picture-removed`,
            ip: `192.0.2.12`,
          },
        ])
      },
    )

    await t.step("refuses a picture type with no picture, and the other way round", async () => {
      const { onlyHere } = await team(sql)
      const refused = await sql`
        UPDATE users SET picture_id = ${uuidV7()}, picture_type = NULL WHERE id = ${onlyHere}
      `.then(() => null, (error: Error) => error)
      expect(refused).toBeInstanceOf(Error)
    })

    await t.step("counts pictures and attachments against one hourly budget", async () => {
      const { owner, groupId } = await team(sql)
      const note = (await new PostgresNoteRepository(sql).create(
        { groupId, id: uuidV7(), title: "Trip", body: "" },
        owner,
        null,
      )).note
      const attachments = new PostgresAttachmentRepository(sql, noteAttachmentKind, [
        noteAttachmentKind,
      ])
      const budget = { files: 2, bytes: ATTACHMENT_UPLOAD_BUDGET.bytes }
      const id = uuidV7()
      await attachments.createUpload({
        id,
        recordId: note.id,
        userId: owner,
        stagingKey: `uploads/tmp/${id}`,
        name: `scan.pdf`,
        contentType: `application/pdf`,
        size: 100,
      }, budget)

      const first = pictureUpload(owner)
      expect(await reserveUpload(sql, first, budget)).toBe(null)
      expect(await reserveUpload(sql, pictureUpload(owner), budget)).toBe(`UPLOAD_BUDGET`)
      expect(await uploadsInLastHour(sql, owner)).toEqual({ files: 2, bytes: 1100 })
    })

    await t.step(
      "settles a picture upload only as a picture, and an attachment only as its own kind",
      async () => {
        const { editor, groupId, owner } = await team(sql)
        const note = (await new PostgresNoteRepository(sql).create(
          { groupId, id: uuidV7(), title: "Plan", body: "" },
          owner,
          null,
        )).note
        const picture = pictureUpload(editor)
        await reserveUpload(sql, picture, ATTACHMENT_UPLOAD_BUDGET)
        const attachment = { ...pictureUpload(editor), recordKind: `note`, recordId: note.id }
        await reserveUpload(sql, attachment, ATTACHMENT_UPLOAD_BUDGET)
        const asNote = { recordKind: `note`, recordTable: `notes`, groupId }

        expect(await settleUpload(sql, picture.id, editor, asNote)).toBe(null)
        expect(await settleUpload(sql, attachment.id, editor, `picture`)).toBe(null)
        expect(await settleUpload(sql, attachment.id, editor, { ...asNote, recordKind: `task` }))
          .toBe(null)
        expect(await settleUpload(sql, picture.id, owner, `picture`)).toBe(null)
        expect((await settleUpload(sql, picture.id, editor, `picture`))?.id).toBe(picture.id)
        expect(await settleUpload(sql, picture.id, editor, `picture`)).toBe(null)
        expect((await settleUpload(sql, attachment.id, editor, asNote))?.id).toBe(attachment.id)
      },
    )

    await t.step(
      "unclaimUpload restores a settled non-cancelled upload only for its owner and purpose, and never restores a cancelled one",
      async () => {
        const { editor, owner, groupId } = await team(sql)
        const other = await team(sql)
        const note = (await new PostgresNoteRepository(sql).create(
          { groupId, id: uuidV7(), title: "Retry", body: "" },
          owner,
          null,
        )).note
        const asNote = { recordKind: `note`, recordTable: `notes`, groupId }
        const otherGroup = { recordKind: `note`, recordTable: `notes`, groupId: other.groupId }

        // Settled attachment upload: wrong user / group / kind / purpose leave it settled.
        const attachment = { ...pictureUpload(editor), recordKind: `note`, recordId: note.id }
        await reserveUpload(sql, attachment, ATTACHMENT_UPLOAD_BUDGET)
        expect((await settleUpload(sql, attachment.id, editor, asNote))?.id).toBe(attachment.id)
        await unclaimUpload(sql, attachment.id, owner, asNote)
        await unclaimUpload(sql, attachment.id, editor, otherGroup)
        await unclaimUpload(sql, attachment.id, editor, { ...asNote, recordKind: `task` })
        await unclaimUpload(sql, attachment.id, editor, `picture`)
        expect(await settleUpload(sql, attachment.id, editor, asNote)).toBe(null)
        // Matching user and purpose clears settled_at so retry succeeds.
        await unclaimUpload(sql, attachment.id, editor, asNote)
        expect((await settleUpload(sql, attachment.id, editor, asNote))?.id).toBe(attachment.id)

        // Cancelled attachment upload: unclaimUpload leaves it settled.
        await cancelUpload(sql, attachment.id, editor, asNote)
        await unclaimUpload(sql, attachment.id, editor, asNote)
        expect(await settleUpload(sql, attachment.id, editor, asNote)).toBe(null)

        // Cancelled picture upload via picturesAccess.release (createPictureStore): sets cancelled_at
        // so unclaimUpload never restores it.
        const pictures = createPictureStore(new AppDbBase({ sql }))
        const picture = pictureUpload(editor)
        await pictures.reserve(picture, ATTACHMENT_UPLOAD_BUDGET)
        expect((await pictures.claim(picture.id, editor))?.id).toBe(picture.id)
        await pictures.release(picture.id, editor)
        const [picRow] = await sql<{ cancelledAt: Date | null }[]>`
          SELECT cancelled_at FROM file_uploads WHERE id = ${picture.id}
        `
        expect(picRow.cancelledAt).not.toBe(null)
        await pictures.unclaim(picture.id, editor)
        expect(await pictures.claim(picture.id, editor)).toBe(null)
      },
    )

    await t.step(
      "a store failure after the copy in picture confirm queues the copied object for clean-up (#1602)",
      async () => {
        await sql`DELETE FROM file_deletions`
        const person = await insertUser(sql)
        const pictures = createPictureStore(new AppDbBase({ sql }))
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
          pictures,
          files,
          budget: ATTACHMENT_UPLOAD_BUDGET,
          emit: () => {},
        }
        const sign = createPictureSignHandler(dependencies)
        const confirm = createPictureConfirmHandler(dependencies)
        const actor = { userId: person } as never
        const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d])
        const signed = await sign(
          new PictureSignCommand({ actor, contentType: `image/png`, size: png.length }),
        )
        const stagingKey = new URL(signed.url).pathname.slice(1)
        objects.set(stagingKey, { bytes: png, contentType: `image/png` })

        await expect(
          confirm(new PictureConfirmCommand({ actor, id: signed.id, request: {} })),
        ).rejects.toBeInstanceOf(StorageError)

        const key = `pictures/${signed.id}`
        const [row] = await sql<{ pictureId: string | null }[]>`
          SELECT picture_id FROM users WHERE id = ${person}
        `
        expect(row.pictureId).toBe(null)
        expect(objects.has(key)).toBe(true)
        expect(await queued(sql)).toEqual([key])

        // Queueing the same key twice is idempotent.
        await pictures.queueDeletion(key)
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
  })
})
