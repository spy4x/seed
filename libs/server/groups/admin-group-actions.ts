/**
 * The operator area's write actions on a group's invitations and memberships: revoking a pending
 * invitation, removing a member, and transferring ownership.
 *
 * @module
 */

import type postgres from "postgres"
import {
  ADMIN_GROUP_TRANSFER_ROLE,
  type AdminInvitationState,
  GroupError,
  GroupRole,
  OPERATOR_DETAIL,
} from "@domain/groups"
import type { UserRole } from "@domain/identity"
import { handOverBilling } from "@server/billing/handover.ts"
import { apiTokenRows } from "@server/api-tokens/api-tokens.ts"
import { writeAuditEvent } from "./audit.ts"
import { recordAccessChange } from "./group-change-log.ts"
import { notifyOwnershipReceived, notifyRemoved } from "./group-notifications.ts"
import { INVITATION_EVENTS, revokeInvitationsOf } from "./invitation-revocation.ts"
import {
  AdminGroupActOutcome,
  type AdminGroupOperator,
  invitationState,
  lockGroup,
} from "./admin-group-shared.ts"

/** The kinds the group's own actions write; the same strings the members' actions write. */
const MEMBER_REMOVED_EVENT = `group.member_removed`
const OWNERSHIP_TRANSFERRED_EVENT = `group.ownership_transferred`

/** A locked account: its product role, and whether it is live or waiting to be deleted. */
interface LockedUser {
  role: UserRole
  /** `users.deleted_at` is unset. */
  live: boolean
  /** An `account_deletions` request exists: the account is soft-deleted and in its wait. */
  waiting: boolean
}

/**
 * Locks the accounts of `userIds` in id order, live or soft-deleted, the order the members' own
 * actions lock them in, so the two wait for each other instead of deadlocking. Their deletion
 * request is read without a lock: deletion locks it before the `users` row. By id; an id with no
 * `users` row is missing.
 */
async function lockUsers(
  tx: postgres.TransactionSql,
  userIds: number[],
): Promise<Map<number, LockedUser>> {
  const rows = await tx<({ id: number } & LockedUser)[]>`
    SELECT id, role, deleted_at IS NULL AS live,
      EXISTS (SELECT 1 FROM account_deletions WHERE account_deletions.user_id = users.id) AS waiting
    FROM users
    WHERE id IN ${tx(userIds)}
    ORDER BY id
    FOR NO KEY UPDATE OF users
  `
  return new Map(rows.map(({ id, ...user }) => [id, user]))
}

/** Locks the memberships of `userIds` in the group, in id order; the group role of each. */
async function lockMemberRoles(
  tx: postgres.TransactionSql,
  groupId: string,
  userIds: number[],
): Promise<Map<number, GroupRole>> {
  const rows = await tx<{ userId: number; role: GroupRole }[]>`
    SELECT user_id, role FROM group_members
    WHERE group_id = ${groupId} AND user_id IN ${tx(userIds)}
    ORDER BY user_id
    FOR UPDATE
  `
  return new Map(rows.map((row) => [row.userId, row.role]))
}

/**
 * Revokes one pending invitation of the group, as its admins can, and writes the group's audit row
 * naming the operator. A group in the trash and an invitation that is no longer pending are left
 * as they are.
 */
