import type { JSX } from "preact"
import { useRef, useState } from "preact/hooks"
import { type AttachmentItem, AttachmentList } from "@spy4x/preact-ui/attachment-list"
import { Button } from "@spy4x/preact-ui/button"
import { ConfirmDialog } from "@spy4x/preact-ui/confirm-dialog"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { FileInput } from "@spy4x/preact-ui/file-input"
import { useFocusFallback } from "@spy4x/preact-ui/use-focus-after-removal"
import { pageHeading } from "@spy4x/preact-system/route-announcer"
import { formatBytes } from "@spy4x/platform/universal/format-number"
import type { PlanRefusal } from "@domain/billing"
import { ATTACHMENT_TYPES, type AttachmentUsage } from "@domain/attachments"
import { Rich } from "@spy4x/preact-ui/i18n"
import { PlanRefusalNotice } from "../billing/plan-refusal.tsx"
import type { Navigate } from "./progressive.tsx"
import { useAppText } from "./i18n.ts"
import { type KeyedMessage, type Message, messageText } from "./message.ts"
import { userValue } from "../notes/notes-screen.tsx"

/** The note's hook, from which every id and `data-e2e` hook of its section is made. */
const NOTE_HOOK = "note-attachment"

/** The id of a kind's "Attach files" button: `note-attachments-attach` for a note. */
export const attachButtonId = (hook = NOTE_HOOK) => `${hook}s-attach`

/** The id of the "Attach files" button, which the palette's "Attach files to this note" presses. */
export const ATTACH_BUTTON_ID = attachButtonId()

/** The file types the chooser offers; the browser and the API refuse any other. */
const ACCEPT = ATTACHMENT_TYPES.join(",")

/** An error under the list, in the section's column: one line per refused file. */
const INLINE_ERROR = "mx-0 max-w-none whitespace-pre-line text-start text-sm"

/** Each plan's file rules, for the count before the group's room is read. */
const DEFAULT_PER_RECORD = 10

/**
 * The sentences that name the record or its files, so a product can say "receipt" instead of
 * "file". Each left out is the note's, from the `app` catalog.
 */
export interface RecordAttachmentsLabels {
  /** The heading: "Attachments". */
  title?: string
  /** The chooser's button: "Attach files". */
  attach?: string
  /** The empty drop zone: "Drop images or PDFs here, or choose files." */
  empty?: string
  /** A waiting file on a record not created yet: "Uploads when you create the note". */
  waitingCreate?: string
  /** The removal's question: "Remove this file?" */
  removeTitle?: string
  /** The removal's sentence: `"scan.pdf" will be removed from this note for everyone in Family.` */
  removeMessage?: (name: string, group: string) => string
  /** The removal's confirm button: "Remove file". */
  removeConfirm?: string
}

export interface RecordAttachmentsProps {
  groupId: string
  /** The group's name, which the quota line and the confirmation name. */
  groupName: string
  /**
   * The kind's hook, singular: the section is `data-e2e="<hook>s"`, its parts `<hook>s-heading`,
   * `<hook>s-count` and so on, and the removal dialog `<hook>-remove-dialog`. `note-attachment`
   * when left out.
   */
  hook?: string
  /** The kind's own wording; the note's for each one left out. */
  labels?: RecordAttachmentsLabels
  /** The record's files, in the order shown: `AttachmentList`'s rows. */
  items: readonly AttachmentItem[]
  /** A failed read stays visible during a retry, alongside any local files. */
  listError?: string
  loading?: boolean
  onRetryList?: () => void
  /** The group's room and its plan's rules; `null` until read. */
  usage: AttachmentUsage | null
  /** Files refused before upload, one sentence each. */
  refusals: readonly Message[]
  /** The group's plan refused a file. */
  plan: PlanRefusal | null
  /** Whether the person can change the plan when the group's files fill it. */
  canUpgrade?: boolean
  /** A viewer's page: the list only, with no "Attach files" and no "Remove". */
  readOnly?: boolean
  /**
   * Whether the group's plan lets a file be attached; left out, it does. `false` (its file or
   * storage cap is 0) hides upload controls and the quota line. A failed read can still be retried.
   */
  canAttach?: boolean
  /** The record is not created yet: a waiting file reads "Uploads when you create the note". */
  creating?: boolean
  /** Files chosen or dropped, refused ones included: the caller checks and words each. */
  onAdd?: (files: File[]) => void
  /** Stops an upload, or forgets a waiting or failed file. */
  onCancel?: (id: string) => void
  onRetry?: (id: string) => void
  /** Removes a confirmed file; resolves to the sentence to show, or `null`. */
  onRemove?: (id: string) => Promise<Message | null>
  /** Downloads a confirmed file; resolves to the sentence to show, or `null`. */
  onDownload?: (id: string) => Promise<Message | null>
  navigate?: Navigate
}

/**
 * The quota line: "Family uses 37 of 100 files and 41 MB of 200 MB.", as a message of the `app`
 * catalog whose `<group>` span is the group's name. A cap the plan does not set is left out.
 * `warn` is true from 90 % until either cap is full. Sizes are written for `language`, the interface
 * language, as the file rows above write theirs.
 */
