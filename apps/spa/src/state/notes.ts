import { computed, signal } from "@preact/signals"
import { ConnectionLostError, RealtimeRequestError } from "@spy4x/realtime"
import { type PlanRefusal, readPlanRefusal } from "@domain/billing"
import type { Message } from "@ui/shell/message.ts"
import { apiAsUser } from "./realtime-call.ts"
import { type Draft, type Edit, sameContent, toEdit } from "./note-edit.ts"
import { sentVersion } from "./sent-version.ts"
import { notePages } from "./notes-pages.ts"
import { describeMessage, refusedField } from "../i18n.ts"
import { ReadRefused } from "@spy4x/realtime/read-cache"
import { callCommand, callQuery, canCall, currentLayer, offlineNotes } from "../modules.ts"
import { uuidV7 } from "@spy4x/platform/universal/uuid"

/** A note as the API sends it: dates are ISO strings, the sequence a decimal string. */
export interface NoteItem {
  id: string
  groupId: string
  title: string
  body: string
  /** The ids of the group's tags on this note. */
  tagIds: string[]
  version: number
  changeSequence: string
  createdByUserId: number | null
  updatedByUserId: number | null
  createdAt: string
  updatedAt: string
}

/** The note a person just deleted and may still take back: the Undo toast is shown for it. */
export interface UndoOffer {
  id: string
  title: string
  unsent?: Draft
  /** When the offer ends, in milliseconds since the epoch. */
  until: number
}

/** How long Undo is offered after a delete, in milliseconds. */
export const UNDO_MS = 8_000

/** One page of a group's notes. */
export interface NotePage {
  windowState?: "saved" | "online"
  notes: NoteItem[]
  nextCursor: string | null
  /** No saved copy, even if queued changes supply rows. */
  offlineUnavailable?: boolean
}

/** What the notes store needs from the outside. Injected so tests need no network. */
export interface NotesDependencies {
  /** Reads one page of a group's notes, over REST: the same read at start-up and after a push. */
  fetchPage(
    groupId: string,
    cursor: string | null,
    deleted?: boolean,
    allowCached?: boolean,
    refreshId?: object,
  ): Promise<NotePage>
  /**
   * Reads one note over the socket. With `allowCached` false it answers only the server's text: no
   * write that waits on the device, and no copy of it when the server cannot be reached.
   */
  get(groupId: string, id: string, allowCached?: boolean): Promise<{ note: NoteItem }>
  /**
   * The group of a note, found by its id alone. Rejects with `NOTE_NOT_FOUND` for a note that does
   * not exist and for one in a group the person is not in. Reads only: it never changes the
   * selected group.
   */
  locate?(id: string): Promise<{ groupId: string }>
  create(
    input: { groupId: string; id: string; title: string; body: string; tagIds: string[] },
  ): Promise<
    { note: NoteItem }
  >
  update(
    input: {
      groupId: string
      id: string
      title: string
      body: string
      tagIds: string[]
      version: number
    },
    base: Draft,
  ): Promise<{ note: NoteItem }>
  delete(input: { groupId: string; id: string; version: number }): Promise<{ unsent?: Draft }>
  /** Brings a deleted note back. Needs the server: it is never queued. */
  restore(input: { groupId: string; id: string }): Promise<{ note: NoteItem }>
  /** Moves the notes to another group, all or none. Needs the server: it is never queued. */
  move(input: { groupId: string; toGroupId: string; noteIds: string[] }): Promise<
    { notes: NoteItem[] }
  >
  newId(): string
  /** What the device already holds of a group's notes, shown before the read answers. */
  readLocal?(groupId: string): Promise<readonly NoteItem[]>
  /**
   * The row as the server last answered it, or undefined while a write of it still waits on this
   * device.
   */
  readSent?(groupId: string, id: string): Promise<NoteItem | undefined>
}

export interface FormErrors {
  title: Message | null
  form: Message | null
  /** The group's plan refused the write: the screen shows an upgrade prompt for it. */
  plan?: PlanRefusal | null
}

const NO_ERRORS: FormErrors = { title: null, form: null }
const EMPTY_DRAFT: Draft = { title: "", body: "", tagIds: [] }
const PAGE_LIMIT = 100

