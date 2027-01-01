import type postgres from "postgres"
import {
  assertCanChangeRole,
  assertCanLeave,
  assertCanRemoveMember,
  assertCanTransfer,
  canSeeMemberEmails,
  canSeeMemberLastSeen,
  GroupError,
  GroupMembersResult,
  GroupMemberSummary,
  GroupRole,
} from "@domain/groups"
import { handOverBilling } from "@server/billing/handover.ts"
import { apiTokenRows } from "@server/api-tokens/api-tokens.ts"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { recordAccessChange } from "./group-change-log.ts"
import { notifyOwnershipReceived, notifyRemoved, notifyRoleChanged } from "./group-notifications.ts"
import { revokeInvitationsOf } from "./invitation-revocation.ts"
import {
  accountFirstGroupName,
  auditGroupEvent,
  getGroupSummaryForMember,
  hasActiveGroup,
  insertFirstGroup,
  lockActiveGroup,
  lockMemberRoles,
  lockUsers,
  type MemberRow,
} from "./group-store.ts"

interface MemberSummaryRow extends postgres.Row {
  userId: number
  name: string
  pictureId: string | null
  email?: string | null
  lastSeenAt?: Date | null
  guest: boolean
  role: GroupRole
  joinedAt: Date
  waitingForDeletion: boolean
  isYou: boolean
}

const MEMBER_ROLE_CHANGED_EVENT = `group.member_role_changed`
const MEMBER_REMOVED_EVENT = `group.member_removed`
const MEMBER_LEFT_EVENT = `group.member_left`
export const OWNERSHIP_TRANSFERRED_EVENT = `group.ownership_transferred`

/**
 * Most members one members read returns. Members join by invitation, and a plan caps them far
 * below this, so a group this large is not expected; the list then shows its oldest members and
 * stops, instead of reading without end, and the read's `memberCount` says how many there are.
 */
const MEMBER_LIST_LIMIT = 1000

export async function listGroupMemberUserIds(
  sql: postgres.Sql,
  groupId: string,
): Promise<number[]> {
  const rows = await sql<MemberRow[]>`
    SELECT group_members.user_id
    FROM group_members
    INNER JOIN users ON users.id = group_members.user_id AND users.deleted_at IS NULL
    INNER JOIN groups ON groups.id = group_members.group_id AND groups.deleted_at IS NULL
    WHERE group_members.group_id = ${groupId}
    ORDER BY group_members.user_id
  `
  return rows.map((row) => row.userId)
}

export async function listGroupMembers(
  sql: postgres.Sql,
  groupId: string,
  actorId: number,
): Promise<GroupMembersResult | null> {
  const actor = await getGroupSummaryForMember(sql, groupId, actorId)
  if (!actor) return null
  const [members, [count]] = await Promise.all([
    readGroupMembers(sql, groupId, actorId, {
      emails: canSeeMemberEmails(actor.role),
      lastSeen: canSeeMemberLastSeen(actor.role),
    }),
    sql<{ memberCount: number }[]>`
      SELECT count(*)::int AS member_count
      FROM group_members
      INNER JOIN users ON users.id = group_members.user_id AND users.deleted_at IS NULL
      WHERE group_members.group_id = ${groupId}
    `,
  ])
  return { members, memberCount: count.memberCount }
}

/**
 * The members of a group as `actorId` sees them, oldest first; with `only`, just that member.
 * With `emails`, each carries the address on their sign-in key, `null` for an account with none;
 * without it, no member carries an `email` field at all. `lastSeen` does the same for
 * `lastSeenAt`. A member waiting for deletion is listed, marked `waitingForDeletion`.
 */
