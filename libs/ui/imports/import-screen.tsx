/**
 * The pages that bring a file's rows into the current group (`docs/imports.md`): the picker at
 * `/imports/new?kind=` with the person's recent imports, and one import at `/imports/:id` as it
 * stands. Neither names a kind of record: the kind's words and limits come in as an
 * {@link ImportKindView}, so a product's own kind takes the same pages.
 *
 * @module
 */
import type { JSX, RefObject } from "preact"
import { useEffect, useRef, useState } from "preact/hooks"
import { Button } from "@spy4x/preact-ui/button"
import { ConfirmDialog } from "@spy4x/preact-ui/confirm-dialog"
import { FileInput } from "@spy4x/preact-ui/file-input"
import { useFormat, When } from "@spy4x/preact-ui/format"
import type { ColumnMap } from "@spy4x/preact-ui/import-mapper"
import { Stack } from "@spy4x/preact-ui/layout"
import { Link } from "@spy4x/preact-ui/link"
import { LoadingSkeleton } from "@spy4x/preact-ui/loading-skeleton"
import { Notice } from "@spy4x/preact-ui/notice"
import { PageHeader } from "@spy4x/preact-ui/page-header"
import type { Translator } from "@spy4x/platform/universal/i18n"
import {
  type ImportCheckResult,
  type ImportChoices,
  ImportStatus,
  type ImportSummary,
} from "@domain/imports"
import type { PlanRefusal } from "@domain/billing"
import { useAppText } from "../shell/i18n.ts"
import { type Message, messageText } from "../shell/message.ts"
import type { ImportKindView, ImportKindWords, ImportOptions } from "./import-kinds.ts"
import { IMPORT_PATHS, type Navigate, ScreenForm } from "../shell/progressive.tsx"
import {
  CancelImport,
  IMPORT_MAPPER_ID,
  IMPORT_REVIEW_PAGE,
  IMPORT_WIDE_BUTTON,
  ImportActionError,
  ImportReadyStep,
  RefusedRows,
  toSave,
} from "./import-ready.tsx"
import { FOCUSABLE, ImportPlanSwitch } from "./import-plan.tsx"

export { IMPORT_MAPPER_ID, IMPORT_REVIEW_PAGE, RefusedRows, toSave }

/** What both pages need to say who may import and whether the network is there. */
interface ImportPageProps {
  kind: ImportKindView
  /** The current group's name, for the viewer's notice. */
  groupName: string
  /** The person may not create the kind's records in this group: a viewer. */
  forbidden?: boolean
  /** The device has no network: nothing can be uploaded, checked or saved. */
  offline?: boolean
  navigate?: Navigate
}

export interface ImportNewScreenProps extends ImportPageProps {
  groupId?: string
  /**
   * Why the group's plan would refuse the file, known before one is chosen, or why it refused the
   * last one (`refused`). The notice takes the place of the form and the picker.
   */
  plan?: { refusal: PlanRefusal; refused: boolean } | null
  /** The name of the file being uploaded, or `null`. */
  uploading?: string | null
  /** Why the server refused the last file, in words; `null` when nothing was refused. */
  error?: Message | null
  /** The person's imports of this kind in the group, newest first; `null` while they load. */
  recent: readonly ImportSummary[] | null
  /**
   * A file was chosen and passed the kind's type and size; the app uploads it, with `options` for
   * a kind that has them.
   */
  onFile?: (file: File, options?: ImportOptions) => void
  /** The kind's upload options as the person set them; `null` or absent for its `initial`. */
  options?: ImportOptions | null
  onOptions?: (value: ImportOptions) => void
}

/**
 * `/imports/new?kind=`: one file picker that uploads the file it is given at once, with the kind's
 * limits in its hint, and "Your recent imports" under it. The picker refuses a wrong type or an
 * oversized file itself, so the API never sees one. A viewer sees why they cannot import instead.
 * A group whose plan has no room sees the plan's notice instead, except offline, where the offline
 * line alone is said. A kind with upload options draws its form above the picker. A file chosen before the form is
 * ready is not uploaded: the picker says to fill in the form, and focus moves into it.
 */
