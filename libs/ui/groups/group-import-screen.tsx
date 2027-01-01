import type { JSX, RefObject } from "preact"
import { useEffect, useId, useRef } from "preact/hooks"
import { Button } from "@spy4x/preact-ui/button"
import { isolate } from "@spy4x/preact-ui/bdi"
import { Field } from "@spy4x/preact-ui/field"
import { FileInput } from "@spy4x/preact-ui/file-input"
import { Input } from "@spy4x/preact-ui/input"
import { Stack } from "@spy4x/preact-ui/layout"
import { Notice } from "@spy4x/preact-ui/notice"
import { PageHeader } from "@spy4x/preact-ui/page-header"
import { Progress } from "@spy4x/preact-ui/progress"
import type { LimitKey, PlanRefusal } from "@domain/billing"
import type {
  GroupFilePart,
  GroupImportIssue,
  GroupImportPlace,
  GroupImportProblem,
  GroupImportSummary,
} from "@domain/groups"
import { type Navigate, SCREEN_PATHS, ScreenForm } from "../shell/progressive.tsx"
import { FORM_WIDTH } from "../notes/tag-editor-screen.tsx"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { useAppText } from "../shell/i18n.ts"
import { type Message, messageText, say } from "../shell/message.ts"
import { fieldText, known } from "../shell/message.ts"

/** Where the import page stands: nothing chosen, a file being checked, checked, or refused. */
export type GroupImportState =
  | { step: "choose" }
  /** A big file on its way to the server, `sent` of its `total` bytes there. */
  | { step: "uploading"; sent: number; total: number }
  | { step: "checking" }
  | { step: "checked"; summary: GroupImportSummary }
  | { step: "refused"; problems: readonly GroupImportProblem[]; total: number }
  /** The file does not fit the plan a new group starts on; `notes` is 0 when nobody counted. */
  | { step: "plan"; refusal: PlanRefusal; notes: number }
  /** The check did not answer: the network, or the server. The same file can be checked again. */
  | { step: "unchecked"; viewOnly?: boolean }

export interface GroupImportScreenProps {
  state: GroupImportState
  /** The new group's name, prefilled from the file. */
  name: string
  onNameChange?: (name: string) => void
  /** Why the name was refused, or `null`. */
  nameError?: Message | null
  /** The import is being written. */
  importing?: boolean
  /**
   * `true` when the import stopped: nothing was saved, and the same file can be imported again. A
   * message when the server refused it for a reason the person should read.
   */
  importFailed?: boolean | Message
  /** The checked file may already have created a group. Only retry this same request. */
  uncertain?: boolean
  /** The name submitted on a previous visit whose result is unknown. */
  reminder?: string
  onDismiss?: () => void
  /** The device has no network: the file cannot be checked or imported. */
  offline?: boolean
  /** The largest file in bytes, null for any size and undefined until the server answers. */
  maxBytes: number | null | undefined
  /**
   * Changes each time the page starts over, so the file picker forgets the file it showed. The app
   * counts its attempts.
   */
  attempt?: number
  /** A file was chosen; `null` when the person removed it. */
  onFile?: (file: File | null) => void
  /** Checks the same file again, after a check that did not answer. */
  onRetryCheck?: () => void
  onChooseAnother?: () => void
  onImport?: () => void
  navigate?: Navigate
}

const FILE_INPUT_ID = "group-import-file"

/**
 * The sentence for each cap other than the notes' that can refuse a file, so a limit key a product
 * adds needs its own.
 */
const PLAN_KEYS: Record<Exclude<LimitKey, "maxNotes">, string> = {
  maxMembers: `GroupImport.planMembers`,
  maxAttachments: `GroupImport.planFiles`,
  storageBytes: `GroupImport.planStorage`,
}

/** Why a new group's plan refuses the file: the cap that did, and for notes the file's count. */
function planText(t: Translator<string>, refusal: PlanRefusal, notes: number): string {
  // Only a count's cap refuses an import, never a feature.
  const limit = refusal.entitlement as LimitKey
  const count = refusal.limit ?? 0
  if (limit === `maxNotes`) {
    return notes > 0
      ? t.t(`GroupImport.plan`, { count, notes })
      : t.t(`GroupImport.planNotes`, { count })
  }
  return t.t(PLAN_KEYS[limit], { count, size: megabytes(count) })
}

/**
 * `124 notes`, `1 tag`: a kind Seed or a product (`ImportKind.<kind>` in `errors`) names in the
 * person's language, else the file's own words.
 */
