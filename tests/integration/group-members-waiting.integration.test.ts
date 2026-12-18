/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { GroupError, GroupRole } from "@domain/groups"
import { recordAccountDeletion } from "@server/auth/account-deletion.ts"
import { auditRows, revision, team, withSchema } from "./group-team.ts"

/**
 * The members of a group who wait for their account to be deleted (#1746) against a real
 * Postgres built from schema.sql: the owner and admins see and remove them, nobody changes their
 * role or hands them the group. Needs "DB_HOST", "DB_USER", "DB_PASS" and "DB_NAME"
 * (`test:integration:throwaway`); it fails when they are missing.
 */

/** Puts `userId` in the wait, as a deletion request does: soft-deleted, then the request. */
async function waitForDeletion(sql: postgres.Sql, userId: number) {
  await sql`UPDATE users SET deleted_at = now() WHERE id = ${userId}`
  await recordAccountDeletion(sql, userId)
}

async function refusal(write: Promise<unknown>): Promise<string> {
  try {
    await write
  } catch (error) {
    if (error instanceof GroupError) return error.code
    throw error
  }
  throw new Error("The write was not refused")
}

async function isMember(sql: postgres.Sql, groupId: string, userId: number): Promise<boolean> {
  const rows = await sql`
    SELECT 1 FROM group_members WHERE group_id = ${groupId} AND user_id = ${userId}
  `
  return rows.length > 0
}

async function groupCount(sql: postgres.Sql, userId: number): Promise<number> {
  const [row] = await sql<{ count: number }[]>`
    SELECT count(*)::int AS count FROM group_members WHERE user_id = ${userId}
  `
  return row.count
}

Deno.test(`every reader role sees a member waiting for deletion, marked, and not counted`, async () => {
  await withSchema(async (sql) => {
    const { repository, groupId, owner, admin, editor, viewer, onlyHere } = await team(sql)
    await waitForDeletion(sql, onlyHere)

    for (const reader of [owner, admin, editor, viewer]) {
      const result = await repository.listMembers(groupId, reader)
      const rows = result!.members.map((m) => [m.userId, m.waitingForDeletion])
      expect(rows).toEqual([
        [owner, false],
        [admin, false],
        [editor, false],
        [viewer, false],
        [onlyHere, true],
      ])
      // The count is the per-seat figure for billing: live members only.
      expect(result!.memberCount).toBe(4)
    }
  })
})

Deno.test(`the owner removes a member waiting for deletion, with everything a removal does`, async () => {
  await withSchema(async (sql) => {
    const { repository, groupId, owner, editor } = await team(sql)
    const hash = `d`.repeat(64)
    await sql`INSERT INTO api_tokens (id, user_id, group_id, name, token_hash, access)
      VALUES (${uuidV7()}, ${editor}, ${groupId}, 'script', ${hash}, 1)`
    await waitForDeletion(sql, editor)
    const before = await revision(sql, groupId)

    expect(await repository.removeMember(groupId, editor, owner)).toBe(true)

    expect(await isMember(sql, groupId, editor)).toBe(false)
    // `find` hides a soft-deleted person's tokens, so read the row itself.
    const [token] = await sql<{ revokedAt: Date | null }[]>`
      SELECT revoked_at FROM api_tokens WHERE token_hash = ${hash}
    `
    expect(token.revokedAt).not.toBe(null)
    expect((await sql`SELECT 1 FROM notifications WHERE user_id = ${editor}`).length).toBe(1)
    expect((await auditRows(sql, groupId, `group.member_removed`)).map((r) => r.targetUserId))
      .toEqual([editor])
    expect(await revision(sql, groupId)).not.toBe(before)
  })
})

Deno.test(`removing a waiting member from their only group gives them no replacement group`, async () => {
  await withSchema(async (sql) => {
    const { repository, groupId, owner, onlyHere } = await team(sql)
    await waitForDeletion(sql, onlyHere)

    expect(await repository.removeMember(groupId, onlyHere, owner)).toBe(true)

    expect(await groupCount(sql, onlyHere)).toBe(0)
  })
})

