import type { JSX } from "preact"
import { operatorWidgets, type SeriesWidgetResult, type WidgetOperatorView } from "@domain/groups"
import type { DateRangeChoice } from "@spy4x/preact-ui/date-range-search"
import {
  OverviewGrid,
  OverviewNoWidgets,
  OverviewRangeRow,
  type OverviewWidget,
} from "../overview/overview-screen.tsx"
import { OVERVIEW_VIEWS } from "../overview/overview-widgets.ts"
import { drawSeries, type WidgetView } from "../notes/note-widgets.tsx"
import { useAdminText } from "../shell/i18n.ts"

/** The operator chart uses UTC calendar days, independent of the group's zone. */
export const ADMIN_OVERVIEW_VIEWS: Readonly<Record<string, WidgetView>> = {
  ...OVERVIEW_VIEWS,
  "api.calls": {
    loadingKey: `AdminGroupOverview.callsLoading`,
    errorKey: `AdminGroupOverview.callsError`,
    draw(data, context) {
      const result = data as SeriesWidgetResult
      const peak = Math.max(...result.current)
      if (peak === 0) return { status: "empty", emptyKey: `AdminGroupOverview.callsEmpty` }
      const date = result.days[result.current.indexOf(peak)]
      return drawSeries(
        result,
        context,
        `AdminGroupOverview.callsLabel`,
        (t) =>
          t.t(`AdminGroupOverview.callsPeak`, {
            date: (context.days ?? context.format.utc()).dayMonth(`${date}T00:00:00Z`),
            value: context.format.number(peak),
          }),
      )
    },
  },
}

export interface AdminGroupOverviewProps {
  /** The group's name, for the grid's accessible name. */
  groupName: string
  range: DateRangeChoice
  timeZone: string
  /** The operator's own zone: when it is another, the range line names the group's city. */
  viewerTimeZone?: string
  now: Date
  onRangeChange: (choice: DateRangeChoice) => void
  /**
   * Every widget, in the default layout, each with its `operatorView`: only the `counts` ones are
   * drawn, and a line under them says the rest are for members.
   */
  widgets: readonly AdminOverviewWidget[]
  views: Readonly<Record<string, WidgetView>>
  onRetry: (id: string) => void
}

/** One widget of the admin group page, and whether the operator may see it. */
export interface AdminOverviewWidget extends OverviewWidget {
  operatorView: WidgetOperatorView
}

/**
 * The operator's read-only overview, with its own range picker and a fixed layout.
 * Members-only widgets are omitted and a line under the cards explains why.
 */
export function AdminGroupOverview(props: AdminGroupOverviewProps): JSX.Element {
  const t = useAdminText()
  const shown = operatorWidgets(props.widgets)
  if (props.widgets.length === 0) {
    return (
      <section
        aria-labelledby="admin-group-overview-title"
        class="flex flex-col gap-4"
        data-e2e="admin-group-overview"
      >
        <h2 id="admin-group-overview-title" class="text-base font-semibold">
          {t.t(`AdminGroupOverview.title`)}
        </h2>
        <OverviewNoWidgets groupName={props.groupName} headingLevel={3} />
      </section>
    )
  }
  if (shown.length === 0) {
    return (
      <section
        aria-labelledby="admin-group-overview-title"
        class="flex flex-col gap-1"
        data-e2e="admin-group-overview"
      >
        <h2 id="admin-group-overview-title" class="text-base font-semibold">
          {t.t(`AdminGroupOverview.title`)}
        </h2>
        <p class="text-sm text-muted" data-e2e="admin-group-overview-members-only">
          {t.t(`AdminGroupOverview.noneShown`)}
        </p>
      </section>
    )
  }
  return (
    <section
      aria-labelledby="admin-group-overview-title"
      class="flex flex-col gap-4"
      data-e2e="admin-group-overview"
    >
      <div class="flex flex-col gap-1">
        <h2 id="admin-group-overview-title" class="text-base font-semibold">
          {t.t(`AdminGroupOverview.title`)}
        </h2>
        <p class="text-sm text-muted">{t.t(`AdminGroupOverview.description`)}</p>
      </div>
      <OverviewRangeRow
        range={props.range}
        timeZone={props.timeZone}
        viewerTimeZone={props.viewerTimeZone}
        now={props.now}
        onRangeChange={props.onRangeChange}
        dataE2E="admin-group-overview-range"
      />
      <OverviewGrid
        label={t.t(`AdminGroupOverview.gridLabel`, { group: props.groupName })}
        widgets={shown}
        views={props.views}
        range={props.range}
        timeZone={props.timeZone}
        now={props.now}
        onRetry={props.onRetry}
      />
      {shown.length < props.widgets.length && (
        <p class="text-sm text-muted" data-e2e="admin-group-overview-members-only">
          {t.t(`AdminGroupOverview.membersOnly`)}
        </p>
      )}
    </section>
  )
}
