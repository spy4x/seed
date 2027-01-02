import { batch, signal } from "@preact/signals"
import { RealtimeRequestError } from "@spy4x/realtime"
import {
  GROUP_DEFAULT_TIME_ZONE,
  GROUP_DESCRIPTION_MAX,
  type GroupColor,
  type GroupDetails,
  GroupError,
  type GroupMoveAllResult,
  type GroupRole,
  groupTimeZone,
  parseGroupDescription,
  parseGroupEmoji,
  parseGroupName,
  parseGroupTimeZone,
} from "@domain/groups"
import { type PlanRefusal, readPlanRefusal } from "@domain/billing"
import { apiAsUser } from "./realtime-call.ts"
import { READ_KEYS } from "./read-keys.ts"
import { sessionState } from "./session.ts"
import { ReadRefused } from "@spy4x/realtime/read-cache"
import {
  advanceGroupCursor,
  callCommand,
  callQuery,
  currentLayer,
  type LocalReads,
  localReads,
} from "../modules.ts"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import {
  EMPTY_GROUP_DRAFT,
  type GroupDraft,
  type GroupEditorErrors,
} from "@ui/groups/group-editor-screen.tsx"
import type { Message } from "@ui/shell/message.ts"
import { describeMessage } from "../i18n.ts"
import { preferencesState } from "./preferences.ts"

/** A group as the API sends it: dates are ISO strings, the sequence a decimal string. */
export interface GroupItem {
  id: string
  name: string
  /** Absent in a list stored on the device before groups had details; read as empty. */
  description?: string
  color?: GroupColor | null
  emoji?: string | null
  /** The zone the group's days are cut in. Absent in a list stored before groups had one. */
  timeZone?: string
  role: GroupRole
  authorizationRevision: string
  changeSequence: string
  updatedAt: string
  /** How many members the group has; only the list sends it. */
  memberCount?: number
  /** The first few members, for the card's avatar stack; only the list sends them. */
  members?: { name: string }[]
}

/** A deleted group its owner can still restore; `deletedAt` is an ISO string. */
export interface DeletedGroupItem extends GroupItem {
  deletedAt: string
}

/** One page of the API's group list. */
export interface GroupPage {
  groups: GroupItem[]
  nextCursor: string | null
  /** A saved or truncated REST list cannot establish that a group is gone. */
  incomplete?: boolean
}

/** What the groups store needs from the outside. Injected so tests need no network. */
export interface GroupsDependencies {
  /** Reads one page of the person's groups, over REST or as the socket's `group.list` query. */
  fetchPage(cursor: string | null, via: ReadChannel): Promise<GroupPage>
  /** Reads the groups the person deleted and can still restore. */
  fetchDeleted(via: ReadChannel): Promise<{ groups: DeletedGroupItem[] }>
  /** Creates a group with its details, in one request, and returns it. */
  create(input: { id: string; name: string } & GroupDetails): Promise<{ group: GroupItem }>
  rename(input: { groupId: string; name: string }): Promise<{ group: GroupItem }>
  /** Changes only the supplied details. */
  updateDetails(input: Partial<GroupDetails> & { groupId: string }): Promise<{ group: GroupItem }>
  /** Deletes a group, softly: its owner can restore it for 30 days. */
  remove(input: { groupId: string }): Promise<{ group: DeletedGroupItem }>
  restore(input: { groupId: string }): Promise<{ group: GroupItem }>
  /** Moves every live note of a group to another group, all or nothing. */
  moveAll(input: { groupId: string; toGroupId: string }): Promise<GroupMoveAllResult>
  /** Records that this page holds a group up to a sequence. */
  advance(groupId: string, sequence: number): void
  newId(): string
  /** The person's own zone, which a new group starts in. */
  viewerTimeZone?(): string
  /** What the device already holds of the list, shown before the read answers. */
  readLocal?(): Promise<readonly GroupItem[]>
}