export function quotaLine(
  groupName: string,
  usage: AttachmentUsage,
  language: string,
): {
  message: KeyedMessage
  warn: boolean
  full: Pick<PlanRefusal, "entitlement" | "limit"> | null
} {
  const bytes = formatBytes(usage.bytes, language)
  // Signing an upload checks the group's file count before its storage.
  const { maxFiles, maxBytes } = usage
  const full = maxFiles !== null && maxFiles > 0 && usage.files >= maxFiles
    ? { entitlement: "maxAttachments", limit: maxFiles } as const
    : maxBytes !== null && maxBytes > 0 && usage.bytes >= maxBytes
    ? { entitlement: "storageBytes", limit: maxBytes } as const
    : null
  const near = (used: number, cap: number | null) => cap !== null && cap > 0 && used >= cap * 0.9
  const warn = !full && (near(usage.files, maxFiles) || near(usage.bytes, maxBytes))
  const group = groupName
  if (usage.maxFiles === null) {
    return {
      message: usage.maxBytes === null
        ? { key: `NoteAttachments.quotaNoCaps`, values: { group, count: usage.files, bytes } }
        : {
          key: `NoteAttachments.quotaNoFileCap`,
          values: {
            group,
            count: usage.files,
            bytes,
            maxBytes: formatBytes(usage.maxBytes, language),
          },
        },
      warn,
      full,
    }
  }
  return {
    message: usage.maxBytes === null
      ? {
        key: `NoteAttachments.quotaNoByteCap`,
        values: { group, files: usage.files, count: usage.maxFiles, bytes },
      }
      : {
        key: `NoteAttachments.quota`,
        values: {
          group,
          files: usage.files,
          count: usage.maxFiles,
          bytes,
          maxBytes: formatBytes(usage.maxBytes, language),
        },
      },
    warn,
    full,
  }
}

/**
 * A record's attachments, such as a note's under its text: a heading row with the count ("3 of
 * 10") and "Attach files", the files as `AttachmentList` rows, what was refused, and the group's
 * room. Dropping files anywhere on the section attaches them too. A ready file's removal asks
 * first; a waiting or failed one goes at once, as nothing of it is stored. A viewer sees the list
 * only, and nothing when the record has no files. Without `hook` and `labels` it is the note's.
 */
