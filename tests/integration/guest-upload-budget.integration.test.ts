/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import { RedisKvStore } from "@spy4x/server/kv"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import {
  ATTACHMENT_UPLOAD_BUDGET,
  type AttachmentCaps,
  type PendingAttachmentUpload,
} from "@domain/attachments"
import { PostgresAttachmentRepository } from "@server/attachments/postgres-attachment-repository.ts"
import { cleanUpAttachments } from "@server/attachments/cleanup.ts"
import {
  createRedisGuestUploadBudget,
  type GuestClientUploadBudget,
} from "@server/files/guest-upload-budget.ts"
import { reserveUpload } from "@server/files/upload-ledger.ts"
import { noteAttachmentKind } from "@server/notes/attachment-kind.ts"
import { PostgresNoteRepository } from "@server/notes/postgres-note-repository.ts"
import { team, withSchema } from "./group-team.ts"

/**
 * Guest upload limits against a real Postgres and real Valkey (`test:integration:throwaway`).
 * Fails loudly when the Valkey variables are missing rather than skipping.
 */
const REQUIRED_KV_ENV = [`KV_HOSTNAME`, `KV_PORT`, `KV_PASSWORD`] as const
const missing = REQUIRED_KV_ENV.filter((name) => !Deno.env.get(name))
if (missing.length) {
  throw new Error(`integration test needs ${missing.join(`, `)} (test:integration:throwaway)`)
}

const MiB = 1024 * 1024
const NO_CAPS: AttachmentCaps = { maxFiles: null, maxBytes: null, maxPerRecord: 10 }

async function withKv(run: (budget: GuestClientUploadBudget) => Promise<void>): Promise<void> {
  const prefix = `guest-upload-it-${uuidV7()}`
  const kv = await RedisKvStore.connect(
    Deno.env.get(`KV_HOSTNAME`)!,
    Number(Deno.env.get(`KV_PORT`)),
    prefix,
    { password: Deno.env.get(`KV_PASSWORD`)! },
  )
  try {
    const budget = createRedisGuestUploadBudget(kv, {
      onStoreError: (error) => {
        throw error
      },
    })
    await run(budget)
  } finally {
    await kv.reset().catch(() => {})
    await kv.close()
  }
}

async function setUp(sql: postgres.Sql, guestBudget?: GuestClientUploadBudget) {
  const members = await team(sql)
  const notes = new PostgresNoteRepository(sql)
  const attachments = new PostgresAttachmentRepository(
    sql,
    noteAttachmentKind,
    [noteAttachmentKind],
    guestBudget,
  )
  const note = (await notes.create(
    { groupId: members.groupId, id: uuidV7(), title: `First`, body: `` },
    members.owner,
    null,
  )).note
  const secondNote = (await notes.create(
    { groupId: members.groupId, id: uuidV7(), title: `Second`, body: `` },
    members.owner,
    null,
  )).note
  const upload = (userId: number, size: number, noteId = note.id): PendingAttachmentUpload => {
    const id = uuidV7()
    return {
      id,
      recordId: noteId,
      userId,
      stagingKey: `uploads/tmp/${id}`,
      name: `scan.pdf`,
      contentType: `application/pdf`,
      size,
    }
  }
  const add = async (pending: PendingAttachmentUpload) => {
    await sql`
      INSERT INTO file_uploads (
        id, record_kind, record_id, user_id, staging_key, name, content_type, size_bytes, settled_at
      ) VALUES (
        ${pending.id}, 'note', ${pending.recordId}, ${pending.userId}, ${pending.stagingKey},
        ${pending.name}, ${pending.contentType}, ${pending.size}, now()
      )
    `
    return await attachments.add(
      members.groupId,
      pending,
      `attachments/${pending.id}`,
      NO_CAPS,
      pending.userId,
    )
  }
  return { ...members, attachments, note, secondNote, upload, add }
}

