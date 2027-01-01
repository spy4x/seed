import type postgres from "postgres"
import {
  CreatedGroup,
  CreateGroupInput,
  DeletedGroupSummary,
  FirstGroupInput,
  GROUP_MEMBER_PREVIEW_LIMIT,
  GROUP_RESTORE_DAYS,
  GroupAccess,
  GroupDetails,
  GroupListPage,
  GroupListResult,
  GroupMembersResult,
  GroupMemberSummary,
  GroupRepository,
  GroupRole,
  GroupSummary,
  SelectedGroup,
} from "@domain/groups"
import {
  adoptGroupCreatorTimeZone,
  createFirstGroup,
  createGroup,
  createImportedGroup,
  ensureFirstGroup,
  renameGroup,
  restoreGroup,
  softDeleteGroup,
  updateGroupDetails,
} from "./group-lifecycle.ts"
import {
  changeGroupMemberRole,
  leaveGroup,
  listGroupMembers,
  listGroupMemberUserIds,
  OWNERSHIP_TRANSFERRED_EVENT,
  removeGroupMember,
  transferGroupOwnership,
} from "./group-membership.ts"
import {
  getGroupForMember,
  getGroupSummaryForMember,
  type GroupAccessRow,
  type GroupSummaryRow,
  toGroup,
} from "./group-store.ts"
import { asPool } from "../db/as-pool.ts"

export { OWNERSHIP_TRANSFERRED_EVENT }

interface GroupListRow extends GroupSummaryRow {
  memberCount: number
  members: { name: string }[]
}

interface DeletedGroupSummaryRow extends GroupSummaryRow {
  deletedAt: Date
}

interface SelectionRow extends postgres.Row {
  selectedGroupId: string | null
  version: number
}

/** Most deleted groups the restore list shows; a person does not delete this many in 30 days. */
const RESTORABLE_LIST_LIMIT = 100

export class PostgresGroupRepository implements GroupRepository {
  private readonly sql: postgres.Sql

  /** Takes the pool or a transaction handle; see {@link asPool}. */
  constructor(sql: postgres.Sql | postgres.TransactionSql) {
    this.sql = asPool(sql)
  }

  async listForUser(userId: number, page: GroupListPage): Promise<GroupListResult> {
    const limit = Math.max(1, Math.min(100, page.limit))
    // Each group carries its member count and its first members, for the list's avatar stack.
    const rows = await this.sql<GroupListRow[]>`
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
        groups.updated_at,
        (
          SELECT COUNT(*)::int
          FROM group_members AS member
          INNER JOIN users AS person ON person.id = member.user_id AND person.deleted_at IS NULL
          WHERE member.group_id = groups.id
        ) AS member_count,
        (
          SELECT COALESCE(
            json_agg(
              json_build_object('name', first.name)
              ORDER BY first.created_at, first.user_id
            ),
            '[]'::json
          )
          FROM (
            SELECT
              member.user_id,
              member.created_at,
              btrim(concat_ws(' ', person.first_name, person.last_name)) AS name
            FROM group_members AS member
            INNER JOIN users AS person ON person.id = member.user_id AND person.deleted_at IS NULL
            WHERE member.group_id = groups.id
            ORDER BY member.created_at, member.user_id
            LIMIT ${GROUP_MEMBER_PREVIEW_LIMIT}
          ) AS first
        ) AS members
      FROM groups
      INNER JOIN group_members
        ON group_members.group_id = groups.id
       AND group_members.user_id = ${userId}
      INNER JOIN users
        ON users.id = group_members.user_id
       AND users.deleted_at IS NULL
      WHERE groups.deleted_at IS NULL
        ${
      page.after
        ? this.sql`
          AND (
            groups.updated_at < ${page.after.updatedAt}
            OR (groups.updated_at = ${page.after.updatedAt} AND groups.id > ${page.after.id})
          )
        `
        : this.sql``
    }
      ORDER BY groups.updated_at DESC, groups.id
      LIMIT ${limit + 1}
    `
    const groups = rows.slice(0, limit)
    const last = groups.at(-1)
    return {
      groups,
      nextPageKey: rows.length > limit && last ? { updatedAt: last.updatedAt, id: last.id } : null,
    }
  }

