/**
 * Shared types, SQL column fragments, and the group lock for the operator area's group reads and
 * actions (`admin-groups.ts`, `admin-group-actions.ts`, `admin-group-files.ts`).
 *
 * @module
 */

import type postgres from "postgres"
import { type AdminGroupPerson, OPERATOR_DETAIL } from "@domain/groups"
import type { UserRole } from "@domain/identity"

// The operator's mark on an audit row lives with the log that reads it; the writers here use it.
export { OPERATOR_DETAIL }

/** The password method's name in `auth_keys`, as `@spy4x/server/auth/password` stores it. */
export const PASSWORD_METHOD = `password`

/** The operator taking an action: their id and their product role. */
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