/**
 * What the store says went wrong, as keys of the `app` catalog: the screen shows each in the
 * person's language (`libs/ui/shell/message.ts`).
 */
export const NOTE_MESSAGES = {
  titleRequired: `NoteMessages.titleRequired`,
  conflict: `NoteMessages.conflict`,
  deleteConflict: `NoteMessages.deleteConflict`,
  gone: `NoteMessages.gone`,
  load: `NoteMessages.load`,
  create: `NoteMessages.create`,
  save: `NoteMessages.save`,
  delete: `NoteMessages.delete`,
  move: `NoteMessages.move`,
  moveOffline: `NoteMessages.moveOffline`,
  moveNone: `NoteMessages.moveNone`,
  moveUnsaved: `NoteMessages.moveUnsaved`,
  restore: `NoteMessages.restore`,
  restoreOffline: `NoteMessages.restoreOffline`,
  restoreGone: `NoteMessages.restoreGone`,
  moveGone: `NoteMessages.moveGone`,
} as const

/** What the group's plan refused, read from the socket's `forbidden` details, or `null`. */
function planRefusal(error: unknown): PlanRefusal | null {
  return error instanceof RealtimeRequestError ? readPlanRefusal(error.details) : null
}

/** The note code of a refused call (`VERSION_CONFLICT`, `NOTE_NOT_FOUND`), or `null`. */
function noteCode(error: unknown): string | null {
  if (!(error instanceof RealtimeRequestError)) return null
  const code = (error.details as { code?: unknown } | undefined)?.code
  return typeof code === "string" ? code : null
}

/**
 * The notes screen's state: one group's notes, the create form, the note being edited and what
 * is in flight.
 *
 * Opening a group and refreshing after a push start the same read. Writes do not move the
 * group's cursor: another member's change may have taken the sequence just before this one, and
 * moving past it would drop that change's hint. The hint of this tab's own write therefore costs
 * one extra read, which is the price of never missing a change.
 */
