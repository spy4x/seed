import { computed, signal } from "@preact/signals"
import { RealtimeRequestError } from "@spy4x/realtime"
import { formatBytes } from "@spy4x/platform/universal/format-number"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { type PlanRefusal, PLANS, readPlanRefusal } from "@domain/billing"
import {
  type Attachment,
  ATTACHMENT_TYPES,
  type AttachmentListResult,
  type AttachmentUsage,
  type SignedAttachmentUpload,
} from "@domain/attachments"
import type { KeyedMessage, Message } from "@ui/shell/message.ts"
import { describeMessage, viewOnlyRefusal } from "../i18n.ts"
import { callCommand, callQuery, canCall, currentLayer } from "../modules.ts"
import { preferencesState } from "./preferences.ts"

/** Where a row stands: the same words as preact-ui's `AttachmentList`. */
export type AttachmentRowStatus = "uploading" | "waiting" | "checking" | "failed" | "ready"

/** One row of the record's files, in the shape preact-ui's `AttachmentList` draws. */
export interface AttachmentRow {
  /**
   * The row's id, which never changes: the file's id for a file read from the server, a local id
   * for one chosen here, kept after its confirm so the row is not drawn anew and keeps focus.
   */
  id: string
  /** The stored file's id, once the server confirmed it. */
  fileId?: string
  name: string
  size: number
  type: string
  status: AttachmentRowStatus
  /** 0 to 100 while uploading. */
  progress?: number
  /** A short-lived link to an image, for its thumbnail and the lightbox. */
  src?: string
  thumbnailSrc?: string
  /** Why the upload failed, in the danger tone. */
  error?: Message
  /** Who attached a confirmed file: `null` for a former member, absent before it is confirmed. */
  createdByUserId?: number | null
}

/** What the store calls; tests pass fakes, the app passes {@link attachmentCalls}. */
export interface AttachmentDependencies {
  list(input: { groupId: string; recordId: string }): Promise<AttachmentListResult>
  sign(input: {
    groupId: string
    recordId: string
    name: string
    contentType: string
    size: number
  }): Promise<SignedAttachmentUpload>
  /** PUTs the file to the signed URL, reporting progress from 0 to 100; rejects on failure. */
  put(
    upload: SignedAttachmentUpload,
    file: Blob,
    onProgress: (percent: number) => void,
    signal: AbortSignal,
  ): Promise<void>
  confirm(input: { groupId: string; id: string }): Promise<{ attachment: Attachment }>
  /** Drops a signed upload that will not be confirmed, so it stops counting as waiting. */
  cancel(input: { groupId: string; id: string }): Promise<unknown>
  remove(input: { groupId: string; id: string }): Promise<unknown>
  download(input: { groupId: string; id: string }): Promise<{ url: string }>
  /** Whether a call made now reaches the server. */
  canCall(): boolean
  /**
   * Whether the record's create still waits in its offline queue: the server does not have the
   * record yet, so a file signed for it now would be refused.
   */
  recordQueued(recordId: string): boolean
  /** The locale sizes are written in: the one the person's dates follow. */
  locale(): string
}

/** The rules a browser checks before anything is sent; the server checks them again. */
const DEFAULT_RULES = PLANS[0].attachments

const TYPES: readonly string[] = ATTACHMENT_TYPES

/**
 * "invoice.pdf is not really a PDF", by what the file claims to be: keys of the `app` catalog, one
 * whole sentence each.
 */
const NOT_REALLY: Record<string, string> = {
  "application/pdf": `AttachmentMessages.notReallyPdf`,
  "image/jpeg": `AttachmentMessages.notReallyJpeg`,
  "image/png": `AttachmentMessages.notReallyPng`,
  "image/webp": `AttachmentMessages.notReallyWebp`,
  "image/gif": `AttachmentMessages.notReallyGif`,
}

/** The upload failed, for no reason the API named; a key of the `app` catalog. */
const UPLOAD_FAILED = `AttachmentMessages.uploadFailed`

/** The download link could not be made; a key of the `app` catalog. */
const LINK_EXPIRED = `AttachmentMessages.linkExpired`

