import { computed, signal } from "@preact/signals"
import { RealtimeRequestError } from "@spy4x/realtime"
import { DEFAULT_TAG_COLOR, TAG_NAME_MAX_LENGTH, type TagColor } from "@domain/tags"
import type { Message } from "@ui/shell/message.ts"
import { apiAsUser } from "./realtime-call.ts"
import { sentVersion } from "./sent-version.ts"
import { describeMessage, refusedField } from "../i18n.ts"
import { isProxyAnswer, isRefusal, isUnreachable, ReadRefused } from "@spy4x/realtime/read-cache"
import { callCommand, callQuery, currentLayer, offlineTags, socketAvailable } from "../modules.ts"
import { isBusy } from "./while-busy.ts"
import { uuidV7 } from "@spy4x/platform/universal/uuid"

/** A tag as the API sends it: dates are ISO strings, the sequence a decimal string. */
export interface TagItem {
  id: string
  groupId: string
  name: string
  color: TagColor
  version: number
  changeSequence: string
  createdByUserId: number | null
  updatedByUserId: number | null
  createdAt: string
  updatedAt: string
  /**
   * How many live notes carry the tag. The list read sends it; a create or save does not, so the
   * store keeps the count it had (0 for a new tag).
   */
  noteCount?: number
}

/** The tags list together with whether its counts came from the server or a saved window. */
export interface TagList {
  tags: TagItem[]
  /** Set when the device keeps only a window of notes: `online` for server counts, `saved` for local. */
  windowState?: "saved" | "online"
}

/** What the tags store needs from the outside. Injected so tests need no network. */
export interface TagsDependencies {
  /** Reads a group's tags, over REST: the same read at start-up and after a push. */
  fetchList(groupId: string, allowCached?: boolean, refreshId?: object): Promise<TagItem[]>
  /** Reads a group's tags along with whether counts reflect the whole group or only saved notes. */
  fetchWindowedList?(groupId: string, allowCached?: boolean, refreshId?: object): Promise<TagList>
  create(input: { groupId: string; id: string; name: string; color: TagColor }): Promise<
    { tag: TagItem }
  >
  update(
    input: { groupId: string; id: string; name: string; color: TagColor; version: number },
  ): Promise<{ tag: TagItem }>
  delete(input: { groupId: string; id: string; version: number }): Promise<unknown>
  newId(): string
  /** What the device already holds of a group's tags, shown before the read answers. */
  readLocal?(groupId: string): Promise<readonly TagItem[]>
  /**
   * The row as the server last answered it, or undefined while a write of it still waits on this
   * device.
   */
  readSent?(groupId: string, id: string): Promise<TagItem | undefined>
}

/**
 * What the store says went wrong, as keys of the `app` catalog: the screen shows each in the
 * person's language (`libs/ui/shell/message.ts`).
 */
export const TAG_MESSAGES = {
  nameRequired: `TagMessages.nameRequired`,
  nameTaken: `TagMessages.nameTaken`,
  conflict: `TagMessages.conflict`,
  gone: `TagMessages.gone`,
  load: `TagMessages.load`,
  create: `TagMessages.create`,
  save: `TagMessages.save`,
  delete: `TagMessages.delete`,
} as const

/** The state of the tag editor: the tag being created or edited, or none. */
export interface TagForm {
  /** `null` creates a tag; an id edits that tag. */
  id: string | null
  name: string
  color: TagColor
  version: number
  /** The name and colour as saved (or a new tag's defaults): what "unsaved" compares against. */
  base: { name: string; color: TagColor }
}

/** The error text of a form: for the name, or for the whole form. */
export interface TagFormErrors {
  name: Message | null
  form: Message | null
}

const NO_ERRORS: TagFormErrors = { name: null, form: null }

/** The tag code of a refused call (`TAG_NAME_TAKEN`, `VERSION_CONFLICT`...), or `null`. */
function tagCode(error: unknown): string | null {
  if (!(error instanceof RealtimeRequestError)) return null
  const code = (error.details as { code?: unknown } | undefined)?.code
  return typeof code === "string" ? code : null
}

/** The editor's state for `tag` as saved. */
function toForm(tag: TagItem): TagForm {
  const base = { name: tag.name, color: tag.color }
  return { id: tag.id, ...base, version: tag.version, base }
}

