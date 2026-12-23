import type postgres from "postgres"
import {
  FirstGroupInput,
  Group,
  GROUP_DEFAULT_TIME_ZONE,
  GROUP_RESTORE_DAYS,
  GroupAccess,
  GroupColor,
  GroupDetails,
  GroupError,
  GroupRole,
  GroupSummary,
  parseGroupTimeZone,
} from "@domain/groups"
import type { Language } from "@domain/identity"
import { translatorFor } from "../mail/mail.ts"
import { readMailReader } from "../mail/reader.ts"
import { recordGroupChange } from "./group-change-log.ts"
import { type AuditEventInput, writeAuditEvent } from "./audit.ts"

export interface GroupRow extends postgres.Row {
  id: string
  name: string
  description: string
  color: GroupColor | null
  emoji: string | null
  timeZone: string
  ownerUserId: number
  createdByUserId: number | null
  authorizationRevision: string
  nextChangeSequence: string
  createdAt: Date
  updatedAt: Date
  deletedAt: Date | null
}

export interface GroupAccessRow extends GroupRow {
  role: GroupRole
}

export interface GroupSummaryRow extends postgres.Row {
  id: string
  name: string
  description: string
  color: GroupColor | null
  emoji: string | null
  timeZone: string
  role: GroupRole
  authorizationRevision: string
  changeSequence: string
  updatedAt: Date
}

/** A renamed group as the `UPDATE` returns it; the role comes from the locked membership. */
export interface RenamedRow extends postgres.Row {
  id: string
  name: string
  description: string
  color: GroupColor | null
  emoji: string | null
  timeZone: string
  authorizationRevision: string
  changeSequence: string
  updatedAt: Date
}

export interface MemberRoleRow extends postgres.Row {
  userId: number
  role: GroupRole
}

export interface ActiveUserRow extends postgres.Row {
  id: number
}

export interface MemberRow extends postgres.Row {
  userId: number
}

export const GROUP_CREATED_EVENT = `group.created`

/** The name of a person's first group, in `language`. */
export function firstGroupName(language: Language): string {
  return translatorFor(language).t("FirstGroup.name")
}

/**
 * The name of a first group made for account `userId` after sign-up, such as when a deletion
 * would leave them with none: in the account's language, as its mail is ({@link readMailReader}).
 */
export async function accountFirstGroupName(
  sql: postgres.Sql | postgres.TransactionSql,
  userId: number,
): Promise<string> {
  return firstGroupName((await readMailReader(sql, userId)).language)
}

export function toGroup(row: GroupRow): Group {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    color: row.color,
    emoji: row.emoji,
    timeZone: row.timeZone,
    ownerUserId: row.ownerUserId,
    createdByUserId: row.createdByUserId,
    authorizationRevision: row.authorizationRevision,
    nextChangeSequence: row.nextChangeSequence,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deletedAt: row.deletedAt,
  }
}

/** The row as it reads after `recordChange` took `sequence`: the next one is one past it. */
export function withStampedSequence(row: GroupRow, sequence: string): GroupRow {
  return { ...row, nextChangeSequence: (BigInt(sequence) + 1n).toString() }
}

export function toSummary(
  group: Pick<
    Group,
    | "id"
    | "name"
    | "description"
    | "color"
    | "emoji"
    | "timeZone"
    | "authorizationRevision"
    | "nextChangeSequence"
    | "updatedAt"
  >,
  role: GroupRole,
): GroupSummary {
  return {
    id: group.id,
    name: group.name,
    description: group.description,
    color: group.color,
    emoji: group.emoji,
    timeZone: group.timeZone,
    role,
    authorizationRevision: group.authorizationRevision,
    changeSequence: (BigInt(group.nextChangeSequence) - 1n).toString(),
    updatedAt: group.updatedAt,
  }
}

/** Whether `sql` is a transaction's handle; only those have `savepoint`. */
export function isTransaction(
  sql: postgres.Sql | postgres.TransactionSql,
): sql is postgres.TransactionSql {
  return `savepoint` in sql
}