/**
 * The sentence the screen shows for a file the server refused, by the API's code. `recordFull` is
 * the key of the sentence for a record that holds all the files it may.
 */
function refusalOf(
  error: unknown,
  name: string,
  size: number,
  locale: string,
  recordFull: string,
): Message {
  const details = error instanceof RealtimeRequestError
    ? error.details as { code?: unknown; limit?: unknown } | undefined
    : undefined
  const limit = typeof details?.limit === `number` ? details.limit : null
  switch (details?.code) {
    case `FILE_TYPE`:
      return typeError(name)
    case `FILE_TOO_LARGE`:
      return sizeError(name, size, limit ?? DEFAULT_RULES.maxFileBytes, locale)
    case `RECORD_FULL`:
      return {
        key: recordFull,
        values: { count: limit ?? DEFAULT_RULES.maxPerRecord, name },
      }
    case `UPLOADS_PENDING`:
      return { key: `AttachmentMessages.pending`, values: { name } }
    case `UPLOAD_BUDGET`:
      return { key: `AttachmentMessages.budget`, values: { name } }
  }
  return describeMessage(
    error,
    error instanceof Error && error.message ? { text: error.message } : { key: UPLOAD_FAILED },
  )
}

function typeError(name: string): KeyedMessage {
  return { key: `AttachmentMessages.type`, values: { name } }
}

function sizeError(name: string, size: number, max: number, locale: string): KeyedMessage {
  return {
    key: `AttachmentMessages.size`,
    values: { name, size: formatBytes(size, locale), max: formatBytes(max, locale) },
  }
}

/** A confirmed file as a row. */
function readyRow(attachment: Attachment): AttachmentRow {
  return {
    id: attachment.id,
    fileId: attachment.id,
    name: attachment.name,
    size: attachment.size,
    type: attachment.contentType,
    status: `ready`,
    createdByUserId: attachment.createdByUserId,
  }
}

/** Whether a row takes one of the record's places: every one but a failed upload. */
const takesPlace = (row: AttachmentRow) => row.status !== `failed`

/** What a record kind words its own way; the note's sentence is the default. */
export interface AttachmentsStoreOptions {
  /**
   * The `app` catalog key of "A note can hold up to {count} files. {name} wasn't attached.", for
   * the server's `RECORD_FULL`: `AttachmentMessages.noteFull` when left out.
   */
  recordFull?: string
}

/**
 * The files of the record that is open (a note, or a product's own record kind): its rows, the
 * group's room and the uploads in flight.
 *
 * An upload is signed, PUT straight to the store with its progress, then confirmed, which checks
 * the stored bytes and the group's caps on the server. A file chosen on a record not created yet,
 * or while the page has no network, waits; {@link AttachmentsStore.flush} sends what waits once the
 * record exists, its create has left its queue and the network is back. The browser refuses a
 * type, a size or a full record before anything is sent, with the sentence the server would give.
 *
 * It holds one record: an answer for a record the page has left is dropped.
 */
