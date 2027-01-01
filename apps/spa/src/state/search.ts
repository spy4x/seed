import { isProxyAnswer, isUnreachable } from "@spy4x/realtime/read-cache"
import { createIndex, type SearchEntry, type SearchIndex } from "@spy4x/search"
import {
  NOTE_SEARCH_LIMIT,
  NOTE_SEARCH_MAX_LENGTH,
  type NoteSearchHit,
  trimNoteSnippet,
} from "@domain/notes"
import type { SearchEvent } from "@domain/search-insights"
import type { SearchNote, SearchNotesAnswer } from "@ui/shell/search-palette.tsx"
import { RECENT_NOTES } from "@ui/shell/search-palette.tsx"
import { apiFetch } from "./api.ts"
import type { NoteItem } from "./notes.ts"

/** The note search's answer as the API sends it: dates are strings once they cross the wire. */
type WireHit = Omit<NoteSearchHit, "updatedAt"> & { updatedAt: string }

/**
 * Reports one completed palette search to `POST /api/search-events` (docs/search-insights.md).
 * Fail-open: ignores non-ok answers and swallows rejections so search and navigation never stall.
 * Uses `keepalive: true` so the request completes even when picking a result navigates away.
 */
export async function sendSearchEvent(
  event: SearchEvent,
  send: typeof apiFetch = apiFetch,
): Promise<void> {
  try {
    await send("/api/search-events", {
      method: "POST",
      body: JSON.stringify(event),
      keepalive: true,
    })
  } catch {
    // Analytics must never interrupt search or navigation.
  }
}

/** Where the palette's notes come from. Each is a port, so a test passes its own. */
export interface NoteSearchSources {
  /** Whether a call made now reaches the server (`canCall`). */
  canCall(): boolean
  /** `note.search` on the server. The text goes in the call's payload, never in a URL. */
  server(q: string, signal: AbortSignal): Promise<{ notes: readonly WireHit[] }>
  /** The groups the person belongs to now: the device's copy may still hold groups they left. */
  groupIds(): readonly string[]
  /** The group the notes pages show. */
  selectedGroupId(): string | null
  /** The notes the notes store holds for `groupId`, or `null` when it holds another group's. */
  loadedNotes(groupId: string): readonly NoteItem[] | null
  /** A group's notes saved on this device; empty when nothing is saved or the copy is off. */
  deviceNotes(groupId: string): Promise<readonly NoteItem[]>
  /**
   * A number that changes whenever the notes saved on this device, or the writes queued for them,
   * may have changed, including by another tab. While it stays the same the search reuses its
   * index and reads no group.
   */
  deviceVersion(): number
}

/**
 * The palette's note search. With the empty query it answers the selected group's most recent
 * notes, from what the page already holds. Otherwise it asks the server, and when `show` is
 * given while online it also searches the notes saved on this device in parallel, calling `show`
 * once with any matches found (marked `onDevice: false` while the server is still asked) before
 * the server answers. When the server cannot be reached (no connection, or a proxy answering for
 * it) it returns the notes saved on this device instead, in the person's current groups only,
 * reusing the search started for `show`, and says so with `onDevice`. A refusal of the server,
 * such as the rate limit, rejects: the palette shows it under Notes.
 */
export function createNoteSearch(
  sources: NoteSearchSources,
): (
  query: string,
  signal: AbortSignal,
  show?: (answer: SearchNotesAnswer) => void,
) => Promise<SearchNotesAnswer> {
  const indexOf = noteIndex(sources)
  return async (query, signal, show) => {
    if (query === "") return { notes: await recentNotes(sources), onDevice: !sources.canCall() }
    if (sources.canCall()) {
      let settled = false
      let device: Promise<SearchNote[]> | undefined
      try {
        const server = sources.server(query, signal)
        if (show) {
          device = notesOnDevice(indexOf, query)
          void device.then((notes) => {
            if (!settled && !signal.aborted && notes.length > 0) show({ notes, onDevice: false })
          }, () => {})
        }
        const answer = await server
        settled = true
        return { notes: answer.notes.map(fromWire), onDevice: false }
      } catch (error) {
        settled = true
        if (signal.aborted || !(isUnreachable(error) || isProxyAnswer(error))) throw error
        return { notes: await (device ?? notesOnDevice(indexOf, query)), onDevice: true }
      }
    }
    return { notes: await notesOnDevice(indexOf, query), onDevice: true }
  }
}

