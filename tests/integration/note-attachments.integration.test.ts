/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { CommandBus } from "@spy4x/platform/cqrs"
import { FREE_PLAN_ID, type Plan, PlanError } from "@domain/billing"
import { GroupRole } from "@domain/groups"
import {
  ATTACHMENT_UPLOAD_BUDGET,
  AttachmentCancelCommand,
  type AttachmentCaps,
  AttachmentConfirmCommand,
  AttachmentError,
  attachmentEvents,
  AttachmentSignCommand,
  type AttachmentUploadBudget,
  type PendingAttachmentUpload,
} from "@domain/attachments"
import { UserMFAStatus } from "@domain/identity"
import { NoteError, NoteMoveCommand } from "@domain/notes"
import { SecondFactorStatus } from "@spy4x/server/sign-in"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { PostgresAttachmentRepository } from "@server/attachments/postgres-attachment-repository.ts"
import { cleanUpAttachments } from "@server/attachments/cleanup.ts"
import {
  countPendingUploads,
  reserveUpload,
  uploadsInLastHour,
} from "@server/files/upload-ledger.ts"
import { noteAttachmentKind } from "@server/notes/attachment-kind.ts"
import { PostgresNoteRepository } from "@server/notes/postgres-note-repository.ts"
import { StorageError } from "@spy4x/server/storage"
import { createFileStore, type FileStore, type ObjectStore } from "@server/files/files.ts"
import { createEntitlementGate } from "../../apps/api/cqrs/entitlement-gate.ts"
import { ENTITLEMENT_NEEDS } from "../../apps/api/cqrs/entitlement-needs.ts"
import {
  createAttachmentCancelHandler,
  createAttachmentConfirmHandler,
  createAttachmentSignHandler,
} from "../../apps/api/features/attachments/attachments.ts"
import { createNoteMoveHandler } from "../../apps/api/features/notes/handlers.ts"
import { purgeDeletedNotes } from "@server/notes/purge-deleted-notes.ts"
import { TEST_FREE_PLAN, testLimits, testUsage } from "../../libs/domain/billing/test-plans.ts"
import { team, withSchema } from "./group-team.ts"

const NO_CAPS: AttachmentCaps = { maxFiles: null, maxBytes: null, maxPerRecord: 10 }
const HOUR = 60 * 60 * 1000
const ADDED = attachmentEvents(`note`).added
const REMOVED = attachmentEvents(`note`).removed

/** The notes' attachments, as the API builds them with the notes on. */
const noteAttachments = (sql: postgres.Sql) =>
  new PostgresAttachmentRepository(sql, noteAttachmentKind, [noteAttachmentKind])

/** A team with a live note, and a function that makes uploads of it. */
async function setUp(sql: postgres.Sql) {
  const members = await team(sql)
  const notes = new PostgresNoteRepository(sql)
  const attachments = noteAttachments(sql)
  const note = (await notes.create(
    { groupId: members.groupId, id: uuidV7(), title: "Trip", body: "" },
    members.owner,
    null,
  )).note
  const upload = (userId: number, size = 100, noteId = note.id): PendingAttachmentUpload => {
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
  const add = (pending: PendingAttachmentUpload, caps = NO_CAPS, actor = pending.userId) =>
    attachments.add(members.groupId, pending, `attachments/${pending.id}`, caps, actor)
  return { ...members, notes, attachments, note, upload, add }
}

/**
 * The sign and cancel handlers over Postgres, with billing off: the group's plan sets no file or
 * byte cap. The file store signs anything.
 */
function signing(
  sql: postgres.Sql,
  context: { groupId: string; note: { id: string } },
  budget: AttachmentUploadBudget = ATTACHMENT_UPLOAD_BUDGET,
) {
  const attachments = noteAttachments(sql)
  let staged = 0
  const files = {
    signUpload: (_rule: unknown, file: { contentType: string }) =>
      Promise.resolve({
        success: true,
        output: {
          url: `https://files.example.test/${++staged}`,
          headers: { "content-type": file.contentType },
          stagingKey: `uploads/tmp/${uuidV7()}`,
        },
      }),
  } as unknown as FileStore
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
    budget,
  }
  const sign = createAttachmentSignHandler(dependencies)
  const cancel = createAttachmentCancelHandler(dependencies)
  const actor = (userId: number) => ({ userId }) as never
  return {
    sign: (userId: number, size = 100) =>
      sign(
        new AttachmentSignCommand({
          kind: `note`,
          actor: actor(userId),
          groupId: context.groupId,
          recordId: context.note.id,
          name: `scan.pdf`,
          contentType: `application/pdf`,
          size,
        }),
      ),
    cancel: (userId: number, id: string) =>
      cancel(
        new AttachmentCancelCommand({
          kind: `note`,
          actor: actor(userId),
          groupId: context.groupId,
          id,
        }),
      ),
    /** Moves every upload of `userId` `minutes` into the past. */
    age: (userId: number, minutes: number) =>
      sql`
        UPDATE file_uploads
        SET created_at = created_at - make_interval(mins => ${minutes})
        WHERE user_id = ${userId}
      `,
  }
}

