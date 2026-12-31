import type { JSX } from "preact"
import { useEffect, useRef } from "preact/hooks"
import { IconDownload } from "@spy4x/preact-icons"
import type { SortRule } from "@spy4x/platform/universal/sort"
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
import { PageHeader, TOUCH_TARGET } from "@spy4x/preact-ui/page-header"
import {
  ADMIN_DEFAULT_SORT,
  ADMIN_PICTURE_PATH,
  ADMIN_SEARCH_MAX_LENGTH,
  type AdminAccountFilter,
  type AdminBlockedFilter,
  type AdminUserFilter,
  type AdminUserListResponse,
  type AdminUserRow,
  type AdminUserSortKey,
  pictureUrl,
  shownPictureId,
  USER_ROLE_NAMES,
  UserRole,
} from "@domain/identity"
import { ADMIN_PATHS, ADMIN_SEARCH_DELAY } from "./frame.tsx"
import type { Navigate } from "../shell/progressive.tsx"
import { OnDay, When } from "@spy4x/preact-ui/format"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { useAdminText } from "../shell/i18n.ts"

const ROLES = [UserRole.VIEWER, UserRole.OPERATOR, UserRole.SUPERVISOR, UserRole.ADMIN]

/** Each role's name, by its catalog key. */
const ROLE_KEYS: Record<UserRole, string> = {
  [UserRole.VIEWER]: `AdminUsers.roleViewer`,
  [UserRole.OPERATOR]: `AdminUsers.roleOperator`,
  [UserRole.SUPERVISOR]: `AdminUsers.roleSupervisor`,
  [UserRole.ADMIN]: `AdminUsers.roleAdmin`,
}

/** A role as a person reads it, in the operator's language: `Operator`. */
export function roleLabel(t: Translator<string>, role: UserRole): string {
  const key = ROLE_KEYS[role]
  return key ? t.t(key) : (USER_ROLE_NAMES[role] ?? String(role))
}

/**
 * A person's name for a list or a heading: their full name, or their address before they set one,
 * or "No name" in the operator's language.
 */
export function adminUserName(
  user: Pick<AdminUserRow, "firstName" | "lastName" | "email">,
  t: Translator<string>,
): string {
  return `${user.firstName} ${user.lastName}`.trim() || user.email || t.t(`AdminUsers.noName`)
}

/**
 * The line under a person's name: their address, or nothing when the name already is the address
 * (a person who set no name), so it is never shown twice.
 */
export function adminUserSubtitle(
  user: Pick<AdminUserRow, "firstName" | "lastName" | "email">,
): string | null {
  const name = `${user.firstName} ${user.lastName}`.trim() || user.email
  return user.email && name !== user.email ? user.email : null
}

/** A role's badge colour: viewers stay quiet, every role above them stands out. */
export function roleTone(role: UserRole): "neutral" | "info" | "primary" {
  if (role === UserRole.VIEWER) return "neutral"
  return role === UserRole.ADMIN ? "primary" : "info"
}

/**
 * The sort after a header press. The table appends a newly pressed column after the rules already
 * there; while the list is in its default order (`defaults`, the people list's newest first unless
 * another list passes its own), that order is no choice of the operator's, so the pressed column
 * replaces it instead of hiding behind it.
 */
export function nextSort<K extends string = AdminUserSortKey>(
  current: SortRule<K>[],
  next: SortRule<K>[],
  defaults: readonly SortRule<K>[] = ADMIN_DEFAULT_SORT as unknown as SortRule<K>[],
): SortRule<K>[] {
  const isDefault = current.length === defaults.length &&
    current.every((rule, index) =>
      rule.key === defaults[index].key &&
      rule.direction === defaults[index].direction
    )
  return isDefault && next.length > current.length ? next.slice(current.length) : next
}

/** One row of the table: the person, under the keys the server sorts by. */
interface UserTableRow {
  name: string
  role: UserRole
  lastSeenAt: string | null
  createdAt: string
  user: AdminUserRow
}