/** The selected group's {@link RECENT_NOTES} most recently changed notes. */
async function recentNotes(sources: NoteSearchSources): Promise<SearchNote[]> {
  const groupId = sources.selectedGroupId()
  if (groupId === null || !sources.groupIds().includes(groupId)) return []
  const notes = sources.loadedNotes(groupId) ?? await readDevice(sources, groupId)
  return newestFirst(notes).slice(0, RECENT_NOTES).map(fromDevice)
}

/**
 * The saved notes of the person's groups that match `query`, best match first and the newest first
 * among equal matches, as the server ranks them. It matches word prefixes and forgives a typo and
 * the other keyboard layout. Only the first {@link NOTE_SEARCH_MAX_LENGTH} characters count, the
 * most the server takes, so pasted text cannot stall the page. A note whose body matched shows the
 * text around the match; one matched by its title shows the start of its body.
 */
async function notesOnDevice(
  indexOf: () => Promise<SearchIndex<NoteEntry>>,
  query: string,
): Promise<SearchNote[]> {
  const words = Array.from(query).slice(0, NOTE_SEARCH_MAX_LENGTH).join(``)
  const { hits } = (await indexOf()).search(words, { limit: NOTE_SEARCH_LIMIT })
  return hits.map(({ entry, snippet }) => ({
    ...fromDevice(entry.note),
    ...(snippet && { snippet: snippet.map((part) => part.text).join(``) }),
  }))
}

/** A saved note as the search index holds it: the title is the label, the body the text. */
interface NoteEntry extends SearchEntry {
  note: NoteItem
}

/**
 * The index of the saved notes, kept between queries: building it, and reading every group, costs
 * more than searching it. It is reused while the device's version and the person's groups are the
 * same, without reading the device, and the read in flight is shared by queries that start
 * meanwhile. The version is taken before the read, so a change during it makes the next query read
 * again. An index built while a group's read failed answers that query and is not kept.
 */
function noteIndex(sources: NoteSearchSources): () => Promise<SearchIndex<NoteEntry>> {
  let built: { signature: string; index: Promise<SearchIndex<NoteEntry>> } | undefined
  return () => {
    const groupIds = sources.groupIds()
    const signature = `${sources.deviceVersion()}:${groupIds.join(`,`)}`
    if (built?.signature === signature) return built.index
    const reads = Promise.allSettled(groupIds.map((id) => readGroup(sources, id)))
    const next = {
      signature,
      index: reads.then((results) => {
        const saved = results.flatMap((read) => read.status === `fulfilled` ? read.value : [])
        return createIndex(
          newestFirst(saved).map((note) => ({
            label: note.title,
            text: note.body,
            note,
          })),
        )
      }),
    }
    built = next
    void reads.then((results) => {
      if (results.some((read) => read.status === `rejected`) && built === next) built = undefined
    })
    return next.index
  }
}

/** A group's saved notes; rejects when the device cannot read them. */
async function readGroup(
  sources: NoteSearchSources,
  groupId: string,
): Promise<readonly NoteItem[]> {
  // A copy holds only the group it is saved under; a note moved since is dropped.
  return (await sources.deviceNotes(groupId)).filter((note) => note.groupId === groupId)
}

/** A group's saved notes, or none when the device cannot read them. */
async function readDevice(
  sources: NoteSearchSources,
  groupId: string,
): Promise<readonly NoteItem[]> {
  try {
    return await readGroup(sources, groupId)
  } catch {
    return []
  }
}

function newestFirst(notes: readonly NoteItem[]): NoteItem[] {
  return [...notes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

function fromWire(hit: WireHit): SearchNote {
  return { id: hit.id, groupId: hit.groupId, title: hit.title, snippet: hit.snippet }
}

/** A saved note as a row, its snippet the body's start. */
function fromDevice(note: NoteItem): SearchNote {
  return {
    id: note.id,
    groupId: note.groupId,
    title: note.title,
    snippet: trimNoteSnippet(note.body, true, true),
  }
}
