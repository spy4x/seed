/**
 * The ready step of `/imports/:id`: column mapping, row review table, and refused rows table.
 *
 * @module
 */
import type { JSX } from "preact"
import { useEffect, useRef, useState } from "preact/hooks"
import { Button } from "@spy4x/preact-ui/button"
import { Checkbox } from "@spy4x/preact-ui/checkbox"
import { ConfirmDialog } from "@spy4x/preact-ui/confirm-dialog"
import { useFormat } from "@spy4x/preact-ui/format"
import { type ColumnMap, ImportMapper, type ImportPreviewRow } from "@spy4x/preact-ui/import-mapper"
import { Notice } from "@spy4x/preact-ui/notice"
import { SegmentedControl } from "@spy4x/preact-ui/segmented-control"
import { Table } from "@spy4x/preact-ui/table"
import type { Translator } from "@spy4x/platform/universal/i18n"
import type {
  ImportCheckResult,
  ImportChoices,
  ImportField,
  ImportRowReview,
  ImportSummary,
} from "@domain/imports"
import { useAppText } from "./i18n.ts"
import type { ImportKindView, ImportKindWords } from "./import-kinds.ts"
import { type Message, messageText } from "./message.ts"
import { ScreenForm } from "./progressive.tsx"

/** The mapper's root id: a field's select is `import-mapper-<key>`, which the main button focuses. */
export const IMPORT_MAPPER_ID = "import-mapper"

/** The classes of a button alone on its line: full width and 44 px tall on a phone. */
export const IMPORT_WIDE_BUTTON = "min-h-11 w-full sm:min-h-9 sm:w-auto"

/** How many reviewed rows the table shows at first, and how many more each press adds. */
export const IMPORT_REVIEW_PAGE = 50

/**
 * The rows a save writes: the valid ones, less those the review skips, plus the overridable skips
 * the person kept.
 */
export function toSave(check: ImportCheckResult, keep: readonly number[]): number {
  const skipped = check.reviews?.filter((review) => !willSave(review, keep)).length ?? 0
  return check.valid - skipped
}

/** Whether a save writes this reviewed row: not skipped, or skipped overridably and kept. */
function willSave(review: ImportRowReview, keep: readonly number[]): boolean {
  return review.skip === null || (review.overridable && keep.includes(review.row))
}

/** Why the last save or undo failed, over the buttons, said at once. */
export function ImportActionError({ error }: { error?: Message | null }): JSX.Element | null {
  const t = useAppText()
  const shown = messageText(t, error)
  if (!shown) return null
  return (
    <div data-e2e="import-error">
      <Notice tone="danger" urgent>{shown}</Notice>
    </div>
  )
}

/** Props for the ready step (`ImportReadyStep`). */
export interface ImportReadyProps {
  kind: ImportKindView
  summary: ImportSummary
  words: ImportKindWords
  mapping: ColumnMap
  onMap?: (key: string, column: number | null) => void
  check: ImportCheckResult | null
  checking?: boolean
  committing?: boolean
  offline?: boolean
  error?: Message | null
  onCommit?: () => void
  choices?: ImportChoices
  keep?: readonly number[]
  onChoose?: (row: number, field: string, value: string) => void
  onKeep?: (row: number, on: boolean) => void
  /** The cancel was asked for and has not answered yet. */
  cancelling?: boolean
  /** Deletes the import with its file, once the person confirmed it. */
  onCancel?: () => void
}

/**
 * "Cancel import" behind a confirmation, for an import read but not saved: the server deletes it
 * with its file. Dismissing the dialog returns focus to the button (the dialog restores it).
 */
export function CancelImport(
  props: { cancelling?: boolean; disabled?: boolean; onCancel?: () => void },
): JSX.Element {
  const t = useAppText()
  const [confirming, setConfirming] = useState(false)
  return (
    <>
      <Button
        type="button"
        variant="secondary"
        class={IMPORT_WIDE_BUTTON}
        busy={props.cancelling}
        busyLabel={t.t(`Import.cancelling`)}
        disabled={props.disabled}
        data-e2e="import-cancel"
        onClick={() => setConfirming(true)}
      >
        {t.t(`Import.cancelImport`)}
      </Button>
      {confirming && (
        <ConfirmDialog
          title={t.t(`Import.cancelTitle`)}
          message={t.t(`Import.cancelText`)}
          confirmLabel={t.t(`Import.cancelImport`)}
          cancelLabel={t.t(`Import.cancelKeep`)}
          tone="danger"
          dataE2E="import-cancel-dialog"
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false)
            props.onCancel?.()
          }}
        />
      )}
    </>
  )
}