export async function revokeInvitationAsOperator(
  sql: postgres.Sql,
  operator: AdminGroupOperator,
  groupId: string,
  invitationId: string,
): Promise<AdminGroupActOutcome> {
  return await sql.begin(async (tx) => {
    const group = await lockGroup(tx, groupId)
    if (!group) return AdminGroupActOutcome.NotFound
    const [invitation] = await tx<{ role: GroupRole; state: AdminInvitationState }[]>`
      SELECT i.role, ${invitationState(tx)} AS state
      FROM group_invitations i
      WHERE i.id = ${invitationId} AND i.group_id = ${groupId}
      FOR UPDATE
    `
    if (!invitation) return AdminGroupActOutcome.NotFound
    if (group.deleted) return AdminGroupActOutcome.GroupDeleted
    if (invitation.state !== `pending`) return AdminGroupActOutcome.Unchanged
    await tx`
      UPDATE group_invitations SET revoked_at = CURRENT_TIMESTAMP WHERE id = ${invitationId}
    `
    await writeAuditEvent(tx, {
      eventKind: INVITATION_EVENTS.revoked,
      actorId: operator.id,
      groupId,
      entityType: `invitation`,
      entityId: invitationId,
      details: { role: invitation.role, [OPERATOR_DETAIL]: 1 },
    })
    return AdminGroupActOutcome.Done
  }) as AdminGroupActOutcome
}

/**
 * Removes `userId` from the group the way an admin of the group does: the membership goes, their
 * API tokens for the group and their own pending invitations are revoked, they get a notice, and
 * their open pages lose the group. The owner is never removed (the group is transferred first),
 * nor a person this group is the only one of: the product always leaves a person one group. A
 * member waiting for their account's deletion is removed like a live one; a soft-deleted account
 * with no deletion request is not found.
 */
export async function removeMemberAsOperator(
  sql: postgres.Sql,
  operator: AdminGroupOperator,
  groupId: string,
  userId: number,
): Promise<AdminGroupActOutcome> {
  if (userId === operator.id) return AdminGroupActOutcome.Self
  return await sql.begin(async (tx) => {
    const users = await lockUsers(tx, [userId])
    const group = await lockGroup(tx, groupId)
    if (!group) return AdminGroupActOutcome.NotFound
    const memberRoles = await lockMemberRoles(tx, groupId, [userId])
    const user = users.get(userId)
    const groupRole = memberRoles.get(userId)
    // A member waiting for deletion still blocks their owner's own deletion: they can be removed.
    if (!user || !(user.live || user.waiting) || groupRole === undefined) {
      return AdminGroupActOutcome.NotFound
    }
    if (group.deleted) return AdminGroupActOutcome.GroupDeleted
    if (user.role >= operator.role) return AdminGroupActOutcome.Outranked
    if (groupRole === GroupRole.OWNER) return AdminGroupActOutcome.IsOwner
    const [other] = await tx`
      SELECT 1 FROM group_members m
      JOIN groups g ON g.id = m.group_id AND g.deleted_at IS NULL
      WHERE m.user_id = ${userId} AND m.group_id <> ${groupId}
      LIMIT 1
    `
    if (!other) return AdminGroupActOutcome.LastGroup
    await tx`DELETE FROM group_members WHERE group_id = ${groupId} AND user_id = ${userId}`
    await apiTokenRows(tx).revoke({ userId, groupId }, `membership-ended`)
    await writeAuditEvent(tx, {
      eventKind: MEMBER_REMOVED_EVENT,
      actorId: operator.id,
      groupId,
      targetUserId: userId,
      details: { role: groupRole, [OPERATOR_DETAIL]: 1 },
    })
    await notifyRemoved(tx, groupId, userId)
    // Their own links would let them back in.
    await revokeInvitationsOf(tx, groupId, userId, null, operator.id, undefined, {
      [OPERATOR_DETAIL]: 1,
    })
    await recordAccessChange(tx, groupId, operator.id, MEMBER_REMOVED_EVENT, [userId])
    return AdminGroupActOutcome.Done
  }) as AdminGroupActOutcome
}

/**
 * Hands the group to the member `userId` the way its owner does: the old owner becomes an admin,
 * the subscription's customer is handed over (a subscription that still renews refuses it), the
 * new owner gets a notice, and the old owner's admin invitations are revoked. Only a supervisor or
 * an admin of the product does this, and never when either owner is the operator or outranks them,
 * nor to a blocked member or one waiting for their account's deletion. An owner waiting for
 * deletion still outranks by their role.
 */
