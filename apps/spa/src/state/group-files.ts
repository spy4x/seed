import { signal } from "@preact/signals"
import { type } from "arktype"
import { browserStorage } from "@spy4x/platform/browser/storage"
import { readPlanRefusal } from "@domain/billing"
import { type ApiErrorAnswer, readApiError } from "@domain/errors"
import {
  GROUP_IMPORT_MAX_BYTES,
  type GroupExportFormat,
  type GroupImportProblem,
  type GroupImportResult,
  type GroupImportSummary,
} from "@domain/groups"
import type { GroupImportState } from "@ui/groups/group-import-screen.tsx"
import { downloadResponseAsFile } from "@spy4x/platform/browser/download"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import type { Message, RefusalMessage } from "@ui/shell/message.ts"
import { fetchAsUser } from "./realtime-call.ts"
import { sessionState } from "./session.ts"

/** What the export and import stores need from the platform; tests pass fakes. */
export interface GroupFilePorts {
  /**
   * Sends a request; the store names the page's user on it, as every REST request does. Left out,
   * {@link fetchAsUser} sends it with the browser's own.
   */
  fetch?: (url: string, init?: RequestInit) => Promise<Response>
  /** Saves the response body as a file on the device. */
  save: (response: Response, filename: string) => Promise<void>
  /** Waits `ms` before another try. Left out, a timer does. */
  wait?: (ms: number) => Promise<void>
}

/** A big file on its way to the server: how many of its parts have arrived. */
interface Upload {
  id: string
  partBytes: number
  sent: number
}

/** The chosen file: a small one's text (or raw file until read), or a big one sent in parts. */
type ChosenFile = { text: string } | { raw: File } | { blob: File; upload: Upload | null }
type ReadyFile = Exclude<ChosenFile, { raw: File }>

/**
 * How long to wait before asking again, longer each time up to the second, and how often: a busy
 * server for about ten minutes, inside the 60 checks and imports an hour it answers.
 */
const RETRY_MS = 5000
const RETRY_MAX_MS = 15_000
const BUSY_TRIES = 40
/** The longest `Retry-After`, in seconds, worth waiting out: the general limit is per minute. */
const RATE_WAIT_MAX_S = 60
/** How many times in a row a request may get no answer before the page says so. */
const LOST_TRIES = 3

const browserPorts: GroupFilePorts = {
  save: (response, filename) => downloadResponseAsFile(response, filename),
}

/** The file name the server gave in `Content-Disposition`, or a plain one for the format. */
function fileNameOf(response: Response, format: GroupExportFormat): string {
  const header = response.headers.get("content-disposition") ?? ""
  return /filename="([^"]+)"/.exec(header)?.[1] ??
    (format === "csv" ? "group-export.zip" : "group-export.json")
}

/** The address of a group's file: spreadsheets name the language of their headings. */
function exportUrl(groupId: string, format: GroupExportFormat, language: string): string {
  const url = `/api/groups/${encodeURIComponent(groupId)}/export`
  return format === "csv" ? `${url}?format=csv&language=${encodeURIComponent(language)}` : url
}

/** The refusals of an import that a retry does not fix, so the page says their reason. */
const FREE_LIMITS = new Set([`FREE_GROUP_LIMIT_REACHED`, `FREE_IMPORT_LIMIT_REACHED`])

const storage = browserStorage()
const savedImport = type({ id: "string", name: "string" })
// The fields the app needs to open the group and describe what was imported.
const imported = type({
  group: { id: "string > 0", name: "string" },
  parts: type({ kind: "string", count: "number", one: "string", other: "string" }).array(),
})

/** Reads a JSON body, or `null` when there is none. */
async function bodyOf(response: Response): Promise<Record<string, unknown> | null> {
  try {
    return await response.json()
  } catch {
    return null
  }
}

/** One export of a group: which group, in which format. */
export interface GroupExportJob {
  groupId: string
  format: GroupExportFormat
}

/**
 * Downloading a group's export file. One export at a time; the group page shows "Preparing…"
 * while it runs and a notice when it failed.
 */
