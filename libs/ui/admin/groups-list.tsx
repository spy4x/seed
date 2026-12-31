import type { JSX } from "preact"
import { useEffect, useRef } from "preact/hooks"
import { Avatar } from "@spy4x/preact-ui/avatar"
import { Badge } from "@spy4x/preact-ui/badge"
import { Button } from "@spy4x/preact-ui/button"
import { DataTable, type DataTableColumn } from "@spy4x/preact-ui/data-table"
import { EmptyState } from "@spy4x/preact-ui/empty-state"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { FilterBar } from "@spy4x/preact-ui/filter-bar"
import { Link } from "@spy4x/preact-ui/link"
import { Stack } from "@spy4x/preact-ui/layout"
import { LoadingSkeleton } from "@spy4x/preact-ui/loading-skeleton"
import { PageHeader } from "@spy4x/preact-ui/page-header"
import { findPlan, FREE_PLAN_ID, type Plan, PLANS } from "@domain/billing"
import {
  ADMIN_GROUP_DEFAULT_SORT,
  ADMIN_GROUP_SEARCH_MAX_LENGTH,
  type AdminGroupFilter,
  type AdminGroupListResponse,
  type AdminGroupPerson,
  type AdminGroupRow,
  type AdminGroupSortKey,
  type AdminGroupStatusFilter,
  GroupRole,
} from "@domain/groups"
import { GroupRowMark } from "../groups/group-appearance.tsx"
import { nextSort } from "./users-screen.tsx"
import type { Navigate } from "../shell/progressive.tsx"
import { ADMIN_SEARCH_DELAY } from "./frame.tsx"
import { OnDay, useFormat, When } from "@spy4x/preact-ui/format"
import type { Formatters } from "@spy4x/time/format"
import { Rich } from "@spy4x/preact-ui/i18n"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { useAdminText } from "../shell/i18n.ts"

/** The groups module's pages in the admin app. */
export const ADMIN_GROUP_PATHS = {
  list: `/groups`,
  group: (id: string) => `/groups/${encodeURIComponent(id)}`,
} as const

const STATUS_OPTIONS: { value: Exclude<AdminGroupStatusFilter, "any">; label: string }[] = [
  { value: `active`, label: `AdminGroups.active` },
  { value: `deleted`, label: `AdminGroups.inTrash` },
]

/**
 * The table's layout on top of preact-ui's `DataTable`, which takes no class per column:
 *
 * - The library's table box keeps 300px of height even under a single row; here it fits its rows.
 * - Cells are padded 1rem on each side instead of 1.5rem, so all seven columns fit at 1280px,
 *   and 0.75rem on a phone.
 * - On narrower screens the low-value columns go, by position, so the rest fit without scrolling:
 *   below 1280px the note count, the plan and the creation date; below 640px also the last
 *   activity and the owner, which leaves the group and its member count. On a phone the group's
 *   cell names the owner instead, in full: a touch screen cannot open a tooltip.
 *
 * Positions follow `groupColumns`: 2 owner, 4 notes, 5 plan, 6 last activity, 7 created. With the
 * notes off the notes column is left out, so the plan is 4 and the creation date 6. Each class is
 * written out whole, since Tailwind generates only the classes it finds in the source.
 */
const TABLE_CLASS = [
  `[&>div:first-child]:min-h-0`,
  `[&_:is(th,td)]:px-4`,
  `max-sm:[&_:is(th,td)]:px-3`,
  `max-sm:[&_:is(th,td):nth-child(2)]:hidden`,
  `max-sm:[&_:is(th,td):nth-child(n+4)]:hidden`,
].join(` `)
/** The columns hidden below 1280px, with the notes on and off. */
const NARROW_HIDDEN = {
  notes: [
    `max-xl:[&_:is(th,td):nth-child(4)]:hidden`,
    `max-xl:[&_:is(th,td):nth-child(5)]:hidden`,
    `max-xl:[&_:is(th,td):nth-child(7)]:hidden`,
  ].join(` `),
  noNotes: [
    `max-xl:[&_:is(th,td):nth-child(4)]:hidden`,
    `max-xl:[&_:is(th,td):nth-child(6)]:hidden`,
  ].join(` `),
}

