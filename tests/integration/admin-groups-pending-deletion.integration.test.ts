/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { GroupRole } from "@domain/groups"
import { UserRole } from "@domain/identity"
import { recordAccountDeletion } from "@server/auth/account-deletion.ts"
import {
  AdminGroupActOutcome,
  adminGroupRows,
  OPERATOR_DETAIL,
} from "@server/groups/admin-groups.ts"
import { auditRows, operatorUser, team, withSchema } from "./group-team.ts"

/**
 * The operator actions on a member waiting for deletion (#1697) against a real Postgres built from
 * schema.sql: removing them and transferring their group, with the same rank, last-group and
 * not-found refusals as for any member.
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (recipe in docs/handoff.md). It fails when
 * they are missing rather than skipping.
 */

/**
 * Puts `userId` in the wait before their account is deleted for good, as a deletion request does:
 * the `users` row soft-deleted, then the request with its invitation revocations.
 */
async function waitForDeletion(sql: postgres.Sql, userId: number) {
  await sql`UPDATE users SET deleted_at = now() WHERE id = ${userId}`
  await recordAccountDeletion(sql, userId)
}

async function supervisorOf(sql: postgres.Sql) {
  return { id: await operatorUser(sql, UserRole.SUPERVISOR), role: UserRole.SUPERVISOR }
}

async function isMember(sql: postgres.Sql, groupId: string, userId: number): Promise<boolean> {
  const [row] = await sql`
    SELECT 1 FROM group_members WHERE group_id = ${groupId} AND user_id = ${userId}
  `
  return row !== undefined
}

async function ownerOf(sql: postgres.Sql, groupId: string): Promise<number> {
  const [group] = await sql<{ ownerUserId: number }[]>`
    SELECT owner_user_id FROM groups WHERE id = ${groupId}
  `
  return group.ownerUserId
}

Deno.test(`a supervisor removes a member waiting for deletion, who loses tokens, with an audit row`, async () => {
  await withSchema(async (sql) => {
    const { groupId, editor } = await team(sql)
    const supervisor = await supervisorOf(sql)
    const hash = `c`.repeat(64)
    await sql`INSERT INTO api_tokens (id, user_id, group_id, name, token_hash, access)
      VALUES (${uuidV7()}, ${editor}, ${groupId}, 'script', ${hash}, 1)`
    await waitForDeletion(sql, editor)

    expect(await adminGroupRows(sql).removeMember(supervisor, groupId, editor)).toBe(
      AdminGroupActOutcome.Done,
    )
    expect(await isMember(sql, groupId, editor)).toBe(false)
    // `find` hides a soft-deleted person's tokens, so read the row itself: it is revoked too.
    const [token] = await sql<{ revokedAt: Date | null }[]>`
      SELECT revoked_at FROM api_tokens WHERE token_hash = ${hash}
    `
    expect(token.revokedAt).not.toBe(null)
    // The removal notice waits in their inbox, should a sign-in restore the account.
    const notices = await sql`SELECT 1 FROM notifications WHERE user_id = ${editor}`
    expect(notices.length).toBe(1)
    expect(await auditRows(sql, groupId, `group.member_removed`)).toEqual([{
      actorUserId: supervisor.id,
      targetUserId: editor,
      entityId: null,
      details: { role: GroupRole.EDITOR, [OPERATOR_DETAIL]: 1 },
    }])
  })
})

Deno.test(`a supervisor cannot remove a member waiting for deletion whose role is theirs or higher`, async () => {
  await withSchema(async (sql) => {
    const { groupId, admin, editor } = await team(sql)
    const supervisor = await supervisorOf(sql)
    await sql`UPDATE users SET role = ${UserRole.SUPERVISOR} WHERE id = ${admin}`
    await sql`UPDATE users SET role = ${UserRole.ADMIN} WHERE id = ${editor}`
    await waitForDeletion(sql, admin)
    await waitForDeletion(sql, editor)
    const rows = adminGroupRows(sql)

    expect(await rows.removeMember(supervisor, groupId, admin)).toBe(
      AdminGroupActOutcome.Outranked,
    )
    expect(await rows.removeMember(supervisor, groupId, editor)).toBe(
      AdminGroupActOutcome.Outranked,
    )
    expect(await isMember(sql, groupId, admin)).toBe(true)
    expect(await isMember(sql, groupId, editor)).toBe(true)
    expect(await auditRows(sql, groupId, `group.member_removed`)).toEqual([])
  })
})