export function createAttachmentsStore(
  dependencies: AttachmentDependencies,
  options: AttachmentsStoreOptions = {},
) {
  const recordFull = options.recordFull ?? `AttachmentMessages.noteFull`
  const groupId = signal<string | null>(null)
  const recordId = signal<string | null>(null)
  const rows = signal<readonly AttachmentRow[]>([])
  const usage = signal<AttachmentUsage | null>(null)
  const loading = signal(false)
  const error = signal<Message | null>(null)
  /** Files refused before upload, one sentence each; cleared by the next choice. */
  const refusals = signal<readonly Message[]>([])
  /** The group's plan refused a file: the notice to show, or `null`. */
  const plan = signal<PlanRefusal | null>(null)
  /** Some file is not on the server yet: leaving the page now would lose it. */
  const unsent = computed(() => rows.value.some((row) => row.status !== `ready`))
  const files = new Map<string, File>()
  const aborts = new Map<string, AbortController>()
  /** The signed upload of each row that has one and is not confirmed yet. */
  const signedUploads = new Map<string, string>()
  const removed = new Set<string>()
  // Keep the same baseline across failed reads. Uploads confirmed since then can be
  // missing from a retry's snapshot even though their rows are already ready.
  let beforeRead = new Set<string>()
  let opened = 0
  let opening: Promise<void> | null = null
  /** The record {@link created} just named: the page that opens it next keeps its uploads. */
  let adopted: string | null = null

  const update = (id: string, change: Partial<AttachmentRow>) => {
    rows.value = rows.value.map((row) => row.id === id ? { ...row, ...change } : row)
  }
  /** Tells the server a row's signed upload will not be confirmed. */
  const release = (id: string) => {
    const upload = signedUploads.get(id)
    const group = groupId.value
    signedUploads.delete(id)
    if (upload === undefined || group === null) return
    // A cancel that does not arrive costs nothing: the upload stops counting as waiting once its
    // URL has expired.
    void dependencies.cancel({ groupId: group, id: upload }).catch(() => undefined)
  }
  const drop = (id: string) => {
    rows.value = rows.value.filter((row) => row.id !== id)
    files.delete(id)
    aborts.get(id)?.abort()
    aborts.delete(id)
    release(id)
  }
  const isCurrent = (read: number) => read === opened

  /** Fetches a link to every image row that has none, for its thumbnail. */
  async function linkImages(read: number, group: string): Promise<void> {
    const images = rows.value.filter((row) =>
      row.status === `ready` && row.type.startsWith(`image/`) && !row.src
    )
    await Promise.all(images.map(async (row) => {
      try {
        const { url } = await dependencies.download({ groupId: group, id: row.fileId ?? row.id })
        if (isCurrent(read)) update(row.id, { src: url, thumbnailSrc: url })
      } catch {
        // The row stays without its thumbnail; its menu can still download it.
      }
    }))
  }

  /** Shows the files of `record` in `group`, or none for a record not created yet (`null`). */
  async function open(group: string, record: string | null): Promise<void> {
    const keep = record !== null && record === adopted && group === groupId.value
    adopted = null
    if (keep) return
    const read = ++opened
    for (const row of rows.value) drop(row.id)
    removed.clear()
    groupId.value = group
    recordId.value = record
    rows.value = []
    usage.value = null
    error.value = null
    refusals.value = []
    plan.value = null
    loading.value = false
    opening = null
    if (record === null) return
    opening = load(read, group, record)
    await opening
    if (!isCurrent(read)) return
    opening = null
    await sendWaiting()
  }

  /** Merge the list with files chosen or confirmed while the request was outstanding. */
  async function load(read: number, group: string, record: string): Promise<void> {
    if (!error.value) {
      beforeRead = new Set(rows.value.filter((row) => row.status === `ready`).map((row) => row.id))
    }
    loading.value = true
    try {
      const result = await dependencies.list({ groupId: group, recordId: record })
      if (!isCurrent(read)) return
      const listed = new Map(result.attachments.map((file) => [file.id, readyRow(file)]))
      const room = { ...result.usage }
      // A pending list can include a file cancelled or removed after its snapshot.
      for (const id of removed) {
        const file = listed.get(id)
        if (!file) continue
        listed.delete(id)
        room.files--
        room.bytes -= file.size
      }
      removed.clear()
      const local = rows.value.flatMap((row) => {
        // The list can see a confirmed upload before its reply reaches this page.
        const signed = signedUploads.get(row.id)
        const confirmed = signed && listed.get(signed)
        if (confirmed) {
          listed.delete(signed)
          finish(row.id)
          return { ...confirmed, id: row.id }
        }
        if (row.fileId && !listed.delete(row.fileId)) {
          if (beforeRead.has(row.id)) return []
          room.files++
          room.bytes += row.size
        }
        return row
      })
      rows.value = [...listed.values(), ...local]
      usage.value = room
      error.value = null
      void linkImages(read, group)
    } catch (cause) {
      if (!isCurrent(read)) return
      error.value = describeMessage(
        cause,
        cause instanceof Error && cause.message
          ? { text: cause.message }
          : { key: `AttachmentMessages.load` },
      )
    } finally {
      if (isCurrent(read)) loading.value = false
    }
  }

  /**
   * The new record the open page made was created as `record`: the files chosen for it upload now.
   * Its group's room is read too, for the quota line.
   */
  async function created(record: string): Promise<void> {
    const group = groupId.value
    if (recordId.value !== null || group === null) return
    const read = opened
    recordId.value = record
    adopted = record
    const flushed = sendWaiting()
    try {
      const result = await dependencies.list({ groupId: group, recordId: record })
      if (isCurrent(read) && usage.value === null) usage.value = result.usage
    } catch {
      // The quota line waits for the next reconnect or open.
    }
    await flushed
  }

  /**
   * Adds the chosen files: each one the rules refuse is named in {@link refusals}, the rest upload
   * now or wait.
   */
  function add(chosen: readonly File[]): void {
    const rules = usage.value ?? DEFAULT_RULES
    const problems: Message[] = []
    const overflow: string[] = []
    let places = rules.maxPerRecord - rows.value.filter(takesPlace).length
    plan.value = null
    for (const file of chosen) {
      if (!TYPES.includes(file.type)) problems.push(typeError(file.name))
      else if (file.size > rules.maxFileBytes || file.size < 1) {
        problems.push(sizeError(file.name, file.size, rules.maxFileBytes, dependencies.locale()))
      } else if (places <= 0) overflow.push(file.name)
      else {
        places--
        const id = uuidV7()
        files.set(id, file)
        rows.value = [...rows.value, {
          id,
          name: file.name,
          size: file.size,
          type: file.type,
          status: `waiting`,
        }]
      }
    }
    if (overflow.length > 0) {
      problems.push({
        key: `AttachmentMessages.overflow`,
        values: { count: overflow.length, max: rules.maxPerRecord, names: overflow.join(`, `) },
      })
    }
    refusals.value = problems
    void sendWaiting()
  }

  /** Reconnect refreshes a loaded list. Queue changes and Try again only retry a failed read. */
  async function flush(reason?: `online`): Promise<void> {
    const read = opened
    const group = groupId.value
    const record = recordId.value
    if (group === null || record === null || !dependencies.canCall()) return
    const sending = sendWaiting()
    const refresh = reason === `online` && !opening
    if (opening) await opening
    if (isCurrent(read) && (refresh || error.value) && !loading.value && dependencies.canCall()) {
      await load(read, group, record)
    }
    await sending
  }

  /**
   * Uploads every waiting file, once the record exists, its create is no longer queued and the
   * page can reach the server.
   */
  async function sendWaiting(): Promise<void> {
    if (recordId.value === null || !dependencies.canCall()) return
    const waiting = rows.value.filter((row) => row.status === `waiting`)
    await Promise.all(waiting.map((row) => upload(row.id)))
  }

  /** The list or the confirm reply has accounted for this upload. */
  function finish(id: string): void {
    files.delete(id)
    aborts.delete(id)
    signedUploads.delete(id)
  }

  /** Sends one waiting or failed row: sign, PUT with progress, confirm. */
  async function upload(id: string): Promise<void> {
    const file = files.get(id)
    const group = groupId.value
    const record = recordId.value
    const read = opened
    if (!file || group === null || record === null) return
    // The server has no record to attach to before its queued create is sent: the file waits, and
    // the next flush (the page runs one on every change to the queue) sends it.
    if (dependencies.recordQueued(record)) {
      return update(id, { status: `waiting`, error: undefined })
    }
    // A retry signs anew: the failed try's upload is let go first.
    release(id)
    const abort = new AbortController()
    aborts.set(id, abort)
    update(id, { status: `uploading`, progress: 0, error: undefined })
    try {
      const signed = await dependencies.sign({
        groupId: group,
        recordId: record,
        name: file.name,
        contentType: file.type,
        size: file.size,
      })
      if (abort.signal.aborted) {
        // Cancelled while it was being signed: no PUT, and the server lets the upload go.
        void dependencies.cancel({ groupId: group, id: signed.id }).catch(() => undefined)
        return
      }
      signedUploads.set(id, signed.id)
      await dependencies.put(signed, file, (progress) => {
        if (isCurrent(read)) update(id, { progress })
      }, abort.signal)
      if (!isCurrent(read) || abort.signal.aborted) return
      update(id, { status: `checking`, progress: undefined })
      const { attachment } = await dependencies.confirm({ groupId: group, id: signed.id })
      if (abort.signal.aborted) {
        // Cancelled during the check, after the server took the confirm: the file it stored goes.
        void dependencies.remove({ groupId: group, id: attachment.id }).catch(() => undefined)
        return
      }
      if (!isCurrent(read) || !files.has(id)) return
      finish(id)
      rows.value = rows.value.map((row) => row.id === id ? { ...readyRow(attachment), id } : row)
      if (usage.value) {
        usage.value = {
          ...usage.value,
          files: usage.value.files + 1,
          bytes: usage.value.bytes + attachment.size,
        }
      }
      void linkImages(read, group)
    } catch (cause) {
      if (!isCurrent(read) || abort.signal.aborted || !files.has(id)) return
      const refusal = cause instanceof RealtimeRequestError ? readPlanRefusal(cause.details) : null
      if (refusal) {
        plan.value = refusal
        drop(id)
        return
      }
      const code = cause instanceof RealtimeRequestError
        ? (cause.details as { code?: unknown } | undefined)?.code
        : undefined
      if (code === `FILE_CONTENT`) {
        refusals.value = [
          ...refusals.value,
          NOT_REALLY[file.type]
            ? { key: NOT_REALLY[file.type], values: { name: file.name } }
            : typeError(file.name),
        ]
        drop(id)
        return
      }
      update(id, {
        status: `failed`,
        progress: undefined,
        error: cause instanceof RealtimeRequestError
          ? refusalOf(cause, file.name, file.size, dependencies.locale(), recordFull)
          : undefined,
      })
    }
  }

  /** Stops an upload in flight, or forgets a waiting or failed file. Nothing is kept of it. */
  function cancel(id: string): void {
    const row = rows.value.find((item) => item.id === id)
    const signed = signedUploads.get(id)
    if (signed && row?.status === `checking` && (loading.value || error.value)) removed.add(signed)
    if (row && row.status !== `ready`) drop(id)
  }

  /** Sends a failed row again. */
  function retry(id: string): Promise<void> {
    const row = rows.value.find((item) => item.id === id)
    return row?.status === `failed` ? upload(id) : Promise.resolve()
  }

  /**
   * Removes a confirmed file for everyone in the group. Returns `null`, or the sentence to show
   * when the server could not be reached or refused.
   */
  async function remove(id: string): Promise<Message | null> {
    const read = opened
    const row = rows.value.find((item) => item.id === id)
    const group = groupId.value
    if (!row || row.status !== `ready` || group === null) return null
    try {
      await dependencies.remove({ groupId: group, id: row.fileId ?? id })
    } catch (cause) {
      if (!isCurrent(read)) return null
      const code = cause instanceof RealtimeRequestError
        ? (cause.details as { code?: unknown } | undefined)?.code
        : undefined
      // Someone else removed it a moment ago: the row goes all the same.
      if (code !== `ATTACHMENT_NOT_FOUND`) {
        return viewOnlyRefusal(cause) ??
          { key: `AttachmentMessages.remove`, values: { name: row.name } }
      }
    }
    // A refresh may already have dropped the row and accounted for the freed space.
    if (!isCurrent(read) || !rows.value.some((item) => item.id === id)) return null
    if (loading.value) removed.add(row.fileId ?? id)
    drop(id)
    if (usage.value) {
      usage.value = {
        ...usage.value,
        files: Math.max(0, usage.value.files - 1),
        bytes: Math.max(0, usage.value.bytes - row.size),
      }
    }
    return null
  }

  /**
   * A fresh five-minute link to a confirmed file. Throws an `Error` whose message the screen shows.
   */
  async function link(id: string): Promise<string> {
    const group = groupId.value
    const row = rows.value.find((item) => item.id === id)
    if (group === null) throw new Error(LINK_EXPIRED)
    try {
      return (await dependencies.download({ groupId: group, id: row?.fileId ?? id })).url
    } catch {
      throw new Error(LINK_EXPIRED)
    }
  }

  return {
    groupId,
    recordId,
    rows,
    usage,
    loading,
    error,
    refusals,
    plan,
    unsent,
    open,
    created,
    add,
    flush,
    cancel,
    retry,
    remove,
    link,
  }
}

