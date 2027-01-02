/**
 * The operator area's reads and writes over groups: the searchable group list, one group's
 * page, its files, and the actions an operator takes on a group (revoke an invitation, remove a
 * member, transfer ownership, remove a file).
 *
 * Nothing written inside a group leaves here: no note or tag text, no group description, no note
 * title from the activity log, no invitation token or its hash. Counts and account facts only, but
 * for the Files tab: a file's name and its note's title, so an operator can find the file a
 * report names. Opening or downloading a file writes an audit row naming the operator.
 *
 * Who may call these is the API's business (`apps/api/routes/admin/groups.ts`), except the rules
 * that decide an action on locked rows: an operator never acts on themselves, never on a person
 * whose product role is theirs or higher, and only a supervisor transfers a group.
 *
 * Reads no environment and imports no singleton.
 *
 * @module
 */

import type postgres from "postgres"
import type { SortRule } from "@spy4x/platform/universal/sort"
import { isUuid } from "@spy4x/platform/universal/uuid"
import {
  BillingStatus,
  FREE_PLAN_ID,
  isGroupPlan,
  type Plan,
  planRank,
  PLANS,
  type Product,
  PRODUCTS,
} from "@domain/billing"
import {
  ADMIN_GROUP_ACTIVITY_LIMIT,
  ADMIN_GROUP_DEFAULT_SORT,
  ADMIN_GROUP_EXPORTS_LIMIT,
  ADMIN_GROUP_INVITATION_LIMIT,
  type AdminGroupActivityEvent,
  type AdminGroupDetail,
  type AdminGroupExport,
  type AdminGroupFileFilter,
  type AdminGroupFilter,
  type AdminGroupInvitation,
  type AdminGroupMember,
  type AdminGroupRow,
  type AdminGroupSortKey,
  type AdminInvitationState,
  type AuditDetails,
  GROUP_FILE_EVENTS,
  type GroupColor,
  GroupRole,
  OPERATOR_DETAIL,
  PRODUCT_ACTIVITY_KINDS,
  type ProductActivityKind,
} from "@domain/groups"
import { ADMIN_FILE_AUDIT_KINDS, type UserRole } from "@domain/identity"
import { attachmentFiles, type AttachmentKind } from "@server/attachments/kind.ts"
import { attachmentKinds } from "@server/attachments/registry.ts"
import { hasPaid, joinReceipts } from "@server/billing/payment-evidence.ts"
import { readPurchasesOf } from "@server/billing/purchases.ts"
import { readAdminReferrals } from "@server/billing/referrals.ts"
import { NOTES_ON } from "@server/notes/setup.ts"
import { likeContains } from "@spy4x/server/db"
import {
  removeMemberAsOperator,
  revokeInvitationAsOperator,
  transferOwnershipAsOperator,
} from "./admin-group-actions.ts"
import {
  type AdminGroupStoredFile,
  findAdminGroupFile,
  readAdminGroupFiles,
  recordFileAccessAsOperator,
  removeFileAsOperator,
} from "./admin-group-files.ts"
import {
  AdminGroupActOutcome,
  type AdminGroupOperator,
  invitationState,
  PASSWORD_METHOD,
  personColumns,
  toPerson,
} from "./admin-group-shared.ts"

export {
  AdminGroupActOutcome,
  type AdminGroupOperator,
  type AdminGroupStoredFile,
  findAdminGroupFile,
  OPERATOR_DETAIL,
  readAdminGroupFiles,
  recordFileAccessAsOperator,
  removeFileAsOperator,
  removeMemberAsOperator,
  revokeInvitationAsOperator,
  transferOwnershipAsOperator,
}

interface GroupRowRaw {
  id: string
  name: string
  emoji: string | null
  color: GroupColor | null
  timeZone: string
  ownerId: number
  ownerName: string
  ownerEmail: string | null
  memberCount: number
  noteCount: number
  planId: string
  planOwned: boolean
  createdAt: Date
  lastActivityAt: Date | null
  deletedAt: Date | null
}

/** How many members the group `g` has. */
function memberCount(sql: postgres.Sql) {
  return sql`(SELECT COUNT(*)::int FROM group_members m WHERE m.group_id = g.id)`
}

/**
 * When the newest audit event of the group `g` happened, or null. An operator's read of a file is
 * not activity in the group.
 */
