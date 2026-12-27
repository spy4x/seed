import type { JSX, RefObject } from "preact"
import { useEffect, useRef } from "preact/hooks"
import { Badge, type BadgeTone, type BadgeVariant } from "@spy4x/preact-ui/badge"
import { useFormat, When as Ago } from "@spy4x/preact-ui/format"
import { Link } from "@spy4x/preact-ui/link"
import { type AdminJobPhoto, type AdminJobRow, AdminJobState } from "@domain/identity"
import { ADMIN_CATALOG_PATHS } from "./catalog.tsx"
import { type Navigate } from "../shell/progressive.tsx"
import { Rich } from "@spy4x/preact-ui/i18n"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { useAdminText } from "../shell/i18n.ts"

/** The Jobs module's pages in the admin app. */
export const ADMIN_JOB_PATHS = {
  list: `/jobs`,
  failed: `/jobs?state=failed`,
  repeating: `/jobs?tab=repeating`,
  job: (id: string) => `/jobs/${encodeURIComponent(id)}`,
} as const

/**
 * Each state's word (a catalog key) and badge. The word always shows, so the colour is never the
 * only sign. `name` is the state's fixed English name for `data-state`.
 */
const JOB_STATES: Record<
  AdminJobState,
  { name: string; key: string; color: BadgeTone; type: BadgeVariant }
> = {
  [AdminJobState.Scheduled]: {
    name: `Scheduled`,
    key: `AdminJobs.scheduled`,
    color: `neutral`,
    type: `outline`,
  },
  [AdminJobState.Due]: { name: `Due now`, key: `AdminJobs.due`, color: `info`, type: `outline` },
  [AdminJobState.Running]: {
    name: `Running`,
    key: `AdminJobs.running`,
    color: `info`,
    type: `filled`,
  },
  [AdminJobState.Retrying]: {
    name: `Waiting to retry`,
    key: `AdminJobs.retrying`,
    color: `warning`,
    type: `outline`,
  },
  [AdminJobState.Failed]: {
    name: `Failed`,
    key: `AdminJobs.failed`,
    color: `danger`,
    type: `filled`,
  },
  [AdminJobState.Done]: { name: `Done`, key: `AdminJobs.done`, color: `success`, type: `outline` },
  [AdminJobState.Cancelled]: {
    name: `Cancelled`,
    key: `AdminJobs.cancelled`,
    color: `neutral`,
    type: `filled`,
  },
}

/** A run's state as a badge. */
export function JobStateBadge({ state }: { state: AdminJobState }): JSX.Element {
  const t = useAdminText()
  const view = JOB_STATES[state] ?? JOB_STATES[AdminJobState.Scheduled]
  return (
    <span data-e2e="admin-job-state" data-state={view.name}>
      <Badge text={t.t(view.key)} tone={view.color} variant={view.type} />
    </span>
  )
}

/** A job's name inside a sentence: the server's words, isolated and never machine-translated. */
export function jobName(text: string): JSX.Element {
  return <bdi translate={false}>{text}</bdi>
}

/** A run that waits for its time or a retry, and no worker holds: it may run now or be cancelled. */
export function jobWaits(state: AdminJobState): boolean {
  return state === AdminJobState.Scheduled || state === AdminJobState.Due ||
    state === AdminJobState.Retrying
}

/** `4 of 20`. */
export function attemptsLine(
  t: Translator<string>,
  job: Pick<AdminJobRow, "attempts" | "maxAttempts">,
): string {
  return t.t(`AdminJobs.attempts`, { attempts: job.attempts, max: job.maxAttempts })
}

/** What the run's "When" says: its next run while it waits, else when it started or ended. */
/**
 * A moment as the job pages show it: `3 hours ago` for the past, `in 6 days` for the future, the
 * exact time on hover. preact-ui's `When` has no future form, so a waiting run would read "a
 * moment ago".
 */
export function When({ at, class: className }: { at: string; class?: string }): JSX.Element {
  const format = useFormat()
  const instant = new Date(at)
  if (!(instant.valueOf() > Date.now())) return <Ago at={at} class={className} />
  return (
    <time class={className} dateTime={instant.toISOString()} title={format.exact(at)}>
      {format.relative(at)}
    </time>
  )
}

/**
 * A moment as a UTC clock time, `28 Oct, 03:00 UTC`, the way the schedules are written. The run-now
 * confirmations say it, since "instead of at in 2 hours" does not read.
 */
export function AtClock({ at }: { at: string }): JSX.Element {
  const utc = useFormat().utc()
  const t = useAdminText()
  return (
    <time dateTime={new Date(at).toISOString()} title={utc.exact(at)}>
      {t.t(`AdminJobs.atClock`, { day: utc.dayMonth(at), time: utc.time(at) })}
    </time>
  )
}

/**
 * "Photo 2 of Zip jacket", the item name a link to its page: what an image job processes. The
 * number is the photo's 0-based position + 1, so several uploads to one item read apart.
 */
export function PhotoOf(
  { photo, t, navigate }: { photo: AdminJobPhoto; t: Translator<string>; navigate?: Navigate },
): JSX.Element {
  return (
    <span class="text-sm">
      <Rich
        parts={t.parts(`AdminJobs.photoOf`, { number: photo.position + 1, item: photo.itemName })}
        tags={{
          link: (text) => (
            <Link
              href={ADMIN_CATALOG_PATHS.item(photo.itemId)}
              navigate={navigate}
              class="pc-link"
              translate={false}
              data-e2e="admin-job-photo-item"
            >
              {text}
            </Link>
          ),
        }}
      />
    </span>
  )
}

/**
 * The Jobs page: every run of a background job, filtered by state and searched by name, and
 * the repeating jobs with their schedules. A run's name opens its page. Names, states, attempts,
 * error classes and times only: a job keeps no data and no error message.
 */
/**
 * Moves focus to `target` once an action went through: it was pending and is now closed with no
 * error. The button that started it is often gone by then (a run done again has no "Run again"),
 * so focus would fall to the page's body. A cancel or a refusal leaves focus where the dialog puts
 * it.
 */
export function useFocusAfterAction(
  open: boolean,
  pending: boolean,
  error: string | null,
  target: RefObject<HTMLElement>,
): void {
  const wasPending = useRef(false)
  useEffect(() => {
    if (wasPending.current && !pending && !open && error === null) target.current?.focus()
    wasPending.current = pending
  }, [open, pending, error])
}