Deno.test(`an operator cannot remove a soft-deleted member who has no deletion request`, async () => {
  await withSchema(async (sql) => {
    const { groupId, editor } = await team(sql)
    await sql`UPDATE users SET deleted_at = now() WHERE id = ${editor}`

    expect(await adminGroupRows(sql).removeMember(await supervisorOf(sql), groupId, editor))
      .toBe(AdminGroupActOutcome.NotFound)
    expect(await isMember(sql, groupId, editor)).toBe(true)
  })
})

Deno.test(`an operator cannot remove a person waiting for deletion who is not a member`, async () => {
  await withSchema(async (sql) => {
    const { groupId, stranger } = await team(sql)
    await waitForDeletion(sql, stranger)

    expect(await adminGroupRows(sql).removeMember(await supervisorOf(sql), groupId, stranger))
      .toBe(AdminGroupActOutcome.NotFound)
  })
})

Deno.test(`an operator cannot remove a member waiting for deletion from their only group`, async () => {
  await withSchema(async (sql) => {
    const { groupId, onlyHere } = await team(sql)
    await waitForDeletion(sql, onlyHere)

    expect(await adminGroupRows(sql).removeMember(await supervisorOf(sql), groupId, onlyHere))
      .toBe(AdminGroupActOutcome.LastGroup)
    expect(await isMember(sql, groupId, onlyHere)).toBe(true)
  })
})

Deno.test(`a supervisor cannot transfer a group whose owner, an admin, waits for deletion`, async () => {
  await withSchema(async (sql) => {
    const { groupId, owner, editor } = await team(sql)
    await sql`UPDATE users SET role = ${UserRole.ADMIN} WHERE id = ${owner}`
    await waitForDeletion(sql, owner)

    expect(await adminGroupRows(sql).transferOwnership(await supervisorOf(sql), groupId, editor))
      .toBe(AdminGroupActOutcome.Outranked)
    expect(await ownerOf(sql, groupId)).toBe(owner)
    expect(await auditRows(sql, groupId, `group.ownership_transferred`)).toEqual([])
  })
})

Deno.test(`a supervisor cannot transfer a group whose owner, a supervisor, waits for deletion`, async () => {
  await withSchema(async (sql) => {
    const { groupId, owner, editor } = await team(sql)
    await sql`UPDATE users SET role = ${UserRole.SUPERVISOR} WHERE id = ${owner}`
    await waitForDeletion(sql, owner)

    expect(await adminGroupRows(sql).transferOwnership(await supervisorOf(sql), groupId, editor))
      .toBe(AdminGroupActOutcome.Outranked)
    expect(await ownerOf(sql, groupId)).toBe(owner)
  })
})

Deno.test(`a supervisor transfers a group whose owner, ranked below them, waits for deletion`, async () => {
  await withSchema(async (sql) => {
    const { groupId, owner, editor } = await team(sql)
    await sql`UPDATE users SET role = ${UserRole.OPERATOR} WHERE id = ${owner}`
    await waitForDeletion(sql, owner)
    const supervisor = await supervisorOf(sql)

    expect(await adminGroupRows(sql).transferOwnership(supervisor, groupId, editor)).toBe(
      AdminGroupActOutcome.Done,
    )
    expect(await ownerOf(sql, groupId)).toBe(editor)
    expect(await auditRows(sql, groupId, `group.ownership_transferred`)).toEqual([{
      actorUserId: supervisor.id,
      targetUserId: editor,
      entityId: null,
      details: { previousOwnerId: owner, [OPERATOR_DETAIL]: 1 },
    }])
  })
})

Deno.test(`a supervisor cannot transfer a group to a member waiting for deletion`, async () => {
  await withSchema(async (sql) => {
    const { groupId, owner, editor } = await team(sql)
    await waitForDeletion(sql, editor)

    expect(await adminGroupRows(sql).transferOwnership(await supervisorOf(sql), groupId, editor))
      .toBe(AdminGroupActOutcome.NotFound)
    expect(await ownerOf(sql, groupId)).toBe(owner)
  })
})
