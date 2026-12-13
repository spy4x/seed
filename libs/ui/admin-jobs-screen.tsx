import type { JSX } from "preact"
import { useEffect, useRef, useState } from "preact/hooks"
import { Badge } from "@spy4x/preact-ui/badge"
import { Button } from "@spy4x/preact-ui/button"
import { ConfirmDialog } from "@spy4x/preact-ui/confirm-dialog"
import { DataTable, type DataTableColumn } from "@spy4x/preact-ui/data-table"
import { DropdownItem } from "@spy4x/preact-ui/dropdown"
import { EmptyState } from "@spy4x/preact-ui/empty-state"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { Field } from "@spy4x/preact-ui/field"
import { Input } from "@spy4x/preact-ui/input"
import { Stack } from "@spy4x/preact-ui/layout"
import { Link } from "@spy4x/preact-ui/link"
import { LoadingSkeleton } from "@spy4x/preact-ui/loading-skeleton"
import { Notice } from "@spy4x/preact-ui/notice"
import { PageHeader } from "@spy4x/preact-ui/page-header"
import { RadioChips } from "@spy4x/preact-ui/radio-chips"
import { Tabs } from "@spy4x/preact-ui/tabs"
import { Rich } from "@spy4x/preact-ui/i18n"
import type { Translator } from "@spy4x/platform/universal/i18n"
import {
  ADMIN_JOB_SEARCH_MAX,
  ADMIN_JOB_STATE_FILTERS,
  type AdminJobFilter,
  type AdminJobListResponse,
  type AdminJobRow,
  AdminJobState,
  type AdminJobStateFilter,
  type AdminRepeatingJob,
} from "@domain/identity"
import { CatalogThumbnail } from "./admin-catalog.tsx"
import {
  ADMIN_JOB_PATHS,
  AtClock,
  attemptsLine,
  jobName,
  JobStateBadge,
  jobWaits,
  JobWhen,
  PhotoOf,
  useFocusAfterAction,
} from "./admin-job-parts.tsx"
import { type Navigate, ScreenForm } from "./progressive.tsx"
import { useAdminText } from "./i18n.ts"

export { ADMIN_JOB_PATHS, JobStateBadge, jobWaits }
export {
  type AdminJobAction,
  AdminJobScreen,
  type AdminJobScreenProps,
} from "./admin-job-detail.tsx"

/** Each state chip's word, alone and with its count once the list has loaded. */
const CHIP_LABELS: Record<AdminJobStateFilter, { label: string; counted: string }> = {
  all: { label: `AdminJobs.all`, counted: `AdminJobs.chipAll` },
  failed: { label: `AdminJobs.failedChip`, counted: `AdminJobs.chipFailed` },
  retrying: { label: `AdminJobs.retryingChip`, counted: `AdminJobs.chipRetrying` },
  scheduled: { label: `AdminJobs.scheduledChip`, counted: `AdminJobs.chipScheduled` },
  running: { label: `AdminJobs.runningChip`, counted: `AdminJobs.chipRunning` },
  done: { label: `AdminJobs.doneChip`, counted: `AdminJobs.chipDone` },
  cancelled: { label: `AdminJobs.cancelledChip`, counted: `AdminJobs.chipCancelled` },
}

/** `true` once `pending` has lasted `ms`, so a quick answer shows no flash of a skeleton. */
function useLate(pending: boolean, ms = 300): boolean {
  const [late, setLate] = useState(false)
  useEffect(() => {
    if (!pending) {
      setLate(false)
      return
    }
    const timer = setTimeout(() => setLate(true), ms)
    return () => clearTimeout(timer)
  }, [pending])
  return late
}

/** What the run's "When" says: its next run while it waits, else when it started or ended. */
function WhenCell({ job }: { job: AdminJobRow }): JSX.Element {
  const t = useAdminText()
  const label = (text: string) => <span class="text-muted">{text}</span>
  if (jobWaits(job.state)) {
    return (
      <span class="whitespace-nowrap text-sm">
        <Rich
          parts={t.parts(`AdminJobs.nextRunAt`)}
          tags={{ label, when: () => <JobWhen at={job.dueAt} /> }}
        />
      </span>
    )
  }
  if (job.state === AdminJobState.Running) {
    return (
      <span class="whitespace-nowrap text-sm">
        <Rich
          parts={t.parts(`AdminJobs.startedAt`)}
          tags={{ label, when: () => <JobWhen at={job.startedAt ?? job.dueAt} /> }}
        />
      </span>
    )
  }
  return job.finishedAt
    ? <JobWhen class="whitespace-nowrap text-sm" at={job.finishedAt} />
    : <span class="text-sm text-muted">{t.t(`AdminJobs.notYet`)}</span>
}