export function createGroupExportStore(ports: GroupFilePorts = browserPorts) {
  /** The group and format of the file being prepared, or `null`. */
  const exporting = signal<GroupExportJob | null>(null)
  /** The group and format of the last export, when it failed; otherwise `null`. */
  const failed = signal<GroupExportJob | null>(null)

  /**
   * Downloads the file; resolves to whether it was saved.
   *
   * @param language The page's language, for the headings of the spreadsheets.
   */
  async function download(
    groupId: string,
    format: GroupExportFormat,
    language: string,
  ): Promise<boolean> {
    if (exporting.value !== null) return false
    exporting.value = { groupId, format }
    failed.value = null
    try {
      const response = await fetchAsUser(
        exportUrl(groupId, format, language),
        undefined,
        ports.fetch,
      )
      if (!response.ok) throw new Error(`Export answered ${response.status}`)
      await ports.save(response, fileNameOf(response, format))
      return true
    } catch {
      failed.value = { groupId, format }
      return false
    } finally {
      exporting.value = null
    }
  }

  return { exporting, failed, download, forget: () => (failed.value = null) }
}

/**
 * The import page: the chosen file, the server's check of it, the new group's name and the import.
 * A file over {@link GROUP_IMPORT_MAX_BYTES} goes to the server in parts, when the server takes
 * one; `maxBytes` is undefined until the server answers and null for any size.
 * A check or an import the page no longer waits for (the person chose another file) is ignored when
 * it answers.
 */