export function RecordAttachments(props: RecordAttachmentsProps): JSX.Element | null {
  const { items, usage, readOnly, hook = NOTE_HOOK, labels = {}, loading, listError } = props
  const loaded = !loading && !listError
  const adding = !readOnly && props.canAttach !== false
  const t = useAppText()
  const attachId = attachButtonId(hook)
  const [asking, setAsking] = useState<AttachmentItem | null>(null)
  const [removingId, setRemovingId] = useState<string | null>(null)
  const [problem, setProblem] = useState<Message | null>(null)
  const [dragging, setDragging] = useState(false)
  const section = useRef<HTMLElement>(null)
  const attachButton = () => section.current?.querySelector<HTMLElement>(`#${attachId}`)
  // One choice arrives as its accepted files, then its refused ones: they are added as one batch,
  // so the refusals of the first half are not cleared by the second.
  const batch = useRef<File[] | null>(null)
  const take = (files: readonly File[]) => {
    if (!batch.current) {
      batch.current = []
      queueMicrotask(() => {
        const chosen = batch.current ?? []
        batch.current = null
        setProblem(null)
        props.onAdd?.(chosen)
      })
    }
    batch.current.push(...files)
  }

  // A control that leaves the section with focus on it, such as the list with its last file, hands
  // focus to "Attach files". Inside the list, the list itself moves focus to the next row first.
  // Without an attach button, focus the section heading after a retry, or the page heading
  // if the whole section disappears.
  useFocusFallback(
    section,
    () => attachButton() ?? section.current?.querySelector("h2") ?? pageHeading(),
  )

  if (loaded && !adding && items.length === 0) return null
  const perRecord = usage?.maxPerRecord ?? DEFAULT_PER_RECORD
  const placed = items.filter((item) => item.status !== "failed").length
  const quota = usage && adding ? quotaLine(props.groupName, usage, t.language) : null

  const download = async (item: AttachmentItem) => {
    const sentence = await props.onDownload?.(item.id)
    setProblem(sentence ?? null)
  }
  const remove = async (item: AttachmentItem) => {
    setAsking(null)
    setRemovingId(item.id)
    const sentence = await props.onRemove?.(item.id)
    setProblem(sentence ?? null)
    if (sentence) setRemovingId(null)
  }
  const dropHandlers = !adding ? {} : {
    onDragOver: (event: JSX.TargetedDragEvent<HTMLElement>) => {
      if (!event.dataTransfer?.types.includes("Files")) return
      event.preventDefault()
      setDragging(true)
    },
    onDragLeave: (event: JSX.TargetedDragEvent<HTMLElement>) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
    },
    onDrop: (event: JSX.TargetedDragEvent<HTMLElement>) => {
      event.preventDefault()
      setDragging(false)
      const dropped = event.dataTransfer ? Array.from(event.dataTransfer.files) : []
      if (dropped.length > 0) take(dropped)
    },
  }

  return (
    <section
      ref={section}
      aria-labelledby={`${hook}s-heading`}
      data-e2e={`${hook}s`}
      class={`flex flex-col gap-3 rounded-lg ${dragging ? "ring-2 ring-focus ring-offset-4" : ""}`}
      {...dropHandlers}
    >
      <div class="flex min-h-11 items-center justify-between gap-3">
        <h2 id={`${hook}s-heading`} tabIndex={-1} class="text-sm font-medium">
          {labels.title ?? t.t(`NoteAttachments.title`)}{" "}
          {loaded && (
            <span class="font-normal text-muted" data-e2e={`${hook}s-count`}>
              {t.t(`NoteAttachments.count`, { count: placed, max: perRecord })}
            </span>
          )}
        </h2>
        {adding && (
          <FileInput
            id={attachId}
            appearance="button"
            multiple
            accept={ACCEPT}
            label={labels.attach ?? t.t(`NoteAttachments.attach`)}
            onFiles={take}
            onReject={(refused) => take(refused.map((rejection) => rejection.file))}
          />
        )}
      </div>
      {adding && (
        <div role="status" class="empty:absolute">
          {quota?.full && !props.plan && (
            <PlanRefusalNotice
              advance
              groupId={props.groupId}
              groupName={props.groupName}
              refusal={{
                ...quota.full,
                code: "PLAN_LIMIT_REACHED",
                canUpgrade: props.canUpgrade ?? false,
              }}
              navigate={props.navigate}
            />
          )}
        </div>
      )}
      {listError
        ? (
          <div class="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
            <ErrorState message={listError} class={`${INLINE_ERROR} grow`} />
            <Button variant="secondary" busy={loading} onClick={props.onRetryList}>
              {t.t(`NoteAttachments.retry`)}
            </Button>
          </div>
        )
        : loading && <p role="status">{t.t(`NoteAttachments.loading`)}</p>}
      {loaded && items.length === 0 && adding
        ? (
          <div
            class={`rounded-lg border-2 border-dashed px-6 py-8 text-center ${
              dragging ? "border-info bg-info-soft" : "border-control"
            }`}
            data-e2e={`${hook}s-empty`}
          >
            <p class="text-sm">{labels.empty ?? t.t(`NoteAttachments.empty`)}</p>
            <p class="mt-1 text-sm text-muted">
              {t.t(`NoteAttachments.types`, {
                size: formatBytes(usage?.maxFileBytes ?? 2 * 1024 ** 2, t.language),
              })}
            </p>
          </div>
        )
        : (
          <AttachmentList
            id={`${hook}s`}
            items={items}
            onDownload={props.onDownload && ((item) => void download(item))}
            onRemove={readOnly ? undefined : (item) => {
              if (item.status === "ready") setAsking(item)
              else props.onCancel?.(item.id)
            }}
            onCancel={readOnly ? undefined : (item) => props.onCancel?.(item.id)}
            onRetry={adding ? (item) => props.onRetry?.(item.id) : undefined}
            removingId={removingId}
            focusAfterLast={attachButton}
            labels={props.creating
              ? { waiting: labels.waitingCreate ?? t.t(`NoteAttachments.waitingCreate`) }
              : undefined}
          />
        )}
      <ErrorState
        message={props.refusals.map((refusal) => messageText(t, refusal)).join("\n")}
        class={INLINE_ERROR}
        dataE2E={`${hook}s-refusals`}
      />
      <ErrorState message={messageText(t, problem)} class={INLINE_ERROR} focusOnAppear />
      {props.plan && (
        <PlanRefusalNotice
          groupId={props.groupId}
          refusal={props.plan}
          groupName={props.groupName}
          navigate={props.navigate}
        />
      )}
      {quota && (
        <p
          class={`text-sm ${quota.warn ? "text-warning" : "text-muted"}`}
          data-e2e={`${hook}s-quota`}
        >
          {quota.warn && <strong class="font-medium">{t.t(`NoteAttachments.almostFull`)}</strong>}
          {quota.warn && " "}
          <Rich
            parts={t.parts(quota.message.key, quota.message.values)}
            tags={{ group: userValue }}
          />
        </p>
      )}
      {asking && (
        <ConfirmDialog
          title={labels.removeTitle ?? t.t(`NoteAttachments.removeTitle`)}
          message={labels.removeMessage?.(asking.name, props.groupName) ??
            t.t(`NoteAttachments.removeMessage`, { name: asking.name, group: props.groupName })}
          confirmLabel={labels.removeConfirm ?? t.t(`NoteAttachments.removeConfirm`)}
          cancelLabel={t.t(`NoteAttachments.cancel`)}
          tone="danger"
          dataE2E={`${hook}-remove-dialog`}
          onConfirm={() => void remove(asking)}
          onCancel={() => setAsking(null)}
        />
      )}
    </section>
  )
}