/** A group role as a person reads it, in the operator's language: `Owner`. */
export function groupRoleLabel(t: Translator<string>, role: GroupRole): string {
  switch (role) {
    case GroupRole.OWNER:
      return t.t(`AdminGroups.roleOwner`)
    case GroupRole.ADMIN:
      return t.t(`AdminGroups.roleAdmin`)
    case GroupRole.EDITOR:
      return t.t(`AdminGroups.roleEditor`)
    case GroupRole.VIEWER:
      return t.t(`AdminGroups.roleViewer`)
    default:
      return t.t(`AdminGroups.roleMember`)
  }
}

/** A person's name for a list: their full name, or their address before they set one. */
export function adminGroupPersonName(
  t: Translator<string>,
  person: Pick<AdminGroupPerson, "name" | "email">,
): string {
  return person.name || person.email || t.t(`AdminGroups.noName`)
}

/**
 * A plan's name as a person reads it: `Free` in the operator's language, a paid plan's as `plans`
 * names it, its id when the catalog no longer has it.
 */
export function planLabel(
  t: Translator<string>,
  planId: string,
  plans: readonly Plan[] = PLANS,
): string {
  return planId === FREE_PLAN_ID ? t.t(`AdminGroups.free`) : findPlan(planId, plans)?.name ?? planId
}

/** One row of the table: the group, under the keys the server sorts by. */
interface GroupTableRow {
  name: string
  memberCount: number
  lastActivityAt: string | null
  createdAt: string
  group: AdminGroupRow
}

export interface AdminGroupsListScreenProps {
  /** What the address asked for; the filter bar starts from it. */
  filter: AdminGroupFilter
  /** The page of groups, or `null` while it loads. */
  list: AdminGroupListResponse | null
  pending: boolean
  /** Why the list could not be read, or `null`. */
  error: string | null
  /**
   * The operator searched, sorted or changed a filter: the app reads page 1 of that. `replace` is
   * set while they type, so the address changes without a history entry per pause.
   */
  onSearch: (filter: AdminGroupFilter, replace?: boolean) => void
  onPage: (page: number) => void
  /** Whether the notes are on (`NOTES`). Off, the Notes column is left out. Left out: on. */
  notes?: boolean
  navigate?: Navigate
}

/**
 * The groups page: every group, in a table the server sorts and pages, with a `FilterBar` that
 * searches by the group's name or its owner as you type and filters active groups or groups in
 * the trash. Each name opens the group. Counts only: nothing written inside a group shows here.
 */
