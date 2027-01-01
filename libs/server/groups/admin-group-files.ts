/**
 * The operator area's Files tab reads and actions for a group: listing files, resolving one
 * stored file, recording file access in the audit log, and removing a file.
 *
 * @module
 */

import type postgres from "postgres"
import {
  type AdminGroupFileFilter,
  type AdminGroupFiles,
  type AuditEntityType,
  OPERATOR_DETAIL,
} from "@domain/groups"
import { ADMIN_FILE_DOWNLOADED_KIND, ADMIN_FILE_OPENED_KIND, canOpenAdmin } from "@domain/identity"
import { removeAttachmentRow } from "@server/attachments/postgres-attachment-repository.ts"
import { attachmentFiles, type AttachmentKind } from "@server/attachments/kind.ts"
import { attachmentKinds } from "@server/attachments/registry.ts"
import { NOTES_ON } from "@server/notes/setup.ts"
import { likeContains } from "@spy4x/server/db"
import { auditText, writeAuditEvent } from "./audit.ts"
import {
  AdminGroupActOutcome,
  type AdminGroupOperator,
  liveRole,
  lockGroup,
  lockUsers,
  personColumns,
  toPerson,
} from "./admin-group-shared.ts"

/**
 * One page of the group's files of every kind in `kinds` whose name holds `filter.query` (any
 * case), newest first, those of records in the trash included, with how many match and the
 * group's totals. Each with its name, its kind and its record's title. `null` when there is no such
 * group.
 */
export async function readAdminGroupFiles(
  sql: postgres.Sql,
  groupId: string,
  filter: AdminGroupFileFilter,
  pageSize: number,
  kinds: readonly AttachmentKind[] = attachmentKinds(NOTES_ON),
): Promise<
  Pick<AdminGroupFiles, "files" | "total"> & { all: number; bytes: number } | null
> {
  const [group] = await sql`SELECT 1 FROM groups WHERE id = ${groupId}`
  if (!group) return null
  const matches = filter.query ? sql`AND a.name ILIKE ${likeContains(filter.query)}` : sql``
  const rows = await sql<
    {
      id: string
      name: string
      contentType: string
      size: number
      createdAt: Date
      kind: string
      recordTitle: string
      recordDeleted: boolean
      uploaderId: number | null
      uploaderName: string | null
      uploaderEmail: string | null
    }[]
  >`
    SELECT
      a.id, a.name, a.content_type, a.size_bytes AS size, a.created_at, a.kind,
      left(a.record_title, 100) AS record_title, a.record_deleted,
      ${personColumns(sql, `u`, `uploader`)}
    FROM (${attachmentFiles(sql, kinds)}) a
    LEFT JOIN users u ON u.id = a.created_by_user_id
    WHERE a.group_id = ${groupId} ${matches}
    ORDER BY a.created_at DESC, a.id DESC
    LIMIT ${pageSize} OFFSET ${(filter.page - 1) * pageSize}
  `
  const [totals] = await sql<{ files: number; bytes: string; matching: number }[]>`
    SELECT COUNT(*)::int AS files, COALESCE(SUM(a.size_bytes), 0)::text AS bytes,
      (COUNT(*) FILTER (WHERE TRUE ${matches}))::int AS matching
    FROM (${attachmentFiles(sql, kinds)}) a
    WHERE a.group_id = ${groupId}
  `
  return {
    files: rows.map((row) => ({
      id: row.id,
      name: row.name,
      contentType: row.contentType,
      size: row.size,
      uploader: row.uploaderId === null
        ? null
        : toPerson(row.uploaderId, row.uploaderName, row.uploaderEmail),
      createdAt: row.createdAt.toISOString(),
      kind: row.kind,
      recordTitle: row.recordTitle,
      recordDeleted: row.recordDeleted,
    })),
    total: totals.matching,
    all: totals.files,
    bytes: Number(totals.bytes),
  }
}

/** One file of a group, as its bytes are served: where it is kept and what it was confirmed as. */
export interface AdminGroupStoredFile {
  id: string
  name: string
  contentType: string
  objectKey: string
  /** The attachment kind of the file's record: `note`. */
  kind: string
  recordId: string
}

/**
 * The file `fileId` when it sits on a record of the group `groupId`, of any kind in `kinds`, in the
 * trash or not, else `null`: a file of another group is never found through this one's path.
 */
export async function findAdminGroupFile(
  sql: postgres.Sql,
  groupId: string,
  fileId: string,
  kinds: readonly AttachmentKind[] = attachmentKinds(NOTES_ON),
): Promise<AdminGroupStoredFile | null> {
  const [row] = await sql<AdminGroupStoredFile[]>`
    SELECT a.id, a.name, a.content_type, a.object_key, a.kind, a.record_id
    FROM (${attachmentFiles(sql, kinds)}) a
    WHERE a.id = ${fileId} AND a.group_id = ${groupId}
  `
  return row ?? null
}

/**
 * Writes the audit row of an operator opening (`open`) or downloading (`download`) one of the
 * group's files: the group's, marked as the operator's, naming the file. The group's own activity
 * log and its last activity leave these rows out. A repeat of the same access to the same file by
 * the same operator under the same `requestId` writes no second row (the partial unique index
 * `idx_audit_events_file_access_once`); a `null` id never counts as a repeat.
 */
export async function recordFileAccessAsOperator(
  sql: postgres.Sql,
  operator: Pick<AdminGroupOperator, "id">,
  groupId: string,
  file: Pick<AdminGroupStoredFile, "id" | "name" | "kind" | "recordId">,
  access: "open" | "download",
  requestId: string | null,
): Promise<void> {
  await writeAuditEvent(sql, {
    eventKind: access === `open` ? ADMIN_FILE_OPENED_KIND : ADMIN_FILE_DOWNLOADED_KIND,
    actorId: operator.id,
    groupId,
    requestId: requestId ?? undefined,
    entityType: file.kind as AuditEntityType,
    entityId: file.recordId,
    details: { fileId: file.id, name: auditText(file.name), [OPERATOR_DETAIL]: 1 },
  }, { ignoreRepeat: true })
}

/**
 * Removes one file of the group, of any kind in `kinds`, from a live record or one in the trash,
 * and writes the group's audit row marked as the operator's. Its object is queued for deletion,
 * and the worker's nightly clean-up deletes it. A group in the trash is left as it is. The
 * operator's row is locked before the group's, and an operator lowered out of the operator area,
 * blocked or deleted since the request began removes nothing.
 */
export async function removeFileAsOperator(
  sql: postgres.Sql,
  operator: AdminGroupOperator,
  groupId: string,
  fileId: string,
  kinds: readonly AttachmentKind[] = attachmentKinds(NOTES_ON),
): Promise<AdminGroupActOutcome> {
  return await sql.begin(async (tx) => {
    const users = await lockUsers(tx, [operator.id])
    if (!canOpenAdmin(liveRole(users, operator.id))) return AdminGroupActOutcome.NoAccess
    const group = await lockGroup(tx, groupId)
    if (!group) return AdminGroupActOutcome.NotFound
    if (group.deleted) return AdminGroupActOutcome.GroupDeleted
    // A file id is one kind's: the first kind whose table holds it in this group removes it.
    for (const kind of kinds) {
      const key = await removeAttachmentRow(tx, kind, groupId, fileId, operator.id, {
        operator: true,
      })
      if (key !== null) return AdminGroupActOutcome.Done
    }
    return AdminGroupActOutcome.NotFound
  }) as AdminGroupActOutcome
}
