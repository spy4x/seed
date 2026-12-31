import type { OutboxEntry } from "@spy4x/realtime/outbox"
import type { NoteItem } from "../state/notes.ts"
import { type AggregateCache, createMemoryCache } from "./aggregate-cache.ts"

/** What the person wrote in a queued note write: the outbox's payload. */
export interface NotePayload {
  groupId: string
  title: string
  body: string
  /** The tags on the note. A queued write from before tags existed has none: read as empty. */
  tagIds?: string[]
}

/** One queued note write, as the outbox from `@spy4x/realtime/outbox` keeps it. */
export type NoteEntry = OutboxEntry<NotePayload, NoteItem>

/** The notes the server sent, kept on this device; `read` gives a group's, newest change first. */
export type NotesCache = AggregateCache<NoteItem>

/** A `NotesCache` in memory; a note saved before tags existed reads with no tags. */
export const createMemoryNotesCache = (): NotesCache =>
  createMemoryCache<NoteItem>((note) => ({ ...note, tagIds: note.tagIds ?? [] }))

/** The IndexedDB databases of one user are all named from this. */
export function databasePrefix(userId: number): string {
  return `offline:user:${userId}`
}