export function createGroupImportStore(ports: GroupFilePorts = browserPorts) {
  const state = signal<GroupImportState>({ step: "choose" })
  const name = signal("")
  const nameError = signal<Message | null>(null)
  const importing = signal(false)
  /** `true` for an import that stopped, or the refusal whose reason the page says. */
  const importFailed = signal<boolean | RefusalMessage>(false)
  const uncertain = signal(false)
  /** Counts the page's fresh starts, so the picker forgets its file. */
  const attempt = signal(0)
  const maxBytes = signal<number | null | undefined>(undefined)
  let file: ChosenFile | null = null
  let ticket = 0
  let controller: AbortController | null = null
  /** One key per checked file, so a retried import that already landed creates no second group. */
  let idempotencyKey = ""

  /** Stops the check or upload the page no longer waits for. */
  function cancelInFlight(): void {
    controller?.abort()
    controller = null
  }

  /** Read only the current user's last unconfirmed attempt. A damaged record is unusable. */
  function reminder() {
    const user = sessionState.value.user
    if (!user) return null
    try {
      const saved = savedImport(JSON.parse(storage.getItem(`group-import:${user.id}`) ?? "null"))
      return saved instanceof type.errors ? null : saved
    } catch {
      return null
    }
  }

  function dismiss(id: string) {
    if (reminder()?.id === id) storage.removeItem(`group-import:${sessionState.value.user!.id}`)
  }

  function refusal(error: ApiErrorAnswer | null): GroupImportState | null {
    const details = error?.details as { problems?: unknown; total?: unknown } | undefined
    if (error?.reason === "IMPORT_REFUSED" && Array.isArray(details?.problems)) {
      const problems = details.problems as GroupImportProblem[]
      return { step: "refused", problems, total: Number(details.total ?? problems.length) }
    }
    const plan = readPlanRefusal(error?.details)
    if (plan) return { step: "plan", refusal: plan, notes: 0 }
    return null
  }

  /** Asks the server how big a file it takes; resolves to whether it answered. */
  async function loadLimits(): Promise<boolean> {
    if (maxBytes.value !== undefined) return true
    try {
      const response = await fetchAsUser("/api/groups/import/limits", undefined, ports.fetch)
      const body = await bodyOf(response)
      if (!response.ok || body === null) return false
      maxBytes.value = typeof body.maxBytes === "number" ? body.maxBytes : null
      return true
    } catch {
      return false
    }
  }

  const wait = ports.wait ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)))

  /**
   * Sends a request that is safe to repeat until it gets a real answer: again while the server
   * reads another file, and a few times when the connection or a proxy gave up. `null` when no
   * answer came or the page moved on.
   */
  async function send(url: string, init: RequestInit, mine: number, signal: AbortSignal) {
    let pause = 0
    let lostReply = false
    for (let busy = 0, lost = 0; busy < BUSY_TRIES && lost < LOST_TRIES;) {
      if (pause > 0) await wait(pause)
      if (mine !== ticket || signal.aborted) return null
      try {
        const response = await fetchAsUser(url, { ...init, signal }, ports.fetch)
        const body = await bodyOf(response)
        const limited = response.status === 429 ? Number(response.headers.get("retry-after")) : 0
        if (response.status >= 502 && response.status <= 504) {
          lost++
          lostReply = true
        } else if (
          (limited > 0 && limited <= RATE_WAIT_MAX_S) ||
          readApiError(body)?.reason === "IMPORT_BUSY"
        ) {
          busy++
          lost = 0
        } else return { response, body, lostReply }
        pause = Math.max(limited * 1000, Math.min(RETRY_MS * (busy + lost), RETRY_MAX_MS))
      } catch {
        if (mine !== ticket || signal.aborted) return null
        lost++
        lostReply = true
        pause = RETRY_MS
      }
    }
    return null
  }

  const post = (body: unknown): RequestInit => ({
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  })

  /** Sends the parts the server lacks, one at a time; resolves to the server's address of them. */
  async function upload(
    big: { blob: File; upload: Upload | null },
    mine: number,
    signal: AbortSignal,
  ) {
    const total = big.blob.size
    if (big.upload === null) {
      const started = await send(
        "/api/groups/import/uploads",
        post({ byteSize: total }),
        mine,
        signal,
      )
      if (started === null || !started.response.ok) return started
      const { id, partBytes } = started.body as unknown as Upload
      big.upload = { id, partBytes, sent: 0 }
    }
    const { id, partBytes } = big.upload
    const url = `/api/groups/import/uploads/${encodeURIComponent(id)}`
    for (let part = big.upload.sent; part * partBytes < total; part++) {
      if (mine !== ticket || signal.aborted) return null
      state.value = { step: "uploading", sent: part * partBytes, total }
      const stored = await send(
        `${url}/parts/${part}`,
        {
          method: "PUT",
          headers: { "content-type": "application/octet-stream" },
          body: big.blob.slice(part * partBytes, (part + 1) * partBytes),
        },
        mine,
        signal,
      )
      if (stored === null || !stored.response.ok) {
        // An upload the server no longer has starts again from its first part.
        if (stored?.response.status === 404) big.upload = null
        return stored
      }
      big.upload.sent = part + 1
    }
    return url
  }

  /** The server's answer to the check of the chosen file; `null` when none came. */
  async function askCheck(chosen: ReadyFile, mine: number, signal: AbortSignal) {
    if ("text" in chosen) {
      const response = await fetchAsUser("/api/groups/import/check", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: chosen.text,
        signal,
      }, ports.fetch)
      return { response, body: await bodyOf(response) }
    }
    const uploaded = await upload(chosen, mine, signal)
    if (typeof uploaded !== "string") return uploaded
    if (mine !== ticket || signal.aborted) return null
    state.value = { step: "checking" }
    const answer = await send(`${uploaded}/check`, { method: "POST" }, mine, signal)
    if (answer?.response.status === 404) chosen.upload = null
    return answer
  }

  async function check(): Promise<void> {
    cancelInFlight()
    const mine = ++ticket
    if (file === null) return
    let chosen = file
    const active = new AbortController()
    controller = active
    state.value = { step: "checking" }
    try {
      if ("raw" in chosen) {
        const text = await chosen.raw.text()
        if (mine !== ticket) return
        file = { text }
        chosen = file
      }
      if ("blob" in chosen) {
        const known = await loadLimits()
        if (mine !== ticket) return
        if (!known) {
          state.value = { step: "unchecked" }
          return
        }
        if (typeof maxBytes.value === "number" && chosen.blob.size > maxBytes.value) {
          state.value = tooLarge(maxBytes.value)
          return
        }
      }
      const answer = await askCheck(chosen, mine, active.signal)
      if (mine !== ticket) return
      if (answer?.response.ok) {
        const summary = answer.body as unknown as GroupImportSummary
        name.value = summary.name
        nameError.value = null
        importFailed.value = false
        idempotencyKey = uuidV7()
        state.value = { step: "checked", summary }
        return
      }
      const error = answer && readApiError(answer.body)
      const refused = refusal(error)
      if (refused?.step === "plan" && "text" in chosen) {
        // The plan's refusal names the cap; the page says how many notes the file has too.
        refused.notes = countNotes(chosen.text)
      }
      state.value = refused ??
        { step: "unchecked", ...(error?.reason === "VIEW_ONLY" && { viewOnly: true }) }
    } catch {
      if (mine === ticket) state.value = { step: "unchecked" }
    } finally {
      if (controller === active) controller = null
    }
  }

  /** Forgets the chosen file, and has the server delete what it holds of it. */
  function forgetFile(): void {
    if (file !== null && "blob" in file && file.upload !== null) {
      const url = `/api/groups/import/uploads/${encodeURIComponent(file.upload.id)}`
      // The server's nightly clean-up deletes it when this does not arrive.
      fetchAsUser(url, { method: "DELETE" }, ports.fetch).catch(() => {})
    }
    file = null
  }

  /** The person chose a file, or removed it (`null`). */
  async function choose(chosen: File | null): Promise<void> {
    if (uncertain.value) return
    cancelInFlight()
    ticket++
    importing.value = false
    forgetFile()
    if (chosen === null) {
      state.value = { step: "choose" }
      return
    }
    if (chosen.size > GROUP_IMPORT_MAX_BYTES) {
      file = { blob: chosen, upload: null }
      await check()
      return
    }
    file = { raw: chosen }
    await check()
  }

  /**
   * Asks for the group; `null` when no answer came. Asking again never makes a second one: a small
   * file's key and a big one's upload each give the group they made.
   */
  async function askImport(chosen: ReadyFile, mine: number, signal: AbortSignal) {
    if ("blob" in chosen) {
      const id = encodeURIComponent(chosen.upload?.id ?? "")
      const url = `/api/groups/import/uploads/${id}/import`
      return await send(url, post({ name: name.value }), mine, signal)
    }
    const response = await fetchAsUser("/api/groups/import", {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": idempotencyKey },
      // The file went through the check as it is, so it is JSON and goes in unchanged.
      body: `{"name":${JSON.stringify(name.value)},"file":${chosen.text}}`,
      signal,
    }, ports.fetch)
    return { response, body: await bodyOf(response), lostReply: false }
  }

  /** Creates the group; resolves to it, or `null` when the import was refused or failed. */
  async function importNow(): Promise<GroupImportResult | null> {
    if (file === null || "raw" in file || importing.value || state.value.step !== "checked") {
      return null
    }
    cancelInFlight()
    const active = new AbortController()
    controller = active
    importing.value = true
    importFailed.value = false
    nameError.value = null
    // A reset or a new file while this runs ends it: the answer is for a page the person left.
    const mine = ticket
    const user = sessionState.value.user
    if (user) {
      storage.setItem(
        `group-import:${user.id}`,
        JSON.stringify({ id: idempotencyKey, name: name.value }),
      )
    }
    try {
      const answer = await askImport(file, mine, active.signal)
      if (mine !== ticket) return null
      if (!answer || answer.response.status >= 500) {
        uncertain.value = true
        return null
      }
      const { response, body } = answer
      if (response.ok) {
        const result = imported(body)
        if (result instanceof type.errors) {
          uncertain.value = true
          return null
        }
        uncertain.value = false
        dismiss(idempotencyKey)
        return result as GroupImportResult
      }
      const error = readApiError(body)
      const refused = refusal(error)
      // A guard can refuse the retry before the server looks up the earlier result.
      if (
        !error || error.reason === "IDEMPOTENCY_IN_PROGRESS" ||
        ((uncertain.value || answer.lostReply) && !refused && error.reason !== "INVALID_REQUEST")
      ) {
        uncertain.value = true
        return null
      }
      uncertain.value = false
      dismiss(idempotencyKey)
      if (response.status === 404 && "blob" in file) {
        file.upload = null
        state.value = { step: "unchecked" }
        return null
      }
      if (error.reason === "INVALID_REQUEST") {
        nameError.value = { key: `GroupImport.nameInvalid` }
        return null
      }
      if (refused) state.value = refused
      else importFailed.value = FREE_LIMITS.has(error.reason ?? ``) ? { error } : true
      return null
    } catch {
      if (mine === ticket) uncertain.value = true
      return null
    } finally {
      if (controller === active) controller = null
      if (mine === ticket) importing.value = false
    }
  }

  /** Starts over with no file, as "Choose another file" and leaving the page do. */
  function reset(): void {
    cancelInFlight()
    ticket++
    forgetFile()
    state.value = { step: "choose" }
    name.value = ""
    nameError.value = null
    importFailed.value = false
    importing.value = false
    uncertain.value = false
    attempt.value++
  }

  return {
    state,
    name,
    nameError,
    importing,
    importFailed,
    uncertain,
    reminder,
    dismiss,
    attempt,
    maxBytes,
    loadLimits,
    choose,
    retry: check,
    importNow,
    reset,
  }
}

/** The refusal of a file over the server's limit. */
function tooLarge(maxBytes: number): GroupImportState {
  return { step: "refused", problems: [{ kind: "too_large", maxBytes }], total: 1 }
}

/** How many notes a file holds, read only to word a plan refusal; `0` when it cannot tell. */
function countNotes(text: string): number {
  try {
    const notes = JSON.parse(text)?.aggregates?.notes
    return Array.isArray(notes) ? notes.length : 0
  } catch {
    return 0
  }
}

export const groupExportStore = createGroupExportStore()
export const groupImportStore = createGroupImportStore()
