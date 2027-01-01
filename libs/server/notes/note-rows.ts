import type postgres from "postgres"
import { assertRoomFor } from "@domain/billing"
import type { GroupRole } from "@domain/groups"
import {
  assertCanWriteNotes,
  NOTE_EVENTS,
  NoteError,
  type NoteMoveAttachmentCaps,
} from "@domain/notes"
import { TAG_EVENTS, TAG_MAX_PER_GROUP, TagError } from "@domain/tags"
import {
  GroupNotActiveError,
  lockActorRole,
  recordGroupChange,
} from "@server/groups/group-change-log.ts"
import {
  LARGE_ROWS_PER_SEQUENCE,
  passRowSequences,
  recordTombstones,
} from "@server/groups/group-changes.ts"
import { AUDIT_TEXT_MAX, writeAuditEvent } from "@server/groups/audit.ts"
import type { AttachmentKind } from "@server/attachments/kind.ts"
import { groupAttachmentUsage } from "@server/attachments/postgres-attachment-repository.ts"
import { attachmentKinds } from "@server/attachments/registry.ts"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { NOTES_ON } from "./setup.ts"
import { PostgresNoteRepository } from "./postgres-note-repository.ts"

/**
 * Sets the tags of a note to those of `tagIds` that exist in the note's group. An id the group has
 * no tag for (unknown, in another group, already deleted) is ignored, never an error: a client
 * may have queued a note naming a tag that is gone (ADR 003, section 5, rule 4).
 */
export async function setNoteTags(
  transaction: postgres.TransactionSql,
  groupId: string,
  noteId: string,
  tagIds: readonly string[],
): Promise<void> {
  await transaction`DELETE FROM note_tags WHERE note_id = ${noteId}`
  if (tagIds.length === 0) return
  await transaction`
    INSERT INTO note_tags (note_id, tag_id)
    SELECT ${noteId}, id FROM tags WHERE group_id = ${groupId} AND id IN ${transaction(tagIds)}
    ON CONFLICT DO NOTHING
  `
}

/**
 * Gives the notes that just moved to `toGroupId` the tags of the same names there, creating the
 * ones the target lacks, and drops their links to the source group's tags. Names are compared
 * without regard to case, as the group's unique index does. The source group's tags stay.
 *
 * A tag created here counts against the target's cap (`TAG_MAX_PER_GROUP`) like one made by
 * `tag.create`, and gets the same audit event. The count runs after the insert, in the move's
 * transaction, which holds the lock on the target group that a `tag.create` there waits for. A
 * move that would pass the cap is refused whole with `TAG_LIMIT_REACHED`, and the caller's
 * transaction takes it back: moving the notes without the tags that do not fit would drop those
 * tags from the notes without telling anyone. A move that creates no tag is never refused, so
 * notes whose tags the target already has still move into a full group.
 */
