import type { JSX } from "preact"
import { useEffect, useRef } from "preact/hooks"
import { formatMoney } from "@spy4x/platform/universal/money-core"
import { Kpi, KpiGrid } from "@spy4x/preact-charts/kpi"
import { IconClock, IconCreditCard, IconExternalLink } from "@spy4x/preact-icons"
import { Badge, type BadgeTone } from "@spy4x/preact-ui/badge"
import { Button, buttonClasses } from "@spy4x/preact-ui/button"
import { Card } from "@spy4x/preact-ui/card"
import { DataTable, type DataTableColumn } from "@spy4x/preact-ui/data-table"
import { EmptyState } from "@spy4x/preact-ui/empty-state"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { FilterBar } from "@spy4x/preact-ui/filter-bar"
import { Link } from "@spy4x/preact-ui/link"
import { Stack } from "@spy4x/preact-ui/layout"
import { LoadingSkeleton } from "@spy4x/preact-ui/loading-skeleton"
import { PageAction, PageHeader } from "@spy4x/preact-ui/page-header"
import {
  ADMIN_BILLING_SEARCH_MAX_LENGTH,
  type AdminBillingCustomer,
  type AdminBillingFigures,
  type AdminBillingFilter,
  type AdminBillingListResponse,
  AdminBillingState,
  adminBillingStatus,
  type AdminBillingStatusFilter,
  type AdminBillingStatusView,
  billedPriceOf,
  BILLING_AUDIT_EVENTS,
  type BillingAuditEvent,
  BillingPeriod,
  BillingStatus,
  findPlan,
  listPriceOf,
  type Money,
  monthlyRevenueOf,
  type Plan,
  PLANS,
  seatsOf,
} from "@domain/billing"
import { adminGroupPersonName } from "./groups-list.tsx"
import type { Navigate } from "../shell/progressive.tsx"
import { ADMIN_SEARCH_DELAY } from "./frame.tsx"
import { useFormat, When } from "@spy4x/preact-ui/format"
import type { Formatters } from "@spy4x/time/format"
import { Rich } from "@spy4x/preact-ui/i18n"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { useAdminText } from "../shell/i18n.ts"

/** The billing module's pages in the admin app. */
export const ADMIN_BILLING_PATHS = {
  list: `/billing`,
  /** The groups that have never paid. */
  neverPaid: `/billing/never-paid`,
  customer: (groupId: string) => `/billing/${encodeURIComponent(groupId)}`,
} as const

const SETUP_PATH = `docs/billing.md`

/**
 * What each billing action is called in the audit log and on the person page, as a catalog key per
 * event code.
 */
export const BILLING_AUDIT_LABELS: Record<BillingAuditEvent, string> = {
  [BILLING_AUDIT_EVENTS.paymentRefunded]: `AdminAuditEvent.paymentRefunded`,
  [BILLING_AUDIT_EVENTS.timeGiven]: `AdminAuditEvent.timeGiven`,
  [BILLING_AUDIT_EVENTS.cancelledAtPeriodEnd]: `AdminAuditEvent.cancelAtPeriodEnd`,
  [BILLING_AUDIT_EVENTS.cancelledNow]: `AdminAuditEvent.cancelledNow`,
  [BILLING_AUDIT_EVENTS.cancellationUndone]: `AdminAuditEvent.cancellationUndone`,
  [BILLING_AUDIT_EVENTS.planGiven]: `AdminAuditEvent.planGiven`,
  [BILLING_AUDIT_EVENTS.giftEnded]: `AdminAuditEvent.giftEnded`,
  [BILLING_AUDIT_EVENTS.giftExpired]: `AdminAuditEvent.giftExpired`,
  [BILLING_AUDIT_EVENTS.referralRefused]: `AdminAuditEvent.referralRefused`,
  [BILLING_AUDIT_EVENTS.referralRevoked]: `AdminAuditEvent.referralRevoked`,
}