function lastActivityAt(sql: postgres.Sql) {
  return sql`(
    SELECT a.created_at FROM audit_events a
    WHERE a.group_id = g.id AND a.event_kind <> ALL(${ADMIN_FILE_AUDIT_KINDS as string[]})
    ORDER BY a.id DESC LIMIT 1
  )`
}

/** The products that grant a plan of the catalog, the highest plan first. */
function grantingProducts(products: readonly Product[], plans: readonly Plan[]): Product[] {
  return products.filter((product) => planRank(product.grantsPlan ?? null, plans) >= 0)
    .sort((a, b) => planRank(b.grantsPlan!, plans) - planRank(a.grantsPlan!, plans))
}

/** Whether the group `g` has a purchase of one of `productIds` that was not refunded in full. */
function boughtOf(sql: postgres.Sql, productIds: string[]) {
  return sql`EXISTS (
    SELECT 1 FROM billing_purchases p
    WHERE p.group_id = g.id AND p.product_id IN ${sql(productIds)}
      AND NOT EXISTS (SELECT 1 FROM billing_refunds r WHERE r.payment_id = p.payment_id)
  )`
}

/**
 * The columns of {@link AdminGroupRow} over `groups g` joined to its owner `o`. A past-due
 * subscription keeps its plan for `graceDays`.
 */
function groupColumns(
  sql: postgres.Sql,
  graceDays: number,
  products: readonly Product[],
  plans: readonly Plan[],
) {
  const ids = plans.filter(isGroupPlan).map((plan) => plan.id)
  const granting = grantingProducts(products, plans)
  const owned = granting.length === 0
    ? sql`NULL::text`
    : sql`CASE ${
      granting.map((product) =>
        sql` WHEN ${boughtOf(sql, [product.id])} THEN ${product.grantsPlan!}::text`
      )
    } END`
  return sql`
    g.id, g.name, g.emoji, g.color, g.time_zone, g.created_at, g.deleted_at,
    ${personColumns(sql, `o`, `owner`)},
    ${memberCount(sql)} AS member_count,
    (
      SELECT COUNT(*)::int FROM notes n WHERE n.group_id = g.id AND n.deleted_at IS NULL
    ) AS note_count,
    -- As in effectivePlanId: with a bought plan the highest of the three wins, the purchase on a
    -- tie; without one an active gift comes before the subscription.
    COALESCE(
      (
        SELECT c.plan_id FROM (VALUES
          (1, ${owned}),
          -- An active gift of a group plan still in the catalog.
          (2, (
            SELECT b.plan_id FROM billing_gifts b
            WHERE b.group_id = g.id AND b.ended_at IS NULL
              AND (b.ends_at IS NULL OR b.ends_at > now())
              AND b.plan_id IN ${sql(ids)}
          )),
          -- A subscription to a group plan in the catalog, trialing or active, or past due within
          -- its grace (none until it has paid), and only until its access end (the trial's
          -- end, the period's end when cancelled at it, or the date it ends on).
          (3, (
            SELECT s.plan_id FROM subscriptions s
            ${joinReceipts(sql)}
            WHERE s.group_id = g.id
              AND s.plan_id IN ${sql(ids)}
              AND (
                s.status IN ${sql([BillingStatus.Trialing, BillingStatus.Active])}
                OR (s.status = ${BillingStatus.PastDue} AND now() < CASE
                  WHEN ${hasPaid(sql)} THEN s.past_due_since + ${graceDays} * interval '24 hours'
                  ELSE s.past_due_since
                END)
              )
              AND now() < COALESCE(LEAST(
                CASE WHEN s.status = ${BillingStatus.Trialing} THEN s.trial_end END,
                CASE WHEN s.cancel_at_period_end THEN s.current_period_end END,
                s.cancel_at
              ), 'infinity')
          ))
        ) AS c (source, plan_id)
        WHERE c.plan_id IS NOT NULL
        ORDER BY
          CASE WHEN ${owned} IS NULL THEN c.source END,
          array_position(${ids}::text[], c.plan_id) DESC,
          c.source
        LIMIT 1
      ),
      ${FREE_PLAN_ID}
    ) AS plan_id,
    ${
    granting.length === 0 ? sql`FALSE` : boughtOf(sql, granting.map((product) => product.id))
  } AS plan_owned,
    ${lastActivityAt(sql)} AS last_activity_at
  `
}

