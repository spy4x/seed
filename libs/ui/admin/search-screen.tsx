import type { ComponentProps, JSX } from "preact"
import { useEffect, useState } from "preact/hooks"
import { seriesColor } from "@spy4x/preact-charts/colors"
import { Kpi, KpiGrid } from "@spy4x/preact-charts/kpi"
import { type RankedBarRow, RankedBars } from "@spy4x/preact-charts/ranked-bars"
import { Button } from "@spy4x/preact-ui/button"
import { Card, CardBody } from "@spy4x/preact-ui/card"
import { CopyButton } from "@spy4x/preact-ui/copy-button"
import { DropdownItem } from "@spy4x/preact-ui/dropdown"
import { EmptyState } from "@spy4x/preact-ui/empty-state"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { useFormat } from "@spy4x/preact-ui/format"
import { Section, Stack } from "@spy4x/preact-ui/layout"
import { Notice } from "@spy4x/preact-ui/notice"
import { PageHeader } from "@spy4x/preact-ui/page-header"
import { SegmentedControl } from "@spy4x/preact-ui/segmented-control"
import { Table, TableCellLabel } from "@spy4x/preact-ui/table"
import {
  type AdminSearchInsightsReport,
  type AdminSearchInsightsResponse,
  SEARCH_INSIGHTS_PERIODS,
  type SearchInsightsPeriod,
} from "@domain/search-insights"
import { useAdminText } from "../shell/+lib.ts"
import { ExternalButton } from "./stats-shared.tsx"

/** The Search insights page. */
export const ADMIN_SEARCH_PATH = `/search`

/** Where enabling and configuring search insights is documented. */
// Seed's own site: see docs/start-a-product.md
export const ADMIN_SEARCH_SETUP_URL =
  `https://github.com/spy4x/seed/blob/main/docs/search-insights.md`

/** Delay before showing the loading skeleton so fast responses never flash it. */
export const SEARCH_SKELETON_DELAY_MS = 300

/** Show a gentle notice below this many total searches in the period. */
const SMALL_SAMPLE_TOTAL = 20

/** Mute per-row share picked below this many searches for a query. */
const LOW_SAMPLE_ROW = 5

/** The optional clipboard port passed to `CopyButton` (used by unit tests). */
export type SearchCopyPort = ComponentProps<typeof CopyButton>[`copy`]

export interface AdminSearchScreenProps {
  days: SearchInsightsPeriod
  /** Last answer, kept visible while reloading; `null` before the first response. */
  response: AdminSearchInsightsResponse | null
  /** True while a request is in flight: dims current numbers and marks busy. */
  pending: boolean
  /** Error message from the most recent request, or `null`. */
  error: string | null
  onPeriod: (days: SearchInsightsPeriod) => void
  onRefresh: () => void
  /** Optional clipboard port for testing. */
  copy?: SearchCopyPort
  /** Current time in epoch ms, used to decide whether UTC dates include the year. */
  now?: number
}

/**
 * Operator screen showing aggregated search palette queries, zero-result queries to turn into
 * aliases or features, and picked result positions. All query text is untrusted user input:
 * Found nothing renders it as plain text inside `<bdi dir="auto">`, and Top searches renders it
 * as plain text inside `RankedBars`.
 */
export function AdminSearchScreen(props: AdminSearchScreenProps): JSX.Element {
  const { days, response, onPeriod, onRefresh } = props
  const t = useAdminText()
  const off = response?.state === `off`
  const period = (
    <SegmentedControl
      ariaLabel={t.t(`AdminSearchInsights.period`)}
      value={String(days)}
      onChange={(value) => onPeriod(Number(value) as SearchInsightsPeriod)}
      options={SEARCH_INSIGHTS_PERIODS.map((p) => ({
        value: String(p),
        label: t.t(`AdminSearchInsights.periodDays`, { count: p }),
      }))}
    />
  )

  return (
    <Stack>
      <PageHeader
        title={t.t(`AdminSearchInsights.title`)}
        subtitle={t.t(`AdminSearchInsights.subtitle`, { count: days })}
        titleDataE2E="admin-search-title"
        action={off ? undefined : <div class="max-sm:hidden">{period}</div>}
        menu={off ? undefined : (
          <DropdownItem onClick={onRefresh} dataE2E="admin-search-refresh">
            {t.t(`AdminSearchInsights.refresh`)}
          </DropdownItem>
        )}
      />
      {!off && <div class="sm:hidden">{period}</div>}
      <SearchBody {...props} />
    </Stack>
  )
}