export interface AdminUsersScreenProps {
  /** What the address asked for; the filter bar starts from it. */
  filter: AdminUserFilter
  /** The page of people, or `null` while it loads. */
  list: AdminUserListResponse | null
  pending: boolean
  /** Why the list could not be read, or `null`. */
  error: string | null
  /**
   * The operator searched, sorted or changed a filter: the app reads page 1 of that. `replace` is
   * set while they type, so the address changes without a history entry per pause.
   */
  onSearch: (filter: AdminUserFilter, replace?: boolean) => void
  onPage: (page: number) => void
  /** The signed-in operator's id: their own row says "You". */
  operatorId?: number
  /** Where the filtered list downloads as CSV, every page of it; no button without it. */
  exportHref?: string
  navigate?: Navigate
}

/**
 * The people page: everyone with an account, in a table the server sorts and pages, with a
 * `FilterBar` that searches by name or address as you type and filters by status, account and
 * role. Each name opens the person.
 */
export function AdminUsersScreen(
  { filter, list, pending, error, onSearch, onPage, operatorId, exportHref, navigate }:
    AdminUsersScreenProps,
): JSX.Element {
  const heading = useRef<HTMLDivElement>(null)
  const filters = useRef<HTMLDivElement>(null)
  const t = useAdminText()
  const primary = filter.sort[0] ?? ADMIN_DEFAULT_SORT[0]
  const dates = { asc: t.t(`AdminUsers.oldestFirst`), desc: t.t(`AdminUsers.newestFirst`) }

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

  const rows: UserTableRow[] = (list?.users ?? []).map((user) => ({
    name: adminUserName(user, t),
    role: user.role,
    lastSeenAt: user.lastSeenAt,
    createdAt: user.createdAt,
    user,
  }))

  /** The bar's Clear and the empty state's: the menus go, the search and the sort stay. */
  const clear = () => {
    filters.current?.querySelector<HTMLInputElement>(`[role=search] input[type=search]`)?.focus()
    const { account: _old, ...rest } = filter
    onSearch({ ...rest, role: null, blocked: "any", page: 1 })
  }
  const filtered = filter.role !== null || filter.blocked !== "any" || filter.account !== undefined

  return (
    <Stack>
      <PageHeader
        title={t.t(`AdminUsers.title`)}
        subtitle={t.t(`AdminUsers.subtitle`)}
        titleDataE2E="admin-users-title"
        action={exportHref && (
          // A plain download: the server streams every page of the filtered list.
          <Button
            href={exportHref}
            download
            variant="secondary"
            class={TOUCH_TARGET}
            data-e2e="admin-users-export"
          >
            <IconDownload class="size-5 shrink-0" aria-hidden="true" />
            <span class="wrap-anywhere">{t.t(`AdminUsers.export`)}</span>
          </Button>
        )}
      />
      <div ref={filters} data-e2e="admin-users-filters">
        <FilterBar
          class="max-sm:[&_[data-filter-controls]]:flex-wrap"
          sort={{
            options: [
              {
                value: "name",
                label: t.t(`AdminUsers.person`),
                directions: { asc: t.t(`AdminUsers.aToZ`), desc: t.t(`AdminUsers.zToA`) },
              },
              {
                value: "role",
                label: t.t(`AdminUsers.role`),
                directions: {
                  asc: t.t(`AdminUsers.viewerFirst`),
                  desc: t.t(`AdminUsers.adminFirst`),
                },
              },
              { value: "lastSeenAt", label: t.t(`AdminUsers.lastSeen`), directions: dates },
              { value: "createdAt", label: t.t(`AdminUsers.created`), directions: dates },
            ],
            value: primary.key,
            direction: primary.direction,
            onChange: (value) => {
              if (value === primary.key) return
              const direction = value === "name" || value === "role" ? "asc" : "desc"
              onSearch({
                ...filter,
                sort: [{ key: value as AdminUserSortKey, direction }],
                page: 1,
              })
            },
            onDirectionChange: (direction) => {
              if (direction === primary.direction) return
              onSearch({
                ...filter,
                sort: [{ ...primary, direction }, ...filter.sort.slice(1)],
                page: 1,
              })
            },
          }}
          search={{
            value: filter.query,
            label: t.t(`AdminUsers.search`),
            maxLength: ADMIN_SEARCH_MAX_LENGTH,
            delay: ADMIN_SEARCH_DELAY,
            onChange: (query) => onSearch({ ...filter, query: query.trim(), page: 1 }, true),
          }}
          filters={[
            {
              id: `blocked`,
              label: t.t(`AdminUsers.status`),
              anyLabel: t.t(`AdminUsers.anyStatus`),
              options: [
                { value: `active`, label: t.t(`AdminUsers.active`) },
                { value: `blocked`, label: t.t(`AdminUsers.blocked`) },
              ],
              value: filter.blocked === "any" ? null : filter.blocked,
              onChange: (value) =>
                onSearch({ ...filter, blocked: (value ?? "any") as AdminBlockedFilter, page: 1 }),
            },
            {
              id: `account`,
              label: t.t(`AdminUsers.account`),
              anyLabel: t.t(`AdminUsers.anyAccount`),
              // Guest accounts, made with one click and no sign-in method, or every other.
              options: [
                { value: `guest`, label: t.t(`AdminUsers.guests`) },
                { value: `full`, label: t.t(`AdminUsers.withSignIn`) },
              ],
              value: filter.account ?? null,
              onChange: (value) => {
                const { account: _old, ...rest } = filter
                onSearch({
                  ...rest,
                  ...(value ? { account: value as AdminAccountFilter } : {}),
                  page: 1,
                })
              },
            },
            {
              id: `role`,
              label: t.t(`AdminUsers.role`),
              anyLabel: t.t(`AdminUsers.anyRole`),
              options: ROLES.map((role) => ({ value: String(role), label: roleLabel(t, role) })),
              value: filter.role === null ? null : String(filter.role),
              onChange: (value) =>
                onSearch({
                  ...filter,
                  role: value === null ? null : Number(value) as UserRole,
                  page: 1,
                }),
            },
          ]}
          onClear={clear}
          clearLabel={t.t(`AdminUsers.clear`)}
          count={list
            ? (
              <span data-e2e="admin-users-count">
                {t.t(`AdminUsers.count`, { count: list.total })}
              </span>
            )
            : undefined}
        />
      </div>

      <ErrorState message={error} />

      {list === null
        ? !error && (
          <div role="status" aria-label={t.t(`AdminUsers.loading`)}>
            <LoadingSkeleton rows={5} />
          </div>
        )
        : (
          <div
            ref={heading}
            tabIndex={-1}
            aria-label={t.t(`AdminUsers.people`)}
            aria-busy={pending}
            class="rounded-xl focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus"
            data-e2e="admin-users-list"
          >
            <DataTable
              mode="server"
              // The filter bar announces the count already.
              announce={false}
              // On a phone only the person column shows, with the role and status under the name,
              // so nothing scrolls sideways or is cut at the edge (ui-layout rule 8).
              class="[&>div:first-child]:min-h-0 max-sm:[&_:is(th,td):not(:first-child)]:hidden"
              columns={userColumns(t, operatorId, navigate)}
              rows={rows}
              sort={filter.sort}
              onSortChange={(sort) =>
                onSearch({ ...filter, sort: nextSort(filter.sort, sort), page: 1 })}
              caption={t.t(`AdminUsers.people`)}
              captionHidden
              rowKey={(row) => row.user.id}
              empty={
                <EmptyState
                  inset
                  headingLevel={2}
                  title={t.t(`AdminUsers.noMatch`)}
                  description={t.t(`AdminUsers.noMatchHint`)}
                  action={filtered && (
                    <Button variant="ghost" data-e2e="admin-users-clear" onClick={clear}>
                      {t.t(`AdminUsers.clear`)}
                    </Button>
                  )}
                />
              }
              paging={{
                page: list.page,
                pageSize: list.pageSize,
                total: list.total,
                onChange: turn,
                label: t.t(`AdminUsers.pages`),
              }}
            />
          </div>
        )}
    </Stack>
  )
}