function toGroupRow(row: GroupRowRaw): AdminGroupRow {
  return {
    id: row.id,
    name: row.name,
    emoji: row.emoji,
    color: row.color,
    timeZone: row.timeZone,
    owner: toPerson(row.ownerId, row.ownerName, row.ownerEmail),
    memberCount: row.memberCount,
    noteCount: row.noteCount,
    planId: row.planId,
    planOwned: row.planOwned,
    createdAt: row.createdAt.toISOString(),
    lastActivityAt: row.lastActivityAt?.toISOString() ?? null,
    deletedAt: row.deletedAt?.toISOString() ?? null,
  }
}

/**
 * The `ORDER BY` of one sort key and direction over the list's derived table `r`. Only these
 * fragments reach the query: the key and direction come from the page's address.
 */
function sortColumn(sql: postgres.Sql, rule: SortRule<AdminGroupSortKey>) {
  const desc = rule.direction === `desc`
  switch (rule.key) {
    case `name`:
      return desc ? sql`lower(r.name) DESC` : sql`lower(r.name) ASC`
    case `memberCount`:
      return desc ? sql`r.member_count DESC` : sql`r.member_count ASC`
    case `lastActivityAt`:
      return desc ? sql`r.last_activity_at DESC NULLS LAST` : sql`r.last_activity_at ASC NULLS LAST`
    case `createdAt`:
      return desc ? sql`r.created_at DESC` : sql`r.created_at ASC`
  }
}

/** The rules a list sorts by: `sort`, or newest first when it is empty. */
function sortRules(sort: readonly SortRule<AdminGroupSortKey>[]) {
  return sort.length > 0 ? sort : ADMIN_GROUP_DEFAULT_SORT
}

/** Each rule of `sort` in turn (newest first when empty), then the id, so pages never overlap. */
function orderBy(sql: postgres.Sql, sort: readonly SortRule<AdminGroupSortKey>[]) {
  const rules = sortRules(sort)
  let clause = sortColumn(sql, rules[0])
  for (const rule of rules.slice(1)) clause = sql`${clause}, ${sortColumn(sql, rule)}`
  return rules[0].direction === `desc` ? sql`${clause}, r.id DESC` : sql`${clause}, r.id ASC`
}

/**
 * One page of groups in the order of `filter.sort`, with how many match in all. Each word of
 * `filter.query` must appear, in any case, in the group's name, its owner's first or last name, or
 * an address the owner signs in with; a query that is a group's id finds that group.
 */
export async function listAdminGroups(
  sql: postgres.Sql,
  filter: AdminGroupFilter,
  pageSize: number,
  graceDays: number,
  products: readonly Product[] = PRODUCTS,
  plans: readonly Plan[] = PLANS,
): Promise<{ groups: AdminGroupRow[]; total: number }> {
  const words = filter.query.split(/\s+/).filter(Boolean)
  let where = sql`TRUE`
  if (isUuid(filter.query)) {
    where = sql`g.id = ${filter.query}`
  } else {
    for (const word of words) {
      const pattern = likeContains(word)
      where = sql`${where} AND (
        g.name ILIKE ${pattern} OR o.first_name ILIKE ${pattern} OR o.last_name ILIKE ${pattern}
        OR EXISTS (
          SELECT 1 FROM auth_keys k
          WHERE k.user_id = o.id
            AND (
              k.email ILIKE ${pattern}
              OR (k.method = ${PASSWORD_METHOD} AND k.subject ILIKE ${pattern})
            )
        )
      )`
    }
  }
  if (filter.status === `active`) where = sql`${where} AND g.deleted_at IS NULL`
  if (filter.status === `deleted`) where = sql`${where} AND g.deleted_at IS NOT NULL`
  const [{ total }] = await sql<{ total: number }[]>`
    SELECT COUNT(*)::int AS total
    FROM groups g JOIN users o ON o.id = g.owner_user_id
    WHERE ${where}
  `
  // The page is chosen first, reading only the columns its sort needs; the figures of a row (its
  // owner's address, notes, plan) are read for the page's rows alone, not for every match.
  const keys = new Set(sortRules(filter.sort).map((rule) => rule.key))
  const rows = await sql<GroupRowRaw[]>`
    WITH page AS (
      SELECT r.id FROM (
        SELECT g.id, g.name, g.created_at
          ${keys.has(`memberCount`) ? sql`, ${memberCount(sql)} AS member_count` : sql``}
          ${keys.has(`lastActivityAt`) ? sql`, ${lastActivityAt(sql)} AS last_activity_at` : sql``}
        FROM groups g JOIN users o ON o.id = g.owner_user_id
        WHERE ${where}
      ) r
      ORDER BY ${orderBy(sql, filter.sort)}
      LIMIT ${pageSize} OFFSET ${(filter.page - 1) * pageSize}
    )
    SELECT * FROM (
      SELECT ${groupColumns(sql, graceDays, products, plans)}
      FROM page p JOIN groups g ON g.id = p.id JOIN users o ON o.id = g.owner_user_id
    ) r
    ORDER BY ${orderBy(sql, filter.sort)}
  `
  return { groups: rows.map(toGroupRow), total }
}