/**
 * The table on top of preact-ui's `DataTable`: it fits its rows, pads cells 1rem (0.75rem on a
 * phone), and on a phone shows only the job's cell, which then carries the state, attempts and time
 * on a meta line. Positions follow `runColumns`: 2 status, 3 attempts, 4 when.
 */
const TABLE_CLASS = [
  `[&>div:first-child]:min-h-0`,
  `[&_:is(th,td)]:px-4`,
  `max-sm:[&_:is(th,td)]:px-3`,
  `max-sm:[&_:is(th,td):nth-child(n+2)]:hidden`,
].join(` `)

function runColumns(
  t: Translator<string>,
  navigate?: Navigate,
): DataTableColumn<AdminJobRow, never>[] {
  return [
    {
      id: `job`,
      header: t.t(`AdminJobs.job`),
      render: (job) => (
        <div class="flex min-w-0 items-start gap-3">
          {job.photo && (
            <CatalogThumbnail photoId={job.photo.ready ? job.photo.id : null} size="size-10" />
          )}
          <div class="flex min-w-0 flex-col gap-1">
            <Link
              href={ADMIN_JOB_PATHS.job(job.id)}
              navigate={navigate}
              class="pc-link line-clamp-2 font-medium"
              data-e2e={`admin-job-${job.id}`}
            >
              {job.label}
            </Link>
            <span class="font-mono text-xs text-muted wrap-anywhere">{job.kind}</span>
            {job.errorCode && (
              <span class="font-mono text-xs text-danger wrap-anywhere" data-e2e="admin-job-error">
                {job.errorCode}
              </span>
            )}
            {job.photo && <PhotoOf photo={job.photo} t={t} navigate={navigate} />}
            <span class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted sm:hidden">
              <JobStateBadge state={job.state} />
              <span>{attemptsLine(t, job)}</span>
              <WhenCell job={job} />
            </span>
          </div>
        </div>
      ),
    },
    {
      id: `state`,
      header: t.t(`AdminJobs.status`),
      render: (job) => <JobStateBadge state={job.state} />,
    },
    {
      id: `attempts`,
      header: t.t(`AdminJobs.attemptsHeader`),
      render: (job) => (
        <span class="whitespace-nowrap text-sm tabular-nums">{attemptsLine(t, job)}</span>
      ),
    },
    { id: `when`, header: t.t(`AdminJobs.when`), render: (job) => <WhenCell job={job} /> },
  ]
}

/** The page's two tabs. */
export type AdminJobsTab = `runs` | `repeating`

/** A confirmation the list page may hold open. */
export type AdminJobsConfirm =
  | { kind: `retryAll`; count: number }
  | { kind: `runRepeating`; job: AdminRepeatingJob }

export interface AdminJobsScreenProps {
  tab: AdminJobsTab
  onTab: (tab: AdminJobsTab) => void
  /** What the address asked for; the search form and the chips start from it. */
  filter: AdminJobFilter
  /** The page of runs, or `null` while it loads. */
  list: AdminJobListResponse | null
  pending: boolean
  /** Why the list could not be read, or `null`. */
  error: string | null
  onSearch: (filter: AdminJobFilter) => void
  onPage: (page: number) => void
  onReload: () => void
  /** The repeating jobs, or `null` while they load. */
  repeating: readonly AdminRepeatingJob[] | null
  repeatingError: string | null
  onReloadRepeating: () => void
  /** The repeating job whose "Run now" is in flight, or `null`. */
  starting: string | null
  /** Runs a repeating job now; the screen asks first for one that sends mail. */
  onRunRepeating: (job: AdminRepeatingJob) => void
  confirm: AdminJobsConfirm | null
  confirmPending: boolean
  confirmError: string | null
  onOpenConfirm: (confirm: AdminJobsConfirm) => void
  onCloseConfirm: () => void
  onConfirm: (confirm: AdminJobsConfirm) => void
  navigate?: Navigate
}