/**
 * A read import: the mapper, the check's line, the review's rows when the kind has a review, the
 * refused rows past the preview, the main button and "Cancel import". The main button is disabled
 * only offline or while a cancel runs: with a required field unmapped it moves focus to that field,
 * and with no row to save it says why.
 */
export function ImportReadyStep(props: ImportReadyProps): JSX.Element {
  const { summary, words, check, mapping, committing = false, keep = [] } = props
  const t = useAppText()
  const format = useFormat()
  const [noValid, setNoValid] = useState(false)
  const noValidRef = useRef<HTMLDivElement>(null)
  const form = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (noValid) noValidRef.current?.focus()
  }, [noValid])
  // A new check or a kept row changes the count: the message waits for the next press.
  useEffect(() => setNoValid(false), [check, props.keep])
  const preview = summary.preview
  const offset = preview?.columns ? 1 : 0
  const sample = preview?.sample ?? []
  const errorsOf = new Map(check?.rows.map((row) => [row.row, row.errors]) ?? [])
  // A choice field is the review's, never a column of the file: the mapper leaves it out.
  const fields = summary.fields.filter((field) => !field.choice).map((field) => ({
    key: field.key,
    label: words.field(field.key, field.label),
    required: field.required,
  }))
  const rows: ImportPreviewRow[] = sample.map((cells, index) => ({
    line: index + 1 + offset,
    values: Object.fromEntries(
      fields.map((field) => {
        const column = mapping[field.key]
        return [field.key, column === null || column === undefined ? `` : cells[column] ?? ``]
      }),
    ),
    errors: errorsOf.get(index + 1),
  }))
  const further = check?.rows.filter((row) => row.row > sample.length) ?? []
  const more = check ? check.withErrors - check.rows.length : 0
  const total = summary.rowCount ?? check?.rowCount ?? 0
  return (
    <ScreenForm
      pending={committing}
      onSubmit={() => {
        const missing = fields.find((field) => field.required && mapping[field.key] == null)
        if (missing) {
          form.current?.querySelector<HTMLElement>(`#${IMPORT_MAPPER_ID}-${missing.key}`)?.focus()
          return
        }
        if (check && toSave(check, keep) === 0) {
          setNoValid(true)
          noValidRef.current?.focus()
          return
        }
        props.onCommit?.()
      }}
    >
      <div ref={form} class="flex flex-col gap-6">
        <ImportMapper
          id={IMPORT_MAPPER_ID}
          header={preview?.columns ?? null}
          sample={sample}
          fields={fields}
          value={mapping}
          onChange={(key, column) => props.onMap?.(key, column)}
          preview={rows}
          rowCount={total}
          pending={props.checking}
        />
        <p class="text-sm text-muted" data-e2e="import-check">
          {check &&
            t.t(`Import.checked`, { valid: format.number(check.valid), count: check.rowCount })}
        </p>
        {check?.reviews && (
          <ReviewRows
            {...props}
            reviews={check.reviews}
            fields={summary.fields}
            offset={offset}
            keep={keep}
          />
        )}
        {(further.length > 0 || more > 0) && (
          <section aria-labelledby="import-further" data-e2e="import-further">
            <h3 id="import-further" class="text-base font-semibold text-foreground">
              {t.t(`Import.further`)}
            </h3>
            <RefusedRows t={t} rows={further} offset={offset} more={more} />
          </section>
        )}
        <ImportActionError error={props.error} />
        {noValid && (
          <div ref={noValidRef} tabIndex={-1} class="outline-none" data-e2e="import-no-valid">
            <Notice tone="danger" live={false}>
              {check?.valid === 0 ? t.t(`Import.noValid`) : t.t(`Import.allSkipped`)}
            </Notice>
          </div>
        )}
        <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <CancelImport
            cancelling={props.cancelling}
            disabled={props.offline || committing}
            onCancel={props.onCancel}
          />
          <Button
            type="submit"
            class={IMPORT_WIDE_BUTTON}
            busy={committing}
            busyLabel={t.t(`Import.committing`)}
            disabled={props.offline || props.cancelling}
            data-e2e="import-submit"
          >
            {words.submit(check ? toSave(check, keep) : total)}
          </Button>
        </div>
      </div>
    </ScreenForm>
  )
}