function counted(t: Translator<string>, part: GroupFilePart): string {
  if (part.kind === `notes`) return t.t(`GroupImport.notes`, { count: part.count })
  if (part.kind === `tags`) return t.t(`GroupImport.tags`, { count: part.count })
  const key = `ImportKind.${part.kind}`
  if (known(key)) return t.t(key, { count: part.count })
  return `${part.count} ${part.count === 1 ? part.one : part.other}`
}

/**
 * `124 notes, 9 tags, settings` and `124 notes and 9 tags`: the parts of a file as a sentence says
 * them, in the person's language. A `list` ends with "and". A `unit` list is the short form: it
 * has a separator in every language, a comma in most, and "und", "y" or "و" before the last or each
 * part in German, Spanish and Arabic. `settings` adds the group's settings as the last part. A kind
 * the file has none of is left out, so a small file reads short; a file with nothing at all still
 * says so (`0 notes`).
 */
export function fileContents(
  t: Translator<string>,
  parts: readonly GroupFilePart[],
  type: "list" | "unit",
  settings = false,
): string {
  const held = parts.filter((part) => part.count > 0)
  const words = (held.length > 0 || settings ? held : parts).map((part) => counted(t, part))
  if (settings) words.push(t.t(`GroupImport.settings`))
  const format = new Intl.ListFormat(t.language, {
    style: type === `list` ? `long` : `narrow`,
    type: `conjunction`,
  })
  return format.format(words)
}

/**
 * One reason a file was refused, as a sentence. A wrong part of the file is named by its place and
 * its issue's code through the `errors` catalog; a problem a server sends without them, or with a
 * code the catalog lacks, keeps the server's English.
 */
export function problemText(t: Translator<string>, problem: GroupImportProblem): string {
  switch (problem.kind) {
    case "newer_version":
      return t.t(`GroupImport.newerVersion`)
    case "not_export":
      return t.t(`GroupImport.notExport`)
    case "too_large":
      return t.t(`GroupImport.tooLarge`, { size: megabytes(problem.maxBytes) })
    case "invalid": {
      const place = problem.place && placeText(t, problem.place)
      const issue = problem.issue && issueText(t, problem.issue)
      if (!place || !issue) return `${problem.where}: ${problem.problem}.`
      const field = problem.issue?.field
      return field === undefined
        ? t.t(`ImportProblem.line`, { place, problem: issue })
        : t.t(`ImportProblem.lineField`, { place, field, problem: issue })
    }
  }
}

/** "Note 3", "Tags", "Group settings": where a problem is, or `null` for a part the app lacks. */
function placeText(t: Translator<string>, place: GroupImportPlace): string | null {
  const key = `ImportPlace.${place.part}${place.index === undefined ? `` : `Entry`}`
  return known(key) ? t.t(key, place.index === undefined ? {} : { index: place.index }) : null
}

/** What is wrong, by code: the import's own words, else a failed field's; `null` for neither. */
function issueText(t: Translator<string>, issue: GroupImportIssue): string | null {
  const key = `ImportIssue.${issue.code}`
  if (known(key)) return t.t(key, issue.values)
  return known(`Field.${issue.code}`) ? fieldText(t, issue) : null
}

/** Whole megabytes as the hint says them: 5 MiB is "5". */
function megabytes(bytes: number): string {
  return String(Math.round(bytes / (1024 * 1024)))
}

/** The step's heading, also announced before any skipped items. */
function statusOf(t: Translator<string>, state: GroupImportState): string {
  switch (state.step) {
    case "choose":
      return ""
    case "uploading":
      return t.t(`GroupImport.uploading`)
    case "checking":
      return t.t(`GroupImport.checking`)
    case "checked":
      return t.t(`GroupImport.contains`, {
        contents: fileContents(t, state.summary.parts, `unit`, true),
      })
    case "refused":
    case "plan":
      return t.t(`GroupImport.refused`)
    case "unchecked":
      return t.t(`GroupImport.unchecked`)
  }
}

/**
 * `/groups/import`: makes a new group from an export file. The person picks a file, the app has
 * the server check it, the page shows what it holds and the new group's name, and "Import group"
 * creates it. A file the server refuses shows why, with "Choose another file". Each step moves
 * focus to its heading and says it in a polite live region, so a screen reader hears the page
 * change without hunting for it. Existing groups are never touched.
 */