export function AdminGroupsListScreen(
  { filter, list, pending, error, onSearch, onPage, notes, navigate }: AdminGroupsListScreenProps,
): JSX.Element {
  const heading = useRef<HTMLDivElement>(null)
  const t = useAdminText()
  const format = useFormat()

  // When the person turns the page, the reader starts again at the list once that page
  // arrives. A search or a filter also lands on page 1, but focus stays in the field they used.
  const page = list?.page
  const turned = useRef<number | null>(null)
  const turn = (next: number) => {
    turned.current = next
    onPage(next)
  }
  useEffect(() => {
    if (page === undefined || page !== turned.current) return
    turned.current = null
    heading.current?.focus()
  }, [page])

  const rows: GroupTableRow[] = (list?.groups ?? []).map((group) => ({
    name: group.name,
    memberCount: group.memberCount,
    lastActivityAt: group.lastActivityAt,
    createdAt: group.createdAt,
    group,
  }))
  const filtered = filter.query !== `` || filter.status !== `any`
  /** The bar's Clear and the empty state's: the status goes, the search and the sort stay. */
  const clear = () => onSearch({ ...filter, status: `any`, page: 1 })

  return (
    <Stack>
      <PageHeader
        title={t.t(`AdminGroups.title`)}
        subtitle={t.t(`AdminGroups.subtitle`)}
        titleDataE2E="admin-groups-title"
      />
      <div data-e2e="admin-groups-filters">
        <FilterBar
          search={{
            value: filter.query,
            label: t.t(`AdminGroups.search`),
            maxLength: ADMIN_GROUP_SEARCH_MAX_LENGTH,
            delay: ADMIN_SEARCH_DELAY,
            onChange: (query) => onSearch({ ...filter, query: query.trim(), page: 1 }, true),
          }}
          filters={[
            {
              id: `status`,
              label: t.t(`AdminGroups.status`),
              anyLabel: t.t(`AdminGroups.anyStatus`),
              options: STATUS_OPTIONS.map((option) => ({ ...option, label: t.t(option.label) })),
              value: filter.status === `any` ? null : filter.status,
              onChange: (value) =>
                onSearch({
                  ...filter,
                  status: (value ?? `any`) as AdminGroupStatusFilter,
                  page: 1,
                }),
            },
          ]}
          onClear={clear}
          clearLabel={t.t(`AdminGroups.clear`)}
          count={list
            ? (
              <span data-e2e="admin-groups-count">
                {t.t(`AdminGroups.count`, { count: list.total })}
              </span>
            )
            : undefined}
        />
      </div>

      <ErrorState message={error} />

      {list === null
        ? !error && (
          <div role="status" aria-label={t.t(`AdminGroups.loading`)}>
            <LoadingSkeleton rows={5} />
          </div>
        )
        : (
          <div
            ref={heading}
            tabIndex={-1}
            aria-label={t.t(`AdminGroups.title`)}
            aria-busy={pending}
            class="rounded-xl focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus"
            data-e2e="admin-groups-list"
          >
            <DataTable
              mode="server"
              // The filter bar announces the count already.
              announce={false}
              class={`${TABLE_CLASS} ${NARROW_HIDDEN[notes === false ? `noNotes` : `notes`]}`}
              columns={groupColumns(t, format, notes !== false, navigate)}
              rows={rows}
              sort={filter.sort}
              onSortChange={(sort) =>
                onSearch({
                  ...filter,
                  sort: nextSort<AdminGroupSortKey>(filter.sort, sort, ADMIN_GROUP_DEFAULT_SORT),
                  page: 1,
                })}
              caption={t.t(`AdminGroups.title`)}
              captionHidden
              rowKey={(row) => row.group.id}
              empty={
                <EmptyState
                  inset
                  headingLevel={2}
                  title={t.t(`AdminGroups.noMatch`)}
                  description={t.t(filtered ? `AdminGroups.noMatchHint` : `AdminGroups.noneYet`)}
                  action={filter.status !== `any` && (
                    <Button variant="ghost" data-e2e="admin-groups-clear" onClick={clear}>
                      {t.t(`AdminGroups.clear`)}
                    </Button>
                  )}
                />
              }
              paging={{
                page: list.page,
                pageSize: list.pageSize,
                total: list.total,
                onChange: turn,
                label: t.t(`AdminGroups.pages`),
              }}
            />
          </div>
        )}
    </Stack>
  )
}

