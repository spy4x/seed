import type postgres from "postgres"
import {
  canRename,
  CreatedGroup,
  CreateGroupInput,
  DeletedGroupSummary,
  FirstGroupInput,
  GROUP_DEFAULT_TIME_ZONE,
  GROUP_FILE_EVENTS,
  GroupDetails,
  GroupError,
  GroupRole,
  GroupSummary,
} from "@domain/groups"
import { BillingStatus } from "@domain/billing"
import { apiTokenRows } from "@server/api-tokens/api-tokens.ts"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { auditText } from "./audit.ts"
import { GroupNotActiveError, lockActorRole, recordAccessChange } from "./group-change-log.ts"
import {
  accountFirstGroupName,
  assertActiveUser,
  auditGroupEvent,
  creatorTimeZone,
  getGroupForMember,
  GROUP_CREATED_EVENT,
  type GroupRow,
  hasActiveGroup,
  insertFirstGroup,
  insertGroup,
  lockMembersAndActor,
  lockOwnedGroup,
  type MemberRow,
  recordTxGroupChange,
  type RenamedRow,
  toSummary,
  withStampedSequence,
} from "./group-store.ts"

const GROUP_RENAMED_EVENT = `group.renamed`
const GROUP_DETAILS_UPDATED_EVENT = `group.details_updated`
const GROUP_TIME_ZONE_CHANGED_EVENT = `group.time_zone_changed`
const GROUP_DELETED_EVENT = `group.deleted`
const GROUP_RESTORED_EVENT = `group.restored`

export async function createGroup(
  sql: postgres.Sql,
  input: CreateGroupInput,
  actorId: number,
): Promise<CreatedGroup> {
  return await sql.begin(async (transaction: postgres.TransactionSql) => {
    return await createInCurrentTransaction(transaction, input, actorId)
  })
}

async function createInCurrentTransaction(
  sql: postgres.TransactionSql,
  input: CreateGroupInput,
  actorId: number,
): Promise<CreatedGroup> {
  await assertActiveUser(sql, actorId)
  const inserted = await insertGroup(sql, input, actorId, true)

  if (inserted) {
    await auditGroupEvent(sql, inserted.id, actorId, GROUP_CREATED_EVENT, input.requestId)
    const sequence = await recordTxGroupChange(sql, inserted.id, actorId, GROUP_CREATED_EVENT)
    return {
      group: toSummary(withStampedSequence(inserted, sequence), GroupRole.OWNER),
      created: true,
    }
  }

  const existing = await getGroupForMember(sql, input.id, actorId)
  if (
    existing?.group.createdByUserId === actorId &&
    existing.group.name === input.name &&
    existing.group.description === (input.description ?? ``) &&
    existing.group.color === (input.color ?? null) &&
    existing.group.emoji === (input.emoji ?? null) &&
    // An omitted zone took the creator's preference, which may have changed since: not compared.
    (input.timeZone === undefined || existing.group.timeZone === input.timeZone) &&
    existing.role === GroupRole.OWNER
  ) {
    return {
      group: toSummary(existing.group, existing.role),
      created: false,
    }
  }
  throw new GroupError(`ID_ALREADY_EXISTS`, `Group id is already in use`)
}

/**
 * Creates the group an import fills, owned by the importer, with `imported_at` set, and
 * records its change under `group.imported`. Inside the import's transaction only: the caller
 * writes the file's entities stamped with the answered sequence, then the audit event, so the
 * group and all it holds are kept or undone together. A taken id fails the statement.
 */
export async function createImportedGroup(
  sql: postgres.Sql,
  input: CreateGroupInput,
  actorId: number,
): Promise<{ group: GroupSummary; changeSequence: string }> {
  await assertActiveUser(sql, actorId)
  const inserted = (await insertGroup(sql, input, actorId, false))!
  await sql`UPDATE groups SET imported_at = now() WHERE id = ${inserted.id}`
  const sequence = await recordTxGroupChange(sql, inserted.id, actorId, GROUP_FILE_EVENTS.imported)
  return {
    group: toSummary(withStampedSequence(inserted, sequence), GroupRole.OWNER),
    changeSequence: sequence,
  }
}

