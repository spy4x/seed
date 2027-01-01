import { type ComponentChildren, Fragment, type JSX } from "preact"
import { IconRefresh } from "@spy4x/preact-icons"
import { formatBytes } from "@spy4x/platform/universal/format-number"
import { Badge } from "@spy4x/preact-ui/badge"
import { Button } from "@spy4x/preact-ui/button"
import { Card, CardBody, CardHeader } from "@spy4x/preact-ui/card"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { type Fact, FactList } from "@spy4x/preact-ui/fact-list"
import { Stack } from "@spy4x/preact-ui/layout"
import { Link } from "@spy4x/preact-ui/link"
import { LoadingSkeleton } from "@spy4x/preact-ui/loading-skeleton"
import { Notice } from "@spy4x/preact-ui/notice"
import { PageHeader, TOUCH_TARGET } from "@spy4x/preact-ui/page-header"
import {
  ADMIN_BACKUP_ERROR_HOURS,
  ADMIN_BACKUP_WARNING_HOURS,
  ADMIN_FAILED_JOBS_DAYS,
  ADMIN_INTEGRATIONS,
  ADMIN_QUEUE_LATE_WARNING_MINUTES,
  AdminHealth,
  type AdminIntegrationSettings,
  type AdminSystemSnapshot,
} from "@domain/identity"
import { useFormat, When } from "@spy4x/preact-ui/format"
import { Rich } from "@spy4x/preact-ui/i18n"
import { useAdminText } from "../shell/i18n.ts"
import { ADMIN_JOB_PATHS } from "./jobs-screen.tsx"
import type { Navigate } from "../shell/progressive.tsx"

/**
 * Each state's word and colour. The word always shows, so the colour is never the only sign.
 * `name` is the state's fixed English name for `data-health`, which tests and e2e read.
 */
const HEALTH: Record<
  AdminHealth,
  { name: string; key: string; color: "success" | "warning" | "danger" }
> = {
  [AdminHealth.OK]: { name: "ok", key: `AdminSystem.ok`, color: "success" },
  [AdminHealth.WARNING]: { name: "warning", key: `AdminSystem.warning`, color: "warning" },
  [AdminHealth.ERROR]: { name: "error", key: `AdminSystem.error`, color: "danger" },
}

type Integration = keyof AdminIntegrationSettings
type Reason = NonNullable<AdminIntegrationSettings[Integration]> | `unavailable`

const INTEGRATION_NAMES = {
  billing: `AdminSystem.integration.billing`,
  mail: `AdminSystem.integration.mail`,
  turnstile: `AdminSystem.integration.turnstile`,
  webStats: `AdminSystem.integration.webStats`,
  appStats: `AdminSystem.integration.appStats`,
  catalogAi: `AdminSystem.integration.catalogAi`,
  telegram: `AdminSystem.integration.telegram`,
  google: `AdminSystem.integration.google`,
  github: `AdminSystem.integration.github`,
} satisfies { [K in Integration]: `AdminSystem.integration.${K}` }

const INTEGRATION_REASONS = {
  stripe: `AdminSystem.reason.stripe`,
  fakeBilling: `AdminSystem.reason.fakeBilling`,
  noBilling: `AdminSystem.reason.noBilling`,
  smtp: `AdminSystem.reason.smtp`,
  consoleMail: `AdminSystem.reason.consoleMail`,
  noMail: `AdminSystem.reason.noMail`,
  partialMail: `AdminSystem.reason.partialMail`,
  turnstile: `AdminSystem.reason.turnstile`,
  noTurnstile: `AdminSystem.reason.noTurnstile`,
  umami: `AdminSystem.reason.umami`,
  noStats: `AdminSystem.reason.noStats`,
  partialStats: `AdminSystem.reason.partialStats`,
  catalogOff: `AdminSystem.reason.catalogOff`,
  noAiKey: `AdminSystem.reason.noAiKey`,
  ai: `AdminSystem.reason.ai`,
  telegram: `AdminSystem.reason.telegram`,
  noTelegram: `AdminSystem.reason.noTelegram`,
  oauth: `AdminSystem.reason.oauth`,
  noOauth: `AdminSystem.reason.noOauth`,
  partialOauth: `AdminSystem.reason.partialOauth`,
  unavailable: `AdminSystem.reason.unavailable`,
} satisfies { [K in Reason]: `AdminSystem.reason.${K}` }

/** The banner above the cards: the worst state of the stack in one sentence. */
const SUMMARY: Record<AdminHealth, { tone: "success" | "warning" | "danger"; key: string }> = {
  [AdminHealth.OK]: { tone: "success", key: `AdminSystem.summaryOk` },
  [AdminHealth.WARNING]: { tone: "warning", key: `AdminSystem.summaryWarning` },
  [AdminHealth.ERROR]: { tone: "danger", key: `AdminSystem.summaryError` },
}