// Paying is not listed: it is FilterBar's `anyLabel` item, first in the menu, which clears the
// filter, and a cleared filter here means Paying. "All" is a choice of its own.
const STATUS_OPTIONS: { value: AdminBillingStatusFilter; label: string }[] = [
  { value: `all`, label: `AdminBilling.all` },
  { value: `trial`, label: `AdminBilling.trial` },
  { value: `past_due`, label: `AdminBilling.pastDue` },
  { value: `ending`, label: `AdminBilling.ending` },
  { value: `cancelled`, label: `AdminBilling.cancelled` },
]

/** A date as the admin shows it, in the operator's format: `23 Oct 2026` or `Oct 23, 2026`. */
export function billingDate(at: string, format: Pick<Formatters, "date">): string {
  return format.date(at)
}

/** An amount as a person reads it: `€36.00`. */
export function money(value: Money): string {
  return formatMoney(value.amount, value.currency)
}

/**
 * The plan's name, `Pro`, or `Unknown plan` (in the operator's language) for a price no plan maps
 * to. `plans` is the catalog, `PLANS` unless a test passes its own.
 */
export function billingPlanName(
  t: Translator<string>,
  planId: string | null,
  plans?: readonly Plan[],
): string {
  return (planId === null ? null : findPlan(planId, plans))?.name ??
    t.t(`AdminBilling.unknownPlan`)
}

const STATE_BADGES: Record<AdminBillingState, { key: string; color: BadgeTone }> = {
  [AdminBillingState.Active]: { key: `AdminBilling.active`, color: `success` },
  [AdminBillingState.Trial]: { key: `AdminBilling.trial`, color: `info` },
  [AdminBillingState.PastDue]: { key: `AdminBilling.pastDue`, color: `warning` },
  [AdminBillingState.Cancelled]: { key: `AdminBilling.cancelled`, color: `neutral` },
  [AdminBillingState.Incomplete]: { key: `AdminBilling.incomplete`, color: `neutral` },
  [AdminBillingState.Paused]: { key: `AdminBilling.paused`, color: `neutral` },
}

/** The status word's badge. A past-due group whose grace is over shows red. */
export function billingStatusBadge(
  t: Translator<string>,
  view: AdminBillingStatusView,
): { text: string; color: BadgeTone } {
  const { key, color } = STATE_BADGES[view.state]
  return { text: t.t(key), color: view.date?.kind === `on_free_since` ? `danger` : color }
}

/** The key date beside the status word: `Plan kept until Oct 23, 2026`, or `""` for none. */
export function billingDatePhrase(
  t: Translator<string>,
  view: AdminBillingStatusView,
  format: Pick<Formatters, "date">,
): string {
  if (view.date === null) return ``
  const date = billingDate(view.date.at, format)
  switch (view.date.kind) {
    case `renews`:
      return t.t(`AdminBilling.renews`, { date })
    case `ends`:
    case `trial_ends`:
      return t.t(`AdminBilling.ends`, { date })
    case `plan_kept_until`:
      return t.t(`AdminBilling.planKeptUntil`, { date })
    case `on_free_since`:
      return t.t(`AdminBilling.onFreeSince`, { date })
  }
}

/** The status badge and its date, on one line that wraps after the badge. */
export function BillingStatusLine(
  { view, dataE2E }: { view: AdminBillingStatusView; dataE2E?: string },
): JSX.Element {
  const t = useAdminText()
  const badge = billingStatusBadge(t, view)
  const phrase = billingDatePhrase(t, view, useFormat())
  return (
    <span class="inline-flex flex-wrap items-center gap-x-2 gap-y-1" data-e2e={dataE2E}>
      <Badge text={badge.text} tone={badge.color} />
      {phrase && <span class="whitespace-nowrap text-sm">{phrase}</span>}
    </span>
  )
}