type ReviewFilter = `all` | `import` | `skipped`

/**
 * Smaller than `sm`, the table becomes one card per row: the header is read by screen readers
 * only, and each cell is a line of its own with its column's name before it. Each card is the
 * library Card's `pc-card` with its `shadow-raised`. A stopgap until preact-components' `Table`
 * has a card mode of its own.
 */
const STACKED = [
  `mt-3 min-h-0`,
  `max-sm:bg-transparent max-sm:ring-0 max-sm:[&_table]:block max-sm:[&_table]:divide-y-0`,
  `max-sm:[&_thead]:sr-only max-sm:[&_tbody]:flex max-sm:[&_tbody]:flex-col max-sm:[&_tbody]:gap-3`,
  `max-sm:[&_tbody]:divide-y-0 max-sm:[&_tbody]:bg-transparent`,
  `max-sm:[&_tbody_tr]:flex max-sm:[&_tbody_tr]:flex-col max-sm:[&_tbody_tr]:gap-3`,
  `max-sm:[&_tbody_tr]:pc-card max-sm:[&_tbody_tr]:shadow-raised max-sm:[&_tbody_tr]:p-4`,
  `max-sm:[&_tbody_td]:p-0 max-sm:[&_tbody_th]:p-0`,
  // The library pads every cell `px-6`; half that gives the review more room in its 64 rem column.
  `sm:[&_tr>*]:px-3`,
].join(` `)

/** The longest value a review column keeps on one line: a date with its time fits. */
const ONE_LINE_MAX = 16

/** A row's line number: the row's header, and where "Show more" puts focus. */
const LINE_HEADER = `text-start font-medium tabular-nums focus-visible:outline-hidden ` +
  `focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-inset max-sm:font-semibold`

/** A column's name before its value in a phone's card; the header names it from `sm`. */
function CardLabel({ children }: { children: string }): JSX.Element {
  return <span aria-hidden="true" class="text-sm text-muted sm:hidden">{children}</span>
}

/**
 * "Check the rows": what the kind's review said of each valid row, under the mapper. A summary of
 * how many rows a save writes and skips, a filter, and the rows 50 at a time. Each row shows its
 * line, its mapped values, whether it is saved or why it is skipped, "Import anyway" on a skip the
 * person may override, and the kind's control for each choice field. "Show more" moves focus to the
 * first row it adds.
 */