  async getSummaryForMember(groupId: string, userId: number): Promise<GroupSummary | null> {
    return await getGroupSummaryForMember(this.sql, groupId, userId)
  }

  async getForMember(groupId: string, userId: number): Promise<GroupAccess | null> {
    return await getGroupForMember(this.sql, groupId, userId)
  }

  async listMemberUserIds(groupId: string): Promise<number[]> {
    return await listGroupMemberUserIds(this.sql, groupId)
  }

  /**
   * The group the person works in: the one they chose, while they are still a member of it and it
   * is not deleted, else the oldest group they belong to. A read only: the fallback is not stored, so
   * a read can never overwrite a choice committed at the same moment, and it announces nothing.
   * It is the same answer every time until membership changes, so every device agrees on it.
   */
  async getSelected(userId: number): Promise<SelectedGroup> {
    const stored = (
      await this.sql<SelectionRow[]>`
        SELECT selected_group_id, version FROM user_settings WHERE user_id = ${userId}
      `
    )[0]
    if (stored?.selectedGroupId && await this.isMember(stored.selectedGroupId, userId)) {
      return { groupId: stored.selectedGroupId, version: stored.version }
    }
    const fallback = (
      await this.sql<{ id: string }[]>`
        SELECT groups.id
        FROM groups
        INNER JOIN group_members
          ON group_members.group_id = groups.id
         AND group_members.user_id = ${userId}
        INNER JOIN users ON users.id = group_members.user_id AND users.deleted_at IS NULL
        WHERE groups.deleted_at IS NULL
        ORDER BY groups.created_at, groups.id
        LIMIT 1
      `
    )[0]
    return { groupId: fallback?.id ?? null, version: stored?.version ?? 0 }
  }

  async select(userId: number, groupId: string): Promise<SelectedGroup | null> {
    return await this.sql.begin(async (transaction: postgres.TransactionSql) => {
      const repository = new PostgresGroupRepository(transaction)
      if (!await repository.isMember(groupId, userId)) return null
      return await storeSelection(transaction, userId, groupId)
    })
  }

  private async isMember(groupId: string, userId: number): Promise<boolean> {
    const rows = await this.sql`
      SELECT 1
      FROM groups
      INNER JOIN group_members
        ON group_members.group_id = groups.id
       AND group_members.user_id = ${userId}
      INNER JOIN users ON users.id = group_members.user_id AND users.deleted_at IS NULL
      WHERE groups.id = ${groupId}
        AND groups.deleted_at IS NULL
    `
    return rows.length > 0
  }

  async create(input: CreateGroupInput, actorId: number): Promise<CreatedGroup> {
    return await createGroup(this.sql, input, actorId)
  }

  /** See {@link createImportedGroup}. */
  async createImported(
    input: CreateGroupInput,
    actorId: number,
  ): Promise<{ group: GroupSummary; changeSequence: string }> {
    return await createImportedGroup(this.sql, input, actorId)
  }

  async createFirst(input: FirstGroupInput, userId: number): Promise<void> {
    await createFirstGroup(this.sql, input, userId)
  }

  async ensureFirst(input: { id: string; name?: string }, userId: number): Promise<void> {
    await ensureFirstGroup(this.sql, input, userId)
  }

  /** See {@link adoptGroupCreatorTimeZone}. */
  async adoptCreatorTimeZone(userId: number): Promise<void> {
    await adoptGroupCreatorTimeZone(this.sql, userId)
  }

  async rename(
    groupId: string,
    name: string,
    actorId: number,
    requestId?: string,
  ): Promise<GroupSummary | null> {
    return await renameGroup(this.sql, groupId, name, actorId, requestId)
  }

  async updateDetails(
    groupId: string,
    details: Partial<GroupDetails>,
    actorId: number,
    requestId?: string,
  ): Promise<GroupSummary | null> {
    return await updateGroupDetails(this.sql, groupId, details, actorId, requestId)
  }

  async softDelete(
    groupId: string,
    actorId: number,
    requestId?: string,
  ): Promise<DeletedGroupSummary | null> {
    return await softDeleteGroup(this.sql, groupId, actorId, requestId)
  }