export async function createFirstGroup(
  sql: postgres.Sql,
  input: FirstGroupInput,
  userId: number,
): Promise<void> {
  await insertFirstGroup(sql, input, userId)
}

export async function ensureFirstGroup(
  sql: postgres.Sql,
  input: { id: string; name?: string },
  userId: number,
): Promise<void> {
  // Every signed-in request gets here and almost every person has a group, so look first without a
  // transaction or a lock; only a person with no group pays for the transaction.
  const [{ active, grouped }] = await sql<{ active: boolean; grouped: boolean }[]>`
    SELECT
      EXISTS (SELECT 1 FROM users WHERE users.id = ${userId} AND users.deleted_at IS NULL) AS active,
      EXISTS (
        SELECT 1
        FROM group_members
        INNER JOIN groups ON groups.id = group_members.group_id AND groups.deleted_at IS NULL
        WHERE group_members.user_id = ${userId}
      ) AS grouped
  `
  if (!active) throw new GroupError(`USER_NOT_ACTIVE`, `User is not active`)
  if (grouped) return
  await sql.begin(async (transaction: postgres.TransactionSql) => {
    // The lock on the user's row serialises two sign-ins of one person with no group, so they
    // cannot both see "no group" and each make one.
    await assertActiveUser(transaction, userId)
    if (await hasActiveGroup(transaction, userId)) return
    const name = input.name ?? await accountFirstGroupName(transaction, userId)
    await insertFirstGroup(transaction, { id: input.id, name }, userId)
  })
}

/**
 * Moves `userId`'s untouched groups from UTC to the zone a new group of theirs would take
 * ({@link creatorTimeZone}). Sign-up creates the Personal group before the first device reports
 * its zone, so that group starts in UTC (spy4x/seed#800).
 *
 * Untouched means the person created the group and still owns it, it is on UTC, and nothing has
 * edited it: `updated_at` still equals `created_at`, because every rename, details save, delete
 * and restore moves `updated_at`. A group this moved is off UTC and edited, so a second call
 * changes nothing. Runs in the caller's transaction, which a group change needs.
 */
export async function adoptGroupCreatorTimeZone(
  sql: postgres.Sql,
  userId: number,
): Promise<void> {
  const zone = await creatorTimeZone(sql, userId)
  if (zone === GROUP_DEFAULT_TIME_ZONE) return
  const adopted = await sql<{ id: string }[]>`
    UPDATE groups
    SET time_zone = ${zone}, updated_at = CURRENT_TIMESTAMP
    WHERE owner_user_id = ${userId}
      AND created_by_user_id = ${userId}
      AND time_zone = ${GROUP_DEFAULT_TIME_ZONE}
      AND updated_at = created_at
      AND deleted_at IS NULL
    RETURNING id
  `
  for (const { id } of adopted) {
    await auditGroupEvent(sql, id, userId, GROUP_TIME_ZONE_CHANGED_EVENT, undefined, {
      details: { from: GROUP_DEFAULT_TIME_ZONE, to: zone },
    })
    await recordTxGroupChange(sql, id, userId, GROUP_DETAILS_UPDATED_EVENT)
  }
}

/**
 * The role checks inside the writes below repeat the handlers' rule (`canRename`, `canDelete` in
 * `@domain/groups`) as the least role the write needs, so a role changed between the handler's
 * read and the write cannot slip through.
 */