export function createNotesStore(dependencies: NotesDependencies) {
  const groupId = signal<string | null>(null)
  const notes = signal<readonly NoteItem[]>([])
  const loading = signal(false)
  const missingCopy = signal(false)
  const offlineUnavailable = computed(() => missingCopy.value && notes.value.length === 0)
  const listError = signal<Message | null>(null)
  const draftId = signal(dependencies.newId())
  const draft = signal<Draft>(EMPTY_DRAFT)
  const createErrors = signal<FormErrors>(NO_ERRORS)
  const creating = signal(false)
  const editing = signal<Edit | null>(null)
  const editErrors = signal<FormErrors>(NO_ERRORS)
  const saving = signal(false)
  const deleting = signal<string | null>(null)
  const moving = signal(false)
  /** Counts group changes: an answer that was asked in an earlier one is dropped. */
  let session = 0
  /** The "Show deleted" filter is on: the list shows the deleted notes instead. */
  const showDeleted = signal(false)
  /** The group's deleted notes, newest first. Read only while `showDeleted` is on. */
  const deletedNotes = signal<readonly NoteItem[]>([])
  const deletedLoading = signal(false)
  /** The note being restored. */
  const restoring = signal<string | null>(null)
  /** Why the last restore failed, and the plan's refusal when the notes limit caused it. */
  const restoreError = signal<FormErrors>(NO_ERRORS)
  /** The note just deleted: the screen offers Undo for it until dismissed or taken. */
  const undo = signal<UndoOffer | null>(null)
  /** The notes list is on screen: an Undo that ends while it is not moves no focus. */
  const listShown = signal(false)
  /**
   * How the last Undo ended, for the screen to move focus: to the restored note's row, or to the
   * list's "More actions" when it failed. The screen clears it once focus has moved.
   */
  const undoOutcome = signal<{ id: string; restored: boolean } | null>(null)
  /** The refusal of the last move, shown beside the move button. */
  const moveError = signal<Message | null>(null)
  /** The open note is not in the open group: it is gone, or it is in another group. */
  const missing = signal(false)
  /** The open note is in another of the person's groups, with this id. Set with `missing`. */
  const elsewhere = signal<string | null>(null)
  /** The note the page was last asked to open: a late answer about another note is dropped. */
  let openId: string | null = null
  /** Counts the pages opened, so an answer for an earlier one, of the same note too, is told apart. */
  let visit = 0
  /** The person typed text that no save or create has taken yet. */
  const unsaved = computed(() => {
    const edit = editing.value
    if (edit) return edit.conflict || !sameContent(edit, edit.base)
    return draft.value.title !== "" || draft.value.body !== "" || draft.value.tagIds.length > 0
  })
  let inFlight: Promise<void> | null = null
  let queued: { read: Promise<void>; refreshId?: object } | null = null

  const pages = notePages(dependencies, groupId, notes, listError)
  let listRead = 0

  async function readAll(forGroup: string, cached: boolean, hint?: object): Promise<void> {
    const mine = ++listRead
    const page = await pages.read(forGroup, false, cached, hint)
    if (mine !== listRead) return
    notes.value = page.notes
    missingCopy.value = page.offlineUnavailable ?? false
    if (showDeleted.value) await readDeleted(forGroup)
  }

  async function readDeleted(forGroup: string): Promise<void> {
    const page = await pages.read(forGroup, true)
    if (groupId.value === forGroup) deletedNotes.value = page.notes
  }

  function start(allowCached = false, refreshId?: object): Promise<void> {
    const forGroup = groupId.value
    if (!forGroup) return Promise.resolve()
    loading.value = true
    const read = readAll(forGroup, allowCached, refreshId).finally(() => {
      // A read of a group closed meanwhile leaves the open group's read alone.
      if (inFlight !== read) return
      inFlight = null
      loading.value = false
    })
    inFlight = read
    return read
  }

  /** A running read may predate the change. Share one more read behind it, rejecting on failure. */
  function refresh(refreshId?: object): Promise<void> {
    // A silent socket must not hold the saved copy behind a server read.
    if (inFlight && pages.windowState.value && globalThis.navigator?.onLine === false) {
      return start(false, refreshId)
    }
    if (!inFlight) return start(false, refreshId)
    if (queued) {
      // The sibling list may already have pulled for the older hint.
      queued.refreshId = refreshId
      return queued.read
    }
    const forGroup = groupId.value
    // Switching groups clears this queue. Leave the new group's queue alone.
    const own: Promise<void> = inFlight.catch(() => {}).then(() => {
      if (queued?.read !== own) return
      const latest = queued.refreshId
      queued = null
      if (groupId.value === forGroup) return start(false, latest)
    })
    queued = { read: own, refreshId }
    return own
  }

  /**
   * Turns the deleted notes' list on or off. Turning it on reads them from the server; a failure
   * shows under the list and leaves the filter on, with the list empty.
   */
  async function setShowDeleted(on: boolean): Promise<void> {
    showDeleted.value = on
    restoreError.value = NO_ERRORS
    if (!on) return
    const forGroup = groupId.value
    if (!forGroup) return
    deletedLoading.value = true
    listError.value = null
    try {
      await readDeleted(forGroup)
    } catch (cause) {
      // A failed read of a group closed meanwhile is not the open group's failure.
      if (groupId.value === forGroup) listError.value = describeMessage(cause, NOTE_MESSAGES.load)
    } finally {
      deletedLoading.value = false
    }
  }

  /** Shows what the device holds while the read runs, unless the read answered first. */
  async function showLocal(forGroup: string): Promise<void> {
    const local = await dependencies.readLocal?.(forGroup).catch(() => undefined)
    if (local && groupId.value === forGroup && loading.value && notes.value.length === 0) {
      notes.value = local
    }
  }

  /** Shows a group's notes, and the edit form of `noteId` when one is given. */
  async function open(nextGroupId: string, noteId: string | null): Promise<void> {
    if (groupId.value !== nextGroupId) {
      reset()
      groupId.value = nextGroupId
      openId = noteId
      void showLocal(nextGroupId)
      // Opening a group may show cached data. A sync refresh must reach the server.
      try {
        await start(true)
      } catch (cause) {
        if (groupId.value === nextGroupId) {
          listError.value = describeMessage(cause, NOTE_MESSAGES.load)
        }
      }
      // A later open (a note's page after its list) took over while the read ran.
      if (openId !== noteId) return
    } else if (openId !== noteId) {
      openId = noteId
      visit++
    }
    if (noteId === null) {
      editing.value = null
      editErrors.value = NO_ERRORS
      missing.value = false
      elsewhere.value = null
      return
    }
    if (editing.value?.id === noteId) return
    editErrors.value = NO_ERRORS
    moveError.value = null
    missing.value = false
    elsewhere.value = null
    const known = notes.value.find((note) => note.id === noteId)
    editing.value = known ? toEdit(known) : null
    if (!known) await reloadLatest(noteId)
  }

  /** The person's other group that holds the note, or `null` when there is none or it cannot be told. */
  async function locateElsewhere(noteId: string): Promise<string | null> {
    try {
      const found = await dependencies.locate?.(noteId)
      return found && found.groupId !== groupId.value ? found.groupId : null
    } catch (_error) {
      return null
    }
  }

  /**
   * Starts over from the queued edit for a local conflict or the server's answer otherwise.
   * Newer typing stays, still in conflict.
   */
  async function reloadLatest(noteId = editing.value?.id): Promise<void> {
    const forGroup = groupId.value
    if (!forGroup || !noteId) return
    const before = editing.value
    const mine = visit
    const leftNote = () => visit !== mine
    // Typing keeps the edit's base. A save, or another reload, starts a new one.
    const stale = () => leftNote() || editing.value?.base !== before?.base
    try {
      const { note } = await dependencies.get(forGroup, noteId, !before || !!before.queuedConflict)
      if (stale()) return
      if (editing.value !== before) {
        editErrors.value = { title: null, form: NOTE_MESSAGES.conflict }
        return
      }
      editing.value = toEdit(note)
      missing.value = false
      elsewhere.value = null
      editErrors.value = NO_ERRORS
      notes.value = notes.value.map((existing) => existing.id === note.id ? note : existing)
    } catch (cause) {
      if (stale()) return
      const gone = noteCode(cause) === "NOTE_NOT_FOUND"
      if (gone && editing.value === before) {
        editing.value = null
        const other = await locateElsewhere(noteId)
        // Opened again while the search ran: the note is not missing any more.
        if (leftNote() || editing.value) return
        elsewhere.value = other
        missing.value = true
      } else if (before) {
        const form = gone ? NOTE_MESSAGES.gone : describeMessage(cause, NOTE_MESSAGES.load)
        editErrors.value = { title: null, form }
      } else listError.value = describeMessage(cause, NOTE_MESSAGES.load)
    }
  }

  /** Creates the note from the draft. Resolves the note once created, `null` when it was not. */
  async function create(): Promise<NoteItem | null> {
    const forGroup = groupId.value
    if (!forGroup || creating.value) return null
    const title = draft.value.title.trim()
    if (!title) {
      createErrors.value = { title: NOTE_MESSAGES.titleRequired, form: null }
      return null
    }
    creating.value = true
    createErrors.value = NO_ERRORS
    const mine = session
    const id = draftId.value
    try {
      const { note } = await dependencies.create({
        groupId: forGroup,
        id,
        title,
        body: draft.value.body,
        tagIds: draft.value.tagIds,
      })
      if (mine !== session) return null
      notes.value = [note, ...notes.value.filter((existing) => existing.id !== note.id)]
      // The person may have discarded this draft and begun another while the create ran.
      if (draftId.value === id) discardDraft()
      return note
    } catch (cause) {
      if (mine !== session || draftId.value !== id) return null
      const title = refusedField(cause, "title")
      createErrors.value = {
        title,
        form: title ? null : describeMessage(cause, NOTE_MESSAGES.create),
        plan: planRefusal(cause),
      }
      return null
    } finally {
      if (mine === session) creating.value = false
    }
  }

  /**
   * Creates a note with a title only, in any group the person may write to, as the New note dialog
   * does from any page. It takes the same call as {@link create}, so it gets the same errors, plan
   * refusal and offline queue, and leaves the editor's draft alone. `id` is the caller's: kept for
   * a retry of the same note, so a create the server already took is not made twice. A note made
   * in the open group joins its list. A body and tags, when given, go with it: the note page's
   * Duplicate copies a note this way.
   */
  async function quickCreate(
    input: { groupId: string; id: string; title: string; body?: string; tagIds?: string[] },
  ): Promise<{ note: NoteItem } | { errors: FormErrors }> {
    const title = input.title.trim()
    if (!title) return { errors: { title: NOTE_MESSAGES.titleRequired, form: null } }
    try {
      const { note } = await dependencies.create({ body: "", tagIds: [], ...input, title })
      if (groupId.value === input.groupId) {
        notes.value = [note, ...notes.value.filter((existing) => existing.id !== note.id)]
      }
      return { note }
    } catch (cause) {
      const title = refusedField(cause, "title")
      return {
        errors: {
          title,
          form: title ? null : describeMessage(cause, NOTE_MESSAGES.create),
          plan: planRefusal(cause),
        },
      }
    }
  }

  /** Saves the edit. Resolves `true` once saved, `false` when it was refused or failed. */
  async function save(): Promise<boolean> {
    const forGroup = groupId.value
    const edit = editing.value
    if (!forGroup || !edit || saving.value) return false
    const title = edit.title.trim()
    if (!title) {
      editErrors.value = { title: NOTE_MESSAGES.titleRequired, form: null }
      return false
    }
    saving.value = true
    editErrors.value = NO_ERRORS
    const mine = session
    try {
      const { note } = await dependencies.update({
        groupId: forGroup,
        id: edit.id,
        title,
        body: edit.body,
        tagIds: edit.tagIds,
        version: await sentVersion(
          edit.version,
          dependencies.readSent?.(forGroup, edit.id),
          (row) => sameContent(row, edit.base),
        ),
      }, edit.base)
      if (mine !== session) return false
      notes.value = notes.value.map((existing) => existing.id === note.id ? note : existing)
      // Stays open on the saved note: leaving after it is the page's call, and "Stay" must keep it.
      if (editing.value?.id === edit.id) editing.value = toEdit(note)
      return true
    } catch (cause) {
      const current = editing.value
      if (mine !== session || current?.id !== edit.id || current.base !== edit.base) return false
      const code = noteCode(cause)
      const queuedConflict = code === "QUEUED_NOTE_CONFLICT"
      if (code === "VERSION_CONFLICT" || queuedConflict) {
        editing.value = { ...current, conflict: true, queuedConflict }
        editErrors.value = { title: null, form: NOTE_MESSAGES.conflict }
      } else {
        const title = refusedField(cause, "title")
        editErrors.value = {
          title,
          form: title
            ? null
            : code === "NOTE_NOT_FOUND"
            ? NOTE_MESSAGES.gone
            : describeMessage(cause, NOTE_MESSAGES.save),
        }
      }
      return false
    } finally {
      if (mine === session) saving.value = false
    }
  }

  /** Drops what was typed into the create form, and starts a new note's id. */
  function discardDraft(): void {
    draft.value = EMPTY_DRAFT
    draftId.value = dependencies.newId()
    createErrors.value = NO_ERRORS
  }

  /** Deletes the note at the version the person saw. Resolves `true` once deleted, `false` when it was refused or failed. */
  async function remove(note: Pick<NoteItem, "id" | "version">): Promise<boolean> {
    const forGroup = groupId.value
    if (!forGroup || deleting.value) return false
    deleting.value = note.id
    listError.value = null
    const listed = notes.value.find((existing) => existing.id === note.id)
    const title = (listed?.title ??
      (editing.value?.id === note.id ? editing.value.base.title : null)) ?? ""
    const base = editing.value?.id === note.id ? editing.value.base : listed
    const mine = session
    try {
      const version = await sentVersion(
        note.version,
        dependencies.readSent?.(forGroup, note.id),
        (row) => base !== undefined && sameContent(row, base),
      )
      const { unsent } = await dependencies.delete({ groupId: forGroup, id: note.id, version })
      if (mine !== session) return false
      notes.value = notes.value.filter((existing) => existing.id !== note.id)
      if (editing.value?.id === note.id) editing.value = null
      undo.value = { id: note.id, title, unsent, until: Date.now() + UNDO_MS }
      restoreError.value = NO_ERRORS
      return true
    } catch (cause) {
      if (mine !== session) return false
      const code = noteCode(cause)
      listError.value = code === "VERSION_CONFLICT"
        ? NOTE_MESSAGES.deleteConflict
        : describeMessage(cause, NOTE_MESSAGES.delete)
      // The page of this note offers the latest version; the list is read again.
      const edit = editing.value
      if (code === "VERSION_CONFLICT" && edit?.id === note.id) {
        editing.value = { ...edit, conflict: true, queuedConflict: false }
      }
      if (code === "VERSION_CONFLICT" || code === "NOTE_NOT_FOUND") await refresh().catch(() => {})
      return false
    } finally {
      if (mine === session) deleting.value = null
    }
  }

  /**
   * Brings a deleted note back. Resolves `true` once restored, `false` when it was refused or
   * failed (the reason is in `restoreError`). Only Undo can put back a dropped create.
   */
  async function restore(id: string, unsent?: Draft): Promise<boolean> {
    const forGroup = groupId.value
    if (!forGroup || restoring.value) return false
    restoring.value = id
    restoreError.value = NO_ERRORS
    try {
      const { note } = unsent
        ? await dependencies.create({ groupId: forGroup, id, ...unsent })
        : await dependencies.restore({ groupId: forGroup, id })
      deletedNotes.value = deletedNotes.value.filter((existing) => existing.id !== id)
      if (undo.value?.id === id) undo.value = null
      if (groupId.value === forGroup) {
        notes.value = [note, ...notes.value.filter((existing) => existing.id !== id)]
      }
      return true
    } catch (cause) {
      const code = noteCode(cause)
      restoreError.value = {
        title: null,
        form: code === "NOTE_NOT_FOUND"
          ? NOTE_MESSAGES.restoreGone
          : cause instanceof RealtimeRequestError
          ? describeMessage(cause, NOTE_MESSAGES.restore)
          : NOTE_MESSAGES.restoreOffline,
        plan: planRefusal(cause),
      }
      // The deleted list is stale: another member restored or purged it first.
      if (code === "NOTE_NOT_FOUND") {
        if (undo.value?.id === id) undo.value = null
        if (showDeleted.value) await readDeleted(forGroup).catch(() => {})
      }
      return false
    } finally {
      restoring.value = null
    }
  }

  /** Takes back the delete the Undo toast offers. */
  async function undoDelete(): Promise<boolean> {
    const offer = undo.value
    if (!offer) return false
    undo.value = null
    const forGroup = groupId.value
    const restored = await restore(offer.id, offer.unsent)
    // A person who switched group, or left the list, is somewhere else: focus must not follow.
    if (listShown.value && groupId.value === forGroup) {
      undoOutcome.value = { id: offer.id, restored }
    }
    return restored
  }

  function clearUndoOutcome(): void {
    undoOutcome.value = null
  }

  function dismissUndo(): void {
    undo.value = null
  }

  /**
   * Moves notes of the open group to another, all or none. Resolves `true` once moved, `false` when
   * it was refused or failed (the reason is in `moveError`). It needs the server and is never
   * queued: a move made offline would be a write the person cannot see settle.
   */
  async function move(toGroupId: string, noteIds: readonly string[]): Promise<boolean> {
    const forGroup = groupId.value
    if (!forGroup || moving.value) return false
    if (noteIds.length === 0) {
      moveError.value = NOTE_MESSAGES.moveNone
      return false
    }
    // Moving closes the note's page, which would drop what was typed: the person decides first.
    if (editing.value && unsaved.value && noteIds.includes(editing.value.id)) {
      moveError.value = NOTE_MESSAGES.moveUnsaved
      return false
    }
    moving.value = true
    moveError.value = null
    try {
      await dependencies.move({ groupId: forGroup, toGroupId, noteIds: [...noteIds] })
      const moved = new Set(noteIds)
      notes.value = notes.value.filter((existing) => !moved.has(existing.id))
      if (editing.value && moved.has(editing.value.id)) editing.value = null
      return true
    } catch (cause) {
      const code = noteCode(cause)
      moveError.value = code === "NOTE_NOT_FOUND"
        ? NOTE_MESSAGES.moveGone
        : cause instanceof RealtimeRequestError
        ? describeMessage(cause, NOTE_MESSAGES.move)
        : NOTE_MESSAGES.moveOffline
      // The list is stale: another member changed it first.
      if (code === "NOTE_NOT_FOUND") await refresh().catch(() => {})
      return false
    } finally {
      moving.value = false
    }
  }

  function reset(): void {
    session++
    pages.reset()
    listRead++
    groupId.value = null
    notes.value = []
    missingCopy.value = false
    loading.value = false
    listError.value = null
    draft.value = EMPTY_DRAFT
    draftId.value = dependencies.newId()
    createErrors.value = NO_ERRORS
    creating.value = false
    editing.value = null
    editErrors.value = NO_ERRORS
    saving.value = false
    deleting.value = null
    moving.value = false
    showDeleted.value = false
    deletedNotes.value = []
    deletedLoading.value = false
    restoring.value = null
    restoreError.value = NO_ERRORS
    undo.value = null
    undoOutcome.value = null
    moveError.value = null
    missing.value = false
    elsewhere.value = null
    openId = null
    visit++
    inFlight = null
    queued = null
  }

  return {
    groupId,
    windowState: pages.windowState,
    nextCursor: pages.nextCursor,
    loadMore: pages.loadMore,
    notes,
    loading,
    offlineUnavailable,
    listError,
    draftId,
    draft,
    createErrors,
    creating,
    editing,
    editErrors,
    saving,
    deleting,
    moving,
    moveError,
    showDeleted,
    deletedNotes,
    deletedLoading,
    restoring,
    restoreError,
    undo,
    undoOutcome,
    listShown,
    missing,
    elsewhere,
    unsaved,
    open,
    refresh,
    reloadLatest,
    create,
    quickCreate,
    discardDraft,
    save,
    remove,
    restore,
    undoDelete,
    clearUndoOutcome,
    dismissUndo,
    setShowDeleted,
    move,
    reset,
  }
}

