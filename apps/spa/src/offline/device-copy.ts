import { type } from "arktype"
import {
  type ChangesCopy,
  type ChangesKinds,
  type ChangesPullOptions,
  createChangesCopy,
  createChangesPull,
} from "@spy4x/realtime/changes"
import type { OutboxLock } from "@spy4x/realtime/outbox"
import { isProxyAnswer, isRefusal, isUnreachable } from "@spy4x/realtime/read-cache"
import type { NoteItem } from "../state/notes.ts"
import type { TagItem } from "../state/tags.ts"
import { databasePrefix, type NotesCache } from "./notes-cache.ts"
import type { TagsCache } from "./tags-cache.ts"
import { isBusy } from "../state/while-busy.ts"

/**
 * The device's copy of each group's notes and tags, kept by the changes pull of
 * `@spy4x/realtime/changes` (`docs/offline-data.md`, "Notes and tags: the changes pull"). One
 * database per user holds every group's rows and the sequence they are complete through, written
 * together, so a read after a pull asks the server only for what changed since the last one.
 */

/** The rows the pull keeps, by the kind names the server sends (`group.changes`). */
export interface ChangesRows {
  notes: NoteItem
  tags: TagItem
}

const stamps = {
  id: "string",
  groupId: "string",
  version: "number",
  changeSequence: "string",
  createdByUserId: "number | null",
  updatedByUserId: "number | null",
  createdAt: "string",
  updatedAt: "string",
} as const
const noteRow = type({ ...stamps, title: "string", body: "string", tagIds: "string[]" })
const tagRow = type({ ...stamps, name: "string", color: "string" })

/** How the pull checks each kind of row the server sends. */
export const CHANGES_KINDS: ChangesKinds<ChangesRows> = {
  notes: { row: { assert: (value) => noteRow.assert(value) }, id: (note) => note.id },
  tags: { row: { assert: (value) => tagRow.assert(value) as TagItem }, id: (tag) => tag.id },
}

/** The name of a user's copy database. */
export function changesDatabase(userId: number): string {
  return `${databasePrefix(userId)}:changes`
}

/** The user's copy on this browser's IndexedDB; a test passes its own factory. */
export function openChangesCopy(userId: number, indexedDB?: IDBFactory): ChangesCopy<ChangesRows> {
  return createChangesCopy({ name: changesDatabase(userId), kinds: CHANGES_KINDS, indexedDB })
}

interface GroupLists {
  notes: NoteItem[]
  tags: TagItem[]
}

/** One user's copy as the layer uses it: the pull, and a notes and a tags view over it. */
export interface DeviceCopy {
  /** Includes copies kept by earlier visits, even before the first pull. */
  groupIds(): Promise<string[]>
  cursor: ChangesCopy<ChangesRows>["cursor"]
  /** Brings the group's copy up to the server's current sequence. A refusal rejects. */
  pull(groupId: string, refreshId?: object): Promise<GroupLists | void>
  /** A write by another tab may have left the cursor unchanged. */
  invalidate(): void
  /** Deletes the group's copy, for a group the person may no longer read. */
  drop(groupId: string): Promise<void>
  /** Deletes every group's copy, for sign-out. A write that arrives later saves nothing. */
  clear(): Promise<void>
  notes: NotesCache
  tags: TagsCache
}

/** What {@link deviceCopy} is built from. */
export interface DeviceCopyOptions {
  copy: ChangesCopy<ChangesRows>
  /**
   * Asks the server for `group.changes` after `after`; a refusal rejects. `full` is true on every
   * page of a full read, the one a window of notes applies to. `fullReadSince` is the first page's
   * `current`, sent on later pages of a full read.
   */
  fetch: ChangesPullOptions<ChangesRows>["fetch"]
  /** One pull at a time across the tabs that share the copy. */
  lock?: OutboxLock
}