function SearchBody(props: AdminSearchScreenProps): JSX.Element {
  const { days, response, pending, error, onPeriod, onRefresh } = props
  const t = useAdminText()

  if (response === null) {
    return error
      ? (
        <div class="flex flex-col gap-3" data-e2e="admin-search-error">
          <ErrorState message={t.t(`AdminSearchInsights.loadError`)} />
          <Button variant="secondary" class="self-center" onClick={onRefresh}>
            {t.t(`AdminSearchInsights.tryAgain`)}
          </Button>
        </div>
      )
      : <SearchSkeleton />
  }

  if (response.state === `off`) {
    return (
      <Card data-e2e="admin-search-off">
        <EmptyState
          inset
          headingLevel={2}
          title={t.t(`AdminSearchInsights.offTitle`)}
          description={t.t(`AdminSearchInsights.offDescription`)}
          action={
            <ExternalButton href={ADMIN_SEARCH_SETUP_URL}>
              {t.t(`AdminSearchInsights.offDocs`)}
            </ExternalButton>
          }
        />
      </Card>
    )
  }

  return (
    <div
      class={pending ? `flex flex-col gap-8 opacity-60 transition-opacity` : `flex flex-col gap-8`}
      aria-busy={pending ? `true` : undefined}
      data-e2e="admin-search-body"
    >
      {error && (
        <div class="flex flex-col gap-3" data-e2e="admin-search-error">
          <ErrorState message={t.t(`AdminSearchInsights.refreshError`)} />
          <Button variant="secondary" class="self-start" onClick={onRefresh}>
            {t.t(`AdminSearchInsights.tryAgain`)}
          </Button>
        </div>
      )}
      {response.totalSessions === 0
        ? (
          <Card data-e2e="admin-search-empty">
            <EmptyState
              inset
              headingLevel={2}
              title={t.t(`AdminSearchInsights.emptyTitle`, { count: days })}
              description={t.t(
                days === 90
                  ? `AdminSearchInsights.emptyDescriptionMax`
                  : `AdminSearchInsights.emptyDescription`,
              )}
              action={days !== 90 && (
                <Button variant="secondary" onClick={() => onPeriod(90)}>
                  {t.t(`AdminSearchInsights.show90Days`)}
                </Button>
              )}
            />
          </Card>
        )
        : <SearchReport report={response} copy={props.copy} now={props.now ?? Date.now()} />}
      <p class="text-sm text-muted" data-e2e="admin-search-limits">
        {t.t(`AdminSearchInsights.limits`)}
      </p>
    </div>
  )
}

function SearchSkeleton(): JSX.Element {
  const t = useAdminText()
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setShown(true), SEARCH_SKELETON_DELAY_MS)
    return () => clearTimeout(timer)
  }, [])
  return (
    <div
      role="status"
      aria-label={t.t(`AdminSearchInsights.loading`)}
      data-e2e="admin-search-loading"
    >
      {shown && (
        <div class="flex flex-col gap-4" aria-hidden="true" data-e2e="admin-search-skeleton">
          <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {[0, 1, 2].map((key) => (
              <div
                key={key}
                class="h-24 animate-pulse rounded-lg bg-track motion-reduce:animate-none"
              />
            ))}
          </div>
          {[0, 1, 2, 3].map((key) => (
            <div
              key={key}
              class="h-10 animate-pulse rounded-md bg-track motion-reduce:animate-none"
            />
          ))}
        </div>
      )}
    </div>
  )
}