function ReviewRows(
  props: ImportReadyProps & {
    reviews: readonly ImportRowReview[]
    fields: readonly ImportField[]
    offset: number
    keep: readonly number[]
  },
): JSX.Element {
  const { reviews, fields, offset, keep, words, kind, mapping } = props
  const t = useAppText()
  const disabled = props.committing === true || props.offline === true
  const [filter, setFilter] = useState<ReviewFilter>(`all`)
  const [shown, setShown] = useState(IMPORT_REVIEW_PAGE)
  const table = useRef<HTMLDivElement>(null)
  const focusRow = useRef<number | null>(null)
  useEffect(() => {
    if (focusRow.current === null) return
    table.current?.querySelector<HTMLElement>(`#import-review-line-${focusRow.current}`)?.focus()
    focusRow.current = null
  }, [shown])
  const columns = fields.filter((field) => !field.choice && mapping[field.key] != null)
  const choiceFields = fields.filter((field) => field.choice)
  const saved = reviews.filter((review) => willSave(review, keep)).length
  const listed = filter === `all`
    ? reviews
    : reviews.filter((review) => (review.skip === null) === (filter === `import`))
  const visible = listed.slice(0, shown)
  const left = listed.length - visible.length
  const label = (field: ImportField) => words.field(field.key, field.label)
  const cell = (review: ImportRowReview, field: ImportField) =>
    review.cells[mapping[field.key] as number] ?? ``
  // From `sm`, a column of short values with no space (dates, amounts) stays on one line; a long
  // value, such as a reference, may still break at its hyphens, and a phone's card always wraps.
  const oneLine = new Set(
    columns
      .filter((field) =>
        visible.every((review) => {
          const value = cell(review, field)
          return value.length <= ONE_LINE_MAX && !/\s/.test(value)
        })
      )
      .map((field) => field.key),
  )
  const nowrap = (field: ImportField) => oneLine.has(field.key) ? `sm:whitespace-nowrap` : ``
  // A cell with no value says so, as the mapper's preview does.
  const empty = () => <span class="text-muted">{t.t(`Import.emptyCell`)}</span>
  return (
    <section aria-labelledby="import-review" class="flex flex-col gap-3" data-e2e="import-review">
      <h3 id="import-review" class="text-base font-semibold text-foreground">
        {t.t(`Import.review`)}
      </h3>
      <p class="text-sm text-muted" data-e2e="import-review-summary">
        {t.t(`Import.toImport`, { count: saved })}
        <span aria-hidden="true">{` · `}</span>
        {t.t(`Import.skipped`, { count: reviews.length - saved })}
      </p>
      <SegmentedControl<ReviewFilter>
        ariaLabel={t.t(`Import.filter`)}
        class="self-start"
        value={filter}
        onChange={(value) => {
          setFilter(value)
          setShown(IMPORT_REVIEW_PAGE)
        }}
        options={[
          { value: `all`, label: t.t(`Import.filterAll`) },
          { value: `import`, label: t.t(`Import.filterToImport`) },
          { value: `skipped`, label: t.t(`Import.filterSkipped`) },
        ]}
      />
      {visible.length === 0
        ? <p class="text-sm text-muted" data-e2e="import-review-none">{t.t(`Import.reviewNone`)}</p>
        : (
          <div ref={table}>
            <Table
              class={STACKED}
              caption={t.t(`Import.reviewTable`)}
              captionClass="sr-only"
              rowDataE2E="import-review-row"
              headerSlot={
                <>
                  <th scope="col" class="text-start">{t.t(`Import.line`)}</th>
                  {columns.map((field) => (
                    <th key={field.key} scope="col" class="text-start">{label(field)}</th>
                  ))}
                  <th scope="col" class="text-start">{t.t(`Import.status`)}</th>
                  {choiceFields.map((field) => (
                    <th key={field.key} scope="col" class="text-start">{label(field)}</th>
                  ))}
                </>
              }
              bodyKeys={visible.map((review) => review.row)}
              bodySlots={visible.map((review) => {
                const line = review.row + offset
                const kept = keep.includes(review.row)
                const saving = willSave(review, keep)
                return (
                  <>
                    <th
                      scope="row"
                      id={`import-review-line-${review.row}`}
                      tabIndex={-1}
                      class={LINE_HEADER}
                      data-e2e="import-review-line"
                    >
                      <span aria-hidden="true" class="sm:hidden">{`${t.t(`Import.line`)} `}</span>
                      {line}
                    </th>
                    {columns.map((field) => (
                      <td
                        key={field.key}
                        class={`max-sm:flex max-sm:justify-between max-sm:gap-4 ${nowrap(field)}`}
                      >
                        <CardLabel>{label(field)}</CardLabel>
                        <bdi class="max-sm:text-end">{cell(review, field) || empty()}</bdi>
                      </td>
                    ))}
                    <td>
                      <div class="flex flex-col gap-2">
                        <div class="max-sm:flex max-sm:justify-between max-sm:gap-4">
                          <CardLabel>{t.t(`Import.status`)}</CardLabel>
                          <span
                            class={review.skip === null
                              ? `text-muted max-sm:text-end`
                              : `font-medium text-foreground max-sm:text-end`}
                            data-e2e="import-review-status"
                          >
                            {review.skip ?? t.t(`Import.willImport`)}
                          </span>
                        </div>
                        {review.skip !== null && review.overridable && (
                          <Checkbox
                            id={`import-keep-${review.row}`}
                            checked={kept}
                            disabled={disabled}
                            aria-label={t.t(`Import.keepLine`, { line })}
                            labelClass="min-h-11 w-full sm:min-h-9 sm:w-auto"
                            data-e2e="import-keep"
                            onChange={(event) =>
                              props.onKeep?.(review.row, event.currentTarget.checked)}
                          >
                            {t.t(`Import.keep`)}
                          </Checkbox>
                        )}
                      </div>
                    </td>
                    {choiceFields.map((field) => {
                      const suggestion = review.suggestions[field.key]
                      const control = saving
                        ? kind.review?.choice?.(field.key, {
                          row: review,
                          value: props.choices?.[review.row]?.[field.key] ?? suggestion ?? ``,
                          suggestion,
                          onChange: (value) => props.onChoose?.(review.row, field.key, value),
                          disabled,
                          id: `import-choice-${review.row}-${field.key}`,
                          label: t.t(`Import.choiceLine`, { field: label(field), line }),
                        })
                        : undefined
                      // A skipped row, or a field with neither a control nor a suggestion, says
                      // Empty from `sm`, and shows no line at all in a phone's card.
                      const shows = saving && (control != null || !!suggestion)
                      return (
                        <td key={field.key} class={shows ? `` : `max-sm:hidden`}>
                          {!shows && empty()}
                          {shows && (
                            // From `sm`, a kind's control is as wide as its longest value, up to
                            // 12 rem, so two choice columns still leave the file's columns room.
                            <div class="flex flex-col gap-1 sm:[&_select]:w-auto sm:[&_select]:max-w-48">
                              <CardLabel>{label(field)}</CardLabel>
                              {control ?? <bdi data-e2e="import-suggestion">{suggestion}</bdi>}
                            </div>
                          )}
                        </td>
                      )
                    })}
                  </>
                )
              })}
            />
          </div>
        )}
      {left > 0 && (
        <div>
          <Button
            type="button"
            variant="secondary"
            class={IMPORT_WIDE_BUTTON}
            data-e2e="import-review-more"
            onClick={() => {
              focusRow.current = listed[visible.length].row
              setShown(shown + IMPORT_REVIEW_PAGE)
            }}
          >
            {t.t(`Import.showMore`, { count: Math.min(left, IMPORT_REVIEW_PAGE) })}
          </Button>
        </div>
      )}
    </section>
  )
}