async function mapTagsOnMove(
  transaction: postgres.TransactionSql,
  input: MoveNoteRowsInput,
  noteIds: readonly string[],
): Promise<void> {
  if (noteIds.length === 0) return
  // The application makes every id, so every copy gets its id here (docs/ids.md). A tag
  // the target already has keeps its own row and id: the conflict drops the copy.
  const carried = await transaction<{ name: string; color: string }[]>`
    SELECT source.name, source.color
    FROM tags source
    WHERE source.group_id = ${input.fromGroupId}
      AND source.id IN (SELECT tag_id FROM note_tags WHERE note_id = ANY(${noteIds}::uuid[]))
  `
  if (carried.length > 0) {
    const copies = carried.map((tag) => ({
      id: uuidV7(),
      group_id: input.toGroupId,
      name: tag.name,
      color: tag.color,
      change_sequence: input.changeSequence,
      created_by_user_id: input.actorId,
      updated_by_user_id: input.actorId,
    }))
    const created = await transaction<{ id: string; name: string }[]>`
      INSERT INTO tags ${transaction(copies)}
      ON CONFLICT (group_id, lower(name)) DO NOTHING
      RETURNING id, name
    `
    if (created.length > 0) {
      const [{ count }] = await transaction<{ count: number }[]>`
        SELECT count(*)::int AS count FROM tags WHERE group_id = ${input.toGroupId}
      `
      if (count > TAG_MAX_PER_GROUP) {
        throw new TagError(
          "TAG_LIMIT_REACHED",
          `The other group has no room for these notes' tags: it can hold ${TAG_MAX_PER_GROUP}`,
        )
      }
    }
    for (const tag of created) {
      await writeAuditEvent(transaction, {
        eventKind: TAG_EVENTS.created,
        actorId: input.actorId,
        groupId: input.toGroupId,
        requestId: input.requestId,
        entityType: "tag",
        entityId: tag.id,
        details: { name: tag.name },
      })
    }
  }
  await transaction`
    INSERT INTO note_tags (note_id, tag_id)
    SELECT links.note_id, target.id
    FROM note_tags links
    INNER JOIN tags source ON source.id = links.tag_id AND source.group_id = ${input.fromGroupId}
    INNER JOIN tags target
      ON target.group_id = ${input.toGroupId} AND lower(target.name) = lower(source.name)
    WHERE links.note_id = ANY(${noteIds}::uuid[])
    ON CONFLICT DO NOTHING
  `
  await transaction`
    DELETE FROM note_tags
    USING tags
    WHERE note_tags.tag_id = tags.id
      AND tags.group_id = ${input.fromGroupId}
      AND note_tags.note_id = ANY(${noteIds}::uuid[])
  `
}

/**
 * Records a note's change on its group. A group deleted since the role check is answered as a
 * missing group, and the note write rolls back with it.
 */
export async function recordNoteChange(
  sql: postgres.TransactionSql,
  groupId: string,
  actorId: number,
  eventKind: string,
): Promise<string> {
  try {
    return await recordGroupChange(sql, groupId, actorId, eventKind)
  } catch (error) {
    if (error instanceof GroupNotActiveError) {
      throw new NoteError("GROUP_NOT_FOUND", "Group not found")
    }
    throw error
  }
}

/**
 * Checks, in the write's own transaction, that the actor may still change the group's notes: the
 * handler's check ran before it, and the owner may have removed or demoted the actor since. A group
 * deleted since is answered as a missing group.
 *
 * Lock order: `users` -> `groups` -> `group_members` (via `lockActorRole`), matching account
 * deletion (`lockAccountForDeletion`, `hardDeleteAccount`) so note writes referencing `users(id)`
 * never deadlock with it.
 */
export async function assertWriterNow(
  transaction: postgres.TransactionSql,
  groupId: string,
  actorId: number,
): Promise<GroupRole> {
  try {
    const role = await lockActorRole(transaction, groupId, actorId)
    assertCanWriteNotes(role)
    return role as GroupRole
  } catch (error) {
    if (error instanceof GroupNotActiveError) {
      throw new NoteError("GROUP_NOT_FOUND", "Group not found")
    }
    throw error
  }
}

/** What {@link moveNoteRows} moves, and the facts it needs from the move around it. */
export interface MoveNoteRowsInput {
  fromGroupId: string
  toGroupId: string
  /** The notes to move, all of which must be live in the source; `null` moves every live note. */
  noteIds: readonly string[] | null
  actorId: number
  /**
   * The sequence of the change recorded on the target for this move: the first one the notes are
   * stamped with.
   */
  changeSequence: string
  /** The target's cap on notes, `null` for none. */
  allowance: number | null
  /** The target's caps on attachments, omitted for none. */
  attachmentCaps?: NoteMoveAttachmentCaps
  /** Attachment kinds counted against `attachmentCaps`; defaults to the registered kinds. */
  attachmentKinds?: readonly AttachmentKind[]
  /** The actor's role in the target, which a plan refusal needs. */
  targetRole: GroupRole
  /** The request the move came from, kept on the audit event of each tag the move creates. */
  requestId?: string
}