export function GroupImportScreen(props: GroupImportScreenProps): JSX.Element {
  const { state, navigate, offline = false, importing = false, maxBytes } = props
  const t = useAppText()
  const heading = useRef<HTMLHeadingElement>(null)
  const picker = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (state.step !== "choose") heading.current?.focus()
  }, [state.step])
  // "Choose another file" starts a new attempt: focus goes to the new, empty picker.
  const first = useRef(props.attempt ?? 0)
  useEffect(() => {
    if ((props.attempt ?? 0) === first.current) return
    picker.current?.querySelector<HTMLInputElement>("input[type=file]")?.focus()
  }, [props.attempt])
  const status = statusOf(t, state)
  const warning = state.step === "checked" && state.summary.skipped.some((part) => part.count > 0)
    ? t.t(`GroupImport.skipped`, { contents: fileContents(t, state.summary.skipped, `list`) })
    : undefined
  return (
    <Stack gap="xl">
      <PageHeader
        title={t.t(`GroupImport.title`)}
        titleDataE2E="group-import-title"
        back={{ href: SCREEN_PATHS.groups, label: t.t(`GroupImport.back`) }}
        navigate={navigate}
      />
      <Stack class={FORM_WIDTH}>
        <p class="text-muted">
          {t.t(`GroupImport.intro`)}
        </p>
        {offline && (
          <div data-e2e="group-import-offline">
            <Notice title={t.t(`GroupImport.offlineTitle`)}>{t.t(`GroupImport.offline`)}</Notice>
          </div>
        )}
        {props.reminder !== undefined && (
          <ImportWarning name={props.reminder} navigate={navigate} onDismiss={props.onDismiss} />
        )}
        <div ref={picker}>
          <FileInput
            // A new attempt is a new picker, so the file the last one showed goes with it.
            key={props.attempt ?? 0}
            id={FILE_INPUT_ID}
            name="file"
            accept=".json,application/json"
            // No size limit here: the app checks the size, so the refusal is said once, in the
            // notice below.
            label={t.t(`GroupImport.file`)}
            hint={maxBytes === undefined
              ? undefined
              : maxBytes === null
              ? t.t(`GroupImport.fileHintAnySize`)
              : t.t(`GroupImport.fileHint`, { size: megabytes(maxBytes) })}
            disabled={importing || props.uncertain}
            previews={false}
            labels={{
              browse: t.t(`GroupImport.browse`),
              wrongType: () => t.t(`GroupImport.notExport`),
            }}
            onFiles={(files) => props.onFile?.(files[0] ?? null)}
          />
        </div>
        <p role="status" aria-live="polite" class="sr-only" data-e2e="group-import-status">
          {warning ? `${status} ${warning}` : status}
        </p>
        {state.step !== "choose" && (
          <Step {...props} heading={heading} status={status} warning={warning} offline={offline} />
        )}
      </Stack>
    </Stack>
  )
}

/** A previous visit's reminder can be dismissed. A live retry keeps its warning. */
function ImportWarning(
  { name, navigate, onDismiss }: Pick<GroupImportScreenProps, "name" | "navigate" | "onDismiss">,
) {
  const t = useAppText()
  return (
    <div
      data-e2e={onDismiss ? "group-import-reminder" : "group-import-uncertain"}
      class="wrap-anywhere"
    >
      <Notice tone="warning" urgent={!onDismiss}>
        {t.t(`GroupImport.uncertain`, { name: isolate(name) })}
        <div class="mt-2 flex flex-wrap gap-2">
          <Button
            href={SCREEN_PATHS.groups}
            navigate={navigate}
            variant="secondary"
            class="min-h-11 sm:min-h-9"
          >
            {t.t(`GroupImport.checkGroups`)}
          </Button>
          {onDismiss && (
            <Button
              type="button"
              variant="secondary"
              class="min-h-11 sm:min-h-9"
              onClick={onDismiss}
            >
              {t.t(`OfflineStatus.dismiss`)}
            </Button>
          )}
        </div>
      </Notice>
    </div>
  )
}