/** A state as a badge: `OK`, `Warning` or `Error`. */
export function HealthBadge(
  { health, dataE2E }: { health: AdminHealth; dataE2E?: string },
): JSX.Element {
  const t = useAdminText()
  const { name, key, color } = HEALTH[health] ?? HEALTH[AdminHealth.ERROR]
  return (
    <span data-e2e={dataE2E} data-health={name}>
      <Badge text={t.t(key)} tone={color} />
    </span>
  )
}

export interface AdminSystemScreenProps {
  /** The last reading, or `null` before the first arrives. */
  snapshot: AdminSystemSnapshot | null
  /** Why the page could not be read, or `null`. */
  error: string | null
  /** A reading is in flight. */
  pending: boolean
  onRefresh: () => void
  navigate?: Navigate
}

/**
 * The System page: the health of the stack as status cards with an OK, Warning or Error
 * badge (database, cache, job queue, backup, migrations, build). The queue's card links to the Jobs
 * module, at its failed runs while any failed. Names and states only: no setting, address
 * of a service or secret reaches this page.
 */
export function AdminSystemScreen(props: AdminSystemScreenProps): JSX.Element {
  const { snapshot, error } = props
  const t = useAdminText()
  return (
    <Stack>
      <PageHeader
        title={t.t(`AdminSystem.title`)}
        subtitle={snapshot
          ? (
            <Rich
              parts={t.parts(`AdminSystem.checked`)}
              tags={{ when: () => <When at={snapshot.checkedAt} /> }}
            />
          )
          : t.t(`AdminSystem.subtitle`)}
        titleDataE2E="admin-system-title"
        action={
          <Button
            type="button"
            class={TOUCH_TARGET}
            variant="primary"
            onClick={props.onRefresh}
            busy={props.pending}
            data-e2e="admin-system-refresh"
          >
            <IconRefresh class="size-5 shrink-0" aria-hidden="true" />
            <span class="wrap-anywhere">
              {t.t(props.pending ? `AdminSystem.checking` : `AdminSystem.checkAgain`)}
            </span>
          </Button>
        }
      />
      {snapshot === null
        ? error
          ? (
            <div class="flex flex-col items-start gap-3">
              <ErrorState message={error} dataE2E="admin-system-error" />
              <Button variant="secondary" onClick={props.onRefresh}>
                {t.t(`AdminSystem.retry`)}
              </Button>
            </div>
          )
          : (
            <div
              role="status"
              aria-label={t.t(`AdminSystem.loading`)}
              data-e2e="admin-system-loading"
            >
              <LoadingSkeleton rows={6} />
            </div>
          )
        : (
          <>
            <ErrorState message={error} dataE2E="admin-system-error" />
            <SystemBody snapshot={snapshot} navigate={props.navigate} />
          </>
        )}
    </Stack>
  )
}

