import type postgres from "postgres"
import { assertRoomFor } from "@domain/billing"
import type { GroupRole } from "@domain/groups"
import {
  type DeletedNote,
  type Note,
  NOTE_EVENTS,
  type NoteCreateInput,
  type NoteDeleteInput,
  NoteError,
  type NoteListPage,
  type NoteListResult,
  type NoteMoveAttachmentCaps,
  type NoteMoveInput,
  type NoteRepository,
  type NoteRestoreInput,
  type NoteSearchHit,
  type NoteUpdateInput,
  NoteVersionConflictError,
  type NoteWriteResult,
} from "@domain/notes"
import { recordTombstones } from "@server/groups/group-changes.ts"
import { writeAuditEvent } from "@server/groups/audit.ts"
import type { AttachmentKind } from "@server/attachments/kind.ts"
import { attachmentKinds } from "@server/attachments/registry.ts"
import { searchNotesForMember } from "./note-search.ts"
import { NOTES_ON } from "./setup.ts"
import { asPool } from "../db/as-pool.ts"
import {
  assertWriterNow,
  AUDIT_TITLE_MAX,
  moveNoteRows,
  recordNoteChange,
  setNoteTags,
} from "./note-rows.ts"

interface NoteRow extends postgres.Row, Note {}

interface VersionRow extends postgres.Row {
  version: number
}

interface DeletedRow extends postgres.Row {
  id: string
  groupId: string
  version: number
  title: string
}

/**
 * Notes in Postgres. Every write runs in one transaction that first checks the actor's role on
 * the locked membership row and then records the change on the group (`recordGroupChange`): the
 * group's sequence moves and an outbox row is written, or neither happens.
 */
export class PostgresNoteRepository implements NoteRepository {
  private readonly sql: postgres.Sql

  /** Takes the pool or a transaction handle; see {@link asPool}. */
  constructor(
    sql: postgres.Sql | postgres.TransactionSql,
    private readonly kinds: readonly AttachmentKind[] = attachmentKinds(NOTES_ON),
  ) {
    this.sql = asPool(sql)
  }

  async list(groupId: string, page: NoteListPage, deleted = false): Promise<NoteListResult> {
    const limit = Math.max(1, Math.min(100, page.limit))
    const rows = await this.sql<NoteRow[]>`
      SELECT ${this.columns()}
      FROM notes
      WHERE group_id = ${groupId}
        AND ${deleted ? this.sql`deleted_at IS NOT NULL` : this.sql`deleted_at IS NULL`}
        ${
      page.after
        ? this.sql`
          AND (
            updated_at < ${page.after.updatedAt}
            OR (updated_at = ${page.after.updatedAt} AND id > ${page.after.id})
          )
        `
        : this.sql``
    }
      ORDER BY updated_at DESC, id
      LIMIT ${limit + 1}
    `
    const notes = rows.slice(0, limit).map(toNote)
    const last = notes.at(-1)
    return {
      notes,
      nextPageKey: rows.length > limit && last ? { updatedAt: last.updatedAt, id: last.id } : null,
    }
  }

  /**
   * The live notes of the group written in `(after, through]` of its change sequence, oldest
   * change first: a page of the changes pull (`note-changes.ts`).
   */
  async listChanged(groupId: string, after: number, through: number): Promise<Note[]> {
    const rows = await this.sql<NoteRow[]>`
      SELECT ${this.columns()}
      FROM notes
      WHERE group_id = ${groupId}
        AND deleted_at IS NULL
        AND change_sequence > ${after}
        AND change_sequence <= ${through}
      ORDER BY change_sequence, id
    `
    return rows.map(toNote)
  }