async function readGroupMembers(
  sql: postgres.Sql | postgres.TransactionSql,
  groupId: string,
  actorId: number,
  { emails, lastSeen, only }: { emails: boolean; lastSeen: boolean; only?: number },
): Promise<GroupMemberSummary[]> {
  return await sql<MemberSummaryRow[]>`
    SELECT
      group_members.user_id,
      btrim(concat_ws(' ', users.first_name, users.last_name)) AS name,
      -- A picture still prepared or refused (#464) is not shown: the initials are.
      CASE WHEN coalesce(users.picture_state, 2) = 2 THEN users.picture_id END AS picture_id,
      ${
    emails
      ? sql`(
        SELECT auth_keys.email
        FROM auth_keys
        WHERE auth_keys.user_id = group_members.user_id AND auth_keys.email IS NOT NULL
        ORDER BY auth_keys.id
        LIMIT 1
      ) AS email,`
      : sql``
  }
      ${lastSeen ? sql`users.last_seen_at,` : sql``}
      users.guest_since IS NOT NULL AS guest,
      group_members.role,
      group_members.created_at AS joined_at,
      users.deleted_at IS NOT NULL AS waiting_for_deletion,
      group_members.user_id = ${actorId} AS is_you
    FROM group_members
    INNER JOIN users ON users.id = group_members.user_id AND (
      users.deleted_at IS NULL
      OR EXISTS (SELECT 1 FROM account_deletions WHERE account_deletions.user_id = users.id)
    )
    WHERE group_members.group_id = ${groupId}
      ${only === undefined ? sql`` : sql`AND group_members.user_id = ${only}`}
    ORDER BY group_members.created_at, group_members.user_id
    LIMIT ${MEMBER_LIST_LIMIT}
  `
}

/**
 * The rule is checked twice: by the handler before it calls this, and here on rows this
 * transaction has locked, so a role changed in between cannot slip through. Locking the group
 * row first makes every member change of one group wait for the one before it.
 */
export async function changeGroupMemberRole(
  sql: postgres.Sql,
  groupId: string,
  userId: number,
  role: GroupRole,
  actorId: number,
  requestId?: string,
): Promise<GroupMemberSummary | null> {
  return await sql.begin(async (transaction: postgres.TransactionSql) => {
    if (!await lockActiveGroup(transaction, groupId)) return null
    const roles = await lockMemberRoles(transaction, groupId, [actorId, userId])
    assertCanChangeRole(roles.get(actorId) ?? null, roles.get(userId) ?? null, role)
    if (roles.get(userId) !== role) {
      await transaction`
        UPDATE group_members
        SET role = ${role}, updated_at = CURRENT_TIMESTAMP
        WHERE group_id = ${groupId} AND user_id = ${userId}
      `
      await auditGroupEvent(transaction, groupId, actorId, MEMBER_ROLE_CHANGED_EVENT, requestId, {
        targetUserId: userId,
        details: { from: roles.get(userId)!, to: role },
      })
      await notifyRoleChanged(transaction, groupId, userId, roles.get(userId)!, role)
      // A demoted member's links must not let anyone in above what they may now invite with.
      await revokeInvitationsOf(transaction, groupId, userId, role, actorId, requestId)
      // A demoted member can still read the group, so nobody loses access: the raised revision
      // and the group's hint are what take a write away from their open pages.
      await recordAccessChange(transaction, groupId, actorId, MEMBER_ROLE_CHANGED_EVENT, [])
    }
    // Only the owner and an admin get this far, and both may see addresses.
    return (await readGroupMembers(transaction, groupId, actorId, {
      emails: true,
      lastSeen: true,
      only: userId,
    }))[0]
  })
}

export async function removeGroupMember(
  sql: postgres.Sql,
  groupId: string,
  userId: number,
  actorId: number,
  requestId?: string,
): Promise<boolean> {
  return await sql.begin(async (transaction: postgres.TransactionSql) => {
    // Users before the group, as a delete locks them, so the two wait for each other in one
    // order: a delete and a removal at once cannot both leave the person without a group.
    const waiting = await lockUsers(transaction, [actorId, userId], actorId)
    if (!await lockActiveGroup(transaction, groupId)) return false
    const roles = await lockMemberRoles(transaction, groupId, [actorId, userId], true)
    assertCanRemoveMember(roles.get(actorId) ?? null, roles.get(userId) ?? null)
    await dropMember(transaction, groupId, userId, waiting.has(userId))
    await auditGroupEvent(transaction, groupId, actorId, MEMBER_REMOVED_EVENT, requestId, {
      targetUserId: userId,
    })
    await notifyRemoved(transaction, groupId, userId)
    // Their own links would let them back in.
    await revokeInvitationsOf(transaction, groupId, userId, null, actorId, requestId)
    await recordAccessChange(transaction, groupId, actorId, MEMBER_REMOVED_EVENT, [userId])
    return true
  })
}

