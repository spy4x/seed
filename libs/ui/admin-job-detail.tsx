import type { JSX, RefObject } from "preact"
import { useRef } from "preact/hooks"
import { IconArrowPath, IconArrowRight, IconPlayCircle } from "@spy4x/preact-icons"
import { Button } from "@spy4x/preact-ui/button"
import { ConfirmDialog } from "@spy4x/preact-ui/confirm-dialog"
import { DropdownItem } from "@spy4x/preact-ui/dropdown"
import { FactList } from "@spy4x/preact-ui/fact-list"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { OnDay } from "@spy4x/preact-ui/format"
import { Stack } from "@spy4x/preact-ui/layout"
import { Link } from "@spy4x/preact-ui/link"
import { LoadingSkeleton } from "@spy4x/preact-ui/loading-skeleton"
import { PageAction, PageHeader } from "@spy4x/preact-ui/page-header"
import { Timeline, type TimelineItem } from "@spy4x/preact-ui/timeline"
import { type AdminJobDetail, AdminJobState } from "@domain/identity"
import { CatalogThumbnail } from "./admin-catalog.tsx"
import { ADMIN_PATHS } from "./admin-frame.tsx"
import { ADMIN_GROUP_PATHS } from "./admin-groups-list.tsx"
import { type Navigate } from "./progressive.tsx"
import { Rich } from "@spy4x/preact-ui/i18n"
import { useAdminText } from "./i18n.ts"
import {
  ADMIN_JOB_PATHS,
  AtClock,
  attemptsLine,
  jobName,
  JobStateBadge,
  jobWaits,
  PhotoOf,
  useFocusAfterAction,
  When,
} from "./admin-job-parts.tsx"

/** A run that will not run again: done, given up or cancelled. It is due no more. */
function jobFinished(state: AdminJobState): boolean {
  return state === AdminJobState.Done || state === AdminJobState.Failed ||
    state === AdminJobState.Cancelled
}

/** An action on one run. */
export type AdminJobAction = `retry` | `runNow` | `cancel`

export interface AdminJobScreenProps {
  /** The run, or `null` while it loads or when it could not be read. */
  job: AdminJobDetail | null
  error: string | null
  onReload: () => void
  /** The action whose confirmation is open, or `null`. */
  dialog: AdminJobAction | null
  /** An action is in flight, confirmed or not. */
  pending: boolean
  /** Why the action failed, shown in its dialog, or `null`. */
  dialogError: string | null
  onOpenDialog: (action: AdminJobAction) => void
  onCloseDialog: () => void
  /** Sends the action. The screen confirms first a cancel, and a job that sends mail. */
  onAction: (action: AdminJobAction) => void
  onCopyId: (id: string) => void
  navigate?: Navigate
}

function Time({ at }: { at: string | null }): JSX.Element {
  const t = useAdminText()
  return at ? <When at={at} /> : <span class="text-muted">{t.t(`AdminJobs.notYet`)}</span>
}

/** Primary action buttons that open a confirmation when a job sends mail. */
const PRIMARY_TRIGGERS: Record<`retry` | `runNow`, string> = {
  retry: `[data-e2e="admin-job-retry"]`,
  runNow: `[data-e2e="admin-job-run-now"]`,
}

/**
 * One run of a job: its state and the action that fits it as the page's primary action
 * (Run again for a failed run, Run now for a waiting one), its facts, what it is about and when it
 * happened. Cancel and Copy id sit in More actions. A run that sends mail, and every cancel, asks
 * first.
 */