/** The table's columns. The name, member count, last activity and creation sort, on the server. */
function groupColumns(
  t: Translator<string>,
  format: Pick<Formatters, "number">,
  notes: boolean,
  navigate?: Navigate,
): DataTableColumn<GroupTableRow, AdminGroupSortKey>[] {
  return [
    {
      key: `name`,
      header: t.t(`AdminGroups.group`),
      sortable: true,
      render: ({ group }) => <GroupCell group={group} navigate={navigate} />,
    },
    {
      id: `owner`,
      header: t.t(`AdminGroups.owner`),
      render: ({ group }) => (
        // One line each, cut with an ellipsis at 11rem; the full text stays in the tooltip. A
        // phone hides this column and shows the owner in the group's cell.
        <div class="flex items-center gap-2">
          {/* Decorative: the name beside it already names the owner. */}
          <Avatar name={adminGroupPersonName(t, group.owner)} alt="" size="sm" />
          <div class="flex w-44 min-w-0 flex-col" translate={false}>
            <span
              class="truncate text-sm font-medium"
              title={adminGroupPersonName(t, group.owner)}
              data-e2e="admin-groups-owner"
            >
              {adminGroupPersonName(t, group.owner)}
            </span>
            {group.owner.email && group.owner.name && (
              <span class="truncate text-xs text-muted" title={group.owner.email}>
                {group.owner.email}
              </span>
            )}
          </div>
        </div>
      ),
    },
    {
      key: `memberCount`,
      header: t.t(`AdminGroups.members`),
      sortable: true,
      render: ({ memberCount }) => <span class="tabular-nums">{format.number(memberCount)}</span>,
    },
    ...(notes
      ? [{
        id: `notes`,
        header: t.t(`AdminGroups.notes`),
        render: ({ group }: GroupTableRow) => (
          <span class="tabular-nums text-muted">{format.number(group.noteCount)}</span>
        ),
      }]
      : []),
    {
      id: `plan`,
      header: t.t(`AdminGroups.plan`),
      render: ({ group }) => (
        <Badge
          text={planLabel(t, group.planId)}
          tone={group.planId === FREE_PLAN_ID ? `neutral` : `primary`}
          variant="outline"
        />
      ),
    },
    {
      key: `lastActivityAt`,
      header: t.t(`AdminGroups.lastActivity`),
      sortable: true,
      render: ({ lastActivityAt }) =>
        lastActivityAt
          ? <When class="whitespace-nowrap text-sm" at={lastActivityAt} />
          : <span class="text-sm text-muted">{t.t(`AdminGroups.none`)}</span>,
    },
    {
      key: `createdAt`,
      header: t.t(`AdminGroups.created`),
      sortable: true,
      render: ({ createdAt }) => (
        <OnDay class="whitespace-nowrap text-sm text-muted" at={createdAt} />
      ),
    },
  ]
}

/**
 * The group column: its mark, its name as the link to its page, and a badge while in the trash.
 * On a phone, which has no owner column, the owner's name and address follow, in full.
 */
function GroupCell(
  { group, navigate }: { group: AdminGroupRow; navigate?: Navigate },
): JSX.Element {
  const t = useAdminText()
  const owner = adminGroupPersonName(t, group.owner)
  return (
    // At least 10rem wide on a wider screen: a long name wraps rather than squeezing into a few
    // letters. A phone has no room to spare, so there the name wraps as narrow as it must.
    <div class="flex min-w-40 items-center gap-3 max-sm:min-w-0 max-sm:items-start max-sm:gap-2">
      <GroupRowMark name={group.name} color={group.color} emoji={group.emoji} size="sm" />
      <div class="flex min-w-0 flex-col gap-1">
        {/* The badge goes under a long name rather than squeezing it. */}
        <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Link
            href={ADMIN_GROUP_PATHS.group(group.id)}
            navigate={navigate}
            class="pc-link font-medium wrap-anywhere"
            translate={false}
            data-e2e={`admin-group-${group.id}`}
          >
            {group.name}
          </Link>
          {group.deletedAt && (
            <span data-e2e="admin-group-deleted">
              <Badge text={t.t(`AdminGroups.inTrash`)} tone="danger" variant="outline" />
            </span>
          )}
        </div>
        <div class="flex flex-col text-xs text-muted sm:hidden" data-e2e="admin-groups-owner-phone">
          <span class="wrap-anywhere">
            <Rich
              parts={t.parts(`AdminGroups.ownerLine`, { name: owner })}
              tags={{
                name: (text) => (
                  <bdi class="font-medium text-foreground" translate={false}>{text}</bdi>
                ),
              }}
            />
          </span>
          {group.owner.email && group.owner.email !== owner && (
            <span class="wrap-anywhere" translate={false}>{group.owner.email}</span>
          )}
        </div>
      </div>
    </div>
  )
}