/** The changes to an existing group the store can make. */
export type GroupAction = "save" | "delete" | "restore" | "moveAll"

export { EMPTY_GROUP_DRAFT, type GroupDraft, type GroupEditorErrors }

/** The keys of the editor's own messages in the `app` catalog. */
export const GROUP_MESSAGES = {
  nameRequired: `GroupEditor.nameRequired`,
  nameInvalid: `GroupEditor.nameInvalid`,
  descriptionTooLong: `GroupEditor.descriptionTooLong`,
  emojiInvalid: `GroupEditor.emojiInvalid`,
  timeZoneInvalid: `GroupEditor.timeZoneInvalid`,
  create: `GroupEditor.createFailed`,
  createOffline: `GroupEditor.createOffline`,
  saveOffline: `GroupEditor.saveOffline`,
} as const

/** The editor's fields for a saved group. */
export function draftOf(group: GroupItem): GroupDraft {
  return {
    name: group.name,
    description: group.description ?? "",
    color: group.color ?? null,
    emoji: group.emoji ?? "",
    timeZone: groupTimeZone(group),
  }
}

const fields = Object.keys(EMPTY_GROUP_DRAFT) as (keyof GroupDraft)[]

/** Spaces around text do not count as edits, just as when saving. */
function sameField(key: keyof GroupDraft, a: GroupDraft, b: GroupDraft): boolean {
  return key === "color" || key === "timeZone" ? a[key] === b[key] : a[key].trim() === b[key].trim()
}

/** Reads `parse`'s answer, or `null` when it refused the value. */
function parsed<T>(parse: () => T): { value: T } | null {
  try {
    return { value: parse() }
  } catch (cause) {
    if (cause instanceof GroupError) return null
    throw cause
  }
}

/**
 * Checks a draft with the server's own parsers, so a typo is told before a round trip. Gives the
 * name and details to send, or the message for each field that is wrong.
 */
export function checkGroupDraft(
  draft: GroupDraft,
): { ok: true; name: string; details: GroupDetails } | { ok: false; errors: GroupEditorErrors } {
  const name = parsed(() => parseGroupName(draft.name))
  const description = parsed(() => parseGroupDescription(draft.description))
  const emoji = parsed(() => parseGroupEmoji(draft.emoji))
  const timeZone = parsed(() => parseGroupTimeZone(draft.timeZone))
  if (name && description && emoji && timeZone) {
    return {
      ok: true,
      name: name.value,
      details: {
        description: description.value,
        color: draft.color,
        emoji: emoji.value,
        timeZone: timeZone.value,
      },
    }
  }
  return {
    ok: false,
    errors: {
      name: name
        ? null
        : draft.name.trim() === ""
        ? { key: GROUP_MESSAGES.nameRequired }
        : { key: GROUP_MESSAGES.nameInvalid },
      description: description
        ? null
        : { key: GROUP_MESSAGES.descriptionTooLong, values: { count: GROUP_DESCRIPTION_MAX } },
      emoji: emoji ? null : { key: GROUP_MESSAGES.emojiInvalid },
      timeZone: timeZone ? null : { key: GROUP_MESSAGES.timeZoneInvalid },
    },
  }
}

/** Whether the server refused a request for its time zone: the field says so, not the form. */
function refusedZone(cause: unknown): boolean {
  return cause instanceof RealtimeRequestError && cause.fields?.timeZone !== undefined
}

/** How a read reaches the API. */
export type ReadChannel = "rest" | "socket"

const PAGE_LIMIT = 100
/** More pages than any account has groups: a stop for a cursor loop, not a limit people meet. */
const MAX_PAGES = 100

/**
 * The groups screen's state: the list, the create form and what is in flight.
 *
 * The list is always a full read of the server's answer, so a read after a missed push and a read
 * at start-up are the same code, and the list cannot drift from the server.
 */