/**
 * What the customer pays a month now, and how it is made up: `€36.00` over `4 × €9.00`. During a
 * trial it pays nothing, and the second line says what it would pay. An active or past-due one that
 * has not paid says so. A yearly subscription counts its twelfth, so every row keeps one scale, and
 * `yearly` says what the year bills. `null` for an unknown price. `catalog` is the plan catalog,
 * `PLANS` unless a test passes its own.
 */
export function perMonth(
  t: Translator<string>,
  customer: AdminBillingCustomer,
  format: Pick<Formatters, "number">,
  catalog?: readonly Plan[],
): { amount: string; detail: string | null; yearly: string | null } | null {
  const now = monthlyRevenueOf(customer, catalog)
  const price = listPriceOf(customer, catalog)
  const billed = billedPriceOf(customer, catalog)
  if (now === null || price === null || billed === null) return null
  const yearly = customer.period === BillingPeriod.Yearly
    ? t.t(`AdminBilling.billedYearly`, { amount: money(billed) })
    : null
  const seats = seatsOf(customer)
  const billing = customer.status === BillingStatus.Active ||
    customer.status === BillingStatus.PastDue
  if (billing && !customer.hasPaid) {
    return { amount: money(now), detail: t.t(`AdminBilling.noPaymentYet`), yearly: null }
  }
  if (now.amount === 0) {
    const trial = customer.status === BillingStatus.Trialing
    return {
      amount: money(now),
      detail: trial ? t.t(`AdminBilling.wouldBe`, { amount: money(price) }) : null,
      yearly,
    }
  }
  return {
    amount: money(now),
    detail: seats > 1
      ? t.t(`AdminBilling.seatPrice`, {
        seats: format.number(seats),
        price: money({ amount: price.amount / seats, currency: price.currency }),
      })
      : null,
    yearly,
  }
}

/**
 * Monthly recurring revenue, one whole amount per line and never added across currencies. With
 * no revenue, a zero in the currency the catalog sells in: its first paid plan's.
 */
function revenueText(revenue: readonly Money[], plans: readonly Plan[] = PLANS): string {
  if (revenue.length > 0) return revenue.map(money).join(`\n`).replaceAll(` `, `\u00a0`)
  const currency = (plans.find((plan) => plan.amount > 0) ?? plans[0]).currency
  return money({ amount: 0, currency })
}

export interface AdminBillingListScreenProps {
  /** Trusted product guide. Without one, name the guide in the repository. */
  setupUrl?: string
  /** What the address asked for; the filter bar starts from it. */
  filter: AdminBillingFilter
  /** The four figures, or `null` while they load or when they failed. */
  figures: AdminBillingFigures | null
  /** Set when the figures could not be read, or `null`. The screen says so in its own words. */
  figuresError: string | null
  /** The page of customers, or `null` while it loads or when it failed. */
  list: AdminBillingListResponse | null
  pending: boolean
  /** Set when the list could not be read, or `null`. The screen says so in its own words. */
  error: string | null
  /** The time the dates are read against: past due or on Free. */
  now: Date
  /**
   * The operator searched or changed a filter: the app reads page 1 of that. `replace` is set
   * while they type, so the address changes without a history entry per pause.
   */
  onSearch: (filter: AdminBillingFilter, replace?: boolean) => void
  onPage: (page: number) => void
  /** Reads the figures and the list again after a failure. */
  onRetry: () => void
  navigate?: Navigate
  /** The plan catalog the rows are priced from: `PLANS` unless a test passes its own. */
  plans?: readonly Plan[]
}

/**
 * The billing page: four figures from the stored subscriptions, then every customer with
 * its status word, key date and monthly amount, with a `FilterBar` that searches by group or owner
 * as you type and a status menu that shows each status's count. Each name opens the customer's page, where the actions are.
 */