export async function transferOwnershipAsOperator(
  sql: postgres.Sql,
  operator: AdminGroupOperator,
  groupId: string,
  userId: number,
): Promise<AdminGroupActOutcome> {
  if (operator.role < ADMIN_GROUP_TRANSFER_ROLE) return AdminGroupActOutcome.RoleTooLow
  if (userId === operator.id) return AdminGroupActOutcome.Self
  try {
    return await sql.begin(async (tx) => {
      const [owner] = await tx<{ ownerUserId: number }[]>`
        SELECT owner_user_id FROM groups WHERE id = ${groupId}
      `
      if (!owner) return AdminGroupActOutcome.NotFound
      const ownerId = owner.ownerUserId
      if (ownerId === operator.id) return AdminGroupActOutcome.Self
      const users = await lockUsers(tx, [ownerId, userId])
      const group = await lockGroup(tx, groupId)
      if (!group) return AdminGroupActOutcome.NotFound
      // The owner read before the lock may have changed since: read it again under the lock.
      const [locked] = await tx<{ ownerUserId: number }[]>`
        SELECT owner_user_id FROM groups WHERE id = ${groupId}
      `
      if (locked.ownerUserId !== ownerId) return AdminGroupActOutcome.Unchanged
      const memberRoles = await lockMemberRoles(tx, groupId, [ownerId, userId])
      const user = users.get(userId)
      const ownerUser = users.get(ownerId)
      const groupRole = memberRoles.get(userId)
      // A person waiting for deletion never receives a group. The owner may be waiting, and their
      // role still counts: a supervisor cannot take an admin's group during the wait.
      if (!user?.live || !ownerUser || groupRole === undefined) {
        return AdminGroupActOutcome.NotFound
      }
      if (group.deleted) return AdminGroupActOutcome.GroupDeleted
      if (groupRole === GroupRole.OWNER) return AdminGroupActOutcome.Unchanged
      if (user.role >= operator.role || ownerUser.role >= operator.role) {
        return AdminGroupActOutcome.Outranked
      }
      const [blocked] = await tx`
        SELECT 1 FROM users WHERE id = ${userId} AND blocked_at IS NOT NULL
      `
      if (blocked) return AdminGroupActOutcome.RecipientBlocked
      await handOverBilling(tx, groupId)
      await tx`
        UPDATE group_members SET role = ${GroupRole.ADMIN}, updated_at = CURRENT_TIMESTAMP
        WHERE group_id = ${groupId} AND user_id = ${ownerId}
      `
      await tx`
        UPDATE group_members SET role = ${GroupRole.OWNER}, updated_at = CURRENT_TIMESTAMP
        WHERE group_id = ${groupId} AND user_id = ${userId}
      `
      await tx`UPDATE groups SET owner_user_id = ${userId} WHERE id = ${groupId}`
      await writeAuditEvent(tx, {
        eventKind: OWNERSHIP_TRANSFERRED_EVENT,
        actorId: operator.id,
        groupId,
        targetUserId: userId,
        details: { previousOwnerId: ownerId, [OPERATOR_DETAIL]: 1 },
      })
      await notifyOwnershipReceived(tx, groupId, userId)
      // The old owner is now an admin: their admin links go, their viewer and editor links stay.
      await revokeInvitationsOf(tx, groupId, ownerId, GroupRole.ADMIN, operator.id, undefined, {
        [OPERATOR_DETAIL]: 1,
      })
      await recordAccessChange(tx, groupId, operator.id, OWNERSHIP_TRANSFERRED_EVENT, [])
      return AdminGroupActOutcome.Done
    }) as AdminGroupActOutcome
  } catch (error) {
    if (error instanceof GroupError && error.code === `SUBSCRIPTION_RENEWS`) {
      return AdminGroupActOutcome.SubscriptionRenews
    }
    throw error
  }
}