/**
 * The transaction handle of `sql`. A change is recorded in the transaction of its write, so a
 * handle built on the pool refuses to record one.
 */
export function requireTransaction(
  sql: postgres.Sql | postgres.TransactionSql,
): postgres.TransactionSql {
  if (!isTransaction(sql)) {
    throw new Error(`A group change must be recorded inside a transaction`)
  }
  return sql
}

/** Writes one audit row in the current transaction. It outlives the group (see the purge). */
export async function auditGroupEvent(
  sql: postgres.Sql | postgres.TransactionSql,
  groupId: string,
  actorId: number,
  eventKind: string,
  requestId: string | undefined,
  facts: Pick<AuditEventInput, "targetUserId" | "details"> = {},
): Promise<void> {
  await writeAuditEvent(sql, { eventKind, actorId, groupId, requestId, ...facts })
}

/** Records a change on a group in the current transaction; see {@link recordGroupChange}. */
export async function recordTxGroupChange(
  sql: postgres.Sql | postgres.TransactionSql,
  groupId: string,
  actorId: number,
  eventKind: string,
  options: { allowDeleted?: boolean } = {},
): Promise<string> {
  return await recordGroupChange(requireTransaction(sql), groupId, actorId, eventKind, options)
}

export async function getGroupSummaryForMember(
  sql: postgres.Sql,
  groupId: string,
  userId: number,
): Promise<GroupSummary | null> {
  const rows = await sql<GroupSummaryRow[]>`
    SELECT
      groups.id,
      groups.name,
      groups.description,
      groups.color,
      groups.emoji,
      groups.time_zone,
      group_members.role,
      groups.authorization_revision::text AS authorization_revision,
      (groups.next_change_sequence - 1)::text AS change_sequence,
      groups.updated_at
    FROM groups
    INNER JOIN group_members
      ON group_members.group_id = groups.id
     AND group_members.user_id = ${userId}
    INNER JOIN users
      ON users.id = group_members.user_id
     AND users.deleted_at IS NULL
    WHERE groups.id = ${groupId}
      AND groups.deleted_at IS NULL
  `
  return rows[0] ?? null
}

export async function getGroupForMember(
  sql: postgres.Sql | postgres.TransactionSql,
  groupId: string,
  userId: number,
): Promise<GroupAccess | null> {
  const row = (
    await sql<GroupAccessRow[]>`
      SELECT
        groups.id,
        groups.name,
        groups.description,
        groups.color,
        groups.emoji,
        groups.time_zone,
        groups.owner_user_id,
        groups.created_by_user_id,
        groups.authorization_revision::text AS authorization_revision,
        groups.next_change_sequence::text AS next_change_sequence,
        groups.created_at,
        groups.updated_at,
        groups.deleted_at,
        group_members.role
      FROM groups
      INNER JOIN group_members
        ON group_members.group_id = groups.id
       AND group_members.user_id = ${userId}
      INNER JOIN users
        ON users.id = group_members.user_id
       AND users.deleted_at IS NULL
      WHERE groups.id = ${groupId}
        AND groups.deleted_at IS NULL
      LIMIT 1
    `
  )[0]
  return row ? { group: toGroup(row), role: row.role } : null
}

/** Whether the user belongs to an active group, other than `except` when it is given. */
export async function hasActiveGroup(
  sql: postgres.Sql | postgres.TransactionSql,
  userId: number,
  except?: string,
): Promise<boolean> {
  const rows = await sql`
    SELECT 1
    FROM group_members
    INNER JOIN groups ON groups.id = group_members.group_id AND groups.deleted_at IS NULL
    WHERE group_members.user_id = ${userId}
      ${except === undefined ? sql`` : sql`AND group_members.group_id <> ${except}`}
    LIMIT 1
  `
  return rows.length > 0
}

/**
 * The zone a group the person creates starts in: the one in their preferences, else the one
 * their first device reported, else `UTC`. A stored zone the group's parser refuses is skipped.
 */