/** Newest change first, as the server lists notes (`updated_at DESC, id`). */
function byNewest(a: NoteItem, b: NoteItem): number {
  if (a.updatedAt !== b.updatedAt) return a.updatedAt < b.updatedAt ? 1 : -1
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

// A deleted tag takes its links but moves no note (ADR 003, section 5, rule 3).
function liveNotes(notes: NoteItem[], tags: TagItem[]) {
  const held = new Set(tags.map((tag) => tag.id))
  return notes
    .map((note) => ({ ...note, tagIds: note.tagIds.filter((id) => held.has(id)) }))
    .sort(byNewest)
}

// The pull sends no counts: the copy holds every live note, so it counts them itself.
function countedTags(notes: NoteItem[], tags: TagItem[]) {
  const counts = new Map<string, number>()
  for (const note of notes) {
    for (const id of note.tagIds) counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  return tags.map((tag) => ({ ...tag, noteCount: counts.get(tag.id) ?? 0 }))
}

const NO_ROWS = { notes: [], tags: [] }

/**
 * The copy behind the notes and tags views. A row a write answered with (`put`) is
 * put at the cursor the group already has, never past it: a change another member made meanwhile
 * still arrives with the next pull. A group with no copy yet (its first pull failed) keeps the row
 * at cursor `0`, so the write the person just made still shows. The pull reads a copy at cursor `0`
 * in full and replaces it, which drops a row the server deleted or moved away meanwhile. A row
 * older than the one held (a slow answer that a pull overtook) is ignored.
 *
 * A put that runs beside a pull may store the cursor the pull just moved past. The next pull then
 * reads those changes again, which puts the same rows and deletes the same ids: nothing is lost.
 */
export function deviceCopy({ copy, fetch, lock }: DeviceCopyOptions): DeviceCopy {
  const pullGroup = createChangesPull({ kinds: CHANGES_KINDS, copy, fetch, lock })
  /** The groups read since the copy opened: where a moved row may still be held. */
  const known = new Set<string>()

  // Keep only the most recent group's lists, before queue overlays. The cursor detects
  // another tab's pull. Invalidate on local writes too, since those keep the same cursor.
  let last: { groupId: string; cursor: number; lists: GroupLists } | undefined
  let refreshes = new WeakMap<object, { groupId: string; read: Promise<GroupLists> }>()
  function invalidate() {
    // A delayed list must not join a sibling's read from before the write.
    refreshes = new WeakMap()
    last = undefined
  }

  async function put<K extends keyof ChangesRows & string>(kind: K, row: ChangesRows[K]) {
    // A moved row leaves every other group this device read.
    for (const other of known) if (other !== row.groupId) await remove(kind, row.id, other)
    known.add(row.groupId)
    const through = await copy.cursor(row.groupId) ?? 0
    const held = await copy.get!(kind, row.groupId, row.id)
    if (held && held.version > row.version) return
    await copy.apply(row.groupId, {
      upserts: { ...NO_ROWS, [kind]: [row] },
      tombstones: [],
      through,
    })
    invalidate()
  }

  async function remove(kind: keyof ChangesRows & string, id: string, groupId: string) {
    const through = await copy.cursor(groupId)
    if (through === undefined) return
    await copy.apply(groupId, { upserts: NO_ROWS, tombstones: [{ kind, id }], through })
    invalidate()
  }

  /** Read both views together. Never retain a read overtaken by a write. */
  async function refresh(groupId: string): Promise<GroupLists> {
    const result = await pullGroup(groupId)
    if (
      result.mode === "incremental" && !result.upserts && !result.tombstones &&
      last?.groupId === groupId && last.cursor === result.cursor
    ) return last.lists
    const before = refreshes
    const [notes, tags] = await readRows(groupId)
    const lists = { notes: liveNotes(notes, tags), tags: countedTags(notes, tags) }
    if (refreshes === before) last = { groupId, cursor: result.cursor, lists }
    return lists
  }

  function readRows(groupId: string) {
    known.add(groupId)
    return Promise.all([copy.read("notes", groupId), copy.read("tags", groupId)])
  }

  async function clear() {
    invalidate()
    await copy.clear()
  }

  return {
    groupIds: () => copy.groupIds!(),
    cursor: (groupId) => copy.cursor(groupId),
    invalidate,
    async pull(groupId, refreshId) {
      known.add(groupId)
      if (!refreshId) {
        await pullGroup(groupId)
        if (last?.groupId === groupId) invalidate()
        return
      }
      const shared = refreshes.get(refreshId)
      if (shared?.groupId === groupId) return await shared.read
      const read = refresh(groupId)
      refreshes.set(refreshId, { groupId, read })
      return await read
    },
    async drop(groupId) {
      invalidate()
      await copy.drop(groupId)
    },
    clear,
    notes: {
      async read(groupId) {
        return liveNotes(...await readRows(groupId))
      },
      async readOne(groupId, id) {
        known.add(groupId)
        const note = await copy.get!("notes", groupId, id)
        if (!note) return
        const held = new Set((await copy.read("tags", groupId)).map((tag) => tag.id))
        return { ...note, tagIds: note.tagIds.filter((tagId) => held.has(tagId)) }
      },
      put: (note) => put("notes", note),
      remove: (noteId, groupId) => remove("notes", noteId, groupId),
      clear,
    },
    tags: {
      // No `readOne`: a tag's `noteCount` needs every note.
      async read(groupId) {
        return countedTags(...await readRows(groupId))
      },
      put: (tag) => put("tags", tag),
      remove: (tagId, groupId) => remove("tags", tagId, groupId),
      clear,
    },
  }
}

/**
 * Pulls the group's changes into the device's copy. A refusal (the person left the group, or it is
 * gone) deletes the group's copy, so its notes and tags never come back offline, and rejects. An
 * unreachable server, one that is still busy after the retries (429), or a proxy answering for it
 * such as a 502 during a deploy, leaves the copy as it is for the caller to read. A sync must still
 * reject so the same hint can retry. A list refresh also returns the rows to overlay.
 */
export async function pullOrKeep(
  layer: { copy: Pick<DeviceCopy, "pull" | "drop"> },
  groupId: string,
  allowCached: boolean,
  refreshId?: object,
): Promise<{ pulled: boolean; lists?: GroupLists }> {
  try {
    const lists = await layer.copy.pull(groupId, refreshId)
    return { pulled: true, lists: lists || undefined }
  } catch (error) {
    await keepCopyOnFailure(layer, groupId, error, allowCached)
    return { pulled: false }
  }
}

/** The pull and the list past the saved notes obey the same access and retry rules. */
export async function keepCopyOnFailure(
  layer: { copy: Pick<DeviceCopy, "drop"> },
  groupId: string,
  error: unknown,
  allowCached: boolean,
): Promise<void> {
  if (isRefusal(error)) {
    await layer.copy.drop(groupId).catch((failure) =>
      console.warn(`The saved copy of group ${groupId} could not be deleted.`, failure)
    )
  }
  const keeps = isUnreachable(error) || isProxyAnswer(error) || isBusy(error)
  if (!allowCached || !keeps) throw error
}