export function createGroupsStore(dependencies: GroupsDependencies) {
  const groups = signal<readonly GroupItem[]>([])
  const deleted = signal<readonly DeletedGroupItem[]>([])
  /**
   * What the person typed in the group editor, with the group it is for (`null`: a new group).
   * `null` while nothing was typed: the editor then shows the group as saved, also when the group
   * is read after the page opened. Each field keeps its own starting value in `base` until the
   * person puts it back to the saved value.
   */
  const editor = signal<
    { groupId: string | null; value: GroupDraft; base: GroupDraft } | null
  >(null)
  /** Why the editor's last create or save was refused. */
  const editorErrors = signal<GroupEditorErrors>({})
  /** The group a save, delete or restore is in flight for, and which of them. */
  const working = signal<{ groupId: string; action: GroupAction } | null>(null)
  /** Why the last save, delete or restore was refused. */
  const actionError = signal<
    {
      groupId: string
      action: GroupAction
      message: Message
      plan?: PlanRefusal
      /** The server refused the group's time zone. */
      zone?: boolean
    } | null
  >(null)
  /**
   * The last move of a group's data that worked, until the person closes its dialog: how many
   * notes and how many tags went.
   */
  const moved = signal<
    { groupId: string; toGroupId: string; count: number; tags: number } | null
  >(null)
  /**
   * True from the start, and again after a reset, until a read has answered: an empty list that
   * has not been read is not "no groups".
   */
  const loading = signal(true)
  const creating = signal(false)
  const error = signal<Message | null>(null)
  /** The last list read failed; cleared by the next read that succeeds. */
  const loadError = signal<Message | null>(null)
  let inFlight: Promise<void> | null = null
  let queued: Promise<void> | null = null

  let generation = 0
  /** The change of an existing group that runs now, or the last one. It never rejects. */
  let changing: Promise<void> = Promise.resolve()
  /** How many creates and changes have ended: a list read before one of them may be out of date. */
  let changesEnded = 0
  // A lost reply may have left this exact create on the server.
  let pendingCreate: Parameters<GroupsDependencies["create"]>[0] | null = null

  /**
   * Reads both lists and shows them. Nothing is shown while a change runs, and a change that ended
   * since the read began makes it start again: a list from before a restore would take the restored
   * row, and the focus on it, off the page until the next read.
   */
  async function readAll(via: ReadChannel, current: () => boolean): Promise<void> {
    const layer = currentLayer()
    for (;;) {
      const endedBefore = changesEnded
      const all: GroupItem[] = []
      let cursor: string | null = null
      let whole = false
      for (let page = 0; page < MAX_PAGES; page++) {
        const result = await dependencies.fetchPage(cursor, via)
        if (!current()) return
        all.push(...result.groups)
        cursor = result.nextCursor
        if (cursor === null) {
          whole = !result.incomplete
          break
        }
      }
      await changing
      if (!current()) return
      if (endedBefore !== changesEnded) continue
      if (whole && layer && layer.userId === sessionState.peek().user?.id) {
        await layer.pruneCopies(new Set(all.map((group) => group.id)), current).catch(() =>
          console.warn("Could not delete old group copies.")
        )
        if (!current()) return
        if (endedBefore !== changesEnded) continue
      }
      // Reconnect needs a cursor even for a group just joined. Zero consumes no hints.
      for (const { id } of all) dependencies.advance(id, 0)
      groups.value = all
      // The restore list is a second read of the same moment. Without a network it keeps what it
      // had: the groups above are what the page cannot do without.
      const restored = await dependencies.fetchDeleted(via).then(
        (result) => result.groups,
        () => null,
      )
      await changing
      if (!current()) return
      if (endedBefore !== changesEnded) continue
      if (restored) deleted.value = restored
      return
    }
  }

  /** Shows what the device holds while the first read runs, unless the read answered first. */
  async function showLocal(current: () => boolean): Promise<void> {
    const local = await dependencies.readLocal?.().catch(() => undefined)
    if (current() && local && inFlight && groups.value.length === 0) {
      groups.value = local
    }
  }

  function start(via: ReadChannel): Promise<void> {
    loading.value = true
    const session = generation
    const userId = sessionState.peek().user?.id
    const current = () => session === generation && sessionState.peek().user?.id === userId
    if (groups.value.length === 0) void showLocal(current)
    inFlight = readAll(via, current).then(
      () => {
        if (current()) loadError.value = null
      },
      (cause) => {
        if (!current()) return
        loadError.value = describeMessage(cause, { key: `Groups.loadFailed` })
        throw cause
      },
    ).finally(() => {
      // Only reset detaches this read. A direct account switch still needs the queue released.
      if (session !== generation) return
      inFlight = null
      loading.value = false
    })
    return inFlight
  }

  /**
   * Reads every group, over REST unless told otherwise. A read that is already running may have
   * started before the change that asked for this one, so it is not joined: exactly one more read
   * is queued behind it, and every call made meanwhile shares that one.
   */
  function refresh(via: ReadChannel = "rest"): Promise<void> {
    if (!inFlight) return start(via)
    const session = generation
    queued ??= inFlight.catch(() => {}).then(() => {
      if (session !== generation) return
      queued = null
      return start(via)
    })
    return queued
  }

  /** The refresh button: reads over the socket, and shows a failure instead of rejecting. */
  async function refreshFromUser(): Promise<void> {
    error.value = null
    try {
      await refresh("socket")
    } catch (cause) {
      error.value = describeMessage(cause, { key: `Groups.loadFailed` })
    }
  }

  /** The saved group with this id, or `undefined`. */
  function savedGroup(groupId: string): GroupItem | undefined {
    return groups.value.find((group) => group.id === groupId)
  }

  /** The saved group's fields, or a new group's: empty, in the person's own zone. */
  function savedDraft(groupId: string | null): GroupDraft {
    const saved = groupId === null ? undefined : savedGroup(groupId)
    if (saved) return draftOf(saved)
    const zone = dependencies.viewerTimeZone?.() ?? GROUP_DEFAULT_TIME_ZONE
    return { ...EMPTY_GROUP_DRAFT, timeZone: groupTimeZone({ timeZone: zone }) }
  }

  /** Untouched fields follow the saved group even while the person edits another field. */
  function draft(groupId: string | null): GroupDraft {
    const typed = editor.value
    const saved = savedDraft(groupId)
    if (!typed || typed.groupId !== groupId) return saved
    fields.forEach(<K extends keyof GroupDraft>(key: K) => {
      // Keep spaces while typing unless a refresh replaced the untouched field.
      if (saved[key] === typed.base[key] || !sameField(key, typed.value, typed.base)) {
        saved[key] = typed.value[key]
      }
    })
    return saved
  }

  /** Whether the editor of a group (`null`: a new one) holds something that is not saved. */
  function unsaved(groupId: string | null): boolean {
    const typed = editor.value
    if (!typed || typed.groupId !== groupId) return false
    const value = draft(groupId)
    const saved = savedDraft(groupId)
    return fields.some((key) => !sameField(key, value, saved))
  }

  /**
   * The zone someone else saved for a group while the person picked another one here, or `null`.
   * The editor keeps the person's choice and says so.
   */
  function zoneChangedElsewhere(groupId: string): string | null {
    const typed = editor.value
    if (!typed || typed.groupId !== groupId) return null
    const saved = savedDraft(groupId).timeZone
    const { base, value } = typed
    return value.timeZone !== base.timeZone && saved !== base.timeZone &&
        saved !== value.timeZone
      ? saved
      : null
  }

  /** Keeps what the person typed in the editor of a group (`null`: a new one). */
  function edit(groupId: string | null, value: GroupDraft): void {
    const base = savedDraft(groupId)
    const prior = editor.value
    // Only a continuing edit keeps its old starting point across refreshes.
    if (prior?.groupId === groupId) {
      fields.forEach(<K extends keyof GroupDraft>(key: K) => {
        if (!sameField(key, prior.value, prior.base) && !sameField(key, value, base)) {
          base[key] = prior.base[key]
        }
      })
    }
    editor.value = { groupId, value, base }
  }

  /**
   * Opens the editor of a group (`null`: a new one). What was typed for another group is dropped,
   * and so are the errors of an earlier attempt: they belong to a page that is gone. One exception
   * keeps both: the new group's form with something typed in it opens with its errors, so a create
   * the palette tried and the server refused opens on the text and the reason.
   */
  function openEditor(groupId: string | null): void {
    if (groupId === null && editor.value?.groupId === null) return
    if (editor.value?.groupId !== groupId) {
      if (editor.value?.groupId === null) pendingCreate = null
      editor.value = null
    }
    editorErrors.value = {}
  }

  /**
   * Puts `name` in the new group's form, as the palette's `New group: "…"` does, keeping what else
   * was typed there. Why an earlier try was refused is dropped: it was about other text.
   */
  function startCreate(name: string): void {
    edit(null, { ...draft(null), name })
    editorErrors.value = {}
  }

  /** Puts the editor back to the group as saved, or empties the new group's form. */
  function discard(): void {
    pendingCreate = null
    editor.value = null
    editorErrors.value = {}
  }

  /**
   * Creates a group from the new group's form, every field in one request. Resolves the group once
   * it is created, `null` when the form had a mistake or the server refused it; the form keeps
   * what was typed either way.
   */
  async function create(): Promise<GroupItem | null> {
    if (creating.value) return null
    const checked = checkGroupDraft(draft(null))
    if (!checked.ok) {
      editorErrors.value = checked.errors
      return null
    }
    const { name, details } = checked
    if (
      pendingCreate?.name !== name || pendingCreate.description !== details.description ||
      pendingCreate.color !== details.color || pendingCreate.emoji !== details.emoji ||
      pendingCreate.timeZone !== details.timeZone
    ) {
      pendingCreate = { id: dependencies.newId(), name, ...details }
    }
    const request = pendingCreate
    const session = generation
    creating.value = true
    editorErrors.value = {}
    try {
      const { group } = await dependencies.create(request)
      if (session !== generation) return null
      // A reply from before a discard must not retire a newer request.
      const stillCurrent = pendingCreate === request
      if (stillCurrent) pendingCreate = null
      changesEnded++
      groups.value = [group, ...groups.value.filter((existing) => existing.id !== group.id)]
      dependencies.advance(group.id, Number(group.changeSequence))
      if (stillCurrent && editor.value?.groupId === null) editor.value = null
      return group
    } catch (cause) {
      if (session !== generation) return null
      if (pendingCreate === request) {
        editorErrors.value = refusedZone(cause)
          ? { timeZone: { key: GROUP_MESSAGES.timeZoneInvalid } }
          : {
            form: cause instanceof RealtimeRequestError
              ? describeMessage(cause, { key: GROUP_MESSAGES.create })
              : { key: GROUP_MESSAGES.createOffline },
          }
      }
      return null
    } finally {
      if (session === generation) creating.value = false
    }
  }

  /**
   * Runs one change of an existing group, showing it as in flight and its refusal as an error.
   * Resolves to whether it succeeded. A second change while one runs is refused.
   */
  async function change(
    groupId: string,
    action: GroupAction,
    run: () => Promise<void>,
    fallback: Message,
  ): Promise<boolean> {
    if (working.value) return false
    const ended = Promise.withResolvers<void>()
    changing = ended.promise
    working.value = { groupId, action }
    actionError.value = null
    try {
      await run()
      return true
    } catch (cause) {
      const plan = cause instanceof RealtimeRequestError ? readPlanRefusal(cause.details) : null
      actionError.value = {
        groupId,
        action,
        message: describeMessage(cause, fallback),
        ...(plan && { plan }),
        ...(refusedZone(cause) && { zone: true }),
      }
      return false
    } finally {
      working.value = null
      changesEnded++
      ended.resolve()
    }
  }

  /**
   * Saves what the person typed in a group's editor: the name and the details, each only when it
   * changed. Resolves to whether everything was saved. A refusal keeps what was typed, and a name
   * saved before the details were refused stays saved.
   */
  async function save(groupId: string): Promise<boolean> {
    const saved = savedGroup(groupId)
    if (!saved || working.value) return false
    const checked = checkGroupDraft(draft(groupId))
    if (!checked.ok) {
      editorErrors.value = checked.errors
      return false
    }
    editorErrors.value = {}
    const before = draftOf(saved)
    const { name, details } = checked
    const done = await change(groupId, "save", async () => {
      // A rename and a details update answer without the members, so the row keeps the list's.
      const merge = (group: GroupItem) => {
        groups.value = groups.value.map((existing) =>
          existing.id === group.id ? { ...existing, ...group } : existing
        )
      }
      if (name !== before.name) merge((await dependencies.rename({ groupId, name })).group)
      const update: Partial<GroupDetails> = {}
      if (details.description !== before.description) update.description = details.description
      if (details.color !== before.color) update.color = details.color
      if ((details.emoji ?? "") !== before.emoji) update.emoji = details.emoji
      if (details.timeZone !== before.timeZone) update.timeZone = details.timeZone
      if (Object.keys(update).length) {
        merge((await dependencies.updateDetails({ groupId, ...update })).group)
      }
      // A failure that is not the server's answer means the server was not reached.
    }, { key: GROUP_MESSAGES.saveOffline })
    const failure = actionError.value
    if (done) {
      if (editor.value?.groupId === groupId) editor.value = null
    } else if (failure?.groupId === groupId && failure.action === "save") {
      editorErrors.value = failure.zone
        ? { timeZone: { key: GROUP_MESSAGES.timeZoneInvalid } }
        : { form: failure.message }
    }
    return done
  }

  /** Deletes a group. Resolves to whether it worked, so the page can leave the group's settings. */
  async function remove(groupId: string): Promise<boolean> {
    return await change(groupId, "delete", async () => {
      const { group } = await dependencies.remove({ groupId })
      groups.value = groups.value.filter((existing) => existing.id !== groupId)
      deleted.value = [group, ...deleted.value.filter((existing) => existing.id !== groupId)]
    }, { key: `Groups.deleteFailed` })
  }

  async function restore(groupId: string): Promise<boolean> {
    return await change(groupId, "restore", async () => {
      const { group } = await dependencies.restore({ groupId })
      // The row leaves in the same update that ends the restore: a render in between would see
      // the other rows' Restore buttons still disabled, and focus could not move to the next one.
      batch(() => {
        deleted.value = deleted.value.filter((existing) => existing.id !== groupId)
        groups.value = [group, ...groups.value.filter((existing) => existing.id !== groupId)]
        working.value = null
      })
    }, { key: `Groups.restoreFailed` })
  }

  /**
   * Moves everything in a group to another group. Resolves to whether it worked; `moved` then holds
   * how many notes and tags went, and both groups follow through their own change events.
   */
  async function moveAll(groupId: string, toGroupId: string): Promise<boolean> {
    return await change(groupId, "moveAll", async () => {
      moved.value = null
      const result = await dependencies.moveAll({ groupId, toGroupId })
      moved.value = {
        groupId,
        toGroupId,
        count: result.counts.notes ?? 0,
        tags: result.counts.tags ?? 0,
      }
    }, { key: `GroupMoveAll.failed` })
  }

  /** Forgets a finished move and a refused one, when their dialog closes. */
  function forgetMoveAll(): void {
    moved.value = null
    if (actionError.value?.action === "moveAll") actionError.value = null
  }

  function reset(): void {
    generation++
    pendingCreate = null
    moved.value = null
    groups.value = []
    deleted.value = []
    editor.value = null
    editorErrors.value = {}
    working.value = null
    actionError.value = null
    error.value = null
    loadError.value = null
    loading.value = true
    creating.value = false
    inFlight = null
    queued = null
  }

  return {
    groups,
    deleted,
    editor,
    editorErrors,
    draft,
    unsaved,
    zoneChangedElsewhere,
    edit,
    openEditor,
    startCreate,
    discard,
    save,
    working,
    actionError,
    remove,
    restore,
    moveAll,
    moved,
    forgetMoveAll,
    loading,
    creating,
    error,
    loadError,
    refresh,
    refreshFromUser,
    create,
    reset,
  }
}