function SystemBody(
  { snapshot, navigate }: { snapshot: AdminSystemSnapshot; navigate?: Navigate },
): JSX.Element {
  const { database, cache, fileStore, queue, backup, migrations, build, signUp, botCheck } =
    snapshot
  const t = useAdminText()
  const format = useFormat()
  const summary = SUMMARY[snapshot.health] ?? SUMMARY[AdminHealth.ERROR]
  const reachable = (ms: number, ok: boolean) =>
    ok ? t.t(`AdminSystem.reachableIn`, { ms }) : t.t(`AdminSystem.noAnswer`)
  const unknown = t.t(`AdminSystem.unknown`)
  /** A queue count, or "unknown" when the queue could not be read. */
  const count = (value: number | null) => (
    <NumericValue value={value === null ? unknown : format.number(value)} />
  )
  return (
    <>
      <div data-e2e="admin-system-summary" data-health={HEALTH[snapshot.health]?.name}>
        <Notice tone={summary.tone}>{t.t(summary.key)}</Notice>
      </div>
      {
        /* Two columns at most: a third left each card so narrow that its labels wrapped. The
          migrations card spans both, last, so a long migration name stays on one line at 1440 px;
          six half cards before it leave no gap. */
      }
      <section
        aria-label={t.t(`AdminSystem.services`)}
        class="grid gap-4 lg:grid-cols-2"
        data-e2e="admin-system-cards"
      >
        <StatusCard
          title={t.t(`AdminSystem.database`)}
          health={database.health}
          dataE2E="admin-system-database"
          facts={[{
            label: t.t(`AdminSystem.reachable`),
            value: reachable(database.latencyMs, database.reachable),
          }, {
            label: t.t(`AdminSystem.size`),
            value: database.sizeBytes === null
              ? unknown
              : formatBytes(database.sizeBytes, format.locale),
          }, {
            label: t.t(`AdminSystem.version`),
            value: database.version ? `Postgres ${database.version}` : unknown,
          }, {
            label: t.t(`AdminSystem.upSince`),
            value: database.startedAt ? <When at={database.startedAt} /> : unknown,
          }]}
        />
        <StatusCard
          title={t.t(`AdminSystem.cache`)}
          health={cache.health}
          dataE2E="admin-system-cache"
          facts={[{
            label: t.t(`AdminSystem.reachable`),
            value: reachable(cache.latencyMs, cache.reachable),
          }]}
        />
        {
          /* Files off (`FILES=false`): no badge, since nothing is broken, and no store to reach. */
        }
        <StatusCard
          title={t.t(`AdminSystem.fileStore`)}
          health={fileStore?.health}
          dataE2E="admin-system-files"
          facts={fileStore
            ? [{
              label: t.t(`AdminSystem.reachable`),
              value: reachable(fileStore.latencyMs, fileStore.reachable),
            }]
            : []}
          hint={fileStore ? undefined : t.t(`AdminSystem.filesOff`)}
        />
        <StatusCard
          title={t.t(`AdminSystem.queue`)}
          health={queue.health}
          dataE2E="admin-system-queue"
          hint={t.t(`AdminSystem.queueHint`, { count: ADMIN_QUEUE_LATE_WARNING_MINUTES })}
          footer={
            <Link
              href={queue.failed ? ADMIN_JOB_PATHS.failed : ADMIN_JOB_PATHS.list}
              navigate={navigate}
              class="pc-link mb-4 inline-flex min-h-11 scroll-mb-6 items-center self-start text-sm font-medium sm:min-h-9 md:mb-0"
              data-e2e="admin-system-open-jobs"
            >
              {t.t(`AdminSystem.openJobs`)}
            </Link>
          }
          facts={[
            {
              label: t.t(`AdminSystem.dueNow`),
              value: count(queue.due),
              hint: queue.oldestDueAt
                ? (
                  <span class="block sm:text-end">
                    <Rich
                      parts={t.parts(`AdminSystem.oldest`)}
                      tags={{ when: () => <When at={queue.oldestDueAt!} /> }}
                    />
                  </span>
                )
                : undefined,
            },
            {
              label: t.t(`AdminSystem.running`),
              value: count(queue.running),
            },
            {
              label: t.t(`AdminSystem.retrying`),
              value: count(queue.retrying),
            },
            {
              label: t.t(`AdminSystem.scheduled`),
              value: count(queue.scheduled),
            },
            {
              label: t.t(`AdminSystem.failedDays`, { count: ADMIN_FAILED_JOBS_DAYS }),
              value: count(queue.failed),
            },
          ]}
        />
        <StatusCard
          title={t.t(`AdminSystem.backup`)}
          health={backup.health}
          dataE2E="admin-system-backup"
          hint={t.t(`AdminSystem.backupHint`, {
            count: ADMIN_BACKUP_WARNING_HOURS,
            error: ADMIN_BACKUP_ERROR_HOURS,
          })}
          facts={[{
            label: t.t(`AdminSystem.lastSuccess`),
            value: backup.succeededAt
              ? <When at={backup.succeededAt} />
              : t.t(`AdminSystem.noneRecorded`),
          }]}
        />
        <StatusCard
          title={t.t(`AdminSystem.build`)}
          dataE2E="admin-system-build"
          facts={[
            {
              label: t.t(`AdminSystem.version`),
              value: build.version ?? t.t(`AdminSystem.developmentBuild`),
            },
            {
              label: t.t(`AdminSystem.commit`),
              value: (
                <span class="font-mono text-xs">
                  {build.commit ? build.commit.slice(0, 12) : unknown}
                </span>
              ),
            },
            { label: t.t(`AdminSystem.runtime`), value: build.runtime },
            {
              label: t.t(`AdminSystem.upSince`),
              value: <When at={build.startedAt} />,
            },
            {
              label: t.t(`AdminSystem.signUp`),
              value: (
                <span data-e2e="admin-system-sign-up" data-sign-up={signUp}>
                  {signUp === `invite`
                    ? t.t(`AdminSystem.signUpInvite`)
                    : t.t(`AdminSystem.signUpOpen`)}
                </span>
              ),
            },
            {
              label: t.t(`AdminSystem.botCheck`),
              value: (
                <span data-e2e="admin-system-bot-check" data-bot-check={String(botCheck)}>
                  {botCheck ? t.t(`AdminSystem.botCheckOn`) : t.t(`AdminSystem.botCheckOff`)}
                </span>
              ),
            },
          ]}
        />
        <StatusCard
          title={t.t(`AdminSystem.migrations`)}
          health={migrations.health}
          dataE2E="admin-system-migrations"
          class="lg:col-span-2"
          facts={[
            {
              label: t.t(`AdminSystem.applied`),
              value: <NumericValue value={format.number(migrations.applied)} />,
            },
            {
              label: t.t(`AdminSystem.newest`),
              value: migrations.latest
                ? (
                  <span
                    class="font-mono text-xs"
                    translate={false}
                    data-e2e="admin-system-newest-migration"
                  >
                    {breakableIdentifier(migrations.latest)}
                  </span>
                )
                : t.t(`AdminSystem.none`),
            },
            {
              label: t.t(`AdminSystem.appliedAt`),
              value: migrations.latestAt
                ? <When at={migrations.latestAt} />
                : t.t(`AdminSystem.never`),
            },
          ]}
        />
      </section>
      <Card data-e2e="admin-system-integrations">
        <CardHeader title={t.t(`AdminSystem.integrations`)} headingLevel={2} />
        <CardBody>
          <p class="mb-2 text-sm text-muted">{t.t(`AdminSystem.integrationsHint`)}</p>
          <dl class="divide-y divide-subtle text-sm wrap-anywhere">
            {Object.entries(ADMIN_INTEGRATIONS).map(([name, reasons]) => {
              const reason = snapshot.integrations?.[name as Integration]
              const state = Object.entries(reasons).find(([key]) => key === reason)?.[1]
              const label = state === `on`
                ? t.t(`AdminSystem.botCheckOn`)
                : state === `off`
                ? t.t(`AdminSystem.botCheckOff`)
                : state === `incomplete`
                ? t.t(`AdminSystem.incomplete`)
                : unknown
              return (
                <div
                  key={name}
                  class="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-1 py-3 last:pb-0 sm:grid-cols-[minmax(0,2fr)_8rem_minmax(0,4fr)]"
                >
                  <dt class="col-span-2 font-medium sm:col-span-1">
                    {t.t(INTEGRATION_NAMES[name as Integration])}
                  </dt>
                  <dd>
                    <Badge text={label} tone={state === `incomplete` ? `warning` : `neutral`} />
                  </dd>
                  <dd class="text-muted">
                    {t.t(INTEGRATION_REASONS[state && reason ? reason : `unavailable`])}
                  </dd>
                </div>
              )
            })}
          </dl>
        </CardBody>
      </Card>
    </>
  )
}