Deno.test(`guest upload budget against Postgres and Valkey`, async (t) => {
  await withSchema(async (sql) => {
    await t.step(
      `caps one guest at 20 MiB total across notes, confirmed and unsettled uploads, without double-counting`,
      async () => {
        const { attachments, secondNote, upload, add, editor, admin, groupId } = await setUp(sql)
        await sql`UPDATE users SET guest_since = now() WHERE id = ${editor}`

        const confirmed = upload(editor, 8 * MiB)
        await add(confirmed)
        const unfinished = upload(editor, 6 * MiB, secondNote.id)
        await attachments.createUpload(unfinished, ATTACHMENT_UPLOAD_BUDGET)
        const cancelled = upload(editor, 4 * MiB)
        await attachments.createUpload(cancelled, ATTACHMENT_UPLOAD_BUDGET)
        await attachments.releaseUpload(groupId, cancelled.id, editor)

        // 8 + 6 + 4 = 18 MiB: 3 MiB more would pass 20 MiB, leaving no ledger row behind.
        const over = upload(editor, 3 * MiB, secondNote.id)
        await expect(attachments.createUpload(over, ATTACHMENT_UPLOAD_BUDGET)).rejects
          .toMatchObject({
            code: `UPLOAD_BUDGET`,
          })
        expect(await sql`SELECT 1 FROM file_uploads WHERE id = ${over.id}`).toHaveLength(0)

        // 2 MiB fits at exactly 20 MiB (the confirmed 8 MiB was counted once).
        const exact = upload(editor, 2 * MiB, secondNote.id)
        await attachments.createUpload(exact, ATTACHMENT_UPLOAD_BUDGET)

        // Clean up day-old ledger rows; the confirmed 8 MiB remains counted.
        await sql`
          UPDATE file_uploads
          SET created_at = now() - interval '25 hours',
              settled_at = CASE WHEN settled_at IS NOT NULL THEN now() - interval '25 hours' ELSE NULL END
          WHERE user_id = ${editor}
        `
        await cleanUpAttachments(sql, null, new Date())
        expect(await sql`SELECT id FROM file_uploads WHERE user_id = ${editor}`).toHaveLength(0)

        const overAfterCleanup = upload(editor, 13 * MiB, secondNote.id)
        await expect(
          attachments.createUpload(overAfterCleanup, ATTACHMENT_UPLOAD_BUDGET),
        ).rejects.toMatchObject({ code: `UPLOAD_BUDGET` })
        expect(await sql`SELECT 1 FROM file_uploads WHERE id = ${overAfterCleanup.id}`)
          .toHaveLength(0)

        // A signed-up user is unaffected past 20 MiB.
        await add(upload(admin, 22 * MiB))
        await attachments.createUpload(upload(admin, 2 * MiB), ATTACHMENT_UPLOAD_BUDGET)

        // Keeping the guest account keeps confirmed files and removes the 20 MiB cap.
        await sql`UPDATE users SET guest_since = NULL WHERE id = ${editor}`
        expect((await attachments.list(groupId, confirmed.recordId)).map((a) => a.id))
          .toContain(confirmed.id)
        await attachments.createUpload(overAfterCleanup, ATTACHMENT_UPLOAD_BUDGET)
      },
    )

    await t.step(
      `shares one hourly file and byte budget across guests on one address, isolates other addresses, and skips signed-up users`,
      async () => {
        await withKv(async (guestBudget) => {
          const { attachments, upload, editor, admin, viewer } = await setUp(sql, guestBudget)
          await sql`UPDATE users SET guest_since = now() WHERE id IN (${editor}, ${admin})`
          const addrA = `203.0.113.10`
          const addrB = `203.0.113.20`
          const byteBudget = { files: 10, bytes: 10 * MiB }

          // Guest A uses 6 MiB; Guest B on the same address cannot use 5 MiB, only 4 MiB.
          await attachments.createUpload(upload(editor, 6 * MiB), byteBudget, { client: addrA })
          const refusedBytes = upload(admin, 5 * MiB)
          await expect(
            attachments.createUpload(refusedBytes, byteBudget, { client: addrA }),
          ).rejects.toMatchObject({ code: `UPLOAD_BUDGET` })
          expect(await sql`SELECT 1 FROM file_uploads WHERE id = ${refusedBytes.id}`)
            .toHaveLength(0)

          await attachments.createUpload(upload(admin, 4 * MiB), byteBudget, { client: addrA })

          // A guest on another address has an independent budget.
          await attachments.createUpload(upload(admin, 6 * MiB), byteBudget, { client: addrB })

          // A signed-up user on the exhausted address is unaffected.
          await attachments.createUpload(upload(viewer, 6 * MiB), byteBudget, { client: addrA })

          // File count is shared across guests on the same address too (fresh users so per-user caps stay clear).
          const countUsers = await setUp(sql, guestBudget)
          await sql`
            UPDATE users SET guest_since = now()
            WHERE id IN (${countUsers.editor}, ${countUsers.admin})
          `
          const fileBudget = { files: 2, bytes: 50 * MiB }
          const addrC = `203.0.113.30`
          await countUsers.attachments.createUpload(
            countUsers.upload(countUsers.editor, 100),
            fileBudget,
            { client: addrC },
          )
          await countUsers.attachments.createUpload(
            countUsers.upload(countUsers.admin, 100),
            fileBudget,
            { client: addrC },
          )
          const refusedFile = countUsers.upload(countUsers.editor, 100)
          await expect(
            countUsers.attachments.createUpload(refusedFile, fileBudget, { client: addrC }),
          ).rejects.toMatchObject({ code: `UPLOAD_BUDGET` })
          expect(await sql`SELECT 1 FROM file_uploads WHERE id = ${refusedFile.id}`).toHaveLength(0)

          // Unfinished uploads keep counting in the shared hourly budget even after cancelling.
          const cancelUsers = await setUp(sql, guestBudget)
          await sql`
            UPDATE users SET guest_since = now()
            WHERE id IN (${cancelUsers.editor}, ${cancelUsers.admin})
          `
          const addrD = `203.0.113.40`
          const toCancel = cancelUsers.upload(cancelUsers.editor, 6 * MiB)
          await cancelUsers.attachments.createUpload(toCancel, byteBudget, { client: addrD })
          await sql`UPDATE file_uploads SET settled_at = now(), cancelled_at = now() WHERE id = ${toCancel.id}`
          await expect(
            cancelUsers.attachments.createUpload(
              cancelUsers.upload(cancelUsers.admin, 5 * MiB),
              byteBudget,
              { client: addrD },
            ),
          ).rejects.toMatchObject({ code: `UPLOAD_BUDGET` })
        })
      },
    )

    await t.step(
      `serializes concurrent guest uploads on one address and releases the reservation if the insert fails`,
      async () => {
        await withKv(async (guestBudget) => {
          const { attachments, upload, editor, admin } = await setUp(sql, guestBudget)
          await sql`UPDATE users SET guest_since = now() WHERE id IN (${editor}, ${admin})`
          const addr = `203.0.113.50`
          const budget = { files: 10, bytes: 6 * MiB }

          // Six 2 MiB signs at once across two guests on one address: at most three fit.
          const attempts = Array.from({ length: 6 }, (_, index) =>
            attachments.createUpload(
              upload(index % 2 === 0 ? editor : admin, 2 * MiB),
              budget,
              { client: addr },
            ))
          const results = await Promise.allSettled(attempts)
          expect(results.filter((r) => r.status === `fulfilled`)).toHaveLength(3)
          expect(results.filter((r) => r.status === `rejected`)).toHaveLength(3)

          // Force a duplicate staging_key insert failure with fresh guests; the budget is released.
          const releaseUsers = await setUp(sql, guestBudget)
          await sql`
            UPDATE users SET guest_since = now()
            WHERE id IN (${releaseUsers.editor}, ${releaseUsers.admin})
          `
          const addrRelease = `203.0.113.60`
          const existing = releaseUsers.upload(releaseUsers.editor, 100)
          await releaseUsers.attachments.createUpload(existing, budget, { client: addrRelease })
          await expect(
            reserveUpload(
              sql,
              {
                ...releaseUsers.upload(releaseUsers.admin, 5 * MiB),
                stagingKey: existing.stagingKey,
                recordKind: noteAttachmentKind.name,
              },
              budget,
              {
                attachmentTables: [noteAttachmentKind.table],
                client: addrRelease,
                guestClientBudget: guestBudget,
              },
            ),
          ).rejects.toThrow()
          // Almost the entire 6 MiB budget remains available after the failed insert released its 5 MiB.
          await releaseUsers.attachments.createUpload(
            releaseUsers.upload(releaseUsers.admin, 5 * MiB),
            budget,
            { client: addrRelease },
          )
        })
      },
    )
  })
})
