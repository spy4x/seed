/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import {
  ATTACHMENT_UPLOAD_BUDGET,
  type AttachmentCaps,
  type PendingAttachmentUpload,
} from "@domain/attachments"
import { GroupRole, InvitationError } from "@domain/groups"
import { NoteError } from "@domain/notes"
import { PostgresAttachmentRepository } from "@server/attachments/postgres-attachment-repository.ts"
import {
  hardDeleteAccount,
  HardDeleteOutcome,
  lockAccountForDeletion,
  recordAccountDeletion,
} from "@server/auth/account-deletion.ts"
import { deleteGuest } from "@server/auth/guests.ts"
import { PostgresGroupRepository } from "@server/groups/postgres-group-repository.ts"
import {
  invitationLookup,
  type InvitationPlan,
  newInvitationToken,
  PostgresInvitationRepository,
} from "@server/groups/postgres-invitation-repository.ts"
import { noteAttachmentKind } from "@server/notes/attachment-kind.ts"
import { PostgresNoteRepository } from "@server/notes/postgres-note-repository.ts"
import { sha256Hex } from "@spy4x/platform/tokens"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { insertUser, runBlockedOnLock, withSchema } from "./group-team.ts"

/**
 * Lock-order tests for spy4x/seed#1603: attachment `add`, note `create` and account deletion all
 * lock `users` before `groups`, so running them concurrently on the same account and group never
 * deadlocks (Postgres 40P01).
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`).
 */

const NO_CAPS: AttachmentCaps = { maxFiles: null, maxBytes: null, maxPerRecord: 10 }