/** The table's columns. Every one but the status sorts, on the server. */
function userColumns(
  t: Translator<string>,
  operatorId?: number,
  navigate?: Navigate,
): DataTableColumn<UserTableRow, AdminUserSortKey>[] {
  return [
    {
      key: "name",
      header: t.t(`AdminUsers.person`),
      sortable: true,
      render: ({ user }) => (
        <PersonCell user={user} self={user.id === operatorId} navigate={navigate} />
      ),
    },
    {
      key: "role",
      header: t.t(`AdminUsers.role`),
      sortable: true,
      render: ({ role }) => <Badge text={roleLabel(t, role)} tone={roleTone(role)} />,
    },
    {
      id: "status",
      header: t.t(`AdminUsers.status`),
      render: ({ user }) =>
        user.blockedAt
          ? (
            <span data-e2e="admin-user-blocked">
              <Badge text={t.t(`AdminUsers.blocked`)} tone="danger" />
            </span>
          )
          : <Badge text={t.t(`AdminUsers.active`)} tone="success" variant="outline" />,
    },
    {
      key: "lastSeenAt",
      header: t.t(`AdminUsers.lastSeen`),
      sortable: true,
      render: ({ lastSeenAt }) =>
        lastSeenAt
          ? <When class="whitespace-nowrap text-sm" at={lastSeenAt} />
          : <span class="text-sm text-muted">{t.t(`AdminUsers.never`)}</span>,
    },
    {
      key: "createdAt",
      header: t.t(`AdminUsers.created`),
      sortable: true,
      render: ({ createdAt }) => (
        <OnDay class="whitespace-nowrap text-sm text-muted" at={createdAt} />
      ),
    },
  ]
}