/** The groups as the server serves them: reads over REST, writes over the socket. */
export const onlineGroups: GroupsDependencies = {
  async fetchPage(cursor, via) {
    if (via === "socket") {
      return await callQuery<GroupPage>("group.list", {
        limit: PAGE_LIMIT,
        ...(cursor ? { cursor } : {}),
      })
    }
    const query = new URLSearchParams({ limit: String(PAGE_LIMIT) })
    if (cursor) query.set("cursor", cursor)
    const result = await apiAsUser<GroupPage>(`/api/groups?${query}`)
    if (!result.ok) throw new ReadRefused(result.error.message, result.status, result.error.reason)
    return result.data
  },
  async fetchDeleted(via) {
    if (via === "socket") {
      return await callQuery<{ groups: DeletedGroupItem[] }>("group.deleted")
    }
    const result = await apiAsUser<{ groups: DeletedGroupItem[] }>("/api/groups/deleted")
    if (!result.ok) throw new ReadRefused(result.error.message, result.status, result.error.reason)
    return result.data
  },
  create: (input) => callCommand("group.create", input),
  rename: (input) => callCommand("group.rename", input),
  updateDetails: (input) => callCommand("group.updateDetails", input),
  remove: (input) => callCommand("group.delete", input),
  restore: (input) => callCommand("group.restore", input),
  moveAll: (input) => callCommand("group.moveAll", input),
  advance: advanceGroupCursor,
  newId: () => uuidV7(),
  viewerTimeZone: () => preferencesState.format.value.timeZone,
}