Deno.test(`an admin removes a waiting viewer or editor but not a waiting admin`, async () => {
  await withSchema(async (sql) => {
    const { repository, groupId, owner, admin, editor, viewer } = await team(sql)
    const other = await sql<{ id: number }[]>`
      WITH auth_user AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id)
      INSERT INTO users (id) SELECT id FROM auth_user RETURNING id
    `
    await sql`INSERT INTO group_members (group_id, user_id, role, added_by_user_id)
      VALUES (${groupId}, ${other[0].id}, ${GroupRole.ADMIN}, ${owner})`
    await waitForDeletion(sql, other[0].id)
    await waitForDeletion(sql, editor)
    await waitForDeletion(sql, viewer)

    expect(await refusal(repository.removeMember(groupId, other[0].id, admin))).toBe(
      `ROLE_INSUFFICIENT`,
    )
    expect(await repository.removeMember(groupId, editor, admin)).toBe(true)
    expect(await repository.removeMember(groupId, viewer, admin)).toBe(true)
    expect(await isMember(sql, groupId, other[0].id)).toBe(true)
  })
})

Deno.test(`the owner waiting for deletion cannot be removed`, async () => {
  await withSchema(async (sql) => {
    const { repository, groupId, owner, admin } = await team(sql)
    await waitForDeletion(sql, owner)

    expect(await refusal(repository.removeMember(groupId, owner, admin))).toBe(`LAST_OWNER`)
  })
})

Deno.test(`a soft-deleted member with no deletion request stays hidden and cannot be removed`, async () => {
  await withSchema(async (sql) => {
    const { repository, groupId, owner, editor } = await team(sql)
    await sql`UPDATE users SET deleted_at = now() WHERE id = ${editor}`

    const listed = await repository.listMembers(groupId, owner)
    expect(listed!.members.some((m) => m.userId === editor)).toBe(false)
    expect(await refusal(repository.removeMember(groupId, editor, owner))).toBe(`MEMBER_NOT_FOUND`)
    expect(await isMember(sql, groupId, editor)).toBe(true)
  })
})

Deno.test(`the role of a member waiting for deletion cannot be changed`, async () => {
  await withSchema(async (sql) => {
    const { repository, groupId, owner, editor } = await team(sql)
    await waitForDeletion(sql, editor)

    expect(await refusal(repository.changeMemberRole(groupId, editor, GroupRole.ADMIN, owner)))
      .toBe(`MEMBER_NOT_FOUND`)
    const [row] = await sql<{ role: number }[]>`
      SELECT role FROM group_members WHERE group_id = ${groupId} AND user_id = ${editor}
    `
    expect(row.role).toBe(GroupRole.EDITOR)
  })
})

Deno.test(`a group cannot be handed to a member waiting for deletion`, async () => {
  await withSchema(async (sql) => {
    const { repository, groupId, owner, admin } = await team(sql)
    await waitForDeletion(sql, admin)

    expect(await refusal(repository.transferOwnership(groupId, admin, owner)))
      .toBe(`MEMBER_NOT_FOUND`)
    const [group] = await sql<{ ownerUserId: number }[]>`
      SELECT owner_user_id FROM groups WHERE id = ${groupId}
    `
    expect(group.ownerUserId).toBe(owner)
  })
})

Deno.test(`a person waiting for deletion cannot remove, change, transfer or leave`, async () => {
  await withSchema(async (sql) => {
    const { repository, groupId, owner, admin, viewer } = await team(sql)
    await waitForDeletion(sql, owner)
    await waitForDeletion(sql, admin)

    expect(await refusal(repository.removeMember(groupId, viewer, owner))).toBe(`USER_NOT_ACTIVE`)
    expect(await refusal(repository.removeMember(groupId, viewer, admin))).toBe(`USER_NOT_ACTIVE`)
    expect(await refusal(repository.transferOwnership(groupId, viewer, owner))).toBe(
      `USER_NOT_ACTIVE`,
    )
    expect(await refusal(repository.leave(groupId, admin))).toBe(`USER_NOT_ACTIVE`)
    expect(await isMember(sql, groupId, viewer)).toBe(true)
  })
})