/**
 * The tags of one group: the list, and the one editor (create or edit) the tag pages open.
 * Notes read it for their picker, their chips and their filter, so it is a store of its own, and
 * it follows the notes' rules: a full read of the server's answer, with the device's copy and the
 * queued writes shown meanwhile.
 */
export function createTagsStore(dependencies: TagsDependencies) {
  const groupId = signal<string | null>(null)
  const tags = signal<readonly TagItem[]>([])
  const windowState = signal<TagList["windowState"]>(undefined)
  const loading = signal(false)
  const listError = signal<Message | null>(null)
  /** The list error set by a failed `open()`, so a later `refresh()` clears it without hiding a delete refusal. */
  let loadError: Message | null = null
  const form = signal<TagForm | null>(null)
  const formErrors = signal<TagFormErrors>(NO_ERRORS)
  const saving = signal(false)
  const deleting = signal<string | null>(null)
  /** Counts group changes: an answer that was asked in an earlier one is dropped. */
  let session = 0
  // A lost reply may have left this exact create on the server.
  let pendingCreate: Parameters<TagsDependencies["create"]>[0] | null = null
  /** The tag by id, for the chips a note shows. */
  const byId = computed(() => new Map(tags.value.map((tag) => [tag.id, tag])))
  /** The person changed the name or the colour, and no save has taken it yet. */
  const unsaved = computed(() => {
    const current = form.value
    if (!current) return false
    return current.name !== current.base.name || current.color !== current.base.color
  })
  let inFlight: Promise<void> | null = null
  let queued: { read: Promise<void>; refreshId?: object } | null = null
  let readGeneration = 0

  function start(allowCached = false, refreshId?: object): Promise<void> {
    const forGroup = groupId.value
    if (!forGroup) return Promise.resolve()
    loading.value = true
    const mine = ++readGeneration
    const request = dependencies.fetchWindowedList
      ? dependencies.fetchWindowedList(forGroup, allowCached, refreshId)
      : dependencies.fetchList(forGroup, allowCached, refreshId).then((all): TagList => ({
        tags: all,
      }))
    const read = request.then((result) => {
      // The person may have opened another group or started a newer read meanwhile.
      if (mine === readGeneration && groupId.value === forGroup) {
        tags.value = result.tags
        windowState.value = result.windowState
        if (listError.value === loadError) {
          listError.value = null
          loadError = null
        }
      }
    }, async (error) => {
      if (mine === readGeneration && groupId.value === forGroup) {
        if (isRefusal(error)) {
          windowState.value = undefined
          tags.value = []
        } else if (
          windowState.value === "online" &&
          (isUnreachable(error) || isProxyAnswer(error) || isBusy(error))
        ) {
          const local = await dependencies.readLocal?.(forGroup)
          if (mine === readGeneration && groupId.value === forGroup) {
            if (local) tags.value = local
            windowState.value = "saved"
          }
        }
      }
      throw error
    }).finally(() => {
      // A read of a group closed meanwhile leaves the open group's read alone.
      if (inFlight !== read) return
      inFlight = null
      loading.value = false
    })
    inFlight = read
    return read
  }

  /** Reads the open group's tags again; exactly one more read is queued behind a running one. */
  function refresh(refreshId?: object): Promise<void> {
    // A silent socket must not hold the saved copy behind a server read.
    if (inFlight && windowState.value && globalThis.navigator?.onLine === false) {
      return start(false, refreshId)
    }
    if (!inFlight) return start(false, refreshId)
    if (queued) {
      // The sibling list may already have pulled for the older hint.
      queued.refreshId = refreshId
      return queued.read
    }
    const forGroup = groupId.value
    // A group switch meanwhile empties the queue; this read then belongs to a closed group and
    // leaves the new group's queue and reads alone.
    const own: Promise<void> = inFlight.catch(() => {}).then(() => {
      if (queued?.read !== own) return
      const latest = queued.refreshId
      queued = null
      if (groupId.value === forGroup) return start(false, latest)
    })
    queued = { read: own, refreshId }
    return own
  }

  /** Shows what the device holds while the read runs, unless the read answered first. */
  async function showLocal(forGroup: string): Promise<void> {
    const local = await dependencies.readLocal?.(forGroup).catch(() => undefined)
    if (local && groupId.value === forGroup && loading.value && tags.value.length === 0) {
      tags.value = local
    }
  }

  /** Shows a group's tags. Opening the group already open does nothing. */
  async function open(nextGroupId: string): Promise<void> {
    if (groupId.value === nextGroupId) return
    switchGroup(nextGroupId)
    void showLocal(nextGroupId)
    listError.value = null
    try {
      // Opening a group may show cached data. A sync refresh must reach the server.
      await start(true)
    } catch (cause) {
      // A failed read of a group closed meanwhile is not the open group's failure.
      if (groupId.value === nextGroupId) {
        loadError = describeMessage(cause, TAG_MESSAGES.load)
        listError.value = loadError
      }
    }
  }

  /**
   * Opens the editor to create a tag. What the person typed into an earlier create form stays, as
   * a note's draft does; an edit form is replaced. `name`, given, replaces the typed name, as the
   * palette's `New tag: "…"` does; the colour picked earlier stays.
   */
  function startCreate(name?: string): void {
    const current = form.value
    if (current?.id === null) {
      if (name === undefined) return
      form.value = { ...current, name }
      formErrors.value = NO_ERRORS
      return
    }
    const base = { name: "", color: DEFAULT_TAG_COLOR }
    form.value = { id: null, ...base, name: name ?? "", version: 0, base }
    formErrors.value = NO_ERRORS
  }

  /**
   * Opens the editor of a tag, from the tag as the list holds it. A form already open on this tag
   * with unsaved changes is kept; otherwise it follows the tag, so a change that arrives while the
   * person only looks is shown.
   */
  function startEdit(id: string): void {
    const tag = byId.value.get(id)
    if (!tag) return
    if (form.value?.id === id && unsaved.value) return
    const same = form.value?.id === id
    pendingCreate = null
    form.value = toForm(tag)
    if (!same) formErrors.value = NO_ERRORS
  }

  function change(next: TagForm): void {
    form.value = next
  }

  /** Puts the edited tag's fields back to the last saved values. */
  function revert(): void {
    const current = form.value
    if (!current) return
    pendingCreate = null
    form.value = { ...current, ...current.base }
    formErrors.value = NO_ERRORS
  }

  /** Drops the editor and what was typed into it. */
  function closeForm(): void {
    pendingCreate = null
    form.value = null
    formErrors.value = NO_ERRORS
  }

  /**
   * Saves the editor: creates or updates. Resolves the tag as saved, after which the editor holds
   * that tag with nothing unsaved; `null` when it was refused or failed. A tag that moved on is
   * read again and shown as it is now, with a message; a tag that is gone closes the editor.
   */
  async function save(): Promise<TagItem | null> {
    const forGroup = groupId.value
    const current = form.value
    if (!forGroup || !current || saving.value) return null
    const name = current.name.trim().slice(0, TAG_NAME_MAX_LENGTH)
    if (!name) {
      formErrors.value = { name: TAG_MESSAGES.nameRequired, form: null }
      return null
    }
    saving.value = true
    formErrors.value = NO_ERRORS
    const mine = session
    try {
      const input = { groupId: forGroup, name, color: current.color }
      let tag: TagItem
      if (current.id === null) {
        if (pendingCreate?.name !== name || pendingCreate.color !== current.color) {
          pendingCreate = { ...input, id: dependencies.newId() }
        }
        tag = (await dependencies.create(pendingCreate)).tag
      } else {
        const version = await sentVersion(
          current.version,
          dependencies.readSent?.(forGroup, current.id),
          (row) => row.name === current.base.name && row.color === current.base.color,
        )
        tag = (await dependencies.update({ ...input, id: current.id, version })).tag
      }
      if (mine !== session) return null
      pendingCreate = null
      const known = byId.value.get(tag.id)?.noteCount ?? (current.id === null ? 0 : undefined)
      const saved = known === undefined ? tag : { ...tag, noteCount: known }
      tags.value = sorted([saved, ...tags.value.filter((existing) => existing.id !== tag.id)])
      if (form.value?.id === current.id) form.value = toForm(saved)
      // The list's message was about an earlier change; this one went through.
      listError.value = null
      return saved
    } catch (cause) {
      if (mine !== session) return null
      const code = tagCode(cause)
      const conflicted = code === "VERSION_CONFLICT" || code === "TAG_NOT_FOUND"
      // Saving would write over the other change: read the latest and show it instead of what
      // was typed. A deleted tag leaves the list, and the editor says so.
      if (conflicted) await refresh().catch(() => {})
      // The person may have left the group meanwhile, or opened another tag's form.
      if (mine !== session || form.value?.id !== current.id) return null
      if (code === "TAG_NAME_TAKEN") {
        formErrors.value = { name: TAG_MESSAGES.nameTaken, form: null }
      } else if (conflicted) {
        const latest = current.id === null ? undefined : byId.value.get(current.id)
        form.value = latest ? toForm(latest) : null
        formErrors.value = {
          name: null,
          form: latest && code === "VERSION_CONFLICT" ? TAG_MESSAGES.conflict : TAG_MESSAGES.gone,
        }
      } else {
        const name = refusedField(cause, "name")
        formErrors.value = {
          name,
          form: name
            ? null
            : describeMessage(cause, current.id === null ? TAG_MESSAGES.create : TAG_MESSAGES.save),
        }
      }
      return null
    } finally {
      if (mine === session) saving.value = false
    }
  }

  /** Deletes a tag at the version the person saw. Its notes keep everything else. */
  async function remove(id: string): Promise<boolean> {
    const forGroup = groupId.value
    const tag = byId.value.get(id)
    if (!forGroup || !tag || deleting.value) return false
    deleting.value = id
    listError.value = null
    const mine = session
    try {
      const version = await sentVersion(
        tag.version,
        dependencies.readSent?.(forGroup, id),
        (row) => row.name === tag.name && row.color === tag.color,
      )
      await dependencies.delete({ groupId: forGroup, id, version })
      if (mine !== session) return false
      tags.value = tags.value.filter((existing) => existing.id !== id)
      if (form.value?.id === id) closeForm()
      return true
    } catch (cause) {
      if (mine !== session) return false
      const code = tagCode(cause)
      listError.value = code === "VERSION_CONFLICT"
        ? TAG_MESSAGES.conflict
        : code === "TAG_NOT_FOUND"
        ? TAG_MESSAGES.gone
        : describeMessage(cause, TAG_MESSAGES.delete)
      if (code === "VERSION_CONFLICT" || code === "TAG_NOT_FOUND") await refresh().catch(() => {})
      return false
    } finally {
      if (mine === session) deleting.value = null
    }
  }

  function reset(): void {
    switchGroup(null)
  }

  /** A group switch keeps the typed create fields. Signing out forgets the whole draft. */
  function switchGroup(nextGroupId: string | null): void {
    session++
    readGeneration++
    pendingCreate = null
    groupId.value = nextGroupId
    tags.value = []
    windowState.value = undefined
    loading.value = false
    listError.value = null
    loadError = null
    if (nextGroupId === null || form.value?.id !== null) form.value = null
    formErrors.value = NO_ERRORS
    saving.value = false
    deleting.value = null
    inFlight = null
    queued = null
  }

  return {
    groupId,
    tags,
    windowState,
    byId,
    loading,
    listError,
    form,
    formErrors,
    saving,
    deleting,
    unsaved,
    open,
    refresh,
    startCreate,
    startEdit,
    change,
    revert,
    closeForm,
    save,
    remove,
    reset,
  }
}

function sorted(all: TagItem[]): TagItem[] {
  return all.sort((a, b) =>
    a.name.toLowerCase().localeCompare(b.name.toLowerCase()) || a.id.localeCompare(b.id)
  )
}

/** Read over the open socket or REST. Writes always use the calls port. */
export const onlineTags: TagsDependencies = {
  async fetchList(groupId) {
    if (socketAvailable()) {
      const { tags } = await callQuery<{ tags: TagItem[] }>(`tag.list`, { groupId })
      return tags
    }
    const result = await apiAsUser<{ tags: TagItem[] }>(`/api/groups/${groupId}/tags`)
    if (!result.ok) throw new ReadRefused(result.error.message, result.status, result.error.reason)
    return result.data.tags
  },
  create: (input) => callCommand("tag.create", input),
  update: (input) => callCommand("tag.update", input),
  delete: (input) => callCommand("tag.delete", input),
  newId: () => uuidV7(),
}

/** The page's own store: with the offline layer running, served from the device and queued offline. */
export const tagsStore = createTagsStore(offlineTags(onlineTags, currentLayer))