/**
 * Keeps the groups list on this device (ADR 003, level 2): a REST read fetches the whole list,
 * which replaces the device's copy, and answers from the copy when the server is unreachable. The
 * copy is also what the store shows before the read answers. Creating a group needs the server.
 * The socket's read, which the refresh button makes, is not kept and has no fallback: the person
 * asked the server.
 */
export function groupsOnDevice(online: GroupsDependencies, reads: LocalReads): GroupsDependencies {
  return {
    ...online,
    async fetchPage(cursor, via) {
      if (via === "socket") return await online.fetchPage(cursor, via)
      let complete = false
      const { value, fresh } = await reads.through(READ_KEYS.groups, async () => {
        const groups: GroupItem[] = []
        let next: string | null = cursor
        for (let page = 0; page < MAX_PAGES; page++) {
          const result = await online.fetchPage(next, via)
          groups.push(...result.groups)
          next = result.nextCursor
          if (next === null) break
        }
        complete = next === null
        return groups
      })
      return { groups: value, nextCursor: null, incomplete: !fresh || !complete }
    },
    readLocal: async () => (await reads.copy<GroupItem[]>(READ_KEYS.groups))?.value ?? [],
  }
}

/**
 * The page's own store: reads over REST (start-up and after a missed push), writes over the
 * socket, and with the local-data module running, served from the device when the server is
 * unreachable.
 */
export const groupsStore = createGroupsStore(groupsOnDevice(onlineGroups, localReads))