interface MemberRowRaw {
  memberId: number
  memberName: string
  memberEmail: string | null
  pictureId: string | null
  role: GroupRole
  userRole: UserRole
  guest: boolean
  blocked: boolean
  waiting: boolean
  joinedAt: Date
}

interface InvitationRowRaw {
  id: string
  role: GroupRole
  email: string | null
  uses: number
  maxUses: number
  state: AdminInvitationState
  creatorId: number | null
  creatorName: string | null
  creatorEmail: string | null
  createdAt: Date
  expiresAt: Date
}

interface ActivityRowRaw {
  id: string
  kind: string
  at: Date
  actorId: number | null
  actorName: string | null
  actorEmail: string | null
  targetId: number | null
  targetName: string | null
  targetEmail: string | null
  details: AuditDetails
}

type ExportRowRaw = Pick<
  ActivityRowRaw,
  "id" | "at" | "actorId" | "actorName" | "actorEmail" | "details"
>

/** The numeric details the admin app receives for each Seed kind: what its sentence reads. */
const ADMIN_NUMBERS: Record<string, readonly string[]> = {
  "group.member_role_changed": [`from`, `to`],
  "group.invitation_created": [`role`],
  "group.invitation_revoked": [`role`],
  "group.member_removed": [`role`],
  "group.data_moved_out": [`count`],
  "group.data_moved_in": [`count`],
  "group.imported": [`count`],
  "note.moved_out": [`count`],
  "note.moved_in": [`count`],
  "tag.deleted": [`notes`],
}

/**
 * Only the numeric facts an event's kind lists: Seed's roles and counts in `ADMIN_NUMBERS`, or a
 * product kind's `adminNumbers`. Any other number (an amount a product wrote, an owner's id) and
 * every string, such as a note's title, a tag's name or a group's old name, never leave the API.
 * The operator marker becomes {@link AdminGroupActivityEvent.byOperator} instead.
 */
export function numericDetails(
  kind: string,
  details: AuditDetails,
  productKinds: readonly ProductActivityKind[] = PRODUCT_ACTIVITY_KINDS,
): Record<string, number> {
  const listed = ADMIN_NUMBERS[kind] ??
    productKinds.find((product) => product.kind === kind)?.adminNumbers ?? []
  const kept: Record<string, number> = {}
  for (const key of listed) {
    const value = details?.[key]
    if (typeof value === `number`) kept[key] = value
  }
  return kept
}

/** The format an export's audit row names. Only the two known words leave the API. */
function exportFormatOf(details: AuditDetails): AdminGroupExport["format"] {
  const format = details?.format
  return format === `json` || format === `csv` ? format : null
}

/**
 * One group's page: the group as the list shows it, its counts, its subscription, every member,
 * its newest invitations, its newest exports and the newest entries of its activity log. A group
 * in the trash is shown too. `null` when there is no such group.
 */
