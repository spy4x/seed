import type { JSX } from "preact"
import { changeText } from "@spy4x/preact-charts/change"
import { Kpi, KpiGrid, type KpiTone } from "@spy4x/preact-charts/kpi"
import { LineChart } from "@spy4x/preact-charts/line-chart"
import { Button } from "@spy4x/preact-ui/button"
import { Card, CardBody, CardHeader } from "@spy4x/preact-ui/card"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { Stack } from "@spy4x/preact-ui/layout"
import { LoadingSkeleton } from "@spy4x/preact-ui/loading-skeleton"
import { PageHeader } from "@spy4x/preact-ui/page-header"
import {
  ADMIN_STATS_DAYS,
  type AdminDailyCount,
  type AdminStatChange,
  type AdminStats,
  type GuestStats,
} from "@domain/identity"
import { useFormat } from "@spy4x/preact-ui/format"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { RetentionSection } from "./dashboard-retention.tsx"
import { StrategyCard, type StrategyCardProps } from "./strategy-card.tsx"
import { useAdminText } from "../shell/i18n.ts"

/**
 * A change as a stat card's second line, in the operator's language: `+3 vs previous 7 days`,
 * `−1 vs yesterday`, or that it did not change. `days` is the period compared with: 1 reads
 * "yesterday". `locale` groups the digits, the operator's region format (`useFormat().locale`).
 */
export function statChange(
  t: Translator<string>,
  change: AdminStatChange,
  days: number,
  locale: string,
): string {
  const period = days === 1
    ? t.t(`AdminDashboard.yesterday`)
    : t.t(`AdminDashboard.previousDays`, { count: days })
  return changeText(change, period, locale, t)
}

/**
 * The top of a count chart's Y axis: the first of 5, 10, 20, 50, 100, 200 and on that holds the
 * largest count. The chart steps its axis by a nice fraction of the top, and for these tops the
 * {@link COUNT_AXIS_STEPS} steps fall on whole people. A derived domain would pad below 0 and step
 * by fractions.
 */
export function countAxisTop(counts: readonly number[]): number {
  const largest = Math.max(0, ...counts)
  if (!Number.isFinite(largest)) return 5
  for (let scale = 1;; scale *= 10) {
    for (const top of [5 * scale, 10 * scale, 20 * scale]) if (top >= largest) return top
  }
}

/** How many steps a count chart's Y axis takes from 0 to {@link countAxisTop}. */
const COUNT_AXIS_STEPS = 5

/** A growth number's colour: up is good, down is a warning, flat is neutral. */
export function changeTone(change: AdminStatChange): KpiTone {
  if (change.current > change.previous) return "positive"
  if (change.current < change.previous) return "warning"
  return "neutral"
}

export interface AdminDashboardScreenProps {
  strategy?: StrategyCardProps
  /** The numbers, or `null` while they load or when they could not be read. */
  stats: AdminStats | null
  /** Why the numbers could not be read, or `null`. */
  error: string | null
  /** Reads the numbers again. */
  onRetry: () => void
  /** Whether the notes are on (`NOTES`). Off, the Notes card is left out. Left out: on. */
  notes?: boolean
}

/**
 * The admin app's first page: stat cards with the change against the period before, and
 * two 30-day charts, sign-ups and active people per day. Counts only: nobody's name or content.
 */
export function AdminDashboardScreen(
  { stats, error, onRetry, notes, strategy }: AdminDashboardScreenProps,
): JSX.Element {
  const t = useAdminText()
  return (
    <Stack>
      <PageHeader
        title={t.t(`AdminDashboard.title`)}
        titleDataE2E="admin-dashboard-title"
      />
      {strategy && <StrategyCard {...strategy} />}
      <h2 class="text-lg font-semibold">
        {t.t(`AdminDashboard.subtitle`, { count: ADMIN_STATS_DAYS })}
      </h2>
      {stats === null
        ? error
          ? (
            <div class="flex flex-col items-start gap-3">
              <ErrorState message={error} dataE2E="admin-dashboard-error" />
              <Button variant="secondary" onClick={onRetry}>{t.t(`AdminDashboard.retry`)}</Button>
            </div>
          )
          : (
            <div
              role="status"
              aria-label={t.t(`AdminDashboard.loading`)}
              data-e2e="admin-dashboard-loading"
            >
              <LoadingSkeleton rows={6} />
            </div>
          )
        : <DashboardBody stats={stats} notes={notes !== false} />}
    </Stack>
  )
}