/**
 * The person column: their avatar, their name as the link to their page, their address when the
 * name is not already it, "You" on the operator's own row, and on a phone their role and status.
 */
function PersonCell(
  { user, self, navigate }: { user: AdminUserRow; self: boolean; navigate?: Navigate },
): JSX.Element {
  const subtitle = adminUserSubtitle(user)
  const t = useAdminText()
  const name = adminUserName(user, t)
  return (
    // At least 12rem wide from `sm`, where the other columns show beside it and the table may
    // scroll sideways rather than squeeze the name into a column a few letters wide.
    <div class="flex items-center gap-3 sm:min-w-48">
      <Avatar
        name={name}
        src={pictureUrl(shownPictureId(user), ADMIN_PICTURE_PATH)}
        size="sm"
      />
      <div class="flex min-w-0 flex-col">
        <span class="flex flex-wrap items-center gap-2">
          <Link
            href={ADMIN_PATHS.user(user.id)}
            navigate={navigate}
            class="pc-link font-medium wrap-anywhere"
            translate={false}
            data-e2e={`admin-user-${user.id}`}
          >
            {name}
          </Link>
          {user.guestSince && (
            <span data-e2e="admin-user-guest">
              <Badge text={t.t(`AdminUsers.guest`)} tone="neutral" variant="outline" />
            </span>
          )}
          {self && (
            <span data-e2e="admin-user-you">
              <Badge text={t.t(`AdminUsers.you`)} tone="neutral" variant="outline" />
            </span>
          )}
        </span>
        {subtitle && (
          <span class="text-sm text-muted wrap-anywhere" translate={false}>{subtitle}</span>
        )}
        {/* The Role and Status columns' badges, shown here only where those columns are hidden. */}
        <span class="mt-1 flex flex-wrap gap-2 sm:hidden" data-e2e="admin-user-phone-badges">
          <Badge text={roleLabel(t, user.role)} tone={roleTone(user.role)} />
          {user.blockedAt
            ? <Badge text={t.t(`AdminUsers.blocked`)} tone="danger" />
            : <Badge text={t.t(`AdminUsers.active`)} tone="success" variant="outline" />}
        </span>
        {/* The Last seen and Created columns' facts, shown here only where those columns are hidden. */}
        <span
          class="flex flex-wrap gap-x-3 text-sm text-muted sm:hidden"
          data-e2e="admin-user-phone-dates"
        >
          <span class="flex gap-1">
            <span>{t.t(`AdminUsers.lastSeen`)}</span>
            {user.lastSeenAt ? <When at={user.lastSeenAt} /> : t.t(`AdminUsers.never`)}
          </span>
          <span class="flex gap-1">
            <span>{t.t(`AdminUsers.created`)}</span>
            <OnDay at={user.createdAt} />
          </span>
        </span>
      </div>
    </div>
  )
}
