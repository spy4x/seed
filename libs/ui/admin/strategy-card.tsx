import type { JSX } from "preact"
import { useRef, useState } from "preact/hooks"
import { LineChart, type LineSeries } from "@spy4x/preact-charts/line-chart"
import { seriesColor } from "@spy4x/preact-charts/colors"
import { Button } from "@spy4x/preact-ui/button"
import { Card, CardBody, CardHeader } from "@spy4x/preact-ui/card"
import { useFormat } from "@spy4x/preact-ui/format"
import { Select } from "@spy4x/preact-ui/input"
import { SegmentedControl } from "@spy4x/preact-ui/segmented-control"
import { formatIsoDate, parseIsoDate } from "@spy4x/time/date"
import { ONE_DAY_IN_MILLISECONDS } from "@spy4x/platform/universal/time-constants"
import type { StrategyCounts, StrategyReport } from "@domain/identity"
import { REPOSITORY_URL } from "../../domain/brand.ts"
import { useAdminText } from "../shell/+lib.ts"
import { countAxisTop } from "./dashboard-screen.tsx"

export interface StrategyCardProps {
  reports: StrategyReport[] | null
  failed: boolean
  onRetry: () => void
}

/** Newest first in the picker. Only this report and earlier periods enter the chart. */
export function StrategyCard({ reports, failed, onRetry }: StrategyCardProps): JSX.Element {
  const t = useAdminText()
  const format = useFormat()
  const utc = format.utc()
  const [cadence, setCadence] = useState<StrategyReport["cadence"]>("daily")
  const [selected, setSelected] = useState("")
  const picker = useRef<HTMLSelectElement>(null)
  const controls = useRef<HTMLDivElement>(null)
  const weekly = cadence === "weekly"
  const choices = reports?.filter((row) => row.cadence === cadence) ?? []
  const byDate = new Map(choices.map((row) => [row.start, row]))
  const report = byDate.get(selected) ?? choices[0]
  const period = ({ start, end }: Pick<StrategyCounts, "start" | "end">) =>
    weekly ? `${utc.date(start)} – ${utc.date(end)}` : utc.date(start)
  const title = t.t(weekly ? "AdminStrategy.chartWeek" : "AdminStrategy.chartDay")
  const series = t.t("AdminDashboard.signUpsSeries")
  const missing = t.t("AdminStrategy.unavailable")
  const step = weekly ? 7 : 1
  const dates = []
  if (report) {
    const end = parseIsoDate(report.start)
    for (let i = 0; i < (weekly ? 8 : 14); i++) {
      const day = end - i * step * ONE_DAY_IN_MILLISECONDS
      const start = formatIsoDate(day)
      if (start < choices.at(-1)!.start) break
      dates.unshift({
        x: start,
        y: byDate.get(start)?.signUps ?? null,
        label: period({ start, end: formatIsoDate(day + (step - 1) * ONE_DAY_IN_MILLISECONDS) }),
      })
    }
  }
  const counts = dates.flatMap(({ y }) => y === null ? [] : [y])
  // LineChart bridges missing points within a series. End each run before the gap.
  const lines: LineSeries[] = []
  for (const point of dates) {
    const line = lines.at(-1)
    if (!line || (point.y !== null && line.points.at(-1)?.y === null)) {
      lines.push({ name: series, points: [point], color: seriesColor(0), dashed: false })
    } else line.points.push(point)
  }
  const previous = report?.previous
  const actions = {
    lost: t.t("AdminStrategy.lost"),
    drop: t.t("AdminStrategy.drop"),
    stalled: t.t("AdminStrategy.stalled"),
    none: t.t("AdminStrategy.none"),
  }
  return (
    <Card data-e2e="strategy-report" class="min-h-[48rem] lg:min-h-[26rem]">
      <CardHeader class="flex-wrap gap-3">
        <h2 class="text-lg font-semibold">{t.t("AdminStrategy.title")}</h2>
        <div ref={controls} class="flex w-full flex-wrap items-center gap-3 lg:w-auto">
          <SegmentedControl<StrategyReport["cadence"]>
            ariaLabel={t.t("AdminStrategy.title")}
            class="[&>button]:min-h-11"
            options={[{ value: "daily", label: t.t("AdminStrategy.daily") }, {
              value: "weekly",
              label: t.t("AdminStrategy.weekly"),
            }]}
            value={cadence}
            onChange={(value) => {
              setSelected("")
              setCadence(value)
            }}
          />
          {report && (
            <label class="flex w-full flex-wrap items-center gap-2 text-sm lg:w-auto">
              {t.t("AdminStrategy.date")}
              <div class="min-w-0 max-w-full grow">
                <Select
                  ref={picker}
                  name="report"
                  class="min-h-11"
                  value={report.start}
                  options={choices.map((row) => ({ value: row.start, label: period(row) }))}
                  onChange={(event) => setSelected(event.currentTarget.value)}
                />
              </div>
            </label>
          )}
        </div>
      </CardHeader>
      <CardBody>
        {failed
          ? (
            <div class="space-y-3">
              <p role="alert">{t.t("AdminStrategy.error")}</p>
              <Button
                variant="secondary"
                onClick={({ currentTarget }) => {
                  // Move focus before the retry button disappears, never on a late response.
                  if (currentTarget.ownerDocument.activeElement === currentTarget) {
                    controls.current?.querySelector<HTMLElement>(
                      '[role="radio"][aria-checked="true"]',
                    )?.focus()
                  }
                  onRetry()
                }}
              >
                {t.t("AdminDashboard.retry")}
              </Button>
            </div>
          )
          : !report
          ? (
            <p role="status" class="text-muted">
              {t.t(reports ? "AdminStrategy.empty" : "AdminStrategy.loading")}
            </p>
          )
          : (
            <div class="grid gap-4 lg:grid-cols-2">
              <div class="min-w-0 space-y-2 break-words">
                <div role="status" aria-atomic="true" class="space-y-2">
                  <p class="text-sm text-muted">
                    {period(report)} {utc.timeZone}
                  </p>
                  <p class="text-xl font-semibold">
                    {previous
                      ? t.t("AdminStrategy.vs", {
                        count: format.number(report.signUps),
                        before: format.number(previous.signUps),
                        period: period(previous),
                      })
                      : t.t("AdminStrategy.only", { count: format.number(report.signUps) })}
                  </p>
                </div>
                <dl class="space-y-1 text-sm">
                  <div class="flex justify-between gap-2">
                    <dt>{t.t("AdminStrategy.starts")}</dt>
                    <dd>{report.started === null ? missing : format.number(report.started)}</dd>
                  </div>
                  <div class="flex justify-between gap-2">
                    <dt>{t.t("AdminStrategy.ends")}</dt>
                    <dd>{report.ended === null ? missing : format.number(report.ended)}</dd>
                  </div>
                </dl>
                <div>
                  <h3 class="font-semibold">{t.t("AdminStrategy.next")}</h3>
                  <p>{actions[report.action]}</p>
                </div>
                {report.issues.length > 0 && (
                  <div class="flex flex-wrap items-center gap-2 text-sm">
                    {t.t("AdminStrategy.issues")}
                    {report.issues.map((issue) => (
                      <a
                        key={issue}
                        class="pc-link inline-flex min-h-11 min-w-11 items-center"
                        href={`${REPOSITORY_URL}/issues/${issue}`}
                      >
                        #{issue}
                      </a>
                    ))}
                  </div>
                )}
                {report !== choices[0] && (
                  <Button
                    class="min-h-11"
                    variant="secondary"
                    onClick={() => {
                      setSelected("")
                      picker.current?.focus()
                    }}
                  >
                    {t.t("AdminStrategy.latest")}
                  </Button>
                )}
              </div>
              <div class="min-w-0">
                <h3 class="font-semibold">{title}</h3>
                {counts.length < 2
                  ? <p class="text-sm text-muted">{t.t("AdminStrategy.sparse")}</p>
                  : (
                    <LineChart
                      series={lines}
                      dataTable={false}
                      showLegend={false}
                      height={154}
                      yDomain={[0, countAxisTop(counts)]}
                      yTicks={5}
                      xFormat={(x) => utc.dayMonth(x)}
                      valueFormat={(value) => format.number(value)}
                      ariaLabel={title}
                      emptyLabel={missing}
                    />
                  )}
                <details>
                  <summary class="min-h-11 cursor-pointer py-3 text-sm font-medium">
                    {t.t("AdminStrategy.table")}
                  </summary>
                  <table aria-label={title} class="w-full text-start text-sm">
                    <thead>
                      <tr>
                        <th scope="col" class="text-start">
                          {t.t("AdminStrategy.period")} {utc.timeZone}
                        </th>
                        <th scope="col" class="text-end">{series}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dates.map(({ x, y, label }) => (
                        <tr key={x}>
                          <th scope="row" class="text-start font-normal">{label}</th>
                          <td class="text-end">{y === null ? missing : format.number(y)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </details>
              </div>
            </div>
          )}
      </CardBody>
    </Card>
  )
}