export async function renameGroup(
  sql: postgres.Sql,
  groupId: string,
  name: string,
  actorId: number,
  requestId?: string,
): Promise<GroupSummary | null> {
  return await sql.begin(async (transaction: postgres.TransactionSql) => {
    // The role is read on the locked membership row: one the handler read before this
    // transaction may be gone by now.
    const role = await lockActorRole(transaction, groupId, actorId).catch((error) => {
      if (error instanceof GroupNotActiveError) return null
      throw error
    })
    if (role === null || !canRename(role)) return null
    const before = (
      await transaction<{ name: string }[]>`SELECT name FROM groups WHERE id = ${groupId}`
    )[0]
    const renamed = (
      await transaction<RenamedRow[]>`
        UPDATE groups
        SET name = ${name}, updated_at = CURRENT_TIMESTAMP
        WHERE id = ${groupId}
        RETURNING
          id,
          name,
          description,
          color,
          emoji,
          time_zone,
          authorization_revision::text AS authorization_revision,
          next_change_sequence::text AS change_sequence,
          updated_at
      `
    )[0]
    if (!renamed) return null
    await auditGroupEvent(transaction, groupId, actorId, GROUP_RENAMED_EVENT, requestId, {
      details: { from: auditText(before.name), to: auditText(renamed.name) },
    })
    const sequence = await recordTxGroupChange(transaction, groupId, actorId, GROUP_RENAMED_EVENT)
    return { ...renamed, role, changeSequence: sequence }
  })
}

export async function updateGroupDetails(
  sql: postgres.Sql,
  groupId: string,
  details: Partial<GroupDetails>,
  actorId: number,
  requestId?: string,
): Promise<GroupSummary | null> {
  return await sql.begin(async (transaction: postgres.TransactionSql) => {
    // Whoever may rename may edit the details; the role is read on the locked membership row.
    const role = await lockActorRole(transaction, groupId, actorId).catch((error) => {
      if (error instanceof GroupNotActiveError) return null
      throw error
    })
    if (role === null || !canRename(role)) return null
    const before = (
      await transaction<Pick<GroupRow, "description" | "color" | "emoji" | "timeZone">[]>`
        SELECT description, color, emoji, time_zone FROM groups WHERE id = ${groupId}
      `
    )[0]
    // lockActorRole holds the group row until commit. Only omission keeps the locked value.
    const {
      description = before.description,
      color = before.color,
      emoji = before.emoji,
      timeZone = before.timeZone,
    } = details
    const updated = (
      await transaction<RenamedRow[]>`
        UPDATE groups
        SET
          description = ${description},
          color = ${color},
          emoji = ${emoji},
          time_zone = ${timeZone},
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ${groupId}
        RETURNING
          id,
          name,
          description,
          color,
          emoji,
          time_zone,
          authorization_revision::text AS authorization_revision,
          next_change_sequence::text AS change_sequence,
          updated_at
      `
    )[0]
    if (!updated) return null
    // A zone change moves every member's days, so it has a line of its own in the activity, with
    // both zones. The other details keep theirs; a save that changed nothing still writes it.
    const zoneChanged = timeZone !== before.timeZone
    const othersChanged = description !== before.description ||
      color !== before.color || emoji !== before.emoji
    if (othersChanged || !zoneChanged) {
      await auditGroupEvent(transaction, groupId, actorId, GROUP_DETAILS_UPDATED_EVENT, requestId)
    }
    if (zoneChanged) {
      await auditGroupEvent(
        transaction,
        groupId,
        actorId,
        GROUP_TIME_ZONE_CHANGED_EVENT,
        requestId,
        { details: { from: before.timeZone, to: timeZone } },
      )
    }
    const sequence = await recordTxGroupChange(
      transaction,
      groupId,
      actorId,
      GROUP_DETAILS_UPDATED_EVENT,
    )
    return { ...updated, role, changeSequence: sequence }
  })
}