export function AdminBillingListScreen(props: AdminBillingListScreenProps): JSX.Element {
  const { filter, list, pending, error, onSearch, onPage, navigate } = props
  const format = useFormat()
  const t = useAdminText()
  const heading = useRef<HTMLDivElement>(null)

  // When the person turns the page, the reader starts again at the list once that page arrives.
  // A search or a filter also lands on page 1, but focus stays in the field or menu they used.
  const asked = useRef(false)
  useEffect(() => {
    if (pending) return
    if (asked.current && list !== null) heading.current?.focus()
    asked.current = false
  }, [pending, list])
  const turnPage = (next: number) => {
    asked.current = true
    onPage(next)
  }

  const header = (
    <PageHeader
      title={t.t(`AdminBilling.title`)}
      subtitle={t.t(`AdminBilling.subtitle`)}
      titleDataE2E="admin-billing-title"
      action={list?.enabled && (
        <PageAction
          label={t.t(`AdminNeverPaid.title`)}
          Icon={IconClock}
          href={ADMIN_BILLING_PATHS.neverPaid}
          navigate={navigate}
          variant="secondary"
          dataE2E="admin-billing-never-paid"
        />
      )}
    />
  )

  if (list !== null && !list.enabled) {
    return (
      <Stack>
        {header}
        <Card data-e2e="admin-billing-off">
          <EmptyState
            inset
            headingLevel={2}
            icon={<IconCreditCard class="size-8" aria-hidden="true" />}
            // What the module says while billing is off.
            title={t.t(`AdminBilling.off`)}
            description={t.t(`AdminBilling.offText`)}
            action={props.setupUrl
              ? (
                <ExternalButton href={props.setupUrl} data-e2e="admin-billing-setup">
                  {t.t(`AdminBilling.readSetup`)}
                </ExternalButton>
              )
              : (
                <div data-e2e="admin-billing-setup">
                  {t.t(`AdminBilling.readSetup`)}
                  <code class="block select-all" dir="ltr">{SETUP_PATH}</code>
                </div>
              )}
          />
        </Card>
      </Stack>
    )
  }

  // No customer at all, whatever the filter: nothing to search or filter yet.
  const none = list !== null && list.counts.all === 0 && filter.query === ``

  return (
    <Stack>
      {header}
      <Figures {...props} />

      {none
        ? (
          <Card data-e2e="admin-billing-none">
            <EmptyState
              inset
              headingLevel={2}
              icon={<IconCreditCard class="size-8" aria-hidden="true" />}
              title={t.t(`AdminBilling.noneYet`)}
              description={t.t(`AdminBilling.noneHint`)}
              action={list?.enabled && list.pricingUrl && (
                <ExternalButton href={list.pricingUrl} data-e2e="admin-billing-pricing">
                  {t.t(`AdminBilling.openPricing`)}
                </ExternalButton>
              )}
            />
          </Card>
        )
        : (
          <>
            <div data-e2e="admin-billing-filters">
              <FilterBar
                search={{
                  value: filter.query,
                  label: t.t(`AdminBilling.search`),
                  maxLength: ADMIN_BILLING_SEARCH_MAX_LENGTH,
                  delay: ADMIN_SEARCH_DELAY,
                  onChange: (query) => onSearch({ ...filter, query: query.trim(), page: 1 }, true),
                }}
                filters={[
                  {
                    id: `status`,
                    label: t.t(`AdminBilling.status`),
                    anyLabel: t.t(`AdminBilling.paying`),
                    options: STATUS_OPTIONS.map((option) => ({
                      value: option.value,
                      label: t.t(option.label),
                      ...(list?.enabled ? { count: list.counts[option.value] } : {}),
                    })),
                    // Paying is the default, the menu's checked first item: no chip, and "Clear
                    // filters" and a chip's remove button come back to it.
                    value: filter.status === `paying` ? null : filter.status,
                    onChange: (value) =>
                      onSearch({
                        ...filter,
                        status: (value ?? `paying`) as AdminBillingStatusFilter,
                        page: 1,
                      }),
                  },
                ]}
                onClear={() => onSearch({ ...filter, status: `paying`, page: 1 })}
                clearLabel={t.t(`AdminBilling.clear`)}
                count={list?.enabled
                  ? (
                    <span data-e2e="admin-billing-count">
                      {t.t(`AdminBilling.count`, { count: list.total })}
                    </span>
                  )
                  : undefined}
              />
            </div>

            {error && (
              <div class="flex flex-col items-center gap-3" data-e2e="admin-billing-error">
                {/* The list's message when it could not be read, whatever the cause. */}
                <ErrorState message={t.t(`AdminBilling.listError`)} />
                <Button variant="secondary" onClick={props.onRetry}>
                  {t.t(`AdminBilling.retry`)}
                </Button>
              </div>
            )}

            {list === null
              ? !error && (
                <div role="status" aria-label={t.t(`AdminBilling.loading`)}>
                  <LoadingSkeleton rows={5} />
                </div>
              )
              : list.enabled && (
                <div
                  ref={heading}
                  tabIndex={-1}
                  aria-label={t.t(`AdminBilling.customers`)}
                  aria-busy={pending}
                  class="rounded-xl focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus"
                  data-e2e="admin-billing-list"
                >
                  <DataTable
                    mode="server"
                    // The filter bar announces the count already.
                    announce={false}
                    class={TABLE_CLASS}
                    columns={customerColumns(
                      t,
                      props.now,
                      list.graceDays,
                      format,
                      navigate,
                      props.plans,
                    )}
                    rows={list.customers.map((customer) => ({ customer }))}
                    caption={t.t(`AdminBilling.customers`)}
                    captionHidden
                    rowKey={(row) => row.customer.groupId}
                    sort={NO_SORT}
                    onSortChange={() => {}}
                    empty={
                      <EmptyState
                        inset
                        headingLevel={2}
                        title={t.t(`AdminBilling.noMatch`)}
                        description={t.t(`AdminBilling.noMatchHint`)}
                        action={filter.status !== `paying` && (
                          <Button
                            variant="ghost"
                            onClick={() => onSearch({ ...filter, status: `paying`, page: 1 })}
                          >
                            {t.t(`AdminBilling.clear`)}
                          </Button>
                        )}
                      />
                    }
                    paging={{
                      page: list.page,
                      pageSize: list.pageSize,
                      total: list.total,
                      onChange: turnPage,
                      label: t.t(`AdminBilling.pages`),
                    }}
                  />
                </div>
              )}
          </>
        )}
    </Stack>
  )
}