async function queued(sql: postgres.Sql): Promise<string[]> {
  return (await sql<{ objectKey: string }[]>`SELECT object_key FROM file_deletions`)
    .map((row) => row.objectKey).sort()
}

Deno.test("note attachments against Postgres", async (t) => {
  await withSchema(async (sql) => {
    await t.step("a waiting upload is claimed once, by the person who signed it", async () => {
      const { attachments, upload, editor, admin } = await setUp(sql)
      const pending = upload(editor)
      await attachments.createUpload(pending, ATTACHMENT_UPLOAD_BUDGET)

      expect(await attachments.claimUpload(pending.id, admin)).toBeNull()
      const claims = await Promise.all([
        attachments.claimUpload(pending.id, editor),
        attachments.claimUpload(pending.id, editor),
      ])
      expect(claims.filter((claim) => claim !== null)).toEqual([pending])
      expect(await countPendingUploads(sql, editor)).toBe(0)
    })

    await t.step(
      "a file is added with one change on the group and one audit row, and read by the group only",
      async () => {
        const { attachments, upload, add, editor, groupId, note, stranger } = await setUp(sql)
        const [{ sequence: before }] = await sql<{ sequence: string }[]>`
          SELECT next_change_sequence::text AS sequence FROM groups WHERE id = ${groupId}
        `
        const added = await add(upload(editor))

        const [{ sequence: after }] = await sql<{ sequence: string }[]>`
          SELECT next_change_sequence::text AS sequence FROM groups WHERE id = ${groupId}
        `
        expect(BigInt(after) - BigInt(before)).toBe(1n)
        const audit = await sql`
          SELECT 1 FROM audit_events
          WHERE event_kind = ${ADDED} AND group_id = ${groupId}
        `
        expect(audit).toHaveLength(1)
        expect(await attachments.list(groupId, note.id)).toEqual([added])
        expect((await attachments.get(groupId, added.id))?.objectKey).toBe(
          `attachments/${added.id}`,
        )
        // Another group's id finds nothing, whoever asks.
        const own = (await sql<{ id: string }[]>`
          SELECT group_id AS id FROM group_members WHERE user_id = ${stranger}
        `)[0].id
        expect(await attachments.get(own, added.id)).toBeNull()
        expect(await attachments.list(own, note.id)).toEqual([])
        expect(await attachments.usage(groupId)).toEqual({ files: 1, bytes: 100 })
      },
    )

    await t.step("a viewer and a stranger add nothing", async () => {
      const { add, upload, viewer, stranger, attachments, groupId } = await setUp(sql)
      await expect(add(upload(viewer))).rejects.toMatchObject({ code: "ROLE_INSUFFICIENT" })
      await expect(add(upload(stranger))).rejects.toMatchObject({ code: "GROUP_NOT_FOUND" })
      expect(await attachments.usage(groupId)).toEqual({ files: 0, bytes: 0 })
    })

    await t.step("a file for a deleted note is refused", async () => {
      const { add, upload, editor, notes, note, groupId, owner } = await setUp(sql)
      await notes.delete({ groupId, id: note.id, expectedVersion: 1 }, owner)
      await expect(add(upload(editor))).rejects.toBeInstanceOf(NoteError)
    })

    await t.step("each cap refuses the file that would pass it, and adds nothing", async () => {
      const { add, upload, editor, attachments, groupId } = await setUp(sql)
      await add(upload(editor, 100))

      const noteFull = add(upload(editor), { ...NO_CAPS, maxPerRecord: 1 })
      await expect(noteFull).rejects.toBeInstanceOf(AttachmentError)
      await expect(add(upload(editor), { ...NO_CAPS, maxFiles: 1 })).rejects.toMatchObject({
        entitlement: "maxAttachments",
      })
      await expect(add(upload(editor, 101), { ...NO_CAPS, maxBytes: 200 })).rejects
        .toBeInstanceOf(PlanError)
      // Exactly at the byte cap still fits.
      await add(upload(editor, 100), { ...NO_CAPS, maxBytes: 200 })
      expect(await attachments.usage(groupId)).toEqual({ files: 2, bytes: 200 })
    })

    await t.step(
      "two files confirmed at once into the group's last place: one is added",
      async () => {
        const { add, upload, editor, admin, attachments, groupId, notes, owner } = await setUp(sql)
        // On two notes, so only the group's lock stands between the two counts.
        const other = (await notes.create(
          { groupId, id: uuidV7(), title: "Other", body: "" },
          owner,
          null,
        )).note
        const caps = { ...NO_CAPS, maxFiles: 1 }
        const results = await Promise.allSettled([
          add(upload(editor), caps),
          add(upload(admin, 100, other.id), caps),
        ])
        expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"])
        expect((await attachments.usage(groupId)).files).toBe(1)
      },
    )

    await t.step(
      "with billing off, one person cannot sign more than the hourly upload budget",
      async () => {
        const context = await setUp(sql)
        const { editor, admin, attachments } = context
        const files = signing(sql, context, { files: 3, bytes: 10 * 1024 * 1024 })
        const first = await files.sign(editor)
        // A confirmed upload still counts: the budget is what was signed, not what waits.
        await attachments.claimUpload(first.id, editor)
        await files.sign(editor)
        await files.sign(editor)
        await expect(files.sign(editor)).rejects.toMatchObject({ code: `UPLOAD_BUDGET` })
        // Another person has a budget of their own.
        await files.sign(admin)
        // An hour later the budget is whole again.
        await files.age(editor, 61)
        await files.sign(editor)

        const bytes = signing(sql, context, { files: 50, bytes: 250 })
        await bytes.sign(admin, 100)
        await expect(bytes.sign(admin, 100)).rejects.toMatchObject({ code: `UPLOAD_BUDGET` })
        await bytes.sign(context.onlyHere, 250)
      },
    )

    await t.step(
      "25 cancelled or abandoned uploads still let the person sign a new file",
      async () => {
        const context = await setUp(sql)
        const { editor, admin } = context
        const files = signing(sql, context)
        // Cancelled, as the page does for a cancel and before each retry.
        for (let i = 0; i < 25; i++) {
          const signed = await files.sign(editor)
          await files.cancel(editor, signed.id)
        }
        await files.sign(editor)
        // Abandoned with no cancel: twenty wait, then nothing more is signed until their URLs have
        // expired, and then it is again.
        for (let i = 0; i < 19; i++) await files.sign(admin)
        await files.sign(admin)
        await expect(files.sign(admin)).rejects.toMatchObject({ code: `UPLOADS_PENDING` })
        await files.age(admin, 11)
        await files.sign(admin)
        // A person cancels only their own upload.
        const theirs = await files.sign(editor)
        await files.cancel(admin, theirs.id)
        expect(await context.attachments.claimUpload(theirs.id, editor)).not.toBeNull()
      },
    )

    await t.step(
      "a file cancelled while the server is checking it logs neither attached nor removed (#1632)",
      async () => {
        const context = await setUp(sql)
        const { editor, admin, attachments, groupId, note } = context
        const deleted: string[] = []
        let releaseCheck!: () => void
        let checkReady = new Promise<void>((resolve) => {
          releaseCheck = resolve
        })
        let checkStarted!: () => void
        let started = new Promise<void>((resolve) => {
          checkStarted = resolve
        })
        const resetGate = () => {
          checkReady = new Promise<void>((resolve) => {
            releaseCheck = resolve
          })
          started = new Promise<void>((resolve) => {
            checkStarted = resolve
          })
        }
        const files = {
          signUpload: (_rule: unknown, file: { contentType: string }) =>
            Promise.resolve({
              success: true,
              output: {
                url: `https://files.example.test/put`,
                headers: { "content-type": file.contentType },
                stagingKey: `uploads/tmp/${uuidV7()}`,
              },
            }),
          confirmUpload: async (_stagingKey: string, _key: string, signed: unknown) => {
            checkStarted()
            await checkReady
            return { success: true, output: signed }
          },
          delete: (key: string) => {
            deleted.push(key)
            return Promise.resolve()
          },
        } as unknown as FileStore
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
        const cancel = createAttachmentCancelHandler(dependencies)
        const actor = (userId: number) => ({ userId }) as never

        const [{ sequence: before }] = await sql<{ sequence: string }[]>`
          SELECT next_change_sequence::text AS sequence FROM groups WHERE id = ${groupId}
        `
        const signed = await sign(
          new AttachmentSignCommand({
            kind: `note`,
            actor: actor(editor),
            groupId,
            recordId: note.id,
            name: `scan.pdf`,
            contentType: `application/pdf`,
            size: 100,
          }),
        )
        const confirming = confirm(
          new AttachmentConfirmCommand({
            kind: `note`,
            actor: actor(editor),
            groupId,
            id: signed.id,
          }),
        )
        await started
        await cancel(
          new AttachmentCancelCommand({
            kind: `note`,
            actor: actor(editor),
            groupId,
            id: signed.id,
          }),
        )
        releaseCheck()

        await expect(confirming).rejects.toMatchObject({ code: `UPLOAD_NOT_FOUND` })
        expect(deleted).toEqual([`attachments/${signed.id}`])
        expect(await attachments.list(groupId, note.id)).toEqual([])
        const events = await sql<{ eventKind: string }[]>`
          SELECT event_kind FROM audit_events
          WHERE group_id = ${groupId} AND event_kind IN (${ADDED}, ${REMOVED})
        `
        expect(events).toEqual([])
        const [{ sequence: after }] = await sql<{ sequence: string }[]>`
          SELECT next_change_sequence::text AS sequence FROM groups WHERE id = ${groupId}
        `
        expect(BigInt(after) - BigInt(before)).toBe(0n)

        // Another user's cancel during checking does not stop the uploader's confirm.
        resetGate()
        const kept = await sign(
          new AttachmentSignCommand({
            kind: `note`,
            actor: actor(editor),
            groupId,
            recordId: note.id,
            name: `kept.pdf`,
            contentType: `application/pdf`,
            size: 100,
          }),
        )
        const confirmingKept = confirm(
          new AttachmentConfirmCommand({
            kind: `note`,
            actor: actor(editor),
            groupId,
            id: kept.id,
          }),
        )
        await started
        await cancel(
          new AttachmentCancelCommand({
            kind: `note`,
            actor: actor(admin),
            groupId,
            id: kept.id,
          }),
        )
        releaseCheck()
        expect((await confirmingKept).attachment.id).toBe(kept.id)
      },
    )

    await t.step(
      "200 signs sent at once by one person pass neither the waiting cap nor the hourly budget",
      async () => {
        const context = await setUp(sql)
        const MiB = 1024 * 1024
        /** Sends 200 signs at once; how many were signed, and the codes of the refused ones. */
        const burst = async (userId: number, size: number, budget?: AttachmentUploadBudget) => {
          const files = signing(sql, context, budget)
          const results = await Promise.allSettled(
            Array.from({ length: 200 }, () => files.sign(userId, size)),
          )
          const refused = results.flatMap((result) =>
            result.status === `rejected` ? [result.reason.code] : []
          )
          return { signed: 200 - refused.length, refused: [...new Set(refused)] }
        }

        // Twenty 2 MiB uploads wait, well inside the default budget.
        expect(await burst(context.editor, 2 * MiB)).toEqual({
          signed: 20,
          refused: [`UPLOADS_PENDING`],
        })
        expect(await countPendingUploads(sql, context.editor)).toBe(20)
        // Ten files an hour, fewer than the waiting cap.
        expect(await burst(context.admin, 100, { files: 10, bytes: 50 * MiB })).toEqual({
          signed: 10,
          refused: [`UPLOAD_BUDGET`],
        })
        expect(await uploadsInLastHour(sql, context.admin)).toEqual({
          files: 10,
          bytes: 1000,
        })
        // 15 MiB an hour holds seven 2 MiB uploads.
        expect(await burst(context.onlyHere, 2 * MiB, { files: 50, bytes: 15 * MiB })).toEqual({
          signed: 7,
          refused: [`UPLOAD_BUDGET`],
        })
        expect(await uploadsInLastHour(sql, context.onlyHere)).toEqual({
          files: 7,
          bytes: 14 * MiB,
        })
      },
    )

    await t.step(
      "a sign sent while every connection's pipeline is full is kept, and leaves no transaction open",
      async () => {
        const { upload, editor } = await setUp(sql)
        // Two connections, both open: postgres.js pipelines up to 100 queries on each, so the 201st
        // query lands on a connection whose pipeline is full.
        const busy = postgres({
          ...buildPostgresOptions(requireDbConnection()),
          database: sql.options.database,
          max: 2,
          onnotice: () => {},
        })
        try {
          await Promise.all([busy`SELECT 1`, busy`SELECT 1`])
          const queued = Array.from({ length: 200 }, () => busy`SELECT 1`.execute())
          const reserved = reserveUpload(busy, {
            ...upload(editor),
            recordKind: noteAttachmentKind.name,
          }, ATTACHMENT_UPLOAD_BUDGET)
          await Promise.all(queued)
          expect(await reserved).toBe(null)
          const [open] = await sql<{ count: number }[]>`
            SELECT count(*)::int AS count FROM pg_stat_activity
            WHERE datname = ${sql.options.database} AND state LIKE 'idle in transaction%'
          `
          expect(open.count).toBe(0)
        } finally {
          await busy.end({ timeout: 5 })
        }
      },
    )

    await t.step("removing a file queues its object for deletion", async () => {
      const { add, upload, editor, viewer, attachments, groupId } = await setUp(sql)
      const added = await add(upload(editor))
      await expect(attachments.remove(groupId, added.id, viewer)).rejects.toMatchObject({
        code: "ROLE_INSUFFICIENT",
      })
      expect(await attachments.remove(groupId, added.id, editor)).toBe(`attachments/${added.id}`)
      expect(await queued(sql)).toContain(`attachments/${added.id}`)
      await expect(attachments.remove(groupId, added.id, editor)).rejects.toMatchObject({
        code: "ATTACHMENT_NOT_FOUND",
      })
      await attachments.forgetDeletion(`attachments/${added.id}`)
    })

    await t.step("purging a note and deleting a group queue their files' objects", async () => {
      const { add, upload, editor, notes, note, groupId, owner } = await setUp(sql)
      const onNote = await add(upload(editor))
      await notes.delete({ groupId, id: note.id, expectedVersion: 1 }, owner)
      await purgeDeletedNotes(sql, new Date(Date.now() + 31 * 24 * HOUR))
      expect(await queued(sql)).toContain(`attachments/${onNote.id}`)

      const other = await setUp(sql)
      const inGroup = await other.add(other.upload(other.editor))
      await sql`DELETE FROM groups WHERE id = ${other.groupId}`
      expect(await queued(sql)).toContain(`attachments/${inGroup.id}`)
    })

    await t.step(
      "a deleted note's files keep counting against the group's quota until the note is purged (#1605)",
      async () => {
        const { add, upload, editor, owner, notes, note, attachments, groupId } = await setUp(sql)
        await add(upload(editor, 150))
        const second = (await notes.create(
          { groupId, id: uuidV7(), title: "Second", body: "" },
          owner,
          null,
        )).note
        await notes.delete({ groupId, id: note.id, expectedVersion: 1 }, owner)

        expect(await attachments.usage(groupId)).toEqual({ files: 1, bytes: 150 })
        await expect(add(upload(editor, 100, second.id), { ...NO_CAPS, maxFiles: 1 })).rejects
          .toMatchObject({ code: `PLAN_LIMIT_REACHED`, entitlement: `maxAttachments`, limit: 1 })
        await expect(add(upload(editor, 100, second.id), { ...NO_CAPS, maxBytes: 200 })).rejects
          .toMatchObject({ code: `PLAN_LIMIT_REACHED`, entitlement: `storageBytes`, limit: 200 })

        await purgeDeletedNotes(sql, new Date(Date.now() + 31 * 24 * HOUR))
        expect(await attachments.usage(groupId)).toEqual({ files: 0, bytes: 0 })
        await add(upload(editor, 100, second.id), { ...NO_CAPS, maxFiles: 1, maxBytes: 200 })
      },
    )

    await t.step(
      "moving a note with attachments into a full group is refused, while a plain note still moves (#1605)",
      async () => {
        const source = await setUp(sql)
        const { owner, editor, notes, attachments, repository } = source
        const toGroupId = uuidV7()
        await repository.create({ id: toGroupId, name: `Target` }, owner)
        await sql`
          INSERT INTO group_members (group_id, user_id, role, added_by_user_id)
          VALUES (${toGroupId}, ${editor}, ${GroupRole.EDITOR}, ${owner})
        `
        const plain = (await notes.create(
          { groupId: source.groupId, id: uuidV7(), title: `Plain`, body: `` },
          owner,
          null,
        )).note
        const targetNote = (await notes.create(
          { groupId: toGroupId, id: uuidV7(), title: `Target note`, body: `` },
          owner,
          null,
        )).note
        await source.add(source.upload(editor, 150))
        await attachments.add(
          toGroupId,
          source.upload(editor, 100, targetNote.id),
          `attachments/${uuidV7()}`,
          NO_CAPS,
          editor,
        )

        const moveWith = (
          actorId: number,
          noteIds: string[],
          caps: { maxAttachments?: number | null; storageBytes?: number | null },
        ) => {
          const plan: Plan = {
            ...TEST_FREE_PLAN,
            entitlements: {
              ...TEST_FREE_PLAN.entitlements,
              limits: testLimits(null, { maxNotes: null, ...caps }),
            },
          }
          const groups = {
            roleOf: async (id: string, userId: number) =>
              (await repository.getForMember(id, userId))?.role ?? null,
          }
          const bus = new CommandBus()
          bus.use(createEntitlementGate({
            billingEnabled: true,
            plans: [plan],
            planOf: () => Promise.resolve(FREE_PLAN_ID),
            roleOf: groups.roleOf,
            usage: testUsage({ maxNotes: (id) => notes.count(id) }),
          }, ENTITLEMENT_NEEDS))
          bus.register(NoteMoveCommand, createNoteMoveHandler({ notes, groups }))
          return bus.execute(
            new NoteMoveCommand({
              actor: {
                userId: actorId,
                userMfa: UserMFAStatus.NOT_CONFIGURED,
                sessionSecondFactor: SecondFactorStatus.NotRequired,
              },
              groupId: source.groupId,
              toGroupId,
              noteIds,
            }),
          )
        }

        // File count cap reached on target: refused and rolled back.
        await expect(moveWith(editor, [source.note.id], { maxAttachments: 1 })).rejects
          .toMatchObject({
            code: `PLAN_LIMIT_REACHED`,
            entitlement: `maxAttachments`,
            limit: 1,
            canUpgrade: false,
          })
        expect(await notes.get(source.groupId, source.note.id)).toMatchObject({ version: 1 })
        expect(await attachments.usage(toGroupId)).toEqual({ files: 1, bytes: 100 })

        // Byte cap reached on target (with unlimited notes and unlimited file count, like Pro).
        await expect(moveWith(owner, [source.note.id], { storageBytes: 200 })).rejects
          .toMatchObject({
            code: `PLAN_LIMIT_REACHED`,
            entitlement: `storageBytes`,
            limit: 200,
            canUpgrade: true,
          })
        expect(await notes.get(source.groupId, source.note.id)).toMatchObject({ version: 1 })

        // A note with no attachments still moves into a group already at its attachment caps.
        const movedPlain = await moveWith(editor, [plain.id], {
          maxAttachments: 1,
          storageBytes: 100,
        })
        expect(movedPlain.notes).toHaveLength(1)
        expect(await notes.get(toGroupId, plain.id)).not.toBeNull()

        // Fits exactly at both caps: succeeds.
        const movedWithFile = await moveWith(editor, [source.note.id], {
          maxAttachments: 2,
          storageBytes: 250,
        })
        expect(movedWithFile.notes).toHaveLength(1)
        expect(await attachments.usage(toGroupId)).toEqual({ files: 2, bytes: 250 })
        expect(await attachments.usage(source.groupId)).toEqual({ files: 0, bytes: 0 })
      },
    )

    await t.step(
      "a note move with an attachment racing an upload confirm for the target's last slot: only one lands (#1605)",
      async () => {
        const source = await setUp(sql)
        const { owner, editor, admin, notes, attachments, repository } = source
        const toGroupId = uuidV7()
        await repository.create({ id: toGroupId, name: `Race target` }, owner)
        await sql`
          INSERT INTO group_members (group_id, user_id, role, added_by_user_id)
          VALUES (${toGroupId}, ${editor}, ${GroupRole.EDITOR}, ${owner}),
                 (${toGroupId}, ${admin}, ${GroupRole.ADMIN}, ${owner})
        `
        const targetNote = (await notes.create(
          { groupId: toGroupId, id: uuidV7(), title: `Target`, body: `` },
          owner,
          null,
        )).note
        await source.add(source.upload(editor, 100))

        const results = await Promise.allSettled([
          notes.move(
            { fromGroupId: source.groupId, toGroupId, noteIds: [source.note.id] },
            editor,
            null,
            { maxFiles: 1, maxBytes: null },
          ),
          attachments.add(
            toGroupId,
            source.upload(admin, 100, targetNote.id),
            `attachments/${uuidV7()}`,
            { ...NO_CAPS, maxFiles: 1 },
            admin,
          ),
        ])
        expect(results.map((result) => result.status).sort()).toEqual([`fulfilled`, `rejected`])
        const rejected = results.find((result) => result.status === `rejected`) as
          | PromiseRejectedResult
          | undefined
        expect(rejected?.reason).toMatchObject({
          code: `PLAN_LIMIT_REACHED`,
          entitlement: `maxAttachments`,
          limit: 1,
        })
        expect((await attachments.usage(toGroupId)).files).toBe(1)
      },
    )

    await t.step(
      "the clean-up forgets day-old uploads, sweeps staging and deletes queued objects once",
      async () => {
        await sql`DELETE FROM file_deletions`
        const { attachments, upload, editor, add, groupId } = await setUp(sql)
        const old = upload(editor)
        const fresh = upload(editor)
        await attachments.createUpload(old, ATTACHMENT_UPLOAD_BUDGET)
        await attachments.createUpload(fresh, ATTACHMENT_UPLOAD_BUDGET)
        await sql`
          UPDATE file_uploads SET created_at = now() - interval '25 hours'
          WHERE id = ${old.id}
        `
        const added = await add(upload(editor))
        await attachments.remove(groupId, added.id, editor)

        const deleted: string[] = []
        const sweeps: Date[] = []
        const files = {
          delete: (key: string) => {
            deleted.push(key)
            return Promise.resolve()
          },
          deleteOlderThan: (prefix: string, before: Date) => {
            sweeps.push(before)
            expect(prefix).toBe(`uploads/tmp/`)
            return Promise.resolve(0)
          },
        }
        const now = new Date()
        const done = await cleanUpAttachments(sql, files, now)

        expect(done).toEqual({ uploads: 1, staging: 0, deleted: 1 })
        expect(deleted).toEqual([`attachments/${added.id}`])
        expect(sweeps).toEqual([new Date(now.getTime() - 24 * HOUR)])
        expect(await attachments.claimUpload(old.id, editor)).toBeNull()
        expect(await attachments.claimUpload(fresh.id, editor)).toEqual(fresh)
        expect(await queued(sql)).toEqual([])
        expect(await cleanUpAttachments(sql, files, now)).toEqual({
          uploads: 0,
          staging: 0,
          deleted: 0,
        })
      },
    )

    await t.step(
      "a store failure after the copy in attachment confirm queues the copied object for clean-up (#1602)",
      async () => {
        await sql`DELETE FROM file_deletions`
        const { attachments, note, groupId, editor } = await setUp(sql)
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
        const actor = { userId: editor } as never
        const pdf = new TextEncoder().encode(`%PDF-1.7\n`)
        const signed = await sign(
          new AttachmentSignCommand({
            kind: `note`,
            actor,
            groupId,
            recordId: note.id,
            name: `scan.pdf`,
            contentType: `application/pdf`,
            size: pdf.length,
          }),
        )
        const stagingKey = new URL(signed.url).pathname.slice(1)
        objects.set(stagingKey, { bytes: pdf, contentType: `application/pdf` })

        await expect(
          confirm(new AttachmentConfirmCommand({ kind: `note`, actor, groupId, id: signed.id })),
        ).rejects.toBeInstanceOf(StorageError)

        const key = `attachments/${signed.id}`
        expect(await attachments.list(groupId, note.id)).toEqual([])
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
  })
})