export async function softDeleteGroup(
  sql: postgres.Sql,
  groupId: string,
  actorId: number,
  requestId?: string,
): Promise<DeletedGroupSummary | null> {
  return await sql.begin(async (transaction: postgres.TransactionSql) => {
    await lockMembersAndActor(transaction, groupId, actorId)
    const group = await lockOwnedGroup(transaction, groupId, actorId, false)
    if (!group) return null

    const others = (
      await transaction<{ count: number }[]>`
        SELECT COUNT(*)::int AS count
        FROM group_members
        INNER JOIN groups ON groups.id = group_members.group_id AND groups.deleted_at IS NULL
        WHERE group_members.user_id = ${actorId}
          AND group_members.group_id <> ${groupId}
      `
    )[0]
    if (others.count === 0) {
      throw new GroupError(`LAST_GROUP`, `A person must keep at least one group`)
    }
    // A subscription the provider may still charge outlives a deleted group, so the owner cancels
    // it in the billing portal first.
    const live = await transaction`
      SELECT 1 FROM subscriptions
      WHERE group_id = ${groupId} AND status <> ${BillingStatus.Canceled}
    `
    if (live.length > 0) {
      throw new GroupError(
        `GROUP_SUBSCRIBED`,
        `Cancel the group's subscription in the billing portal before deleting it`,
      )
    }

    const deleted = (
      await transaction<{ deletedAt: Date; updatedAt: Date }[]>`
        UPDATE groups
        SET deleted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
        WHERE id = ${groupId}
        RETURNING deleted_at, updated_at
      `
    )[0]

    // A member whose only group this was would be left with nowhere to work: they get a new one,
    // as they would at sign-up. The deleted group no longer counts, as the update above is done.
    const stranded = await transaction<MemberRow[]>`
      SELECT group_members.user_id
      FROM group_members
      INNER JOIN users ON users.id = group_members.user_id AND users.deleted_at IS NULL
      WHERE group_members.group_id = ${groupId}
        AND NOT EXISTS (
          SELECT 1
          FROM group_members AS other
          INNER JOIN groups ON groups.id = other.group_id AND groups.deleted_at IS NULL
          WHERE other.user_id = group_members.user_id
        )
      ORDER BY group_members.user_id
    `
    for (const { userId } of stranded) {
      const name = await accountFirstGroupName(transaction, userId)
      await insertFirstGroup(transaction, { id: uuidV7(), name }, userId)
    }

    // A deleted group's tokens are over for good: a restore brings the group back, not them.
    await apiTokenRows(transaction).revoke({ groupId }, `group-deleted`)
    await auditGroupEvent(transaction, groupId, actorId, GROUP_DELETED_EVENT, requestId)
    // Every member loses the group, the owner included: each of their pages must drop it.
    const members = await transaction<MemberRow[]>`
      SELECT group_members.user_id
      FROM group_members
      INNER JOIN users ON users.id = group_members.user_id AND users.deleted_at IS NULL
      WHERE group_members.group_id = ${groupId}
    `
    const change = await recordAccessChange(
      transaction,
      groupId,
      actorId,
      GROUP_DELETED_EVENT,
      members.map((member) => member.userId),
      { allowDeleted: true },
    )
    return {
      id: groupId,
      name: group.name,
      description: group.description,
      color: group.color,
      emoji: group.emoji,
      timeZone: group.timeZone,
      role: GroupRole.OWNER,
      authorizationRevision: change.authorizationRevision,
      changeSequence: change.sequence,
      updatedAt: deleted.updatedAt,
      deletedAt: deleted.deletedAt,
    }
  })
}

export async function restoreGroup(
  sql: postgres.Sql,
  groupId: string,
  actorId: number,
  requestId?: string,
): Promise<GroupSummary | null> {
  return await sql.begin(async (transaction: postgres.TransactionSql) => {
    await assertActiveUser(transaction, actorId)
    const group = await lockOwnedGroup(transaction, groupId, actorId, true)
    if (!group) return null
    const restored = (
      await transaction<{ updatedAt: Date }[]>`
        UPDATE groups
        SET deleted_at = NULL, updated_at = CURRENT_TIMESTAMP
        WHERE id = ${groupId}
        RETURNING updated_at
      `
    )[0]
    await auditGroupEvent(transaction, groupId, actorId, GROUP_RESTORED_EVENT, requestId)
    // Nobody loses access: the members get the group back, and its hint reaches them.
    const change = await recordAccessChange(
      transaction,
      groupId,
      actorId,
      GROUP_RESTORED_EVENT,
      [],
    )
    return {
      id: groupId,
      name: group.name,
      description: group.description,
      color: group.color,
      emoji: group.emoji,
      timeZone: group.timeZone,
      role: GroupRole.OWNER,
      authorizationRevision: change.authorizationRevision,
      changeSequence: change.sequence,
      updatedAt: restored.updatedAt,
    }
  })
}
