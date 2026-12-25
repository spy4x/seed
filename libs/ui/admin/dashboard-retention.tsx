import type { JSX } from "preact"
import { Kpi, KpiGrid, type KpiTone } from "@spy4x/preact-charts/kpi"
import { Table, TableCellLabel } from "@spy4x/preact-ui/table"
import { useFormat } from "@spy4x/preact-ui/format"
import {
  ADMIN_COHORT_WEEKS,
  type AdminGroupCohort,
  type AdminGroupStats,
  type AdminStatChange,
} from "@domain/identity"
import { changeTone, statChange } from "./dashboard-screen.tsx"
import { useAdminText } from "../shell/i18n.ts"

/** The week after sign-up that the launch plan judges a product by. */
const KEY_WEEK = 8

/** What marks the key week's header and cells: a tint and weight, besides `data-highlight`. */
const HIGHLIGHT = `bg-selected-soft font-semibold`

/** A loss's colour, the reverse of {@link changeTone}: more is a warning, fewer is good. */
function lossTone(change: AdminStatChange): KpiTone {
  return changeTone({ current: change.previous, previous: change.current })
}

/**
 * Whether groups keep using the product: the groups active this week against last week, the groups
 * paying now with those that started paying or cancelled this week, and for
 * each of the last sign-up weeks the share of its groups active 1, 2, 4 and 8 weeks later. Counts
 * and shares only: no group's name, member or content.
 */
export function RetentionSection({ groups }: { groups: AdminGroupStats }): JSX.Element {
  const t = useAdminText()
  const format = useFormat()
  return (
    <section aria-labelledby="admin-retention-title" data-e2e="admin-dashboard-retention">
      <h2 id="admin-retention-title" class="mb-2 text-sm font-medium text-muted">
        {t.t(`AdminDashboard.retentionTitle`)}
      </h2>
      <KpiGrid minWidth="11rem">
        <Kpi
          label={t.t(`AdminDashboard.retentionActive`)}
          value={format.number(groups.active.current)}
          sub={statChange(t, groups.active, 7, format.locale)}
          tone={changeTone(groups.active)}
        />
        <Kpi
          label={t.t(`AdminDashboard.retentionTogether`)}
          value={format.number(groups.activeTogether.current)}
          sub={statChange(t, groups.activeTogether, 7, format.locale)}
          tone={changeTone(groups.activeTogether)}
        />
        <Kpi
          label={t.t(`AdminDashboard.retentionPaying`)}
          value={format.number(groups.paying)}
        />
        <Kpi
          label={t.t(`AdminDashboard.retentionNewPaying`)}
          value={format.number(groups.newPaying.current)}
          sub={statChange(t, groups.newPaying, 7, format.locale)}
          tone={changeTone(groups.newPaying)}
        />
        <Kpi
          label={t.t(`AdminDashboard.retentionCancelled`)}
          value={format.number(groups.cancelled.current)}
          sub={statChange(t, groups.cancelled, 7, format.locale)}
          tone={lossTone(groups.cancelled)}
        />
      </KpiGrid>
      <h3 class="mb-1 mt-4 text-base font-semibold">{t.t(`AdminDashboard.retentionCohorts`)}</h3>
      <p id="admin-retention-note" class="mb-2 text-sm text-muted">
        {t.t(`AdminDashboard.retentionNote`, { week: KEY_WEEK })}
      </p>
      <CohortTable cohorts={groups.cohorts} />
    </section>
  )
}

/**
 * One row per sign-up week, oldest first. Below `sm` each row is a card, so nothing scrolls
 * sideways on a phone.
 */
function CohortTable({ cohorts }: { cohorts: readonly AdminGroupCohort[] }): JSX.Element {
  const t = useAdminText()
  const format = useFormat()
  const day = format.utc()
  const percent = new Intl.NumberFormat(format.locale, {
    style: `percent`,
    maximumFractionDigits: 0,
  })
  const head = `text-start`
  // Counts and shares line up by their last digit once the table is a table (design language).
  const num = `text-start sm:text-end`
  return (
    <Table
      stacked
      class="sm:[&_tr>*]:px-3"
      caption={t.t(`AdminDashboard.retentionCaption`)}
      captionClass="sr-only"
      rowDataE2E="admin-retention-row"
      headerSlot={
        <>
          <th scope="col" class={head}>{t.t(`AdminDashboard.retentionSignUpWeek`)}</th>
          <th scope="col" class={num}>{t.t(`AdminDashboard.groups`)}</th>
          {ADMIN_COHORT_WEEKS.map((week) => {
            const key = week === KEY_WEEK
            return (
              <th
                key={week}
                scope="col"
                class={key ? `${num} ${HIGHLIGHT}` : num}
                data-highlight={key ? `true` : undefined}
                aria-describedby={key ? `admin-retention-note` : undefined}
              >
                {t.t(`AdminDashboard.retentionWeek`, { week })}
              </th>
            )
          })}
        </>
      }
      bodyKeys={cohorts.map((cohort) => cohort.weekOf)}
      bodySlots={cohorts.map((cohort) => (
        <>
          <th scope="row" class="text-start font-semibold tabular-nums">
            {day.dayMonth(`${cohort.weekOf}T00:00:00Z`)}
          </th>
          <td class="max-sm:flex max-sm:justify-between tabular-nums sm:text-end">
            <TableCellLabel>{t.t(`AdminDashboard.groups`)}</TableCellLabel>
            <span>{format.number(cohort.groups)}</span>
          </td>
          {ADMIN_COHORT_WEEKS.map((week, index) => {
            const active = cohort.active[index]
            const key = week === KEY_WEEK
            return (
              <td
                key={week}
                data-week={week}
                data-highlight={key ? `true` : undefined}
                class={`tabular-nums max-sm:flex max-sm:justify-between sm:text-end${
                  key ? ` ${HIGHLIGHT}` : ``
                }`}
              >
                <TableCellLabel>{t.t(`AdminDashboard.retentionWeek`, { week })}</TableCellLabel>
                {active === null || active === undefined
                  ? <span class="text-muted">{t.t(`AdminDashboard.retentionNotYet`)}</span>
                  : cohort.groups === 0
                  ? (
                    <span>
                      <span aria-hidden="true">–</span>
                      <span class="sr-only">{t.t(`AdminDashboard.retentionNoGroups`)}</span>
                    </span>
                  )
                  : <span>{percent.format(active / cohort.groups)}</span>}
              </td>
            )
          })}
        </>
      ))}
    />
  )
}