/**
 * The part of a move that moving chosen notes and moving a whole group share, in the caller's
 * transaction (which has locked both groups and checked the roles): the notes change group, their
 * version grows by one so an edit made on the old version conflicts, and the target's caps
 * (`maxNotes`, `maxAttachments`, `storageBytes`) are counted after the update. The notes' tags
 * follow by name (`mapTagsOnMove`). Each {@link LARGE_ROWS_PER_SEQUENCE} notes, in the order of their
 * old sequence, take the next one, so the changes pull can page them, and the target's counter moves
 * past the last. Throws `NOTE_NOT_FOUND` when a named note is not live in the source, a
 * `PlanError` when the target would pass a cap, and `TagError("TAG_LIMIT_REACHED")` when the notes'
 * tags would pass its cap on tags; the caller's transaction takes the move back. Returns how many
 * notes moved.
 */
export async function moveNoteRows(
  transaction: postgres.TransactionSql,
  input: MoveNoteRowsInput,
): Promise<number> {
  const moved = await transaction<{ id: string }[]>`
    UPDATE notes
    SET group_id = ${input.toGroupId},
        version = version + 1,
        updated_by_user_id = ${input.actorId},
        updated_at = CURRENT_TIMESTAMP,
        change_sequence = ${input.changeSequence}::bigint + paged.batch
    FROM (
      SELECT id,
        (row_number() OVER (ORDER BY change_sequence, id) - 1)
          / ${LARGE_ROWS_PER_SEQUENCE}::int AS batch
      FROM notes
      WHERE group_id = ${input.fromGroupId}
        AND deleted_at IS NULL
        ${
    input.noteIds === null ? transaction`` : transaction`AND id = ANY(${input.noteIds}::uuid[])`
  }
    ) AS paged
    -- IS TRUE keeps the group index out of the outer side. Without statistics Postgres starts
    -- there, expects one note, and runs the subselect again for every note it finds.
    WHERE notes.id = paged.id
      AND (group_id = ${input.fromGroupId}) IS TRUE
      AND deleted_at IS NULL
    RETURNING notes.id
  `
  // One missing note refuses the whole move, and the transaction takes the others back.
  if (input.noteIds !== null && moved.length !== input.noteIds.length) {
    throw new NoteError("NOTE_NOT_FOUND", "Note not found")
  }
  await passRowSequences(transaction, input.toGroupId, input.changeSequence, moved.length)
  const movedIds = moved.map((row) => row.id)
  await mapTagsOnMove(transaction, input, movedIds)
  if (moved.length > 0 && input.allowance !== null) {
    const used = await new PostgresNoteRepository(transaction).count(input.toGroupId) - 1
    assertRoomFor("maxNotes", input.allowance, used, input.targetRole)
  }
  const caps = input.attachmentCaps
  if (moved.length > 0 && caps && (caps.maxFiles !== null || caps.maxBytes !== null)) {
    const [{ count: movedFiles }] = await transaction<{ count: number }[]>`
      SELECT count(*)::int AS count FROM note_attachments
      WHERE note_id = ANY(${movedIds}::uuid[])
    `
    if (movedFiles > 0) {
      const kinds = input.attachmentKinds ?? attachmentKinds(NOTES_ON)
      const usage = await groupAttachmentUsage(transaction, kinds, input.toGroupId)
      assertRoomFor("maxAttachments", caps.maxFiles, usage.files - 1, input.targetRole)
      assertRoomFor("storageBytes", caps.maxBytes, usage.bytes - 1, input.targetRole)
    }
  }
  return moved.length
}

/** What {@link insertNoteRows} and {@link trashNoteRows} write, in a caller's transaction. */
export interface NoteRowsInput {
  groupId: string
  actorId: number
  /** The sequence of the change the caller recorded for this write: the first the notes take. */
  changeSequence: string
  requestId?: string
}