/**
 * The Jobs page: every run of a background job, filtered by state and searched by name, and
 * the repeating jobs with their schedules. A run's name opens its page. Names, states, attempts,
 * error classes and times only: a job keeps no data and no error message.
 */
export function AdminJobsScreen(props: AdminJobsScreenProps): JSX.Element {
  const failed = props.list?.counts.failed ?? 0
  const t = useAdminText()
  return (
    <Stack>
      <PageHeader
        title={t.t(`AdminJobs.title`)}
        // The header truncates its subtitle; wrapping it lets a phone show the whole sentence.
        subtitle={<span class="whitespace-normal">{t.t(`AdminJobs.subtitle`)}</span>}
        subtitleDataE2E="admin-jobs-subtitle"
        titleDataE2E="admin-jobs-title"
        menu={failed > 0
          ? (
            <DropdownItem
              dataE2E="admin-jobs-retry-all"
              onClick={() => props.onOpenConfirm({ kind: `retryAll`, count: failed })}
            >
              {t.t(`AdminJobs.retryAll`, { count: failed })}
            </DropdownItem>
          )
          : undefined}
        menuDataE2E="admin-jobs-menu"
      />
      <Tabs
        label={t.t(`AdminJobs.title`)}
        active={props.tab}
        onChange={(id) => props.onTab(id as AdminJobsTab)}
        tabs={[
          { id: `runs`, label: t.t(`AdminJobs.runs`), content: <Runs {...props} /> },
          {
            id: `repeating`,
            label: t.t(`AdminJobs.repeating`),
            content: <Repeating {...props} />,
          },
        ]}
      />
      {props.confirm && <ListConfirm {...props} confirm={props.confirm} />}
    </Stack>
  )
}