export function AdminJobScreen(props: AdminJobScreenProps): JSX.Element {
  const { job, error, navigate } = props
  const t = useAdminText()
  const back = { href: ADMIN_JOB_PATHS.list, label: t.t(`AdminJobs.title`) }
  const page = useRef<HTMLDivElement>(null)
  const facts = useRef<HTMLElement>(null)
  useFocusAfterAction(props.dialog !== null, props.pending, props.dialogError, facts)

  if (!job) {
    return (
      <Stack>
        <PageHeader title={t.t(`AdminJobs.job`)} back={back} navigate={navigate} />
        {error
          ? (
            <div class="flex flex-col items-start gap-3" data-e2e="admin-job-load-error">
              <ErrorState message={error} />
              <Button variant="secondary" onClick={props.onReload}>{t.t(`AdminJobs.retry`)}</Button>
            </div>
          )
          : (
            <div role="status" aria-label={t.t(`AdminJobs.loadingJob`)}>
              <LoadingSkeleton rows={5} />
            </div>
          )}
      </Stack>
    )
  }

  const waits = jobWaits(job.state)
  const failed = job.state === AdminJobState.Failed
  const start = (action: `retry` | `runNow`) => {
    if (!job.sendsMail) return props.onAction(action)
    // A hotkey clicks the button without moving focus to it, so Modal would otherwise capture
    // `document.body` and return focus there on Escape. Focusing the button first gives both the
    // browser's `<dialog>` restore and Modal's own restore the right target.
    page.current?.querySelector<HTMLElement>(PRIMARY_TRIGGERS[action])?.focus()
    props.onOpenDialog(action)
  }
  const primary = failed
    ? (
      <PageAction
        label={t.t(props.pending ? `AdminJobs.starting` : `AdminJobs.runAgain`)}
        Icon={IconArrowPath}
        hotkey="r"
        disabled={props.pending}
        onClick={() => start(`retry`)}
        dataE2E="admin-job-retry"
      />
    )
    : waits
    ? (
      <PageAction
        label={t.t(props.pending ? `AdminJobs.starting` : `AdminJobs.runNow`)}
        Icon={IconPlayCircle}
        hotkey="n"
        disabled={props.pending}
        onClick={() => start(`runNow`)}
        dataE2E="admin-job-run-now"
      />
    )
    : undefined

  const timeline: TimelineItem[] = [
    {
      id: `created`,
      title: t.t(`AdminJobs.created`),
      at: job.createdAt,
      when: <When at={job.createdAt} />,
    },
  ]
  if (job.startedAt) {
    timeline.push({
      id: `started`,
      title: t.t(`AdminJobs.lastTry`),
      at: job.startedAt,
      when: <When at={job.startedAt} />,
      description: t.t(`AdminJobs.attempt`, { attempts: job.attempts, max: job.maxAttempts }),
    })
  }
  if (job.finishedAt) {
    const ended = job.state === AdminJobState.Failed
      ? { title: t.t(`AdminJobs.gaveUp`), tone: `danger` as const }
      : job.state === AdminJobState.Cancelled
      ? { title: t.t(`AdminJobs.cancelled`), tone: `warning` as const }
      : { title: t.t(`AdminJobs.finished`), tone: `success` as const }
    timeline.push({ id: `ended`, ...ended, at: job.finishedAt, when: <When at={job.finishedAt} /> })
  }

  return (
    <div ref={page}>
      <Stack>
        <PageHeader
          title={job.label}
          // The header truncates its subtitle; a long code name wraps instead, so a phone shows it
          // whole.
          subtitle={
            <span class="flex flex-wrap items-center gap-2 whitespace-normal">
              <JobStateBadge state={job.state} />
              <span class="min-w-0 font-mono text-xs wrap-anywhere">{job.kind}</span>
            </span>
          }
          back={back}
          navigate={navigate}
          action={primary}
          menu={
            <>
              {waits && job.cancellable && (
                <DropdownItem
                  danger
                  dataE2E="admin-job-cancel"
                  onClick={() => props.onOpenDialog(`cancel`)}
                >
                  {t.t(`AdminJobs.cancelJob`)}
                </DropdownItem>
              )}
              <DropdownItem dataE2E="admin-job-copy-id" onClick={() => props.onCopyId(job.id)}>
                {t.t(`AdminJobs.copyId`)}
              </DropdownItem>
            </>
          }
          menuDataE2E="admin-job-menu"
          titleDataE2E="admin-job-title"
        />

        <div class="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <section
            ref={facts as RefObject<HTMLElement>}
            tabIndex={-1}
            aria-label={t.t(`AdminJobs.details`)}
            class="rounded-xl border border-subtle bg-surface px-4 py-1"
            data-e2e="admin-job-facts"
          >
            <FactList
              facts={[
                { label: t.t(`AdminJobs.job`), value: job.label },
                { label: t.t(`AdminJobs.status`), value: <JobStateBadge state={job.state} /> },
                { label: t.t(`AdminJobs.repeats`), value: job.repeats ?? t.t(`AdminJobs.no`) },
                { label: t.t(`AdminJobs.created`), value: <Time at={job.createdAt} /> },
                ...(jobFinished(job.state)
                  ? []
                  : [{ label: t.t(`AdminJobs.dueAt`), value: <Time at={job.dueAt} /> }]),
                { label: t.t(`AdminJobs.started`), value: <Time at={job.startedAt} /> },
                { label: t.t(`AdminJobs.finished`), value: <Time at={job.finishedAt} /> },
                { label: t.t(`AdminJobs.attemptsHeader`), value: attemptsLine(t, job) },
                {
                  label: t.t(`AdminJobs.lastError`),
                  value: job.errorCode
                    ? (
                      <span class="font-mono" data-e2e="admin-job-error-code">
                        {job.errorCode}
                      </span>
                    )
                    : <span class="text-muted">{t.t(`AdminJobs.none`)}</span>,
                  hint: t.t(`AdminJobs.errorHint`),
                },
                {
                  label: t.t(`AdminJobs.about`),
                  value: job.photo
                    ? (
                      <span class="flex items-center gap-3">
                        <CatalogThumbnail
                          photoId={job.photo.ready ? job.photo.id : null}
                          size="size-12"
                        />
                        <PhotoOf photo={job.photo} t={t} navigate={navigate} />
                      </span>
                    )
                    : job.about
                    ? (
                      <Link
                        href={job.about.type === `user`
                          ? ADMIN_PATHS.user(job.about.id)
                          : ADMIN_GROUP_PATHS.group(job.about.id)}
                        navigate={navigate}
                        class="pc-link"
                        translate={false}
                        data-e2e="admin-job-about"
                      >
                        {job.about.name}
                        {` `}
                        <IconArrowRight
                          aria-hidden="true"
                          class="inline size-4 align-text-bottom"
                        />
                      </Link>
                    )
                    : <span class="text-muted">{t.t(`AdminJobs.nothingLinked`)}</span>,
                },
              ]}
            />
          </section>
          <section
            aria-label={t.t(`AdminJobs.whatHappened`)}
            class="rounded-xl border border-subtle bg-surface p-4"
            data-e2e="admin-job-timeline"
          >
            <Timeline items={timeline} label={t.t(`AdminJobs.whatHappened`)} />
          </section>
        </div>
        {job.keptUntil && (
          <p class="text-xs text-muted" data-e2e="admin-job-kept">
            <Rich
              parts={t.parts(`AdminJobs.keptUntil`)}
              tags={{ day: () => <OnDay at={job.keptUntil!} /> }}
            />
          </p>
        )}
        {props.dialog && <JobConfirm {...props} job={job} dialog={props.dialog} />}
      </Stack>
    </div>
  )
}