/**
 * Restores through the calls port, or refuses at once when the server cannot be reached. A restore
 * is never queued, and the call's own retries would keep the person waiting about six seconds for
 * the same answer.
 */
export function restoreWhileReachable(
  input: { groupId: string; id: string },
  isOpen: () => boolean = canCall,
  send: (input: { groupId: string; id: string }) => Promise<{ note: NoteItem }> = (value) =>
    callCommand("note.restore", value),
): Promise<{ note: NoteItem }> {
  if (!isOpen()) return Promise.reject(new ConnectionLostError("the server cannot be reached"))
  return send(input)
}

/** The notes as the server serves them: reads over REST, writes through the calls port. */
export const onlineNotes: NotesDependencies = {
  async fetchPage(groupId, cursor, deleted = false) {
    const query = new URLSearchParams({ limit: String(PAGE_LIMIT) })
    if (cursor) query.set("cursor", cursor)
    if (deleted) query.set("deleted", "true")
    const result = await apiAsUser<NotePage>(`/api/groups/${groupId}/notes?${query}`)
    if (!result.ok) throw new ReadRefused(result.error.message, result.status, result.error.reason)
    return result.data
  },
  get: (groupId, id) => callQuery("note.get", { groupId, id }),
  locate: (id) => callQuery("note.locate", { id }),
  create: (input) => callCommand("note.create", input),
  update: (input) => callCommand("note.update", input),
  delete: (input) => callCommand("note.delete", input),
  restore: (input) => restoreWhileReachable(input),
  move: (input) => callCommand("note.move", input),
  newId: () => uuidV7(),
}

const offlineDependencies = offlineNotes(onlineNotes, currentLayer)

/**
 * The page's own store: reads over REST (start-up and after a push), writes through the calls port, and
 * with the offline layer running, served from the device first and queued while offline.
 */
export const notesStore = createNotesStore(offlineDependencies)

export { notesOnDeviceVersion } from "../modules.ts"

/** A group's notes on this device with the queued writes applied, as the notes list reads them. */
export async function readNotesOnDevice(groupId: string): Promise<readonly NoteItem[]> {
  return await offlineDependencies.readLocal?.(groupId) ?? []
}