function SearchReport(
  { report, copy, now }: {
    report: AdminSearchInsightsReport
    copy?: SearchCopyPort
    now: number
  },
): JSX.Element {
  const t = useAdminText()
  const format = useFormat()
  const utc = format.utc()
  const currentUtcYear = new Date(now).getUTCFullYear()
  const pct = new Intl.NumberFormat(format.locale, {
    style: `percent`,
    maximumFractionDigits: 1,
  })
  const shareText = (part: number, total: number) => total > 0 ? pct.format(part / total) : `–`
  const formatLastDay = (day: string) => {
    const iso = `${day}T00:00:00Z`
    const year = Number(day.slice(0, 4))
    return year === currentUtcYear ? utc.dayMonth(iso) : utc.date(iso)
  }

  const positions = [
    { key: `1`, label: t.t(`AdminSearchInsights.pos1`), value: report.pickedPositions.first },
    { key: `2`, label: t.t(`AdminSearchInsights.pos2`), value: report.pickedPositions.second },
    { key: `3`, label: t.t(`AdminSearchInsights.pos3`), value: report.pickedPositions.third },
    {
      key: `4+`,
      label: t.t(`AdminSearchInsights.pos4Plus`),
      value: report.pickedPositions.fourthPlus,
    },
  ]

  return (
    <>
      {report.totalSessions < SMALL_SAMPLE_TOTAL && (
        <Notice live={false} data-e2e="admin-search-small-sample">
          {t.t(`AdminSearchInsights.smallSample`, { count: report.totalSessions })}
        </Notice>
      )}

      <KpiGrid minWidth="9.5rem">
        <Kpi
          label={t.t(`AdminSearchInsights.kpiSearches`)}
          value={format.number(report.totalSessions)}
        />
        <Kpi
          label={t.t(`AdminSearchInsights.kpiFoundNothing`)}
          value={format.number(report.totalEmpty)}
          sub={t.t(`AdminSearchInsights.kpiShare`, {
            share: shareText(report.totalEmpty, report.totalSessions),
          })}
        />
        <Kpi
          label={t.t(`AdminSearchInsights.kpiPicked`)}
          value={format.number(report.totalPicked)}
          sub={t.t(`AdminSearchInsights.kpiShare`, {
            share: shareText(report.totalPicked, report.totalSessions),
          })}
        />
      </KpiGrid>

      <Section
        title={t.t(`AdminSearchInsights.foundNothingTitle`)}
        data-e2e="admin-search-found-nothing"
      >
        <p class="text-sm text-muted">
          {t.t(`AdminSearchInsights.foundNothingIntro`)}
          {report.foundNothingTotal > report.foundNothing.length && (
            <>
              {` `}
              {t.t(`AdminSearchInsights.foundNothingTruncated`, {
                shown: format.number(report.foundNothing.length),
                total: format.number(report.foundNothingTotal),
              })}
            </>
          )}
        </p>
        {report.foundNothing.length === 0
          ? (
            <Card>
              <EmptyState
                inset
                headingLevel={3}
                title={t.t(`AdminSearchInsights.foundNothingEmpty`)}
              />
            </Card>
          )
          : (
            <Table
              stacked
              caption={t.t(`AdminSearchInsights.foundNothingTitle`)}
              captionClass="sr-only"
              rowDataE2E="admin-search-found-nothing-row"
              headerSlot={
                <>
                  <th scope="col" class="text-start">{t.t(`AdminSearchInsights.colQuery`)}</th>
                  <th scope="col" class="text-start sm:text-end">
                    {t.t(`AdminSearchInsights.colSearches`)}
                  </th>
                  <th scope="col" class="text-start sm:text-end">
                    {t.t(`AdminSearchInsights.colLastSeen`)}
                  </th>
                  <th scope="col" class="text-start sm:text-end">
                    {t.t(`AdminSearchInsights.colAction`)}
                  </th>
                </>
              }
              bodyKeys={report.foundNothing.map((row) => row.query)}
              bodySlots={report.foundNothing.map((row) => (
                <>
                  <th scope="row" class="max-w-sm text-start font-medium">
                    <bdi dir="auto" class="wrap-anywhere">{row.query}</bdi>
                  </th>
                  <td class="tabular-nums max-sm:flex max-sm:justify-between sm:text-end">
                    <TableCellLabel>{t.t(`AdminSearchInsights.colSearches`)}</TableCellLabel>
                    <span>{format.number(row.count)}</span>
                  </td>
                  <td class="tabular-nums whitespace-nowrap max-sm:flex max-sm:justify-between sm:text-end">
                    <TableCellLabel>{t.t(`AdminSearchInsights.colLastSeen`)}</TableCellLabel>
                    <time dateTime={row.lastDay}>{formatLastDay(row.lastDay)}</time>
                  </td>
                  <td class="max-sm:flex max-sm:justify-end sm:text-end">
                    <CopyButton
                      textToCopy={row.query}
                      text={t.t(`AdminSearchInsights.copyAlias`)}
                      copyLabel={t.t(`AdminSearchInsights.copyAliasLabel`, { query: row.query })}
                      copiedLabel={t.t(`AdminSearchInsights.copied`)}
                      failedLabel={t.t(`AdminSearchInsights.copyFailed`)}
                      aria-label={t.t(`AdminSearchInsights.copyAliasLabel`, { query: row.query })}
                      copy={copy}
                      class="min-h-11 sm:min-h-9"
                      data-e2e="admin-search-copy-alias"
                    />
                  </td>
                </>
              ))}
            />
          )}
      </Section>

      <Section
        title={t.t(`AdminSearchInsights.topSearchesTitle`)}
        data-e2e="admin-search-top"
      >
        <p class="text-sm text-muted">
          {t.t(`AdminSearchInsights.topSearchesIntro`)}
          {report.topSearchesTotal > report.topSearches.length && (
            <>
              {` `}
              {t.t(`AdminSearchInsights.topSearchesTruncated`, {
                shown: format.number(report.topSearches.length),
                total: format.number(report.topSearchesTotal),
              })}
            </>
          )}
        </p>
        <Card>
          <CardBody>
            <RankedBars
              ariaLabel={t.t(`AdminSearchInsights.topSearchesTitle`)}
              colors={[seriesColor(0)]}
              columns={{
                label: t.t(`AdminSearchInsights.colQuery`),
                value: t.t(`AdminSearchInsights.colSearches`),
                extra: [
                  {
                    label: t.t(`AdminSearchInsights.colSharePicked`),
                    format: (value) => value === null ? `–` : pct.format(value),
                  },
                ],
              }}
              valueFormat={(value) => format.number(value)}
              data={report.topSearches.map((row): RankedBarRow => {
                const lowSample = row.count < LOW_SAMPLE_ROW
                return {
                  label: row.query,
                  value: row.count,
                  values: [lowSample || row.count === 0 ? null : row.picked / row.count],
                  lowSample,
                }
              })}
            />
          </CardBody>
        </Card>
      </Section>

      <Section
        title={t.t(`AdminSearchInsights.pickedPositionTitle`)}
        data-e2e="admin-search-positions"
      >
        <p class="text-sm text-muted">
          {t.t(`AdminSearchInsights.pickedPositionIntro`, { count: report.totalPicked })}
        </p>
        {report.totalPicked === 0
          ? (
            <Card class="max-w-xl">
              <EmptyState
                inset
                headingLevel={3}
                title={t.t(`AdminSearchInsights.pickedPositionEmpty`)}
              />
            </Card>
          )
          : (
            <Card class="max-w-xl">
              <CardBody>
                <RankedBars
                  ariaLabel={t.t(`AdminSearchInsights.pickedPositionTitle`)}
                  colors={[seriesColor(0)]}
                  columns={{
                    label: t.t(`AdminSearchInsights.colPosition`),
                    value: t.t(`AdminSearchInsights.colPicks`),
                    extra: [
                      {
                        label: t.t(`AdminSearchInsights.colShare`),
                        format: (value) => value === null ? `–` : pct.format(value),
                      },
                    ],
                  }}
                  valueFormat={(value) => format.number(value)}
                  data={positions.map((pos): RankedBarRow => ({
                    label: pos.label,
                    value: pos.value,
                    values: [report.totalPicked > 0 ? pos.value / report.totalPicked : null],
                  }))}
                />
              </CardBody>
            </Card>
          )}
      </Section>
    </>
  )
}