  async restore(
    groupId: string,
    actorId: number,
    requestId?: string,
  ): Promise<GroupSummary | null> {
    return await restoreGroup(this.sql, groupId, actorId, requestId)
  }

  async listRestorable(userId: number): Promise<DeletedGroupSummary[]> {
    return await this.sql<DeletedGroupSummaryRow[]>`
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
        groups.updated_at,
        groups.deleted_at
      FROM groups
      INNER JOIN group_members
        ON group_members.group_id = groups.id
       AND group_members.user_id = ${userId}
       AND group_members.role = ${GroupRole.OWNER}
      INNER JOIN users ON users.id = group_members.user_id AND users.deleted_at IS NULL
      WHERE groups.deleted_at > now() - make_interval(days => ${GROUP_RESTORE_DAYS})
      ORDER BY groups.deleted_at DESC, groups.id
      LIMIT ${RESTORABLE_LIST_LIMIT}
    `
  }

  async listOwnedIds(userId: number): Promise<string[]> {
    const rows = await this.sql<{ id: string }[]>`
      SELECT groups.id
      FROM groups
      INNER JOIN group_members
        ON group_members.group_id = groups.id
       AND group_members.user_id = ${userId}
       AND group_members.role = ${GroupRole.OWNER}
      WHERE groups.deleted_at IS NULL
    `
    return rows.map((row) => row.id)
  }

  async listImportedIds(userId: number): Promise<string[]> {
    const rows = await this.sql<{ id: string }[]>`
      SELECT id FROM groups WHERE created_by_user_id = ${userId} AND imported_at IS NOT NULL
    `
    return rows.map((row) => row.id)
  }

  async getRestorableForMember(groupId: string, userId: number): Promise<GroupAccess | null> {
    const row = (
      await this.sql<GroupAccessRow[]>`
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
          AND groups.deleted_at > now() - make_interval(days => ${GROUP_RESTORE_DAYS})
        LIMIT 1
      `
    )[0]
    return row ? { group: toGroup(row), role: row.role } : null
  }

  async listMembers(groupId: string, actorId: number): Promise<GroupMembersResult | null> {
    return await listGroupMembers(this.sql, groupId, actorId)
  }

  async changeMemberRole(
    groupId: string,
    userId: number,
    role: GroupRole,
    actorId: number,
    requestId?: string,
  ): Promise<GroupMemberSummary | null> {
    return await changeGroupMemberRole(this.sql, groupId, userId, role, actorId, requestId)
  }

  async removeMember(
    groupId: string,
    userId: number,
    actorId: number,
    requestId?: string,
  ): Promise<boolean> {
    return await removeGroupMember(this.sql, groupId, userId, actorId, requestId)
  }

  async transferOwnership(
    groupId: string,
    userId: number,
    actorId: number,
    requestId?: string,
  ): Promise<boolean> {
    return await transferGroupOwnership(this.sql, groupId, userId, actorId, requestId)
  }

  async leave(groupId: string, actorId: number, requestId?: string): Promise<boolean> {
    return await leaveGroup(this.sql, groupId, actorId, requestId)
  }
}

/**
 * Stores the selection and, when it changed, moves the version. Selecting the group already
 * selected changes nothing. It announces nothing: the handler emits `GroupSelectedEvent`. Runs in
 * the caller's transaction: an accepted invitation selects its group this way too.
 */
export async function storeSelection(
  sql: postgres.Sql | postgres.TransactionSql,
  userId: number,
  groupId: string,
): Promise<SelectedGroup> {
  const changed = (
    await sql<SelectionRow[]>`
      INSERT INTO user_settings (user_id, selected_group_id)
      VALUES (${userId}, ${groupId})
      ON CONFLICT (user_id) DO UPDATE
      SET selected_group_id = EXCLUDED.selected_group_id,
          version = user_settings.version + 1,
          updated_at = CURRENT_TIMESTAMP
      WHERE user_settings.selected_group_id IS DISTINCT FROM EXCLUDED.selected_group_id
      RETURNING selected_group_id, version
    `
  )[0]
  if (changed) {
    return { groupId, version: changed.version }
  }
  const current = (
    await sql<SelectionRow[]>`
      SELECT selected_group_id, version FROM user_settings WHERE user_id = ${userId}
    `
  )[0]
  return { groupId, version: current.version }
}
