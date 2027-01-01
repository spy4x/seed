import type { NoteItem } from "./notes.ts"

/** The text and tags of a note a person writes. */
export interface Draft {
  title: string
  body: string
  tagIds: string[]
}

/** A saved note being edited. */
export interface Edit extends Draft {
  id: string
  version: number
  conflict: boolean
  /** Load the queued draft for a local conflict, the server's answer for a server conflict. */
  queuedConflict?: boolean
  /** The note as the edit started from it, to tell what the person changed. */
  base: Draft
}

/** An edit that starts from the note as it is. */
export function toEdit(note: NoteItem): Edit {
  return {
    id: note.id,
    title: note.title,
    body: note.body,
    tagIds: note.tagIds,
    version: note.version,
    conflict: false,
    base: { title: note.title, body: note.body, tagIds: note.tagIds },
  }
}

/** Whether a note still says what an edit of it started from. */
export function sameContent(note: Draft, base: Draft): boolean {
  return note.title === base.title && note.body === base.body && sameIds(note.tagIds, base.tagIds)
}

/** Whether two tag lists hold the same ids, whatever their order. */
function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id) => b.includes(id))
}