/**
 * One part of the stack: its name, its state as a badge, its facts, and a hint on when it warns.
 * The hint goes after the facts' `<dl>`, never inside it: a `<dl>` holds only `dt` and `dd` groups.
 */
function StatusCard(
  { title, health, dataE2E, hint, footer, class: className, facts }: {
    title: string
    health?: AdminHealth
    dataE2E: string
    /** One quiet line under the facts, such as when the card warns. */
    hint?: ComponentChildren
    /** A link under the hint, to where the card's subject is handled. */
    footer?: ComponentChildren
    /** The card's facts, as `FactList` shows them. */
    facts: readonly Fact[]
    /** Extra classes on the card, such as a column span. */
    class?: string
  },
): JSX.Element {
  return (
    <Card data-e2e={dataE2E} class={className}>
      <CardHeader
        title={title}
        headingLevel={2}
        action={health === undefined ? undefined : <HealthBadge health={health} />}
      />
      <CardBody class="flex flex-col gap-3">
        {
          /* The rows pad themselves; the card already does at its edges. The width cap keeps each
            label beside its value on a card that spans the page, such as the migrations'. From `sm`
            each row gives its label at least 10 rem (growing for longer translations) so labels in
            half-width cards stay on one line instead of wrapping in `FactList`'s default third. */
        }
        <FactList
          facts={facts}
          class="-my-3 max-w-xl sm:[&>div]:grid-cols-[minmax(10rem,auto)_minmax(0,1fr)] sm:[&_dd]:col-start-2 sm:[&_dd]:col-end-3"
        />
        {hint && <p class="text-xs text-muted">{hint}</p>}
        {footer}
      </CardBody>
    </Card>
  )
}

/**
 * A numeric count aligned to the end of its column from `sm`, with tabular digits so rows line up.
 */
function NumericValue({ value }: { value: string }): JSX.Element {
  return <span class="block tabular-nums sm:text-end">{value}</span>
}

/**
 * A migration name with a line-break opportunity after each separator (`_`, `-`, `.`), so narrow
 * columns wrap between words instead of splitting one. A part wider than its column still falls
 * back to `FactList`'s `wrap-anywhere`.
 */
function breakableIdentifier(name: string): JSX.Element[] {
  return name.split(/(?<=[_\-.])/).map((part, index) => (
    <Fragment key={index}>
      {index > 0 && <wbr />}
      {part}
    </Fragment>
  ))
}