/**
 * The rows the check refused past the preview, as Line and Problem, and "and N more" when the
 * check stopped listing them. Local here: a list of problems by line, beside the library's mapper.
 */
export function RefusedRows(
  { t, rows, offset, more }: {
    t: Translator<string>
    rows: readonly { row: number; errors: readonly string[] }[]
    /** 1 when the file's first row names the columns, so line numbers count as a spreadsheet's. */
    offset: number
    /** How many refused rows the check did not list. */
    more: number
  },
): JSX.Element {
  return (
    <>
      {rows.length > 0 && (
        <Table
          // The library holds a table 300 px tall for a list; a few refused rows need no room.
          class="mt-3 min-h-0"
          caption={t.t(`Import.further`)}
          captionClass="sr-only"
          headerSlot={
            <>
              <th scope="col" class="text-start">{t.t(`Import.line`)}</th>
              <th scope="col" class="text-start">{t.t(`Import.problem`)}</th>
            </>
          }
          bodyKeys={rows.map((row) => row.row)}
          bodySlots={rows.map((row) => (
            <>
              <th scope="row" class="text-start font-normal tabular-nums" data-e2e="import-line">
                {row.row + offset}
              </th>
              <td data-e2e="import-problem">{row.errors.join(` `)}</td>
            </>
          ))}
        />
      )}
      {more > 0 && (
        <p class="mt-2 text-sm text-muted" data-e2e="import-more">
          {t.t(`Import.more`, { count: more })}
        </p>
      )}
    </>
  )
}