export async function creatorTimeZone(
  sql: postgres.Sql | postgres.TransactionSql,
  userId: number,
): Promise<string> {
  const [row] = await sql<{ saved: string | null; first: string | null }[]>`
    SELECT value ->> 'timeZone' AS saved, first_time_zone AS first
    FROM user_preferences
    WHERE user_id = ${userId}
  `
  for (const candidate of [row?.saved, row?.first]) {
    if (candidate == null) continue
    try {
      return parseGroupTimeZone(candidate)
    } catch (error) {
      if (!(error instanceof GroupError)) throw error
    }
  }
  return GROUP_DEFAULT_TIME_ZONE
}

/**
 * Inserts a group and its owner's membership. With `ignoreConflict`, an id already taken gives
 * `null` and writes nothing; without it, a taken id fails the statement, which rolls back the
 * caller's transaction (a sign-up with a taken group id leaves no half-made account).
 */
export async function insertGroup(
  sql: postgres.Sql | postgres.TransactionSql,
  input: { id: string; name: string } & Partial<GroupDetails>,
  ownerId: number,
  ignoreConflict: boolean,
): Promise<GroupRow | null> {
  const timeZone = input.timeZone ?? await creatorTimeZone(sql, ownerId)
  const inserted = (
    await sql<GroupRow[]>`
      INSERT INTO groups (
        id, name, description, color, emoji, time_zone, owner_user_id, created_by_user_id
      )
      VALUES (
        ${input.id},
        ${input.name},
        ${input.description ?? ``},
        ${input.color ?? null},
        ${input.emoji ?? null},
        ${timeZone},
        ${ownerId},
        ${ownerId}
      )
      ${ignoreConflict ? sql`ON CONFLICT (id) DO NOTHING` : sql``}
      RETURNING
        id,
        name,
        description,
        color,
        emoji,
        time_zone,
        owner_user_id,
        created_by_user_id,
        authorization_revision::text AS authorization_revision,
        next_change_sequence::text AS next_change_sequence,
        created_at,
        updated_at,
        deleted_at
    `
  )[0]
  if (!inserted) return null
  await sql`
    INSERT INTO group_members (group_id, user_id, role, added_by_user_id)
    VALUES (${inserted.id}, ${ownerId}, ${GroupRole.OWNER}, ${ownerId})
  `
  return inserted
}

/** Inserts a person's first or replacement group and records its creation change. */
export async function insertFirstGroup(
  sql: postgres.Sql | postgres.TransactionSql,
  input: FirstGroupInput,
  userId: number,
): Promise<void> {
  const group = await insertGroup(sql, input, userId, false)
  await recordTxGroupChange(sql, group!.id, userId, GROUP_CREATED_EVENT)
}

/** Locks the group's row while it is active; `false` when it is missing or deleted. */
export async function lockActiveGroup(
  sql: postgres.Sql | postgres.TransactionSql,
  groupId: string,
): Promise<boolean> {
  const rows = await sql`
    SELECT 1 FROM groups WHERE id = ${groupId} AND deleted_at IS NULL FOR NO KEY UPDATE
  `
  return rows.length > 0
}

/**
 * Locks the memberships of `userIds` in the group, in id order; the role of each active one.
 * With `waiting`, a member waiting for deletion counts as one too: only a removal may see them.
 */
export async function lockMemberRoles(
  sql: postgres.Sql | postgres.TransactionSql,
  groupId: string,
  userIds: number[],
  waiting = false,
): Promise<Map<number, GroupRole>> {
  const rows = await sql<MemberRoleRow[]>`
    SELECT group_members.user_id, group_members.role
    FROM group_members
    INNER JOIN users ON users.id = group_members.user_id AND (
      users.deleted_at IS NULL
      OR (${waiting}::boolean AND EXISTS (
        SELECT 1 FROM account_deletions WHERE account_deletions.user_id = users.id
      ))
    )
    WHERE group_members.group_id = ${groupId}
      AND group_members.user_id IN ${sql(userIds)}
    ORDER BY group_members.user_id
    FOR UPDATE OF group_members
  `
  return new Map(rows.map((row) => [row.userId, row.role]))
}