  /** How many notes the group holds, deleted ones not counted: what `maxNotes` caps. */
  async count(groupId: string): Promise<number> {
    const [{ count }] = await this.sql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM notes WHERE group_id = ${groupId} AND deleted_at IS NULL
    `
    return count
  }

  async get(groupId: string, id: string): Promise<Note | null> {
    const row = (
      await this.sql<NoteRow[]>`
        SELECT ${this.columns()}
        FROM notes
        WHERE id = ${id} AND group_id = ${groupId} AND deleted_at IS NULL
      `
    )[0]
    return row ? toNote(row) : null
  }

  async groupIdOfForMember(id: string, userId: number): Promise<string | null> {
    const row = (
      await this.sql<{ groupId: string }[]>`
        SELECT notes.group_id
        FROM notes
        INNER JOIN groups ON groups.id = notes.group_id AND groups.deleted_at IS NULL
        INNER JOIN group_members
          ON group_members.group_id = notes.group_id AND group_members.user_id = ${userId}
        INNER JOIN users ON users.id = group_members.user_id AND users.deleted_at IS NULL
        WHERE notes.id = ${id} AND notes.deleted_at IS NULL
      `
    )[0]
    return row?.groupId ?? null
  }

  searchForMember(
    userId: number,
    text: string,
    limit: number,
    groupId?: string,
  ): Promise<NoteSearchHit[]> {
    return searchNotesForMember(this.sql, userId, text, limit, groupId)
  }

  /**
   * The cap is counted after the insert, in the same transaction: the group row that
   * `assertWriterNow` locks makes a second create of the same group wait for this one to commit,
   * and then count it. A retry of a create that already landed inserts nothing and is not counted.
   */
  async create(
    input: NoteCreateInput,
    actorId: number,
    allowance: number | null,
  ): Promise<NoteWriteResult> {
    return await this.sql.begin(async (transaction: postgres.TransactionSql) => {
      const repository = new PostgresNoteRepository(transaction)
      const role = await assertWriterNow(transaction, input.groupId, actorId)
      // `change_sequence` is set below, once the change is recorded: recording it before the insert
      // would announce a change for a retry that inserts nothing. A taken id answers the note
      // already there, only when it is a live note of this group.
      const row = (
        await transaction<(NoteRow & { created: boolean })[]>`
          INSERT INTO notes (
            id, group_id, title, body, change_sequence, created_by_user_id, updated_by_user_id
          ) VALUES (
            ${input.id}, ${input.groupId}, ${input.title}, ${input.body}, 1, ${actorId}, ${actorId}
          )
          ON CONFLICT (id) DO SELECT
            WHERE notes.group_id = EXCLUDED.group_id AND notes.deleted_at IS NULL
          RETURNING ${repository.columns()}, old.id IS NULL AS created
        `
      )[0]
      if (row?.created) {
        await setNoteTags(transaction, input.groupId, input.id, input.tagIds ?? [])
        if (allowance !== null) {
          const used = await repository.count(input.groupId) - 1
          assertRoomFor("maxNotes", allowance, used, role)
        }
        const note = await repository.stamp(
          transaction,
          input.groupId,
          input.id,
          actorId,
          NOTE_EVENTS.created,
        )
        await writeAuditEvent(transaction, {
          eventKind: NOTE_EVENTS.created,
          actorId,
          groupId: input.groupId,
          requestId: input.requestId,
          entityType: "note",
          entityId: input.id,
          details: { title: input.title.slice(0, AUDIT_TITLE_MAX) },
        })
        return { note, created: true }
      }

      // The id is taken. A retry of this very request gets the note back; anything else is refused.
      if (
        row &&
        row.createdByUserId === actorId &&
        row.title === input.title &&
        row.body === input.body
      ) {
        return { note: toNote(row), created: false }
      }
      throw new NoteError("ID_ALREADY_EXISTS", "Note id is already in use")
    })
  }

  async update(input: NoteUpdateInput, actorId: number): Promise<Note> {
    return await this.sql.begin(async (transaction: postgres.TransactionSql) => {
      const repository = new PostgresNoteRepository(transaction)
      await assertWriterNow(transaction, input.groupId, actorId)
      const updated = await transaction<{ id: string }[]>`
        UPDATE notes
        SET title = ${input.title},
            body = ${input.body},
            version = version + 1,
            updated_by_user_id = ${actorId},
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ${input.id}
          AND group_id = ${input.groupId}
          AND deleted_at IS NULL
          AND version = ${input.expectedVersion}
        RETURNING id
      `
      if (updated.length === 0) return await repository.refuseStaleWrite(input.groupId, input.id)
      if (input.tagIds !== undefined) {
        await setNoteTags(transaction, input.groupId, input.id, input.tagIds)
      }
      return await repository.stamp(
        transaction,
        input.groupId,
        input.id,
        actorId,
        NOTE_EVENTS.updated,
      )
    })
  }

  async delete(input: NoteDeleteInput, actorId: number): Promise<DeletedNote> {
    return await this.sql.begin(async (transaction: postgres.TransactionSql) => {
      const repository = new PostgresNoteRepository(transaction)
      await assertWriterNow(transaction, input.groupId, actorId)
      const deleted = (
        await transaction<DeletedRow[]>`
          UPDATE notes
          SET deleted_at = CURRENT_TIMESTAMP,
              version = version + 1,
              updated_by_user_id = ${actorId},
              updated_at = CURRENT_TIMESTAMP
          WHERE id = ${input.id}
            AND group_id = ${input.groupId}
            AND deleted_at IS NULL
            AND version = ${input.expectedVersion}
          RETURNING id, group_id, version, title
        `
      )[0]
      if (!deleted) return await repository.refuseStaleWrite(input.groupId, input.id)
      await writeAuditEvent(transaction, {
        eventKind: NOTE_EVENTS.deleted,
        actorId,
        groupId: input.groupId,
        requestId: input.requestId,
        entityType: "note",
        entityId: input.id,
        details: { title: deleted.title.slice(0, AUDIT_TITLE_MAX) },
      })
      const sequence = await recordNoteChange(
        transaction,
        input.groupId,
        actorId,
        NOTE_EVENTS.deleted,
      )
      await transaction`UPDATE notes SET change_sequence = ${sequence}::bigint WHERE id = ${input.id}`
      await recordTombstones(transaction, input.groupId, "notes", [input.id], sequence)
      return {
        id: deleted.id,
        groupId: deleted.groupId,
        version: deleted.version,
        changeSequence: sequence,
      }
    })
  }

  /**
   * The cap is counted after the update, in the same transaction, like a create's: the group row
   * that `assertWriterNow` locks makes a create or a second restore wait for this one to commit.
   * A note that is not deleted matches nothing and is answered as not found.
   */
  async restore(
    input: NoteRestoreInput,
    actorId: number,
    allowance: number | null,
  ): Promise<Note> {
    return await this.sql.begin(async (transaction: postgres.TransactionSql) => {
      const repository = new PostgresNoteRepository(transaction)
      const role = await assertWriterNow(transaction, input.groupId, actorId)
      const restored = (
        await transaction<{ id: string; title: string }[]>`
          UPDATE notes
          SET deleted_at = NULL,
              version = version + 1,
              updated_by_user_id = ${actorId},
              updated_at = CURRENT_TIMESTAMP
          WHERE id = ${input.id}
            AND group_id = ${input.groupId}
            AND deleted_at IS NOT NULL
          RETURNING id, title
        `
      )[0]
      if (!restored) throw new NoteError("NOTE_NOT_FOUND", "Note not found")
      if (allowance !== null) {
        const used = await repository.count(input.groupId) - 1
        assertRoomFor("maxNotes", allowance, used, role)
      }
      await writeAuditEvent(transaction, {
        eventKind: NOTE_EVENTS.restored,
        actorId,
        groupId: input.groupId,
        requestId: input.requestId,
        entityType: "note",
        entityId: input.id,
        details: { title: restored.title.slice(0, AUDIT_TITLE_MAX) },
      })
      return await repository.stamp(
        transaction,
        input.groupId,
        input.id,
        actorId,
        NOTE_EVENTS.restored,
      )
    })
  }

  /**
   * Both groups are locked in id order, so two moves in opposite directions wait for each other
   * instead of deadlocking, and each role is read on its locked membership row. The changes are
   * recorded first, so the moved rows carry the target's new sequence; the cap is counted after
   * the update, in the same transaction, like a create's.
   */
  async move(
    input: NoteMoveInput,
    actorId: number,
    allowance: number | null,
    attachmentCaps?: NoteMoveAttachmentCaps,
  ): Promise<Note[]> {
    return await this.sql.begin(async (transaction: postgres.TransactionSql) => {
      const roles = new Map<string, GroupRole>()
      for (const groupId of [input.fromGroupId, input.toGroupId].sort()) {
        roles.set(groupId, await assertWriterNow(transaction, groupId, actorId))
      }
      const left = await recordNoteChange(
        transaction,
        input.fromGroupId,
        actorId,
        NOTE_EVENTS.movedOut,
      )
      const sequence = await recordNoteChange(
        transaction,
        input.toGroupId,
        actorId,
        NOTE_EVENTS.movedIn,
      )
      const count = await moveNoteRows(transaction, {
        fromGroupId: input.fromGroupId,
        toGroupId: input.toGroupId,
        noteIds: input.noteIds,
        actorId,
        changeSequence: sequence,
        allowance,
        attachmentCaps,
        attachmentKinds: this.kinds,
        targetRole: roles.get(input.toGroupId)!,
        requestId: input.requestId,
      })
      await recordTombstones(transaction, input.fromGroupId, "notes", input.noteIds, left)
      // The log of the group the notes left names where they went; the other says only how many.
      const target = (
        await transaction<{ name: string }[]>`SELECT name FROM groups WHERE id = ${input.toGroupId}`
      )[0]
      for (
        const [groupId, kind, details] of [
          [input.fromGroupId, NOTE_EVENTS.movedOut, { count, groupName: target.name }],
          [input.toGroupId, NOTE_EVENTS.movedIn, { count }],
        ] as const
      ) {
        await writeAuditEvent(transaction, {
          eventKind: kind,
          actorId,
          groupId,
          requestId: input.requestId,
          details,
        })
      }
      const rows = await transaction<NoteRow[]>`
        SELECT ${this.columnsOn(transaction)}
        FROM notes
        WHERE id IN ${transaction(input.noteIds)}
      `
      const byId = new Map(rows.map((row) => [row.id, toNote(row)]))
      return input.noteIds.map((id) => byId.get(id)!)
    })
  }

  /**
   * Records the change of a note written in this transaction on its group, stores the sequence on
   * the note and returns the note as it now reads.
   */
  private async stamp(
    transaction: postgres.TransactionSql,
    groupId: string,
    id: string,
    actorId: number,
    eventKind: string,
  ): Promise<Note> {
    const sequence = await recordNoteChange(transaction, groupId, actorId, eventKind)
    const row = (
      await this.sql<NoteRow[]>`
        UPDATE notes SET change_sequence = ${sequence}::bigint
        WHERE id = ${id}
        RETURNING ${this.columns()}
      `
    )[0]
    if (!row) throw new Error(`Note ${id} vanished while its change was being recorded`)
    return toNote(row)
  }

  /**
   * Explains why an update or delete matched no row: the note is gone (`NOTE_NOT_FOUND`) or it is
   * at another version ({@link NoteVersionConflictError} with that version). Always throws.
   */
  private async refuseStaleWrite(groupId: string, id: string): Promise<never> {
    const current = (
      await this.sql<VersionRow[]>`
        SELECT version FROM notes
        WHERE id = ${id} AND group_id = ${groupId} AND deleted_at IS NULL
      `
    )[0]
    if (!current) throw new NoteError("NOTE_NOT_FOUND", "Note not found")
    throw new NoteVersionConflictError(current.version)
  }

  private columns() {
    return this.columnsOn(this.sql)
  }

  private columnsOn(sql: postgres.Sql | postgres.TransactionSql) {
    return sql`
      id,
      group_id,
      title,
      body,
      COALESCE(
        (SELECT array_agg(note_tags.tag_id::text ORDER BY note_tags.tag_id)
         FROM note_tags WHERE note_tags.note_id = notes.id),
        '{}'
      ) AS tag_ids,
      version,
      change_sequence::text AS change_sequence,
      created_by_user_id,
      updated_by_user_id,
      created_at,
      updated_at
    `
  }
}

function toNote(row: NoteRow): Note {
  return {
    id: row.id,
    groupId: row.groupId,
    title: row.title,
    body: row.body,
    tagIds: row.tagIds,
    version: row.version,
    changeSequence: row.changeSequence,
    createdByUserId: row.createdByUserId,
    updatedByUserId: row.updatedByUserId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}