/** Waits until a connection in this database is blocked by `blockerPid`, returning its pid. */
async function waitUntilBlockedBy(
  sql: postgres.Sql,
  blockerPid: number,
  pending?: Promise<unknown>,
): Promise<number> {
  let settled: { value: unknown } | null = null
  pending?.then((value) => settled = { value }, (value) => settled = { value })
  const deadline = Date.now() + 15_000
  while (Date.now() < deadline) {
    if (settled) {
      const { value } = settled as { value: unknown }
      throw new Error(
        `operation finished before waiting on backend ${blockerPid}: ${String(value)}`,
      )
    }
    const [row] = await sql<{ pid: number }[]>`
      SELECT pid FROM pg_stat_activity
      WHERE datname = current_database()
        AND ${blockerPid} = ANY(pg_blocking_pids(pid))
      LIMIT 1
    `
    if (row) return row.pid
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
  throw new Error(`nothing waited on backend ${blockerPid} within 15 s`)
}

/** The backend pids currently blocking `pid` in this database. */
async function blockingPidsOf(sql: postgres.Sql, pid: number): Promise<number[]> {
  const [row] = await sql<{ blockers: number[] }[]>`
    SELECT pg_blocking_pids(${pid}) AS blockers
  `
  return row?.blockers ?? []
}

/** Runs the account-deletion transaction (`lockAccountForDeletion`, soft-delete, request row). */
async function requestAccountDeletion(sql: postgres.Sql, userId: number): Promise<boolean> {
  return await sql.begin(async (tx) => {
    if (!(await lockAccountForDeletion(tx, userId))) return false
    await tx`UPDATE users SET deleted_at = now() WHERE id = ${userId}`
    await recordAccountDeletion(tx, userId)
    return true
  })
}

/** One solo owner with a group, a live note and a staged upload ready for `attachments.add`. */
async function soloOwnerWithUpload(sql: postgres.Sql) {
  const groups = new PostgresGroupRepository(sql)
  const notes = new PostgresNoteRepository(sql)
  const attachments = new PostgresAttachmentRepository(sql, noteAttachmentKind, [
    noteAttachmentKind,
  ])
  const owner = await insertUser(sql)
  const groupId = uuidV7()
  await groups.ensureFirst({ id: groupId, name: `Home` }, owner)
  const { note } = await notes.create(
    { groupId, id: uuidV7(), title: `Trip`, body: `` },
    owner,
    null,
  )
  const uploadId = uuidV7()
  const upload: PendingAttachmentUpload = {
    id: uploadId,
    recordId: note.id,
    userId: owner,
    stagingKey: `uploads/tmp/${uploadId}`,
    name: `scan.pdf`,
    contentType: `application/pdf`,
    size: 128,
  }
  await attachments.createUpload(upload, ATTACHMENT_UPLOAD_BUDGET)
  return { groups, notes, attachments, owner, groupId, note, upload }
}

Deno.test(
  `attachment add and account deletion at once both finish without deadlock (#1603)`,
  async () => {
    await withSchema(async (sql) => {
      const { attachments, owner, groupId, upload } = await soloOwnerWithUpload(sql)

      // Hold the upload row so `attachments.add` stops after locking the writer and before its
      // INSERT (which takes the FK lock on `users`).
      const holder = await sql.reserve()
      let adding: Promise<unknown> | null = null
      let deleting: Promise<unknown> | null = null
      try {
        await holder`BEGIN`
        await holder`SELECT 1 FROM file_uploads WHERE id = ${upload.id} FOR UPDATE`
        const [{ pid: holderPid }] = await holder<{ pid: number }[]>`
          SELECT pg_backend_pid() AS pid
        `

        adding = attachments.add(groupId, upload, `attachments/${upload.id}`, NO_CAPS, owner)
        adding.catch(() => {})
        const addPid = await waitUntilBlockedBy(sql, holderPid, adding)

        deleting = requestAccountDeletion(sql, owner)
        deleting.catch(() => {})
        await waitUntilBlockedBy(sql, addPid, deleting)
      } finally {
        await holder`COMMIT`.catch(() => {})
        holder.release()
      }

      const added = await adding!
      const deleted = await deleting!
      expect(added).toMatchObject({ id: upload.id, name: `scan.pdf` })
      expect(deleted).toBe(true)
      expect(await sql`SELECT 1 FROM note_attachments WHERE id = ${upload.id}`).toHaveLength(1)
      expect(await sql`SELECT 1 FROM users WHERE id = ${owner} AND deleted_at IS NOT NULL`)
        .toHaveLength(1)
    })
  },
)

Deno.test(
  `account deletion holding the user row makes attachment add wait on users and refuse cleanly (#1603)`,
  async () => {
    await withSchema(async (sql) => {
      const { attachments, owner, groupId, upload } = await soloOwnerWithUpload(sql)

      // Hold the group row so account deletion stops after locking `users` and before locking
      // `groups`.
      const holder = await sql.reserve()
      let deleting: Promise<unknown> | null = null
      let adding: Promise<unknown> | null = null
      let addBlockers: number[] = []
      let deletePid = 0
      try {
        await holder`BEGIN`
        await holder`SELECT 1 FROM groups WHERE id = ${groupId} FOR UPDATE`
        const [{ pid: holderPid }] = await holder<{ pid: number }[]>`
          SELECT pg_backend_pid() AS pid
        `

        deleting = requestAccountDeletion(sql, owner)
        deleting.catch(() => {})
        deletePid = await waitUntilBlockedBy(sql, holderPid, deleting)

        adding = attachments.add(groupId, upload, `attachments/${upload.id}`, NO_CAPS, owner)
        adding.catch(() => {})
        const addPid = await waitUntilBlockedBy(sql, deletePid, adding)
        // Waiting on `deletePid` alone proves `attachments.add` blocked on `users`, not `groups`
        // (which `holderPid` holds).
        addBlockers = await blockingPidsOf(sql, addPid)
      } finally {
        await holder`COMMIT`.catch(() => {})
        holder.release()
      }

      expect(addBlockers).toEqual([deletePid])
      expect(await deleting!).toBe(true)
      const error = await adding!.then(() => null, (cause) => cause)
      expect(error).toBeInstanceOf(NoteError)
      expect((error as NoteError).code).toBe(`GROUP_NOT_FOUND`)
      expect(await sql`SELECT 1 FROM note_attachments WHERE id = ${upload.id}`).toEqual([])
    })
  },
)

Deno.test(
  `note create and account deletion at once both finish without deadlock (#1603)`,
  async () => {
    await withSchema(async (sql) => {
      const { groups, notes, owner, groupId } = await soloOwnerWithUpload(sql)
      const bystander = await insertUser(sql)
      const otherGroupId = uuidV7()
      await groups.ensureFirst({ id: otherGroupId, name: `Other` }, bystander)
      const noteId = uuidV7()

      // Hold a conflicting note id in another group so `notes.create` stops after its actor/group
      // lock and before the INSERT's FK check on `users`, without locking `owner` or `groupId`.
      const holder = await sql.reserve()
      let creating: Promise<unknown> | null = null
      let deleting: Promise<unknown> | null = null
      try {
        await holder`BEGIN`
        await holder`
          INSERT INTO notes (
            id, group_id, title, body, change_sequence, created_by_user_id, updated_by_user_id
          ) VALUES (${noteId}, ${otherGroupId}, 'Hold', '', 1, ${bystander}, ${bystander})
        `
        const [{ pid: holderPid }] = await holder<{ pid: number }[]>`
          SELECT pg_backend_pid() AS pid
        `

        creating = notes.create({ groupId, id: noteId, title: `Draft`, body: `` }, owner, null)
        creating.catch(() => {})
        const createPid = await waitUntilBlockedBy(sql, holderPid, creating)

        deleting = requestAccountDeletion(sql, owner)
        deleting.catch(() => {})
        await waitUntilBlockedBy(sql, createPid, deleting)
      } finally {
        await holder`ROLLBACK`.catch(() => {})
        holder.release()
      }

      const created = await creating!
      const deleted = await deleting!
      expect(created).toMatchObject({ created: true, note: { id: noteId, title: `Draft` } })
      expect(deleted).toBe(true)
      expect(await sql`SELECT 1 FROM notes WHERE id = ${noteId} AND group_id = ${groupId}`)
        .toHaveLength(1)
      expect(await sql`SELECT 1 FROM users WHERE id = ${owner} AND deleted_at IS NOT NULL`)
        .toHaveLength(1)
    })
  },
)

Deno.test(
  `attachment add during hard account deletion refuses immediately without touching groups (#1603)`,
  async () => {
    await withSchema(async (sql) => {
      const { attachments, owner, groupId, upload } = await soloOwnerWithUpload(sql)
      expect(await requestAccountDeletion(sql, owner)).toBe(true)
      const [{ id: deletionId }] = await sql<{ id: string }[]>`
        UPDATE account_deletions SET delete_after = now() - interval '1 minute'
        WHERE user_id = ${owner}
        RETURNING id
      `

      const holder = await sql.reserve()
      let deleting: Promise<HardDeleteOutcome> | null = null
      let addError: unknown = null
      try {
        await holder`BEGIN`
        await holder`SELECT 1 FROM groups WHERE id = ${groupId} FOR UPDATE`
        const [{ pid: holderPid }] = await holder<{ pid: number }[]>`
          SELECT pg_backend_pid() AS pid
        `

        deleting = hardDeleteAccount(sql, deletionId)
        deleting.catch(() => {})
        await waitUntilBlockedBy(sql, holderPid, deleting)

        // Checking `users.deleted_at IS NULL` before locking `groups` refuses right away without
        // waiting on `groups` or deadlocking against `hardDeleteAccount`.
        addError = await attachments.add(
          groupId,
          upload,
          `attachments/${upload.id}`,
          NO_CAPS,
          owner,
        )
          .then(() => null, (cause) => cause)
      } finally {
        await holder`COMMIT`.catch(() => {})
        holder.release()
      }

      expect(await deleting!).toBe(HardDeleteOutcome.Deleted)
      expect(addError).toBeInstanceOf(NoteError)
      expect((addError as NoteError).code).toBe(`GROUP_NOT_FOUND`)
    })
  },
)

/** A soft-deleted user whose deletion request is due, and the request's id. */
async function dueForDeletion(sql: postgres.Sql, userId: number): Promise<string> {
  return await sql.begin(async (tx) => {
    await tx`UPDATE users SET deleted_at = now() WHERE id = ${userId}`
    const { id } = await recordAccountDeletion(tx, userId)
    await tx`UPDATE account_deletions SET delete_after = now() WHERE id = ${id}`
    return id
  })
}

/** A note in `groupId` created by `creator` and last edited by `editor`. */
async function insertNote(
  sql: postgres.Sql,
  groupId: string,
  creator: number,
  editor: number,
): Promise<void> {
  await sql`
    INSERT INTO notes (
      id, group_id, title, body, change_sequence, created_by_user_id, updated_by_user_id
    ) VALUES (${uuidV7()}, ${groupId}, 'Plan', '', 1, ${creator}, ${editor})
  `
}

Deno.test(`two deletions of people who wrote one note both finish`, async () => {
  await withSchema(async (sql) => {
    const groups = new PostgresGroupRepository(sql)
    const [owner, writer, editor] = [
      await insertUser(sql),
      await insertUser(sql),
      await insertUser(sql),
    ]
    const groupId = uuidV7()
    await groups.ensureFirst({ id: groupId, name: `Team` }, owner)
    await insertNote(sql, groupId, writer, editor)
    const requests = [await dueForDeletion(sql, editor), await dueForDeletion(sql, writer)]

    const settled = await runBlockedOnLock(sql, groupId, [
      () => hardDeleteAccount(sql, requests[0]),
      () => hardDeleteAccount(sql, requests[1]),
    ])

    const deleted = { status: `fulfilled`, value: HardDeleteOutcome.Deleted }
    expect(settled).toEqual([deleted, deleted])
  })
})

Deno.test(`deletions of a group's creator and of its owner at once both finish`, async () => {
  await withSchema(async (sql) => {
    const groups = new PostgresGroupRepository(sql)
    const [creator, owner] = [await insertUser(sql), await insertUser(sql)]
    const [groupId, auditOnly] = [uuidV7(), uuidV7()].sort()
    await groups.ensureFirst({ id: groupId, name: `Team` }, creator)
    // The creator handed the group over and left; their note stayed.
    await sql`UPDATE groups SET owner_user_id = ${owner} WHERE id = ${groupId}`
    await sql`UPDATE group_members SET user_id = ${owner} WHERE group_id = ${groupId}`
    await insertNote(sql, groupId, creator, creator)
    // A second handover left only an audit event, so the creator must be cleared here too.
    await sql`INSERT INTO groups (id, name, owner_user_id, created_by_user_id)
      VALUES (${auditOnly}, 'Other', ${owner}, ${creator})`
    await sql`INSERT INTO audit_events (event_kind, actor_user_id, group_id)
      VALUES ('note.created', ${creator}, ${groupId}), ('group.created', ${creator}, ${auditOnly})`
    const requests = [await dueForDeletion(sql, creator), await dueForDeletion(sql, owner)]

    const settled = await runBlockedOnLock(sql, groupId, [
      () => hardDeleteAccount(sql, requests[0]),
      () => hardDeleteAccount(sql, requests[1]),
    ])

    const deleted = { status: `fulfilled`, value: HardDeleteOutcome.Deleted }
    expect(settled).toEqual([deleted, deleted])
  })
})

Deno.test(`a guest's deletion locks owned and authored groups in id order`, async () => {
  await withSchema(async (sql) => {
    const groups = new PostgresGroupRepository(sql)
    const [guest, other] = [await insertUser(sql), await insertUser(sql)]
    await sql`UPDATE users SET guest_since = now() WHERE id = ${guest}`
    const authored = uuidV7()
    await groups.ensureFirst({ id: authored, name: `Theirs` }, other)
    const owned = uuidV7()
    await groups.ensureFirst({ id: owned, name: `Own` }, guest)
    await insertNote(sql, authored, guest, guest)

    const holder = await sql.reserve()
    let deleting: Promise<boolean> | null = null
    try {
      await holder`BEGIN`
      await holder`SELECT 1 FROM groups WHERE id = ${authored} FOR UPDATE`
      const [{ pid }] = await holder<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`
      deleting = sql.begin((tx) => deleteGuest(tx, guest))
      deleting.catch(() => {})
      await waitUntilBlockedBy(sql, pid, deleting)
      // Still free: the deletion takes the later group only after the earlier one.
      await sql`SELECT 1 FROM groups WHERE id = ${owned} FOR UPDATE NOWAIT`
    } finally {
      await holder`COMMIT`.catch(() => {})
      holder.release()
    }
    expect(await deleting!).toBe(true)
  })
})

Deno.test(`account deletion locks owned and authored groups in id order`, async () => {
  await withSchema(async (sql) => {
    const groups = new PostgresGroupRepository(sql)
    const [person, other] = [await insertUser(sql), await insertUser(sql)]
    // Ids are time-ordered, so the authored group comes before the owned one.
    const authored = uuidV7()
    await groups.ensureFirst({ id: authored, name: `Theirs` }, other)
    const owned = uuidV7()
    await groups.ensureFirst({ id: owned, name: `Own` }, person)
    await insertNote(sql, authored, person, person)
    const request = await dueForDeletion(sql, person)

    const holder = await sql.reserve()
    let deleting: Promise<unknown> | null = null
    try {
      await holder`BEGIN`
      await holder`SELECT 1 FROM groups WHERE id = ${authored} FOR UPDATE`
      const [{ pid }] = await holder<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`
      deleting = hardDeleteAccount(sql, request)
      deleting.catch(() => {})
      await waitUntilBlockedBy(sql, pid, deleting)
      // Still free: the deletion takes the later group only after the earlier one.
      await sql`SELECT 1 FROM groups WHERE id = ${owned} FOR UPDATE NOWAIT`
    } finally {
      await holder`COMMIT`.catch(() => {})
      holder.release()
    }
    expect(await deleting!).toBe(HardDeleteOutcome.Deleted)
  })
})

const NO_INVITE_LIMITS: InvitationPlan = { maxMembers: null, memberRoles: true }

/** One owner with a group, a pending link invitation, and a separate invitee. */
async function ownerWithInvitation(sql: postgres.Sql) {
  const groups = new PostgresGroupRepository(sql)
  const invitations = new PostgresInvitationRepository(sql)
  const owner = await insertUser(sql)
  const invitee = await insertUser(sql)
  const groupId = uuidV7()
  await groups.ensureFirst({ id: groupId, name: `Team` }, owner)
  const token = newInvitationToken()
  const created = await invitations.create(
    {
      groupId,
      role: GroupRole.EDITOR,
      expiresInDays: 7,
      maxUses: 1,
      email: null,
      tokenHash: await sha256Hex(token),
    },
    owner,
    NO_INVITE_LIMITS,
  )
  if (!created) throw new Error(`The invitation was not created`)
  return {
    invitations,
    owner,
    invitee,
    groupId,
    invitationId: created.invitation.id,
    lookup: await invitationLookup({ token }),
  }
}

Deno.test(
  `invitation accept and account deletion of the inviting owner at once both finish without deadlock (#2634)`,
  async () => {
    await withSchema(async (sql) => {
      const { invitations, owner, invitee, groupId, invitationId, lookup } =
        await ownerWithInvitation(sql)

      // Hold the invitation row so `accept` stops after locking `users` and `groups` and before
      // its INSERT into `group_members` (which takes a `FOR KEY SHARE` FK lock on `owner`).
      const holder = await sql.reserve()
      let accepting: Promise<unknown> | null = null
      let deleting: Promise<unknown> | null = null
      try {
        await holder`BEGIN`
        await holder`SELECT 1 FROM group_invitations WHERE id = ${invitationId} FOR UPDATE`
        const [{ pid: holderPid }] = await holder<{ pid: number }[]>`
          SELECT pg_backend_pid() AS pid
        `

        accepting = invitations.accept(lookup, invitee, NO_INVITE_LIMITS)
        accepting.catch(() => {})
        const acceptPid = await waitUntilBlockedBy(sql, holderPid, accepting)

        deleting = requestAccountDeletion(sql, owner)
        deleting.catch(() => {})
        await waitUntilBlockedBy(sql, acceptPid, deleting)
      } finally {
        await holder`COMMIT`.catch(() => {})
        holder.release()
      }

      const accepted = await accepting!
      const deleted = await deleting!
      expect(accepted).toMatchObject({ groupId, role: GroupRole.EDITOR })
      expect(deleted).toBe(true)
      expect(
        await sql`
          SELECT 1 FROM group_members
          WHERE group_id = ${groupId} AND user_id = ${invitee} AND added_by_user_id = ${owner}
        `,
      ).toHaveLength(1)
      expect(await sql`SELECT 1 FROM users WHERE id = ${owner} AND deleted_at IS NOT NULL`)
        .toHaveLength(1)
    })
  },
)

Deno.test(
  `account deletion holding the inviting owner row makes invitation accept wait on users and refuse cleanly (#2634)`,
  async () => {
    await withSchema(async (sql) => {
      const { invitations, owner, invitee, groupId, lookup } = await ownerWithInvitation(sql)

      // Hold the group row so account deletion stops after locking `users` and before locking
      // `groups`.
      const holder = await sql.reserve()
      let deleting: Promise<unknown> | null = null
      let accepting: Promise<unknown> | null = null
      let acceptBlockers: number[] = []
      let deletePid = 0
      try {
        await holder`BEGIN`
        await holder`SELECT 1 FROM groups WHERE id = ${groupId} FOR UPDATE`
        const [{ pid: holderPid }] = await holder<{ pid: number }[]>`
          SELECT pg_backend_pid() AS pid
        `

        deleting = requestAccountDeletion(sql, owner)
        deleting.catch(() => {})
        deletePid = await waitUntilBlockedBy(sql, holderPid, deleting)

        accepting = invitations.accept(lookup, invitee, NO_INVITE_LIMITS)
        accepting.catch(() => {})
        const acceptPid = await waitUntilBlockedBy(sql, deletePid, accepting)
        // Waiting on `deletePid` alone proves `accept` blocked on `users`, not `groups`
        // (which `holderPid` holds).
        acceptBlockers = await blockingPidsOf(sql, acceptPid)
      } finally {
        await holder`COMMIT`.catch(() => {})
        holder.release()
      }

      expect(acceptBlockers).toEqual([deletePid])
      expect(await deleting!).toBe(true)
      const error = await accepting!.then(() => null, (cause) => cause)
      expect(error).toBeInstanceOf(InvitationError)
      expect((error as InvitationError).code).toBe(`INVITATION_REVOKED`)
      expect(
        await sql`SELECT 1 FROM group_members WHERE group_id = ${groupId} AND user_id = ${invitee}`,
      ).toEqual([])
    })
  },
)