/**
 * Locks the rows of `userIds` in id order, the live ones and those waiting for deletion; throws
 * `USER_NOT_ACTIVE` when `actorId` is not live. Answers the ids of those waiting. Their deletion
 * request is read without a lock: a deletion locks it before the `users` row.
 */
export async function lockUsers(
  sql: postgres.Sql | postgres.TransactionSql,
  userIds: number[],
  actorId: number,
): Promise<Set<number>> {
  const locked = await sql<(ActiveUserRow & { waiting: boolean })[]>`
    SELECT users.id, users.deleted_at IS NOT NULL AS waiting
    FROM users
    WHERE users.id IN ${sql(userIds)} AND (
      users.deleted_at IS NULL
      OR EXISTS (SELECT 1 FROM account_deletions WHERE account_deletions.user_id = users.id)
    )
    ORDER BY users.id
    FOR NO KEY UPDATE
  `
  if (!locked.some((user) => user.id === actorId && !user.waiting)) {
    throw new GroupError(`USER_NOT_ACTIVE`, `User is not active`)
  }
  return new Set(locked.filter((user) => user.waiting).map((user) => user.id))
}

/**
 * Locks the rows of the actor and of every member of the group, in id order, so two deletions
 * that touch the same people wait for each other instead of each leaving them a group the other
 * deletes. Id order keeps two such waits from deadlocking.
 */
export async function lockMembersAndActor(
  sql: postgres.Sql | postgres.TransactionSql,
  groupId: string,
  actorId: number,
): Promise<void> {
  const locked = await sql<ActiveUserRow[]>`
    SELECT users.id
    FROM users
    WHERE users.deleted_at IS NULL
      AND (
        users.id = ${actorId}
        OR users.id IN (SELECT user_id FROM group_members WHERE group_id = ${groupId})
      )
    ORDER BY users.id
    FOR NO KEY UPDATE
  `
  if (!locked.some((user) => user.id === actorId)) {
    throw new GroupError(`USER_NOT_ACTIVE`, `User is not active`)
  }
}

/**
 * Locks the group row when `actorId` owns it: an active group, or with `restorable` a group
 * deleted inside the restore window. `null` when it is neither, or the actor is not its owner.
 */
export async function lockOwnedGroup(
  sql: postgres.Sql | postgres.TransactionSql,
  groupId: string,
  actorId: number,
  restorable: boolean,
): Promise<
  Pick<GroupSummaryRow, "name" | "description" | "color" | "emoji" | "timeZone"> | null
> {
  const row = (
    await sql<
      Pick<GroupSummaryRow, "name" | "description" | "color" | "emoji" | "timeZone">[]
    >`
      SELECT groups.name, groups.description, groups.color, groups.emoji, groups.time_zone
      FROM groups
      INNER JOIN group_members
        ON group_members.group_id = groups.id
       AND group_members.user_id = ${actorId}
       AND group_members.role = ${GroupRole.OWNER}
      WHERE groups.id = ${groupId}
        AND ${
      restorable
        ? sql`groups.deleted_at > now() - make_interval(days => ${GROUP_RESTORE_DAYS})`
        : sql`groups.deleted_at IS NULL`
    }
      FOR NO KEY UPDATE OF groups
    `
  )[0]
  return row ?? null
}

/** Locks an active user's row; throws `USER_NOT_ACTIVE` when missing or deleted. */
export async function assertActiveUser(
  sql: postgres.Sql | postgres.TransactionSql,
  userId: number,
): Promise<void> {
  const active = (
    await sql<ActiveUserRow[]>`
      SELECT users.id
      FROM users
      WHERE users.id = ${userId}
        AND users.deleted_at IS NULL
      FOR UPDATE
    `
  )[0]
  if (!active) {
    throw new GroupError(`USER_NOT_ACTIVE`, `User is not active`)
  }
}