/**
 * Checks {@link assertCanTransfer} on locked rows, so of two transfers at once the second finds
 * its actor an admin and is refused. The old owner is demoted before the new one is promoted:
 * the unique index on the owner role refuses any order that would hold two owners at once.
 */
export async function transferGroupOwnership(
  sql: postgres.Sql,
  groupId: string,
  userId: number,
  actorId: number,
  requestId?: string,
): Promise<boolean> {
  return await sql.begin(async (transaction: postgres.TransactionSql) => {
    // Users before the group, in the order a removal takes them.
    await lockUsers(transaction, [actorId, userId], actorId)
    if (!await lockActiveGroup(transaction, groupId)) return false
    const roles = await lockMemberRoles(transaction, groupId, [actorId, userId])
    assertCanTransfer(roles.get(actorId) ?? null, roles.get(userId) ?? null)
    // A live subscription gets its cancel queued; the old owner's customer is handed over.
    await handOverBilling(transaction, groupId)
    await transaction`
      UPDATE group_members
      SET role = ${GroupRole.ADMIN}, updated_at = CURRENT_TIMESTAMP
      WHERE group_id = ${groupId} AND user_id = ${actorId}
    `
    await transaction`
      UPDATE group_members
      SET role = ${GroupRole.OWNER}, updated_at = CURRENT_TIMESTAMP
      WHERE group_id = ${groupId} AND user_id = ${userId}
    `
    await transaction`
      UPDATE groups SET owner_user_id = ${userId}, updated_at = CURRENT_TIMESTAMP
      WHERE id = ${groupId}
    `
    await auditGroupEvent(transaction, groupId, actorId, OWNERSHIP_TRANSFERRED_EVENT, requestId, {
      targetUserId: userId,
    })
    await notifyOwnershipReceived(transaction, groupId, userId)
    // The old owner is now an admin: their admin links go, their viewer and editor links stay.
    // The new owner may invite with every role, so their links all stay.
    await revokeInvitationsOf(transaction, groupId, actorId, GroupRole.ADMIN, actorId, requestId)
    // Both keep reading the group; the raised revision updates their open pages' controls.
    await recordAccessChange(transaction, groupId, actorId, OWNERSHIP_TRANSFERRED_EVENT, [])
    return true
  })
}

export async function leaveGroup(
  sql: postgres.Sql,
  groupId: string,
  actorId: number,
  requestId?: string,
): Promise<boolean> {
  return await sql.begin(async (transaction: postgres.TransactionSql) => {
    await lockUsers(transaction, [actorId], actorId)
    if (!await lockActiveGroup(transaction, groupId)) return false
    const roles = await lockMemberRoles(transaction, groupId, [actorId])
    assertCanLeave(roles.get(actorId) ?? null)
    if (!await hasActiveGroup(transaction, actorId, groupId)) {
      throw new GroupError(
        `LAST_GROUP`,
        `You cannot leave your only group. Create another first.`,
      )
    }
    await dropMember(transaction, groupId, actorId)
    await auditGroupEvent(transaction, groupId, actorId, MEMBER_LEFT_EVENT, requestId)
    await revokeInvitationsOf(transaction, groupId, actorId, null, actorId, requestId)
    await recordAccessChange(transaction, groupId, actorId, MEMBER_LEFT_EVENT, [actorId])
    return true
  })
}

/**
 * Deletes one membership, the one way a person leaves a group or is removed from it. What the
 * member wrote stays in the group with their name on it. Their API tokens for the group are
 * revoked, so none works again if the person is added back. A member left with no active
 * group gets a new one, as a delete gives them, unless they wait for deletion.
 */
async function dropMember(
  sql: postgres.TransactionSql,
  groupId: string,
  userId: number,
  waiting = false,
): Promise<void> {
  await sql`DELETE FROM group_members WHERE group_id = ${groupId} AND user_id = ${userId}`
  await apiTokenRows(sql).revoke({ userId, groupId }, `membership-ended`)
  // A waiting member's restored account gets its group at the next sign-in (`ensureFirst`).
  if (!waiting && !await hasActiveGroup(sql, userId)) {
    await insertFirstGroup(
      sql,
      { id: uuidV7(), name: await accountFirstGroupName(sql, userId) },
      userId,
    )
  }
}
