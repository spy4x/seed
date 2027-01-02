import { type NoteExportEntry, parseNoteExportEntry } from "@domain/notes"
import { LARGE_ROWS_PER_SEQUENCE, passRowSequences } from "@server/groups/group-changes.ts"
import { portable } from "@server/groups/portable.ts"
import { uuidV7 } from "@spy4x/platform/universal/uuid"

/** Notes one page of the export reads. */
const READ_PAGE = 500

/** A date as its ISO 8601 text, in UTC. */
const isoTime = (value: unknown) => new Date(value as Date | string).toISOString()

/** Rows one statement writes: well under Postgres's 65,535 parameters at nine columns a row. */
const WRITE_BATCH = 1_000

/**
 * Notes in a group's export file: every live note with its text, its tags by their ids in the file
 * and its dates. A note's attachments stay behind, in both formats, and the export menu says so.
 * Deleted notes stay behind too, as they do in a move. On import each note gets a new id
 * and keeps the tags the file holds; a tag id the file has no tag for is ignored, as a create
 * ignores one (`docs/aggregate-relations.md`). They count against the new
 * group's `maxNotes`. In the spreadsheets, `notes.csv` has a row per note, its tags as their ids.
 */
export const notePortable = portable<NoteExportEntry>({
  kind: "notes",
  one: "note",
  other: "notes",
  limit: "maxNotes",
  inBatches: true,
  parse: parseNoteExportEntry,
  async *read(sql, groupId) {
    // Keyset pages, each its own short query after the last id: nothing is held between pages, so
    // a download the reader stopped keeps no connection from the pool. Ids are UUID v7, so this is
    // also roughly the order the notes were made in.
    let after: string | null = null
    while (true) {
      const page: NoteExportEntry[] = await sql<NoteExportEntry[]>`
        SELECT
          notes.id, notes.title, notes.body,
          COALESCE(
            (SELECT array_agg(tag_id ORDER BY tag_id) FROM note_tags WHERE note_id = notes.id),
            '{}'
          ) AS tag_ids,
          notes.created_at, notes.updated_at
        FROM notes
        WHERE notes.group_id = ${groupId} AND notes.deleted_at IS NULL
          AND (${after}::uuid IS NULL OR notes.id > ${after}::uuid)
        ORDER BY notes.id
        LIMIT ${READ_PAGE}
      `
      if (page.length > 0) yield page
      if (page.length < READ_PAGE) return
      after = page[page.length - 1].id
    }
  },
  csv: {
    columns: [
      { key: "id", header: "NoteSpreadsheet.id" },
      { key: "title", header: "NoteSpreadsheet.title" },
      { key: "body", header: "NoteSpreadsheet.text" },
      {
        key: "tagIds",
        header: "NoteSpreadsheet.tagIds",
        format: (value) => (value as string[]).join(" "),
      },
      { key: "createdAt", header: "NoteSpreadsheet.created", format: isoTime },
      { key: "updatedAt", header: "NoteSpreadsheet.updated", format: isoTime },
    ],
  },
  async write(sql, entries, context) {
    // A large file is written in several calls, each after the sequences of the one before.
    const [{ first }] = await sql<{ first: string }[]>`
      SELECT GREATEST(max(change_sequence) + 1, ${context.changeSequence}::bigint)::text AS first
      FROM notes WHERE group_id = ${context.groupId}
    `
    const ids = new Map<string, string>()
    const rows = entries.map((note, index) => {
      const id = uuidV7()
      ids.set(note.id, id)
      return {
        id,
        group_id: context.groupId,
        title: note.title,
        body: note.body,
        change_sequence: String(
          BigInt(first) + BigInt(Math.floor(index / LARGE_ROWS_PER_SEQUENCE)),
        ),
        created_by_user_id: context.actorId,
        updated_by_user_id: context.actorId,
        created_at: note.createdAt,
        updated_at: note.updatedAt,
      }
    })
    const links = entries.flatMap((note) =>
      [...new Set(note.tagIds)].flatMap((fileTagId) => {
        const tagId = context.newIdOf("tags", fileTagId)
        return tagId === undefined ? [] : [{ note_id: ids.get(note.id)!, tag_id: tagId }]
      })
    )
    for (let start = 0; start < rows.length; start += WRITE_BATCH) {
      await sql`INSERT INTO notes ${sql(rows.slice(start, start + WRITE_BATCH))}`
    }
    await passRowSequences(sql, context.groupId, first, rows.length)
    for (let start = 0; start < links.length; start += WRITE_BATCH) {
      await sql`INSERT INTO note_tags ${sql(links.slice(start, start + WRITE_BATCH))}`
    }
    return ids
  },
})