export type AttachmentsStore = ReturnType<typeof createAttachmentsStore>

/**
 * PUTs `file` to a signed URL with `XMLHttpRequest`, the one browser API that reports upload
 * progress. Rejects on a network failure, an answer other than 2xx, or `signal`.
 */
export function putWithProgress(
  upload: SignedAttachmentUpload,
  file: Blob,
  onProgress: (percent: number) => void,
  signal: AbortSignal,
): Promise<void> {
  if (signal.aborted) {
    return Promise.reject(new DOMException(`Upload canceled`, `AbortError`))
  }
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest()
    const abort = () => request.abort()
    const done = (finish: () => void) => {
      signal.removeEventListener(`abort`, abort)
      finish()
    }
    request.open(`PUT`, upload.url)
    request.setRequestHeader(`content-type`, upload.headers[`content-type`])
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100))
    }
    request.onload = () =>
      done(() =>
        request.status >= 200 && request.status < 300 ? resolve() : reject(new Error(UPLOAD_FAILED))
      )
    request.onerror = () => done(() => reject(new Error(UPLOAD_FAILED)))
    request.onabort = () => done(() => reject(new DOMException(`Upload canceled`, `AbortError`)))
    signal.addEventListener(`abort`, abort, { once: true })
    request.send(file)
  })
}