/**
 * The four figures and the line that says where they come from. They load on their own, so a
 * failed list still shows them, and a failure here leaves the list.
 */
function Figures(
  { figures, figuresError, onRetry, plans }: AdminBillingListScreenProps,
): JSX.Element {
  const t = useAdminText()
  const format = useFormat()
  if (figuresError) {
    return (
      <div class="flex flex-col items-center gap-3" data-e2e="admin-billing-figures-error">
        <ErrorState message={t.t(`AdminBilling.figuresError`)} />
        <Button variant="secondary" onClick={onRetry}>{t.t(`AdminBilling.retry`)}</Button>
      </div>
    )
  }
  if (figures === null) {
    return (
      <div role="status" aria-label={t.t(`AdminBilling.loadingFigures`)}>
        <LoadingSkeleton rows={2} />
      </div>
    )
  }
  const revenue = revenueText(figures.monthlyRevenue, plans)
  const longAmount = /[^\n]{16}/.test(revenue)
  return (
    <section
      aria-label={t.t(`AdminBilling.keyNumbers`)}
      class="flex flex-col gap-2"
      data-e2e="admin-billing-figures"
    >
      <KpiGrid minWidth="9rem">
        <Kpi
          class={`col-span-full whitespace-pre-line xl:col-span-2 ${
            longAmount
              ? `@container [&_.tabular-nums]:text-base @xs:[&_.tabular-nums]:text-xl @sm:[&_.tabular-nums]:text-2xl`
              : ``
          }`}
          label={t.t(`AdminBilling.mrr`)}
          value={revenue}
          sub={t.t(`AdminBilling.mrrHint`)}
          tone="neutral"
        />
        <Kpi
          label={t.t(`AdminBilling.payingGroups`)}
          value={format.number(figures.paying)}
          sub={t.t(`AdminBilling.pastDueCount`, { count: figures.pastDue })}
          tone="neutral"
        />
        <Kpi
          label={t.t(`AdminBilling.inTrial`)}
          value={format.number(figures.trials)}
          sub={t.t(`AdminBilling.trialsEnding`, { count: figures.trialsEndingSoon })}
          tone="neutral"
        />
        <Kpi
          label={t.t(`AdminBilling.ending`)}
          value={format.number(figures.ending)}
          sub={t.t(`AdminBilling.endingHint`)}
          tone="neutral"
        />
      </KpiGrid>
      <p class="text-xs text-muted" data-e2e="admin-billing-source">
        {t.t(`AdminBilling.source`)} {figures.lastEventAt
          ? (
            <Rich
              parts={t.parts(`AdminBilling.lastEvent`)}
              tags={{ when: () => <When at={figures.lastEventAt!} /> }}
            />
          )
          : t.t(`AdminBilling.noEvent`)}
      </p>
    </section>
  )
}