export function ImportNewScreen(props: ImportNewScreenProps): JSX.Element {
  const { kind, offline = false, uploading = null, recent } = props
  const t = useAppText()
  const format = useFormat()
  const words = kind.words(t)
  const types = listOf(t, kind.limits.accept)
  const size = megabytes(kind.limits.maxBytes)
  const mine = recent?.filter((item) => item.kind === kind.limits.id) ?? []
  const options = kind.options
  const value = props.options ?? options?.initial ?? {}
  const ready = options ? options.ready(value) : true
  const hint = { types, size, rows: format.number(kind.limits.maxRows) }
  const limits = kind.fixedColumns
    ? t.t(`Import.fileHintNoHeader`, hint)
    : t.t(`Import.fileHint`, hint)
  const form = useRef<HTMLDivElement>(null)
  // A file was chosen before the options were ready; the picker says so until they are.
  const [early, setEarly] = useState(false)
  // Each refusal draws a fresh picker, so it lists no file and the same file can be chosen again.
  const [picks, setPicks] = useState(0)
  const onFiles = (files: readonly File[]) => {
    const file = files[0]
    if (!file) return
    if (!ready) {
      setEarly(true)
      setPicks((count) => count + 1)
      form.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus()
      return
    }
    setEarly(false)
    props.onFile?.(file, options ? value : undefined)
  }
  return (
    <Stack gap="xl">
      <PageHeader
        title={words.title}
        titleDataE2E="import-title"
        back={{ href: kind.href, label: words.goTo }}
        navigate={props.navigate}
      />
      <Stack class="max-w-xl">
        {props.forbidden ? <Viewer {...props} words={words} /> : (
          <ImportPlanSwitch
            picker={new URLSearchParams({ ...options?.initial, kind: kind.limits.id }).toString()}
            groupId={props.groupId ?? ``}
            groupName={props.groupName}
            plan={offline ? null : props.plan ?? null}
            navigate={props.navigate}
          >
            {offline && <Offline />}
            {options && (
              <div ref={form} class="flex flex-col gap-4" data-e2e="import-options">
                {options.render({
                  value,
                  onChange: (next) => props.onOptions?.(next),
                  disabled: uploading !== null || offline,
                })}
              </div>
            )}
            <FileInput
              key={picks}
              id="import-file"
              name="file"
              accept={kind.limits.accept.join(`,`)}
              maxSize={kind.limits.maxBytes}
              label={t.t(`Import.file`)}
              hint={limits}
              error={early && !ready
                ? t.t(`Import.optionsFirst`)
                : messageText(t, props.error) ?? undefined}
              disabled={uploading !== null || offline}
              previews={false}
              labels={{
                browse: t.t(`Import.browse`),
                tooLarge: (name) => t.t(`Import.tooLarge`, { name, size }),
                wrongType: (name) => t.t(`Import.wrongType`, { name, types }),
              }}
              onFiles={onFiles}
            />
            <p role="status" aria-live="polite" class="text-sm text-muted" data-e2e="import-upload">
              {uploading !== null && t.t(`Import.uploading`, { file: uploading })}
            </p>
          </ImportPlanSwitch>
        )}
        {mine.length > 0 && (
          <section aria-labelledby="import-recent" class="mt-6" data-e2e="import-recent">
            <h2 id="import-recent" class="text-base font-semibold text-foreground">
              {t.t(`Import.recent`)}
            </h2>
            <ul class="mt-3 divide-y divide-subtle overflow-hidden rounded-lg border border-subtle bg-surface">
              {mine.map((item) => (
                <li key={item.id}>
                  <Link
                    href={IMPORT_PATHS.import(item.id)}
                    navigate={props.navigate}
                    class="flex min-h-11 flex-col gap-1 px-4 py-3 hover:bg-subtle focus-visible:outline-2 focus-visible:outline-focus sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                    data-e2e="import-recent-item"
                  >
                    <span class="min-w-0 truncate font-medium text-foreground">
                      <bdi>{item.fileName}</bdi>
                    </span>
                    <span class="flex shrink-0 gap-2 text-sm text-muted">
                      <span>{statusWord(t, item)}</span>
                      <span aria-hidden="true">·</span>
                      <When at={item.createdAt} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </Stack>
    </Stack>
  )
}

export interface ImportScreenProps extends ImportPageProps {
  /** The import as the server last said it is, or `null` while the first read runs. */
  summary: ImportSummary | null
  /** The person may choose the group's plan: its owner. Anyone else is told to ask the owner. */
  mayUpgrade?: boolean
  /** Which column each field reads, as the person set it. */
  mapping: ColumnMap
  onMap?: (key: string, column: number | null) => void
  /** The server's check of every row with `mapping`, or `null` before the first one answers. */
  check: ImportCheckResult | null
  /** A check is running for a changed mapping. */
  checking?: boolean
  /** The save was asked for and has not answered yet. */
  committing?: boolean
  /** The undo was asked for and has not answered yet. */
  undoing?: boolean
  /** Why the last save or undo failed, in words, shown over the buttons; `null` for none. */
  error?: Message | null
  /** Saves the rows with `mapping`. Called only with every required field mapped. */
  onCommit?: () => void
  /** Undoes the batch, once the person confirmed it. */
  onUndo?: () => void
  /** The cancel was asked for and has not answered yet. */
  cancelling?: boolean
  /** Deletes an import read but not saved, with its file, once the person confirmed it. */
  onCancel?: () => void
  /** Opens the list with the removed records shown, after an undo. */
  onShowRemoved?: () => void
  /** The person's values for the review's choice fields, by row: only those unlike the review's. */
  choices?: ImportChoices
  /** Rows to save despite an overridable skip. */
  keep?: readonly number[]
  /** The person set choice field `field` of `row` to `value`. */
  onChoose?: (row: number, field: string, value: string) => void
  /** The person ticked or cleared "Import anyway" on `row`. */
  onKeep?: (row: number, on: boolean) => void
  /** The answer to what the read asked was sent and has not answered yet. */
  answering?: boolean
  /** Sends the kind's form value as the import's new options, so the file is read again. */
  onAnswer?: (options: ImportOptions) => void
}

/**
 * `/imports/:id`: one import as it stands, each status under the file line. Reading shows a
 * skeleton; a ready import shows the column mapper with the check's problems on its preview rows,
 * the refused rows further down the file, and "Import N notes"; a save in progress says the person
 * can leave; a saved one offers "Go to notes" and an undo behind a confirmation. Each step moves
 * focus to its heading and says it in a polite live region, except the step back after a save the
 * plan refused: the plan's notice takes focus there, so the refusal is heard once.
 */
export function ImportScreen(props: ImportScreenProps): JSX.Element {
  const { kind, summary } = props
  const t = useAppText()
  const words = kind.words(t)
  const heading = useRef<HTMLHeadingElement>(null)
  const status = summary === null ? null : stepOf(summary)
  // The step on the page, and whether a save the plan just refused led to it.
  const step = useRef<{ status: string | null; refused: boolean }>({ status: null, refused: false })
  const before = step.current.status
  if (status !== before) {
    step.current = {
      status,
      refused: before === `COMMITTING` && status === `READY` && !!summary?.refusal,
    }
  }
  const refused = step.current.refused
  const first = useRef(true)
  useEffect(() => {
    // The page's first step is the page itself; only a change of step moves focus.
    if (status === null) return
    if (first.current) {
      first.current = false
      return
    }
    if (!refused) heading.current?.focus()
  }, [status])
  const title = summary === null ? `` : headingOf(t, words, summary, props.check, props.keep ?? [])
  return (
    <Stack gap="xl">
      <PageHeader
        title={words.title}
        titleDataE2E="import-title"
        subtitle={summary === null
          ? undefined
          : <bdi data-e2e="import-file">{summary.fileName}</bdi>}
        back={{ href: kind.href, label: words.goTo }}
        navigate={props.navigate}
      />
      <p role="status" aria-live="polite" class="sr-only" data-e2e="import-status">
        {refused ? `` : title}
      </p>
      {summary === null
        ? <LoadingSkeleton rows={4} />
        : (
          <Stack data-e2e="import-step" data-status={ImportStatus[summary.status].toLowerCase()}>
            <h2
              ref={heading}
              tabIndex={-1}
              class="text-lg font-semibold text-foreground outline-none"
              data-e2e="import-heading"
            >
              {title}
            </h2>
            {props.offline && <Offline />}
            {props.forbidden ? <Viewer {...props} words={words} /> : (
              <Step
                {...props}
                summary={summary}
                words={words}
                heading={heading}
                refused={refused}
              />
            )}
          </Stack>
        )}
    </Stack>
  )
}

/**
 * `/imports/:id` for an import the server does not have: cancelled, removed after a day unsaved,
 * of another group, or never there. Its kind is unknown, so it names none.
 */
export function ImportGoneScreen(): JSX.Element {
  const t = useAppText()
  return (
    <Stack gap="xl" data-e2e="import-gone">
      <PageHeader title={t.t(`Import.gone`)} titleDataE2E="import-title" />
      <p class="text-muted">{t.t(`Import.goneText`)}</p>
    </Stack>
  )
}

/** `/imports/:id` while the import is read: its kind, and so its title, are not known yet. */
export function ImportLoadingScreen(): JSX.Element {
  const t = useAppText()
  return (
    <Stack gap="xl" data-e2e="import-loading">
      <PageHeader title={t.t(`Import.title`)} titleDataE2E="import-title" />
      <LoadingSkeleton rows={4} />
    </Stack>
  )
}

/** The step a status shows: a failure before a save and one at the save are different steps. */
function stepOf(summary: ImportSummary): string {
  if (summary.status !== ImportStatus.FAILED) return ImportStatus[summary.status]
  return summary.commitRequestedAt === null ? `READ_FAILED` : `SAVE_FAILED`
}

/** The heading of each step, which the live region says too. */
function headingOf(
  t: Translator<string>,
  words: ImportKindWords,
  summary: ImportSummary,
  check: ImportCheckResult | null,
  keep: readonly number[],
): string {
  switch (summary.status) {
    case ImportStatus.READING:
      return t.t(`Import.reading`, { file: summary.fileName })
    case ImportStatus.READY:
      return t.t(`Import.match`)
    case ImportStatus.FAILED:
      return summary.commitRequestedAt === null
        ? t.t(`Import.readFailed`)
        : t.t(`Import.saveFailed`)
    case ImportStatus.COMMITTING:
      // After a reload the last check is gone, and the server keeps no count until the save ends.
      return check ? words.committing(toSave(check, keep)) : words.committingUncounted
    case ImportStatus.COMMITTED:
      return words.committed(summary.savedCount ?? 0)
    case ImportStatus.UNDONE:
      return t.t(`Import.undone`)
    case ImportStatus.NEEDS_INPUT:
      return t.t(`Import.needsInput`)
  }
}

/** What the page shows under the heading for one status. */
function Step(
  props: ImportScreenProps & {
    summary: ImportSummary
    words: ImportKindWords
    heading: RefObject<HTMLHeadingElement>
    refused: boolean
  },
): JSX.Element {
  const { summary, words, kind } = props
  const t = useAppText()
  const another = (label: string) => (
    <div>
      <Button
        href={IMPORT_PATHS.new(summary.kind)}
        navigate={props.navigate}
        variant="secondary"
        class={IMPORT_WIDE_BUTTON}
        data-e2e="import-another"
      >
        {label}
      </Button>
    </div>
  )
  switch (summary.status) {
    case ImportStatus.READING:
      return <LoadingSkeleton rows={3} />
    case ImportStatus.READY:
      return <ImportReadyStep {...props} />
    case ImportStatus.FAILED:
      return (
        <>
          <Notice tone="danger" live={false}>
            <span data-e2e="import-failure">{summary.failure}</span>
          </Notice>
          {another(
            summary.commitRequestedAt === null
              ? t.t(`Import.chooseAnother`)
              : t.t(`Import.importAnother`),
          )}
        </>
      )
    case ImportStatus.NEEDS_INPUT:
      return <NeedsInput {...props} another={another(t.t(`Import.chooseAnother`))} />
    case ImportStatus.COMMITTING:
      return <p class="text-muted">{t.t(`Import.leave`)}</p>
    case ImportStatus.COMMITTED:
      return <Committed {...props} />
    case ImportStatus.UNDONE:
      return (
        <>
          <p class="text-muted" data-e2e="import-undone">{words.undone(summary.savedCount ?? 0)}</p>
          <div>
            <Button
              type="button"
              class={IMPORT_WIDE_BUTTON}
              data-e2e="import-show-removed"
              onClick={props.onShowRemoved}
            >
              {words.showRemoved}
            </Button>
          </div>
          <p>
            <Link
              href={IMPORT_PATHS.new(kind.limits.id)}
              navigate={props.navigate}
              class="inline-flex min-h-11 items-center text-sm text-link underline sm:min-h-9"
            >
              {t.t(`Import.importAnother`)}
            </Link>
          </p>
        </>
      )
  }
}

/** A saved import: how many rows went in, "Go to" and the confirmed undo. */
function Committed(
  props: ImportScreenProps & {
    summary: ImportSummary
    words: ImportKindWords
  },
): JSX.Element {
  const { summary, words, undoing = false } = props
  const t = useAppText()
  const [confirming, setConfirming] = useState(false)
  const saved = summary.savedCount ?? 0
  const left = summary.errorCount ?? 0
  return (
    <>
      {left > 0 && (
        <p class="text-muted" data-e2e="import-left-out">
          {t.t(`Import.leftOut`, { count: left })}
        </p>
      )}
      <ImportActionError error={props.error} />
      <div class="flex flex-col gap-2 sm:flex-row">
        <Button
          href={props.kind.href}
          navigate={props.navigate}
          class={IMPORT_WIDE_BUTTON}
          data-e2e="import-go"
        >
          {words.goTo}
        </Button>
        <Button
          type="button"
          variant="secondary"
          class={IMPORT_WIDE_BUTTON}
          busy={undoing}
          busyLabel={t.t(`Import.undoing`)}
          disabled={props.offline}
          data-e2e="import-undo"
          onClick={() => setConfirming(true)}
        >
          {t.t(`Import.undo`)}
        </Button>
      </div>
      {confirming && (
        <ConfirmDialog
          title={words.undoTitle(saved)}
          message={words.undoText(props.kind.restoreDays)}
          confirmLabel={words.undoConfirm(saved)}
          cancelLabel={t.t(`Import.cancel`)}
          tone="danger"
          dataE2E="import-undo-dialog"
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false)
            props.onUndo?.()
          }}
        />
      )}
    </>
  )
}

/** The notice of a member who may not import the kind. */
function Viewer(props: ImportPageProps & { words: ImportKindWords }): JSX.Element {
  const t = useAppText()
  return (
    <div data-e2e="import-viewer">
      <Notice tone="warning" live={false} title={props.words.viewerTitle}>
        {t.t(`Import.viewer`, { group: props.groupName })}
      </Notice>
    </div>
  )
}

function Offline(): JSX.Element {
  const t = useAppText()
  return (
    <div data-e2e="import-offline">
      <Notice live={false}>{t.t(`Import.offline`)}</Notice>
    </div>
  )
}

/** A status as the recent list says it. */
function statusWord(t: Translator<string>, item: ImportSummary): string {
  switch (item.status) {
    case ImportStatus.READING:
      return t.t(`Import.statusReading`)
    case ImportStatus.READY:
      return item.refusal ? t.t(`Import.statusRefused`) : t.t(`Import.statusReady`)
    case ImportStatus.FAILED:
      return t.t(`Import.statusFailed`)
    case ImportStatus.COMMITTING:
      return t.t(`Import.statusCommitting`)
    case ImportStatus.COMMITTED:
      return t.t(`Import.statusCommitted`)
    case ImportStatus.UNDONE:
      return t.t(`Import.statusUndone`)
    case ImportStatus.NEEDS_INPUT:
      return t.t(`Import.statusNeedsInput`)
  }
}

/**
 * What the read asked for: the kind's sentence for the reason (or, for a kind the app has no form
 * for, a plain sentence that the file can't be read here, never the raw code), the kind's form and
 * "Read again", "Cancel import", and another file as the way out.
 */
function NeedsInput(
  props: ImportScreenProps & { summary: ImportSummary; another: JSX.Element },
): JSX.Element {
  const { summary, kind } = props
  const t = useAppText()
  const reason = summary.input?.reason ?? ``
  const payload = summary.input?.payload ?? null
  const input = kind.input
  const [value, setValue] = useState<ImportOptions>(() => input?.initial(reason, payload) ?? {})
  const busy = props.answering === true || props.offline === true
  const ready = input ? input.ready(value) : false
  return (
    <>
      <Notice live={false}>
        <span data-e2e="import-input-reason" data-reason={reason}>
          {input ? input.describe(t, reason, payload) : t.t(`Import.needsInputNoForm`)}
        </span>
      </Notice>
      {input && (
        <div data-e2e="import-input">
          <ScreenForm
            pending={props.answering}
            onSubmit={() => {
              if (ready && !busy) props.onAnswer?.(value)
            }}
          >
            {/* ScreenForm draws its children inside a fieldset, so the gap goes on this Stack. */}
            <Stack gap="md">
              {input.render({ reason, payload, value, onChange: setValue, disabled: busy })}
              <ImportActionError error={props.error} />
              <div>
                <Button
                  type="submit"
                  class={IMPORT_WIDE_BUTTON}
                  disabled={!ready || busy}
                  data-e2e="import-read-again"
                >
                  {props.answering ? t.t(`Import.readingAgain`) : t.t(`Import.readAgain`)}
                </Button>
              </div>
            </Stack>
          </ScreenForm>
        </div>
      )}
      <div>
        <CancelImport
          cancelling={props.cancelling}
          disabled={props.offline || props.answering}
          onCancel={props.onCancel}
        />
      </div>
      {props.another}
    </>
  )
}

/** `.csv or .txt`: the endings a kind takes, as a sentence lists choices. */
function listOf(t: Translator<string>, endings: readonly string[]): string {
  return new Intl.ListFormat(t.language, { type: `disjunction` }).format(endings)
}

/** Whole megabytes as the hint says them: 2 MiB is "2". */
function megabytes(bytes: number): string {
  return String(Math.round(bytes / (1024 * 1024)))
}