function Runs(props: AdminJobsScreenProps): JSX.Element {
  const { filter, list, error, navigate } = props
  const t = useAdminText()
  const count = useRef<HTMLParagraphElement>(null)
  useFocusAfterAction(props.confirm !== null, props.confirmPending, props.confirmError, count)
  const late = useLate(list === null && !error)
  const filtered = filter.query !== `` || filter.state !== `all`
  const clear = () => props.onSearch({ query: ``, state: `all`, page: 1 })
  return (
    <Stack>
      <div class="flex flex-col gap-4">
        <RadioChips
          legend={t.t(`AdminJobs.status`)}
          hideLegend
          name="state"
          value={filter.state}
          optionsClass="flex flex-nowrap gap-2 overflow-x-auto pb-1"
          onChange={(value) =>
            props.onSearch({ ...filter, state: value as AdminJobStateFilter, page: 1 })}
          options={ADMIN_JOB_STATE_FILTERS.map((state) => ({
            value: state,
            label: list
              ? t.t(CHIP_LABELS[state].counted, { count: list.counts[state] })
              : t.t(CHIP_LABELS[state].label),
            inputAttributes: { "data-e2e": `admin-jobs-chip-${state}` },
          }))}
        />
        <ScreenForm
          pending={props.pending}
          onSubmit={(data) =>
            props.onSearch({ ...filter, query: String(data.get(`q`) ?? ``).trim(), page: 1 })}
        >
          {/* Keyed by the query, so going back in history shows the search that page had. */}
          <div key={filter.query} class="flex flex-wrap items-end gap-3" role="search">
            <div class="min-w-0 flex-1 basis-60 sm:max-w-md">
              <Field id="admin-jobs-q" label={t.t(`AdminJobs.job`)}>
                <Input
                  name="q"
                  type="search"
                  placeholder={t.t(`AdminJobs.searchPlaceholder`)}
                  data-e2e="admin-jobs-search"
                  defaultValue={filter.query}
                  maxLength={ADMIN_JOB_SEARCH_MAX}
                  autocomplete="off"
                />
              </Field>
            </div>
            <Button
              type="submit"
              data-e2e="admin-jobs-submit"
              busy={props.pending}
              busyLabel={t.t(`AdminJobs.searching`)}
            >
              {t.t(`AdminJobs.search`)}
            </Button>
            {filtered && (
              <Button variant="ghost" data-e2e="admin-jobs-clear" onClick={clear}>
                {t.t(`AdminJobs.clear`)}
              </Button>
            )}
          </div>
        </ScreenForm>
      </div>

      {list === null
        ? error
          ? (
            <div class="flex flex-col items-start gap-3" data-e2e="admin-jobs-error">
              <ErrorState message={t.t(`AdminJobs.loadError`)} />
              <Button variant="secondary" onClick={props.onReload}>{t.t(`AdminJobs.retry`)}</Button>
            </div>
          )
          : late && (
            <div role="status" aria-label={t.t(`AdminJobs.loading`)} data-e2e="admin-jobs-loading">
              <LoadingSkeleton rows={5} />
            </div>
          )
        : (
          <>
            <ErrorState message={error} />
            <p
              ref={count}
              tabIndex={-1}
              class="text-sm text-muted"
              data-e2e="admin-jobs-count"
              aria-live="polite"
            >
              {t.t(`AdminJobs.count`, { count: list.total })}
            </p>
            {list.total === 0 && filter.state === `failed` && filter.query === ``
              ? (
                <div data-e2e="admin-jobs-none-failed">
                  <Notice tone="success">{t.t(`AdminJobs.noneFailed`)}</Notice>
                </div>
              )
              : (
                <div data-e2e="admin-jobs-list">
                  <DataTable
                    mode="server"
                    class={TABLE_CLASS}
                    columns={runColumns(t, navigate)}
                    rows={list.jobs}
                    sort={[]}
                    onSortChange={() => {}}
                    caption={t.t(`AdminJobs.runsCaption`)}
                    captionHidden
                    rowKey={(job) => job.id}
                    empty={filtered
                      ? (
                        <EmptyState
                          inset
                          title={t.t(`AdminJobs.noMatch`)}
                          description={t.t(`AdminJobs.noMatchHint`)}
                          action={
                            <Button variant="secondary" onClick={clear}>
                              {t.t(`AdminJobs.clear`)}
                            </Button>
                          }
                        />
                      )
                      : (
                        <EmptyState
                          inset
                          title={t.t(`AdminJobs.noneYet`)}
                          description={t.t(`AdminJobs.noneYetHint`, { count: list.keptDays })}
                        />
                      )}
                    paging={{
                      page: list.page,
                      pageSize: list.pageSize,
                      total: list.total,
                      onChange: props.onPage,
                      label: t.t(`AdminJobs.pages`),
                    }}
                  />
                </div>
              )}
            <p class="text-xs text-muted">
              {t.t(`AdminJobs.keptDays`, { count: list.keptDays })}
            </p>
          </>
        )}
    </Stack>
  )
}