/**
 * The table's layout on top of preact-ui's `DataTable`, which takes no class per column:
 *
 * - The library's table box keeps 300px of height even under a single row; here it fits its rows.
 * - Cells are padded 1rem on each side, 0.75rem on a phone, where they wrap so a long address
 *   never pushes the amount off the screen.
 * - Below 640px the owner, the status and the next charge go: the group's cell then shows the
 *   status line and the owner's address under the name, and the amount stays beside it.
 *
 * Positions follow `customerColumns`: 2 owner, 3 status, 5 next charge.
 */
const TABLE_CLASS = [
  `[&>div:first-child]:min-h-0`,
  `[&_:is(th,td)]:px-4`,
  `max-sm:[&_:is(th,td)]:px-3`,
  `max-sm:[&_td]:whitespace-normal`,
  `max-sm:[&_:is(th,td):nth-child(2)]:hidden`,
  `max-sm:[&_:is(th,td):nth-child(3)]:hidden`,
  `max-sm:[&_:is(th,td):nth-child(5)]:hidden`,
].join(` `)

interface CustomerRow {
  customer: AdminBillingCustomer
}

/** The server keeps one order (past due first, then trials ending soonest), so no column sorts. */
const NO_SORT: [] = []

/** When the customer is charged next: the renewal, or the end of a trial; `None` otherwise. */
function nextCharge(
  t: Translator<string>,
  view: AdminBillingStatusView,
  format: Pick<Formatters, "date">,
): string {
  return view.date?.kind === `renews` || view.date?.kind === `trial_ends`
    ? billingDate(view.date.at, format)
    : t.t(`AdminBilling.none`)
}