/** Rows one statement writes: well under Postgres's 65,535 parameters at seven columns a row. */
const NOTE_ROWS_BATCH = 1_000

/**
 * Many creates at once, for a caller that has locked the group, checked the actor's role and
 * recorded one change for them all (an import): the notes, then one `note.created` audit row each,
 * as a create writes. Each {@link LARGE_ROWS_PER_SEQUENCE} notes take the next sequence, and the
 * group's counter moves past the last. Counts against no cap; the caller checks its own. Returns the
 * new ids.
 */
export async function insertNoteRows(
  transaction: postgres.TransactionSql,
  input: NoteRowsInput,
  notes: readonly { title: string; body: string }[],
): Promise<string[]> {
  const first = BigInt(input.changeSequence)
  const rows = notes.map((note, index) => ({
    id: uuidV7(),
    group_id: input.groupId,
    title: note.title,
    body: note.body,
    change_sequence: String(first + BigInt(Math.floor(index / LARGE_ROWS_PER_SEQUENCE))),
    created_by_user_id: input.actorId,
    updated_by_user_id: input.actorId,
  }))
  for (let start = 0; start < rows.length; start += NOTE_ROWS_BATCH) {
    const batch = rows.slice(start, start + NOTE_ROWS_BATCH)
    await transaction`INSERT INTO notes ${transaction(batch)}`
    await auditNoteRows(transaction, input, NOTE_EVENTS.created, batch.map((row) => row.id))
  }
  await passRowSequences(transaction, input.groupId, input.changeSequence, rows.length)
  return rows.map((row) => row.id)
}

/**
 * Many deletes at once, as {@link PostgresNoteRepository.delete} does one: each live note of `ids`
 * in the group goes to the trash with its version grown by one, its audit row and its tombstone,
 * stamped with the caller's change. A note already deleted, purged or moved away is skipped; no
 * version is checked, so a note edited since goes too. Returns how many went.
 */
export async function trashNoteRows(
  transaction: postgres.TransactionSql,
  input: NoteRowsInput,
  ids: readonly string[],
): Promise<number> {
  let trashed = 0
  for (let start = 0; start < ids.length; start += NOTE_ROWS_BATCH) {
    const batch = ids.slice(start, start + NOTE_ROWS_BATCH)
    const gone = await transaction<{ id: string }[]>`
      UPDATE notes
      SET deleted_at = CURRENT_TIMESTAMP,
          version = version + 1,
          updated_by_user_id = ${input.actorId},
          updated_at = CURRENT_TIMESTAMP,
          change_sequence = ${input.changeSequence}::bigint
      WHERE group_id = ${input.groupId} AND deleted_at IS NULL AND id IN ${transaction(batch)}
      RETURNING id
    `
    const goneIds = gone.map((row) => row.id)
    await auditNoteRows(transaction, input, NOTE_EVENTS.deleted, goneIds)
    await recordTombstones(transaction, input.groupId, "notes", goneIds, input.changeSequence)
    trashed += goneIds.length
  }
  return trashed
}

/** One audit row of `eventKind` per note of `ids`, with its title cut as a single write keeps it. */
async function auditNoteRows(
  transaction: postgres.TransactionSql,
  input: NoteRowsInput,
  eventKind: string,
  ids: readonly string[],
): Promise<void> {
  if (ids.length === 0) return
  await transaction`
    INSERT INTO audit_events (
      event_kind, actor_user_id, group_id, request_id, entity_type, entity_id, details
    )
    SELECT ${eventKind}, ${input.actorId}, ${input.groupId}, ${input.requestId || null}, 'note',
      notes.id, jsonb_build_object('title', left(notes.title, ${AUDIT_TEXT_MAX}))
    FROM notes WHERE notes.id IN ${transaction(ids)}
    ORDER BY notes.id
  `
}