/**
 * A record kind's attachment operations, as the server registers them: the note's are
 * `{ prefix: "attachment", recordField: "noteId" }` (`libs/server/notes/attachment-kind.ts`).
 */
export interface AttachmentKind {
  /** The operations' prefix: `attachment` for `attachment.list`. */
  prefix: string
  /** The payload field that names the record in `list` and `sign`: `noteId`. */
  recordField: string
  /**
   * Whether the record's create still waits in its offline queue; a kind with no queue leaves it
   * out, and its records are never queued.
   */
  recordQueued?: (recordId: string) => boolean
}

/** How {@link attachmentCalls} reaches the server; tests pass one that records the calls. */
export interface AttachmentCallPort {
  query<T>(name: string, payload: unknown): Promise<T>
  command<T>(name: string, payload: unknown): Promise<T>
}

const APP_PORT: AttachmentCallPort = { query: callQuery, command: callCommand }

/**
 * A kind's attachment operations over the app's calls port, and the browser's PUT: `recordId` goes
 * out as the kind's own record field.
 */
export function attachmentCalls(
  { prefix, recordField, recordQueued = () => false }: AttachmentKind,
  port: AttachmentCallPort = APP_PORT,
): AttachmentDependencies {
  return {
    list: ({ recordId, ...input }) =>
      port.query(`${prefix}.list`, { ...input, [recordField]: recordId }),
    sign: ({ recordId, ...input }) =>
      port.command(`${prefix}.sign`, { ...input, [recordField]: recordId }),
    put: putWithProgress,
    confirm: (input) => port.command(`${prefix}.confirm`, input),
    cancel: (input) => port.command(`${prefix}.cancel`, input),
    remove: (input) => port.command(`${prefix}.remove`, input),
    download: (input) => port.query(`${prefix}.download`, input),
    canCall,
    recordQueued,
    locale: () => preferencesState.format.peek().locale,
  }
}

/** The files of the note the page shows. */
export const noteAttachmentsStore = createAttachmentsStore(
  attachmentCalls({
    prefix: `attachment`,
    recordField: `noteId`,
    // A conflicted create stays in the queue too: the server refused it, so the note is not there.
    // An edit merged into a create that may not have arrived (`ownCreate`) sends it again if needed.
    recordQueued: (noteId) =>
      currentLayer()?.notes.outbox.entries().some((entry) =>
        entry.entityId === noteId && (entry.kind === `create` || entry.ownCreate === true)
      ) ?? false,
  }),
)