/** The table's columns, in the order the server sorts: past due first, then trials ending soonest. */
function customerColumns(
  t: Translator<string>,
  now: Date,
  graceDays: number,
  format: Pick<Formatters, "date" | "number">,
  navigate?: Navigate,
  plans?: readonly Plan[],
): DataTableColumn<CustomerRow, "customer">[] {
  return [
    {
      id: `group`,
      header: t.t(`AdminBilling.group`),
      render: ({ customer }) => (
        <GroupCell
          customer={customer}
          view={adminBillingStatus(customer, now, graceDays)}
          navigate={navigate}
        />
      ),
    },
    {
      id: `owner`,
      header: t.t(`AdminBilling.owner`),
      render: ({ customer }) => (
        <div class="flex w-44 min-w-0 flex-col" translate={false}>
          <span
            class="truncate text-sm font-medium"
            title={adminGroupPersonName(t, customer.owner)}
          >
            {adminGroupPersonName(t, customer.owner)}
          </span>
          {customer.owner.email && customer.owner.name && (
            <span class="truncate text-xs text-muted" title={customer.owner.email}>
              {customer.owner.email}
            </span>
          )}
        </div>
      ),
    },
    {
      id: `status`,
      header: t.t(`AdminBilling.status`),
      render: ({ customer }) => (
        <BillingStatusLine
          view={adminBillingStatus(customer, now, graceDays)}
          dataE2E="admin-billing-row-status"
        />
      ),
    },
    {
      id: `perMonth`,
      header: t.t(`AdminBilling.perMonth`),
      align: `right`,
      render: ({ customer }) => {
        const amount = perMonth(t, customer, format, plans)
        return amount === null
          ? <span class="text-sm text-muted">{t.t(`AdminBilling.unknownPrice`)}</span>
          : (
            <div class="flex flex-col items-end text-end" data-e2e="admin-billing-row-amount">
              <span class="whitespace-nowrap font-medium tabular-nums">{amount.amount}</span>
              {amount.detail && (
                <span
                  class={`text-xs text-muted tabular-nums ${
                    // "No payment yet" is long in some languages, so it wraps on a phone.
                    customer.hasPaid ? `whitespace-nowrap` : `sm:whitespace-nowrap`}`}
                >
                  {amount.detail}
                </span>
              )}
              {amount.yearly && (
                <span
                  class="whitespace-nowrap text-xs text-muted tabular-nums"
                  data-e2e="admin-billing-row-yearly"
                >
                  {amount.yearly}
                </span>
              )}
            </div>
          )
      },
    },
    {
      id: `nextCharge`,
      header: t.t(`AdminBilling.nextCharge`),
      render: ({ customer }) => (
        <span class="whitespace-nowrap text-sm">
          {nextCharge(t, adminBillingStatus(customer, now, graceDays), format)}
        </span>
      ),
    },
  ]
}

/**
 * The group column: its name as the link to the customer's page, and a badge while the group is
 * in the trash. On a phone, which has no status or owner column, the status line and the owner's
 * address follow under the name.
 */
function GroupCell(
  { customer, view, navigate }: {
    customer: AdminBillingCustomer
    view: AdminBillingStatusView
    navigate?: Navigate
  },
): JSX.Element {
  const t = useAdminText()
  const owner = customer.owner.email ?? adminGroupPersonName(t, customer.owner)
  return (
    <div class="flex min-w-40 flex-col gap-1 max-sm:min-w-0">
      <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Link
          href={ADMIN_BILLING_PATHS.customer(customer.groupId)}
          navigate={navigate}
          class="pc-link line-clamp-2 font-medium wrap-anywhere"
          title={customer.groupName}
          translate={false}
          data-e2e={`admin-billing-${customer.groupId}`}
        >
          {customer.groupName}
        </Link>
        {customer.groupDeletedAt && (
          <span data-e2e="admin-billing-deleted">
            <Badge text={t.t(`AdminBilling.inTrash`)} tone="danger" variant="outline" />
          </span>
        )}
      </div>
      <div class="flex flex-col gap-1 sm:hidden" data-e2e="admin-billing-phone">
        <BillingStatusLine view={view} />
        <span class="text-xs text-muted wrap-anywhere" translate={false}>{owner}</span>
      </div>
    </div>
  )
}

/** A secondary button that opens `href` in a new tab and says so to a screen reader. */
function ExternalButton(
  { href, children, ...rest }: { href: string; children: string; "data-e2e"?: string },
): JSX.Element {
  const t = useAdminText()
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      class={buttonClasses(`secondary`, `md`)}
      aria-label={t.t(`AdminBilling.newTab`, { label: children })}
      {...rest}
    >
      <IconExternalLink class="size-4" aria-hidden="true" />
      {children}
    </a>
  )
}