function JobConfirm(
  props: AdminJobScreenProps & { job: AdminJobDetail; dialog: AdminJobAction },
): JSX.Element {
  const { job, dialog } = props
  const t = useAdminText()
  const sentence = (key: string) => (
    <Rich
      parts={t.parts(key, { job: job.label })}
      tags={{ job: jobName, at: () => <AtClock at={job.dueAt} /> }}
    />
  )
  const copy = {
    retry: {
      title: t.t(`AdminJobs.retryTitle`),
      body: sentence(`AdminJobs.retryText`),
      confirm: t.t(`AdminJobs.runAgain`),
      busy: t.t(`AdminJobs.starting`),
    },
    runNow: {
      title: t.t(`AdminJobs.runNowTitle`),
      body: sentence(`AdminJobs.runsNowInstead`),
      confirm: t.t(`AdminJobs.runNow`),
      busy: t.t(`AdminJobs.starting`),
    },
    cancel: {
      title: t.t(`AdminJobs.cancelTitle`),
      body: sentence(`AdminJobs.cancelText`),
      confirm: t.t(`AdminJobs.cancelJob`),
      busy: t.t(`AdminJobs.cancelling`),
    },
  }[dialog]
  return (
    <ConfirmDialog
      title={copy.title}
      confirmLabel={copy.confirm}
      cancelLabel={dialog === `cancel` ? t.t(`AdminJobs.keepIt`) : undefined}
      tone={dialog === `cancel` ? `danger` : undefined}
      busy={props.pending}
      busyLabel={copy.busy}
      onConfirm={() => {
        props.onAction(dialog)
        return false
      }}
      onCancel={props.onCloseDialog}
      dataE2E="admin-job-dialog"
      confirmDataE2E="admin-job-dialog-confirm"
    >
      <Stack>
        <p class="text-sm text-muted">{copy.body}</p>
        <ErrorState message={props.dialogError} dataE2E="admin-job-dialog-error" />
      </Stack>
    </ConfirmDialog>
  )
}