/** What the page shows under the picker for one step, its heading first. */
function Step(
  props: GroupImportScreenProps & {
    heading: RefObject<HTMLHeadingElement>
    status: string
    warning: string | undefined
    offline: boolean
  },
): JSX.Element | null {
  const { state, heading, status, warning, offline, importing = false } = props
  const warningId = useId()
  const t = useAppText()
  // The heading is the step's title and where focus goes; the live region above has said it, so
  // the notices under it are no live regions of their own.
  const title = (
    <h2
      ref={heading}
      tabIndex={-1}
      class="text-base font-semibold text-foreground outline-none"
      data-e2e="group-import-heading"
    >
      {status}
    </h2>
  )
  const chooseAnother = (
    <div>
      <Button
        type="button"
        variant="secondary"
        class="min-h-11 w-full sm:min-h-9 sm:w-auto"
        data-e2e="group-import-choose-another"
        onClick={props.onChooseAnother}
      >
        {t.t(`GroupImport.chooseAnother`)}
      </Button>
    </div>
  )
  switch (state.step) {
    case "uploading":
      return (
        <Stack data-e2e="group-import-uploading">
          {title}
          <Progress value={state.sent} max={state.total} ariaLabel={status} />
        </Stack>
      )
    case "checking":
      return <div data-e2e="group-import-checking">{title}</div>
    case "unchecked":
      return (
        <Stack data-e2e="group-import-unchecked">
          {title}
          <Notice
            tone="danger"
            live={false}
            action={
              <Button
                size="sm"
                variant="secondary"
                disabled={offline}
                data-e2e="group-import-retry"
                onClick={props.onRetryCheck}
              >
                {t.t(`GroupImport.retry`)}
              </Button>
            }
          >
            {t.t(state.viewOnly ? `Reason.VIEW_ONLY` : `GroupImport.uncheckedHint`)}
          </Notice>
        </Stack>
      )
    case "refused": {
      const shown = state.problems.slice(0, 5)
      // Server checks stop at GROUP_IMPORT_PROBLEMS_MAX (20), so `more` is capped at 15.
      const more = state.total - shown.length
      return (
        <Stack data-e2e="group-import-refused">
          {title}
          <Notice tone="danger" live={false}>
            {
              // One reason reads as a sentence; a list of one draws a lone bullet.
              shown.length === 1 && more <= 0
                ? <p data-e2e="group-import-problem">{problemText(t, shown[0])}</p>
                : (
                  <ul class="list-disc space-y-1 ps-4">
                    {shown.map((problem, index) => (
                      <li key={index} data-e2e="group-import-problem">
                        {problemText(t, problem)}
                      </li>
                    ))}
                    {more > 0 && (
                      <li data-e2e="group-import-more">
                        {t.t(`GroupImport.more`, { count: more })}
                      </li>
                    )}
                  </ul>
                )
            }
          </Notice>
          {chooseAnother}
        </Stack>
      )
    }
    case "plan":
      return (
        <Stack>
          {title}
          <div data-e2e="plan-refusal" data-entitlement={state.refusal.entitlement}>
            <Notice tone="warning" live={false} title={t.t(`GroupImport.planTitle`)}>
              {planText(t, state.refusal, state.notes)}
            </Notice>
          </div>
          {chooseAnother}
        </Stack>
      )
    case "checked":
      return (
        <ScreenForm pending={importing} onSubmit={() => props.onImport?.()}>
          <Stack>
            <div data-e2e="group-import-checked">{title}</div>
            {warning && (
              <p id={warningId} class="text-muted" data-e2e="group-import-skipped">
                {warning}
              </p>
            )}
            {
              // Offline, the offline notice says why; "Try again" would only fail again.
              props.importFailed && !offline && (
                <div data-e2e="group-import-failed">
                  <Notice tone="danger" urgent>
                    {say(
                      t,
                      props.importFailed === true ? `GroupImport.failed` : props.importFailed,
                    )}
                  </Notice>
                </div>
              )
            }
            {props.uncertain && <ImportWarning name={props.name} navigate={props.navigate} />}
            <Field
              id="group-import-name"
              label={t.t(`GroupImport.name`)}
              error={messageText(t, props.nameError)}
              required
            >
              <Input
                name="name"
                data-e2e="group-import-name"
                autocomplete="off"
                maxLength={100}
                value={props.name}
                readOnly={props.uncertain}
                onInput={(event) => props.onNameChange?.(event.currentTarget.value)}
                required
              />
            </Field>
            <div class="flex flex-col gap-2 sm:flex-row sm:justify-end">
              <Button
                type="submit"
                class="min-h-11 w-full sm:min-h-9 sm:w-auto"
                busy={importing}
                busyLabel={t.t(`GroupImport.importing`)}
                disabled={offline}
                aria-describedby={warning ? warningId : undefined}
                data-e2e="group-import-submit"
              >
                {t.t(props.uncertain ? `GroupImport.retry` : `GroupImport.submit`)}
              </Button>
            </div>
          </Stack>
        </ScreenForm>
      )
    case "choose":
      return null
  }
}