export async function readAdminGroup(
  sql: postgres.Sql,
  groupId: string,
  graceDays: number,
  kinds: readonly AttachmentKind[] = attachmentKinds(NOTES_ON),
  products: readonly Product[] = PRODUCTS,
  plans: readonly Plan[] = PLANS,
): Promise<AdminGroupDetail | null> {
  const [group] = await sql<GroupRowRaw[]>`
    SELECT ${groupColumns(sql, graceDays, products, plans)}
    FROM groups g JOIN users o ON o.id = g.owner_user_id
    WHERE g.id = ${groupId}
  `
  if (!group) return null
  const [counts] = await sql<
    {
      deletedNotes: number
      tags: number
      pendingInvitations: number
      files: number
      fileBytes: string
    }[]
  >`
    SELECT
      (
        SELECT COUNT(*)::int FROM (${attachmentFiles(sql, kinds)}) a WHERE a.group_id = ${groupId}
      ) AS files,
      (
        SELECT COALESCE(SUM(a.size_bytes), 0)::text FROM (${attachmentFiles(sql, kinds)}) a
        WHERE a.group_id = ${groupId}
      ) AS file_bytes,
      (
        SELECT COUNT(*)::int FROM notes WHERE group_id = ${groupId} AND deleted_at IS NOT NULL
      ) AS deleted_notes,
      (SELECT COUNT(*)::int FROM tags WHERE group_id = ${groupId}) AS tags,
      (
        SELECT COUNT(*)::int FROM group_invitations i
        WHERE i.group_id = ${groupId} AND ${invitationState(sql)} = 'pending'
      ) AS pending_invitations
  `
  const [billing] = await sql<
    {
      planId: string | null
      status: number
      cancelAtPeriodEnd: boolean
      cancelAt: Date | null
      currentPeriodEnd: Date | null
    }[]
  >`
    SELECT plan_id, status, cancel_at_period_end, cancel_at, current_period_end
    FROM subscriptions WHERE group_id = ${groupId}
  `
  const members = await sql<MemberRowRaw[]>`
    SELECT
      ${personColumns(sql, `u`, `member`)},
      -- A picture still prepared or refused (#464) is not shown: the initials are.
      CASE WHEN coalesce(u.picture_state, 2) = 2 THEN u.picture_id END AS picture_id,
      m.role, u.role AS user_role, (u.guest_since IS NOT NULL) AS guest,
      (u.blocked_at IS NOT NULL) AS blocked,
      (
        u.deleted_at IS NOT NULL
        AND EXISTS (SELECT 1 FROM account_deletions d WHERE d.user_id = u.id)
      ) AS waiting,
      m.created_at AS joined_at
    FROM group_members m
    JOIN users u ON u.id = m.user_id
    WHERE m.group_id = ${groupId}
    ORDER BY m.role DESC, lower(concat_ws(' ', u.first_name, u.last_name)), u.id
  `
  const invitations = await sql<InvitationRowRaw[]>`
    SELECT
      i.id, i.role, i.email, i.uses, i.max_uses, ${invitationState(sql)} AS state,
      ${personColumns(sql, `c`, `creator`)},
      i.created_at, i.expires_at
    FROM group_invitations i
    LEFT JOIN users c ON c.id = i.created_by_user_id
    WHERE i.group_id = ${groupId}
    ORDER BY i.created_at DESC, i.id DESC
    LIMIT ${ADMIN_GROUP_INVITATION_LIMIT}
  `
  const [imported] = await sql<
    {
      at: Date
      creatorId: number | null
      creatorName: string | null
      creatorEmail: string | null
    }[]
  >`
    SELECT g.imported_at AS at, ${personColumns(sql, `c`, `creator`)}
    FROM groups g LEFT JOIN users c ON c.id = g.created_by_user_id
    WHERE g.id = ${groupId} AND g.imported_at IS NOT NULL
  `
  const activity = await sql<ActivityRowRaw[]>`
    SELECT
      a.id::text AS id, a.event_kind AS kind, a.created_at AS at,
      ${personColumns(sql, `actor`, `actor`)},
      ${personColumns(sql, `target`, `target`)},
      a.details
    FROM audit_events a
    LEFT JOIN users actor ON actor.id = a.actor_user_id
    LEFT JOIN users target ON target.id = a.target_user_id
    -- An operator's reads of a file are in the audit log, not in the group's activity.
    WHERE a.group_id = ${groupId} AND a.event_kind <> ALL(${ADMIN_FILE_AUDIT_KINDS as string[]})
    ORDER BY a.id DESC
    LIMIT ${ADMIN_GROUP_ACTIVITY_LIMIT}
  `
  // One row past the limit says whether older exports exist.
  const exportRows = await sql<ExportRowRaw[]>`
    SELECT
      a.id::text AS id, a.created_at AS at,
      ${personColumns(sql, `actor`, `actor`)},
      a.details
    FROM audit_events a
    LEFT JOIN users actor ON actor.id = a.actor_user_id
    WHERE a.group_id = ${groupId} AND a.event_kind = ${GROUP_FILE_EVENTS.exported}
    ORDER BY a.id DESC
    LIMIT ${ADMIN_GROUP_EXPORTS_LIMIT + 1}
  `
  return {
    group: toGroupRow(group),
    counts: {
      notes: group.noteCount,
      deletedNotes: counts.deletedNotes,
      tags: counts.tags,
      pendingInvitations: counts.pendingInvitations,
      files: counts.files,
      fileBytes: Number(counts.fileBytes),
    },
    referrals: billing ? null : await readAdminReferrals(sql, groupId),
    purchases: billing ? null : await readPurchasesOf(sql, groupId),
    billing: billing
      ? {
        planId: billing.planId,
        status: billing.status,
        cancelAtPeriodEnd: billing.cancelAtPeriodEnd,
        cancelAt: billing.cancelAt?.toISOString() ?? null,
        currentPeriodEnd: billing.currentPeriodEnd?.toISOString() ?? null,
      }
      : null,
    imported: imported
      ? {
        at: imported.at.toISOString(),
        by: imported.creatorId === null
          ? null
          : toPerson(imported.creatorId, imported.creatorName, imported.creatorEmail),
      }
      : null,
    members: members.map((row): AdminGroupMember => ({
      ...toPerson(row.memberId, row.memberName, row.memberEmail),
      pictureId: row.pictureId,
      role: row.role,
      userRole: row.userRole,
      guest: row.guest,
      blocked: row.blocked,
      waiting: row.waiting,
      joinedAt: row.joinedAt.toISOString(),
    })),
    invitations: invitations.map((row): AdminGroupInvitation => ({
      id: row.id,
      role: row.role,
      email: row.email,
      uses: row.uses,
      maxUses: row.maxUses,
      state: row.state,
      createdBy: row.creatorId === null
        ? null
        : toPerson(row.creatorId, row.creatorName, row.creatorEmail),
      createdAt: row.createdAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
    })),
    activity: activity.map((row): AdminGroupActivityEvent => ({
      id: row.id,
      kind: row.kind,
      at: row.at.toISOString(),
      actor: { userId: row.actorId, name: row.actorName || row.actorEmail || `` },
      target: row.targetId === null
        ? null
        : { userId: row.targetId, name: row.targetName || row.targetEmail || `` },
      details: numericDetails(row.kind, row.details),
      byOperator: row.details?.[OPERATOR_DETAIL] === 1,
    })),
    exports: exportRows.slice(0, ADMIN_GROUP_EXPORTS_LIMIT).map((row): AdminGroupExport => ({
      id: row.id,
      at: row.at.toISOString(),
      actor: { userId: row.actorId, name: row.actorName || row.actorEmail || `` },
      format: exportFormatOf(row.details),
    })),
    exportsMore: exportRows.length > ADMIN_GROUP_EXPORTS_LIMIT,
  }
}