function DashboardBody({ stats, notes }: { stats: AdminStats; notes: boolean }): JSX.Element {
  const t = useAdminText()
  const format = useFormat()
  // An estimate reads "About" two significant digits, so nobody takes it for a count.
  const live = (field: NonNullable<AdminStats["approximate"]>[number]) =>
    stats.approximate?.includes(field)
      ? t.t(`AdminDashboard.about`, {
        number: format.number(Number(stats[field].toPrecision(2))),
      })
      : format.number(stats[field])
  return (
    <>
      <section aria-label={t.t(`AdminDashboard.keyNumbers`)} data-e2e="admin-dashboard-stats">
        <KpiGrid minWidth="11rem">
          <Kpi
            label={t.t(`AdminDashboard.people`)}
            value={live("people")}
            sub={t.t(`AdminDashboard.blockedCount`, { count: stats.blocked })}
            tone="accent"
          />
          <Kpi
            label={t.t(`AdminDashboard.newThisWeek`)}
            value={format.number(stats.newThisWeek.current)}
            sub={statChange(t, stats.newThisWeek, 7, format.locale)}
            tone={changeTone(stats.newThisWeek)}
          />
          <Kpi
            label={t.t(`AdminDashboard.activeToday`)}
            value={format.number(stats.activeToday.current)}
            sub={statChange(t, stats.activeToday, 1, format.locale)}
            tone={changeTone(stats.activeToday)}
          />
          <Kpi
            label={t.t(`AdminDashboard.activeThisWeek`)}
            value={format.number(stats.activeThisWeek.current)}
            sub={statChange(t, stats.activeThisWeek, 7, format.locale)}
            tone={changeTone(stats.activeThisWeek)}
          />
          <Kpi
            label={t.t(`AdminDashboard.blocked`)}
            value={format.number(stats.blocked)}
            sub={t.t(`AdminDashboard.cannotSignIn`)}
            tone={stats.blocked > 0 ? "negative" : "neutral"}
          />
          <Kpi
            label={t.t(`AdminDashboard.groups`)}
            value={live("groups")}
            tone="neutral"
          />
          {notes && (
            <Kpi
              label={t.t(`AdminDashboard.notes`)}
              value={live("notes")}
              tone="neutral"
            />
          )}
        </KpiGrid>
      </section>
      {stats.guests && <GuestKpis guests={stats.guests} days={stats.signUpsPerDay.length} />}
      {stats.groupActivity && <RetentionSection groups={stats.groupActivity} />}
      <div class="grid gap-4 lg:grid-cols-2">
        <DailyChart
          title={t.t(`AdminDashboard.signUpsTitle`)}
          series={t.t(`AdminDashboard.signUpsSeries`)}
          days={stats.signUpsPerDay}
          summary={t.t(`AdminDashboard.signUpsSummary`, {
            total: format.number(sum(stats.signUpsPerDay)),
            count: stats.signUpsPerDay.length,
          })}
          dataE2E="admin-chart-sign-ups"
        />
        <DailyChart
          title={t.t(`AdminDashboard.activeTitle`)}
          series={t.t(`AdminDashboard.activeSeries`)}
          days={stats.activePerDay}
          // One person active on many days counts once a day, so a sum would count them again.
          summary={t.t(`AdminDashboard.busiestDay`, {
            count: format.number(Math.max(0, ...stats.activePerDay.map((day) => day.count))),
          })}
          dataE2E="admin-chart-active"
        />
      </div>
    </>
  )
}

/** The sum of a run of daily counts. */
function sum(days: readonly AdminDailyCount[]): number {
  return days.reduce((total, day) => total + day.count, 0)
}

/** One 30-day chart in a card, with a one-line summary of the period in its header. */
function DailyChart(
  { title, series, days, summary, dataE2E }: {
    title: string
    series: string
    days: readonly AdminDailyCount[]
    summary: string
    dataE2E: string
  },
): JSX.Element {
  const t = useAdminText()
  // The server counts each day in UTC, so its label is that UTC day, in the operator's format.
  const format = useFormat()
  const day = format.utc()
  return (
    <Card data-e2e={dataE2E}>
      <CardHeader
        title={title}
        headingLevel={2}
        action={<span class="text-sm text-muted">{summary}</span>}
      />
      <CardBody>
        <LineChart
          series={[{ name: series, points: days.map((day) => ({ x: day.day, y: day.count })) }]}
          height={220}
          yDomain={[0, countAxisTop(days.map((day) => day.count))]}
          yTicks={COUNT_AXIS_STEPS}
          xFormat={(x) => day.dayMonth(typeof x === "string" ? `${x}T00:00:00Z` : x)}
          valueFormat={(value) => format.number(value)}
          ariaLabel={t.t(`AdminDashboard.chartLabel`, { title, count: days.length })}
          emptyLabel={t.t(`AdminDashboard.nothingYet`)}
        />
      </CardBody>
    </Card>
  )
}

/**
 * Guest accounts over the dashboard's days: how many were made with one click, how many of
 * them got a sign-in method, and how many the clean-up deleted.
 */
function GuestKpis({ guests, days }: { guests: GuestStats; days: number }): JSX.Element {
  const t = useAdminText()
  const format = useFormat()
  return (
    <section aria-labelledby="admin-guests-title" data-e2e="admin-dashboard-guests">
      <h2 id="admin-guests-title" class="mb-2 text-sm font-medium text-muted">
        {t.t(`AdminDashboard.guestsTitle`, { count: days })}
      </h2>
      <KpiGrid minWidth="11rem">
        <Kpi
          label={t.t(`AdminDashboard.started`)}
          value={format.number(guests.created)}
          tone="neutral"
        />
        <Kpi
          label={t.t(`AdminDashboard.kept`)}
          value={format.number(guests.kept)}
          sub={guests.created > 0
            ? t.t(`AdminDashboard.keptShare`, {
              percent: Math.round((guests.kept / guests.created) * 100),
            })
            : t.t(`AdminDashboard.noneStarted`)}
          tone="neutral"
        />
        <Kpi
          label={t.t(`AdminDashboard.cleanedUp`)}
          value={format.number(guests.cleanedUp)}
          sub={t.t(`AdminDashboard.cleanedUpHint`)}
          tone="neutral"
        />
      </KpiGrid>
    </section>
  )
}
