/**
 * Shared types, SQL column fragments, and the group lock for the operator area's group reads and
 * actions (`admin-groups.ts`, `admin-group-actions.ts`, `admin-group-files.ts`).
 *
 * @module
 */

import type postgres from "postgres"
import { type AdminGroupPerson, OPERATOR_DETAIL } from "@domain/groups"
import { UserRole } from "@domain/identity"

// The operator's mark on an audit row lives with the log that reads it; the writers here use it.
export { OPERATOR_DETAIL }

/** The password method's name in `auth_keys`, as `@spy4x/server/auth/password` stores it. */
export const PASSWORD_METHOD = `password`

/**
 * The operator taking an action: their id and the product role their session carried. Removing a
 * member, transferring ownership and removing a file read the role again under the lock.
 */
export interface AdminGroupOperator {
  id: number
  role: UserRole
}

/** How an operator's action on a group ended. */
export enum AdminGroupActOutcome {
  Done = 1,
  /** The group, the member or the invitation is not there. */
  NotFound = 2,
  /** The group is in the trash: nothing in it changes until it is restored. */
  GroupDeleted = 3,
  /** The operator named their own account. */
  Self = 4,
  /** A person the action touches has a product role at or above the operator's. */
  Outranked = 5,
  /** The operator's role is below what the action takes. */
  RoleTooLow = 6,
  /** The invitation is no longer pending, or the member already owns the group. */
  Unchanged = 7,
  /** The member to remove owns the group: the group is handed over first. */
  IsOwner = 8,
  /** The member to remove has no other group, and a person always keeps one. */
  LastGroup = 9,
  /** The group's subscription still renews, so its owner cancels it before a transfer. */
  SubscriptionRenews = 10,
  /** The member to hand the group to is blocked: they could not sign in to run it. */
  RecipientBlocked = 11,
  /**
   * The operator's account can no longer use the operator area: its role fell below it, or it is
   * blocked or deleted.
   */
  NoAccess = 12,
}

/** The columns of a person, read from the `users` row aliased `alias`. */
export function personColumns(sql: postgres.Sql, alias: string, prefix: string) {
  const user = sql(alias)
  return sql`
    ${user}.id AS ${sql(`${prefix}_id`)},
    btrim(concat_ws(' ', ${user}.first_name, ${user}.last_name)) AS ${sql(`${prefix}_name`)},
    (
      SELECT COALESCE(k.email, CASE WHEN k.method = ${PASSWORD_METHOD} THEN k.subject END)
      FROM auth_keys k
      WHERE k.user_id = ${user}.id
      ORDER BY (k.method = ${PASSWORD_METHOD}) DESC, k.email IS NULL, k.id
      LIMIT 1
    ) AS ${sql(`${prefix}_email`)}
  `
}

export function toPerson(id: number, name: string | null, email: string | null): AdminGroupPerson {
  return { id, name: name ?? ``, email }
}

/**
 * The invitation's state, in the order its own refusal checks it: revoked, declined, used up,
 * expired, else pending.
 */
export function invitationState(sql: postgres.Sql | postgres.TransactionSql) {
  return sql`
    CASE
      WHEN i.revoked_at IS NOT NULL THEN 'revoked'
      WHEN i.declined_at IS NOT NULL THEN 'declined'
      WHEN i.uses >= i.max_uses THEN 'used'
      WHEN i.expires_at <= CURRENT_TIMESTAMP THEN 'expired'
      ELSE 'pending'
    END
  `
}

/** A locked account: its product role, and whether it is live, blocked or waiting to be deleted. */
export interface LockedUser {
  role: UserRole
  /** `users.deleted_at` is unset. */
  live: boolean
  /** `users.blocked_at` is set. */
  blocked: boolean
  /** An `account_deletions` request exists: the account is soft-deleted and in its wait. */
  waiting: boolean
}

/**
 * Locks the accounts of `userIds` in id order, live or soft-deleted, the order the members' own
 * actions lock them in, so the two wait for each other instead of deadlocking. An action passes
 * the operator's id with its targets' ids, so the operator's row is locked in the same id order
 * and `liveRole` reads the role they have now. Their deletion request is read without a lock:
 * deletion locks it before the `users` row. By id; an id with no `users` row is missing.
 */
export async function lockUsers(
  tx: postgres.TransactionSql,
  userIds: number[],
): Promise<Map<number, LockedUser>> {
  const rows = await tx<({ id: number } & LockedUser)[]>`
    SELECT id, role, deleted_at IS NULL AS live, blocked_at IS NOT NULL AS blocked,
      EXISTS (SELECT 1 FROM account_deletions WHERE account_deletions.user_id = users.id) AS waiting
    FROM users
    WHERE id IN ${tx(userIds)}
    ORDER BY id
    FOR NO KEY UPDATE OF users
  `
  return new Map(rows.map(({ id, ...user }) => [id, user]))
}

/**
 * The role the operator `operatorId` has now, read from the rows `lockUsers` locked: a blocked,
 * deleted or missing account has nothing, the viewer's role, as the operator's user actions decide.
 */
export function liveRole(users: Map<number, LockedUser>, operatorId: number): UserRole {
  const operator = users.get(operatorId)
  return operator?.live && !operator.blocked ? operator.role : UserRole.VIEWER
}

/** Locks the group's row; its state, or `null` when there is no such group. */
export async function lockGroup(
  tx: postgres.TransactionSql,
  groupId: string,
): Promise<{ deleted: boolean } | null> {
  const [row] = await tx<{ deleted: boolean }[]>`
    SELECT (deleted_at IS NOT NULL) AS deleted FROM groups WHERE id = ${groupId} FOR NO KEY UPDATE
  `
  return row ?? null
}