function Repeating(props: AdminJobsScreenProps): JSX.Element {
  const { repeating, repeatingError, navigate } = props
  const t = useAdminText()
  const late = useLate(repeating === null && !repeatingError)
  if (repeating === null) {
    return repeatingError
      ? (
        <div class="flex flex-col items-start gap-3" data-e2e="admin-repeating-error">
          <ErrorState message={t.t(`AdminJobs.loadError`)} />
          <Button variant="secondary" onClick={props.onReloadRepeating}>
            {t.t(`AdminJobs.retry`)}
          </Button>
        </div>
      )
      : late
      ? (
        <div role="status" aria-label={t.t(`AdminJobs.loading`)}>
          <LoadingSkeleton rows={3} />
        </div>
      )
      : <div />
  }
  const columns: DataTableColumn<AdminRepeatingJob, never>[] = [
    {
      id: `job`,
      header: t.t(`AdminJobs.job`),
      render: (job) => (
        <div class="flex min-w-0 flex-col gap-1">
          {job.nextId
            ? (
              <Link
                href={ADMIN_JOB_PATHS.job(job.nextId)}
                navigate={navigate}
                class="pc-link font-medium"
              >
                {job.label}
              </Link>
            )
            : <span class="font-medium">{job.label}</span>}
          <span class="font-mono text-xs text-muted wrap-anywhere">{job.kind}</span>
          <span class="text-xs text-muted sm:hidden">{job.schedule}</span>
          {job.lastFailed && (
            <span class="text-xs text-danger sm:hidden">{t.t(`AdminJobs.lastRunFailed`)}</span>
          )}
        </div>
      ),
    },
    {
      id: `schedule`,
      header: t.t(`AdminJobs.schedule`),
      render: (job) => (
        <span class="text-sm" data-e2e="admin-repeating-schedule">{job.schedule}</span>
      ),
    },
    {
      id: `last`,
      header: t.t(`AdminJobs.lastRun`),
      render: (job) =>
        job.lastRunAt
          ? (
            <span class="flex flex-wrap items-center gap-2 text-sm">
              {job.lastFailed
                ? <Badge text={t.t(`AdminJobs.failed`)} tone="danger" variant="outline" />
                : <Badge text={t.t(`AdminJobs.done`)} tone="success" variant="outline" />}
              <JobWhen at={job.lastRunAt} />
            </span>
          )
          : <span class="text-sm text-muted">{t.t(`AdminJobs.notYet`)}</span>,
    },
    {
      id: `next`,
      header: t.t(`AdminJobs.nextRun`),
      render: (job) =>
        job.nextRunAt
          ? <JobWhen class="whitespace-nowrap text-sm" at={job.nextRunAt} />
          : <span class="text-sm text-muted">{t.t(`AdminJobs.noneWaiting`)}</span>,
    },
    {
      id: `action`,
      header: t.t(`AdminJobs.action`),
      render: (job) =>
        job.running ? <Badge text={t.t(`AdminJobs.running`)} tone="info" /> : (
          <Button
            size="sm"
            variant="secondary"
            busy={props.starting === job.kind}
            busyLabel={t.t(`AdminJobs.starting`)}
            data-e2e={`admin-repeating-run-${job.kind}`}
            aria-label={t.t(`AdminJobs.runJobNow`, { job: job.label })}
            onClick={() =>
              job.sendsMail
                ? props.onOpenConfirm({ kind: `runRepeating`, job })
                : props.onRunRepeating(job)}
          >
            {t.t(`AdminJobs.runNow`)}
          </Button>
        ),
    },
  ]
  return (
    <div data-e2e="admin-repeating">
      <DataTable
        class={[
          `[&>div:first-child]:min-h-0`,
          `[&_:is(th,td)]:px-4`,
          `max-sm:[&_:is(th,td)]:px-3`,
          `max-sm:[&_:is(th,td):nth-child(2)]:hidden`,
          `max-sm:[&_:is(th,td):nth-child(3)]:hidden`,
        ].join(` `)}
        columns={columns}
        rows={repeating}
        sort={[]}
        onSortChange={() => {}}
        caption={t.t(`AdminJobs.repeatingCaption`)}
        captionHidden
        rowKey={(job) => job.kind}
        empty={
          <EmptyState
            inset
            title={t.t(`AdminJobs.noRepeats`)}
            description={t.t(`AdminJobs.noRepeatsHint`)}
          />
        }
      />
    </div>
  )
}

function ListConfirm(
  props: AdminJobsScreenProps & { confirm: AdminJobsConfirm },
): JSX.Element {
  const { confirm } = props
  const t = useAdminText()
  const many = confirm.kind === `retryAll`
  return (
    <ConfirmDialog
      title={many
        ? t.t(`AdminJobs.retryAllTitle`, { count: confirm.count })
        : t.t(`AdminJobs.runNowTitle`)}
      confirmLabel={t.t(many ? `AdminJobs.runAgain` : `AdminJobs.runNow`)}
      busy={props.confirmPending}
      busyLabel={t.t(`AdminJobs.starting`)}
      onConfirm={() => {
        props.onConfirm(confirm)
        return false
      }}
      onCancel={props.onCloseConfirm}
      dataE2E="admin-jobs-confirm"
      confirmDataE2E="admin-jobs-confirm-ok"
    >
      <Stack>
        <p class="text-sm text-muted">
          {many ? t.t(`AdminJobs.retryAllText`, { count: confirm.count }) : (
            <Rich
              parts={t.parts(
                confirm.job.nextRunAt ? `AdminJobs.runsNowInstead` : `AdminJobs.runsNow`,
                { job: confirm.job.label },
              )}
              tags={{
                job: jobName,
                at: () => confirm.job.nextRunAt ? <AtClock at={confirm.job.nextRunAt} /> : null,
              }}
            />
          )}
        </p>
        <ErrorState message={props.confirmError} />
      </Stack>
    </ConfirmDialog>
  )
}