/**
 * Every read and action of this module over one `sql` client: the shape `db.adminGroups` gives.
 * `kinds` are the attachment kinds the product serves; their files are the group's files.
 */
export function adminGroupRows(
  sql: postgres.Sql,
  kinds: readonly AttachmentKind[] = attachmentKinds(NOTES_ON),
) {
  return {
    list: (filter: AdminGroupFilter, pageSize: number, graceDays: number) =>
      listAdminGroups(sql, filter, pageSize, graceDays),
    find: (groupId: string, graceDays: number) => readAdminGroup(sql, groupId, graceDays, kinds),
    revokeInvitation: (operator: AdminGroupOperator, groupId: string, invitationId: string) =>
      revokeInvitationAsOperator(sql, operator, groupId, invitationId),
    removeMember: (operator: AdminGroupOperator, groupId: string, userId: number) =>
      removeMemberAsOperator(sql, operator, groupId, userId),
    transferOwnership: (operator: AdminGroupOperator, groupId: string, userId: number) =>
      transferOwnershipAsOperator(sql, operator, groupId, userId),
    files: (groupId: string, filter: AdminGroupFileFilter, pageSize: number) =>
      readAdminGroupFiles(sql, groupId, filter, pageSize, kinds),
    file: (groupId: string, fileId: string) => findAdminGroupFile(sql, groupId, fileId, kinds),
    recordFileAccess: (
      operator: Pick<AdminGroupOperator, "id">,
      groupId: string,
      file: Pick<AdminGroupStoredFile, "id" | "name" | "kind" | "recordId">,
      access: "open" | "download",
      requestId: string | null,
    ) => recordFileAccessAsOperator(sql, operator, groupId, file, access, requestId),
    removeFile: (operator: AdminGroupOperator, groupId: string, fileId: string) =>
      removeFileAsOperator(sql, operator, groupId, fileId, kinds),
  }
}
