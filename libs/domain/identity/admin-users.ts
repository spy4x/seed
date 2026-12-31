/**
 * The operator area (`/api/admin/...`): role checks, user list and detail types, filter parsing,
 * dashboard statistics, role assignment and user push devices.
 *
 * This module imports nothing from `+lib.ts` at run time: `+lib.ts` re-exports it.
 *
 * @module
 */

import { type } from "arktype"
import { parseSort, serializeSort, type SortRule } from "@spy4x/platform/universal/sort"
import type { AuthAuditEventType } from "./auth-audit.ts"
import type { AdminGroupStats } from "./group-stats.ts"
import type { GuestStats } from "./guests.ts"
import type { AdminUserPreferences } from "./preferences.ts"
import type { PictureState } from "./profile-picture.ts"
import { UserRole, userRoleValues } from "./user.ts"

/** The lowest role that may open the operator area. Anyone below it gets 404 there. */
export const ADMIN_MIN_ROLE = UserRole.OPERATOR

/** Whether a person with `role` may open the operator area. */
export function canOpenAdmin(role: UserRole | undefined | null): boolean {
  return typeof role === "number" && role >= ADMIN_MIN_ROLE
}

/** How many people one page of the operator's user list shows. */
export const ADMIN_USERS_PAGE_SIZE = 25

/** The longest search the user list takes, in characters. */
export const ADMIN_SEARCH_MAX_LENGTH = 100

/** One person in the operator's user list. Dates are ISO 8601. */
export interface AdminUserRow {
  id: number
  firstName: string
  lastName: string
  /** The address the person signs in with, or `null` for an older account with a username only. */
  email: string | null
  role: UserRole
  /** When an operator blocked the person, or `null`. */
  blockedAt: string | null
  createdAt: string
  /** The last signed-in activity, to within five minutes, or `null` when never seen. */
  lastSeenAt: string | null
  /** When a guest account was started, or `null` (or absent) for a full account. */
  guestSince?: string | null
  /** Their profile picture; `null` or absent for none. */
  pictureId?: string | null
  /** Where that picture stands; `null` or absent for none. Show it through `shownPictureId`. */
  pictureState?: PictureState | null
}

/** The answer of `GET /api/admin/users`. */
export interface AdminUserListResponse {
  users: AdminUserRow[]
  /** How many people match the search and filters, over every page. */
  total: number
  /** The page shown, 1-based. */
  page: number
  pageSize: number
}

/** One way the person signs in, as the operator sees it: never a secret. */
export interface AdminSignInMethod {
  /**
   * `password`, `oauth:google`, `oauth:github`, `email-code`, `passkey`, `email-link`, or
   * `telegram` for a linked Telegram account, which is no way in.
   */
  method: string
  /** A passkey's name and last use, on a passkey row only. */
  passkey?: { name: string; lastUsedAt: string | null }
  /**
   * On the `email-link` row only: when a mailed code last signed the person in or up, or
   * `null` when the audit keeps no such row. ISO 8601.
   */
  lastUsedAt?: string | null
  /** The address the key holds, or `null`. */
  email: string | null
  /** When the address was proven, or `null` when it was not. ISO 8601. */
  provenAt: string | null
  createdAt: string
}

/** One live session of the person. Dates are ISO 8601. */
export interface AdminSession {
  id: number
  deviceName: string
  ipHint: string | null
  createdAt: string
  lastUsedAt: string
}

/** One group the person is a member of. */
export interface AdminUserGroup {
  id: string
  name: string
  /** The person's role in the group (`GroupRole`: 1 viewer, 2 editor, 3 admin, 4 owner). */
  role: number
  /** The person owns this group and its subscription can bill again. */
  billingContinues?: boolean
}

/** One row of the person's audit trail, newest first. */
export interface AdminAuditRow {
  id: number
  eventType: AuthAuditEventType
  identifier: string | null
  ip: string | null
  createdAt: string
}

/** The answer of `GET /api/admin/users/:id`. */
export interface AdminUserDetail {
  user: AdminUserRow
  methods: AdminSignInMethod[]
  sessions: AdminSession[]
  groups: AdminUserGroup[]
  /** The newest {@link ADMIN_AUDIT_LIMIT} rows of the person's audit trail. */
  audits: AdminAuditRow[]
  /** Their theme, region format, time zone and clock, read-only. */
  preferences: AdminUserPreferences
  /** When their one billing trial went to a group, or `null` while unused. ISO 8601. */
  trialUsedAt: string | null
  /** Whether the person finished setting up a second factor (`users.mfa` is configured). */
  twoFactorOn: boolean
}

/** How many audit rows the detail page shows. */
export const ADMIN_AUDIT_LIMIT = 50

/** Whether the list shows blocked people, people who are not, or both. */
export type AdminBlockedFilter = "any" | "blocked" | "active"

/** Which kind of account the user list shows: guests, or accounts with a sign-in method. */
export type AdminAccountFilter = "guest" | "full"

/** A column the user list sorts by, on the server. */
export type AdminUserSortKey = "name" | "role" | "lastSeenAt" | "createdAt"

/** Every {@link AdminUserSortKey}, in the order the list's columns show them. */
export const ADMIN_USER_SORT_KEYS: readonly AdminUserSortKey[] = [
  "name",
  "role",
  "lastSeenAt",
  "createdAt",
]

/** The order of the user list when the address names none: newest first. */
export const ADMIN_DEFAULT_SORT: SortRule<AdminUserSortKey>[] = [
  { key: "createdAt", direction: "desc" },
]

/** The search and filters of the user list, as the page's address and the API's query carry them. */
export interface AdminUserFilter {
  /** Words that must each appear in the name or an address; `""` for everyone. */
  query: string
  /** Only people with this role, or `null` for every role. */
  role: UserRole | null
  blocked: AdminBlockedFilter
  /** Only guest accounts, or only full ones; absent for both. */
  account?: AdminAccountFilter
  /**
   * The order, most significant rule first. Empty means the default order, newest first; the
   * server breaks every tie by id, so a page never shows a person twice.
   */
  sort: SortRule<AdminUserSortKey>[]
  /** 1-based. */
  page: number
}

/** The filter that shows everyone, first page, newest first. */
export const ADMIN_NO_FILTER: AdminUserFilter = {
  query: "",
  role: null,
  blocked: "any",
  sort: ADMIN_DEFAULT_SORT,
  page: 1,
}

/**
 * Reads the user list's filter from query parameters (`q`, `role`, `blocked`, `sort`, `page`). A
 * value it does not understand falls back to the default for that part, so a hand-edited address
 * still shows a list. `sort=none` reads as no sort rules: the operator turned every sort off.
 */
export function parseAdminUserFilter(params: URLSearchParams): AdminUserFilter {
  const query = (params.get("q") ?? "").trim().slice(0, ADMIN_SEARCH_MAX_LENGTH)
  const roleNumber = Number(params.get("role"))
  const role = userRoleValues.includes(roleNumber as UserRole) && Number.isInteger(roleNumber)
    ? roleNumber as UserRole
    : null
  const rawBlocked = params.get("blocked")
  const blocked: AdminBlockedFilter = rawBlocked === "blocked" || rawBlocked === "active"
    ? rawBlocked
    : "any"
  const pageNumber = Number(params.get("page"))
  const page = Number.isInteger(pageNumber) && pageNumber >= 1 && pageNumber <= 100_000
    ? pageNumber
    : 1
  // `none` reads as no rules: the operator turned every column's sort off.
  const sort = parseSort(params.get("sort"), ADMIN_USER_SORT_KEYS, ADMIN_DEFAULT_SORT)
  const rawAccount = params.get("account")
  const account = rawAccount === "guest" || rawAccount === "full" ? rawAccount : undefined
  return { query, role, blocked, ...(account ? { account } : {}), sort, page }
}

/** The query string of `filter`, leaving out every part at its default. No leading `?`. */
export function adminUserFilterQuery(filter: AdminUserFilter): string {
  const params = new URLSearchParams()
  if (filter.query) params.set("q", filter.query)
  if (filter.role !== null) params.set("role", String(filter.role))
  if (filter.blocked !== "any") params.set("blocked", filter.blocked)
  if (filter.account) params.set("account", filter.account)
  const sort = serializeSort(filter.sort)
  if (sort !== serializeSort(ADMIN_DEFAULT_SORT)) params.set("sort", sort)
  if (filter.page > 1) params.set("page", String(filter.page))
  return params.toString()
}

/** A count now and over the period before, for a stat card's change. */
export interface AdminStatChange {
  current: number
  previous: number
}

/** One day of a 30-day chart: the UTC day (`YYYY-MM-DD`) and its count. */
export interface AdminDailyCount {
  day: string
  count: number
}

/** How many days the dashboard's charts cover, today included. */
export const ADMIN_STATS_DAYS = 30

/**
 * The answer of `GET /api/admin/stats`: the dashboard's numbers. Counts only, never content. A
 * person is active on a day when they did something the product records that day: an entry in
 * their audit trail (a sign-in, a profile change, a token used), an entry in a group's activity,
 * or their last-seen time.
 */
export interface AdminStats {
  /** When the numbers were read. ISO 8601. */
  generatedAt: string
  /**
   * Which of `people`, `groups` and `notes` are the database's estimate rather than a count: a table
   * that large is not counted on every load. Absent means counted.
   */
  approximate?: ("people" | "groups" | "notes")[]
  /** People with an account that is not deleted. */
  people: number
  /** Blocked people among them. */
  blocked: number
  /** Sign-ups in the last 7 days, and in the 7 days before. */
  newThisWeek: AdminStatChange
  /** Active people today (UTC), and yesterday. */
  activeToday: AdminStatChange
  /** Active people in the last 7 days, and in the 7 days before. */
  activeThisWeek: AdminStatChange
  /** Groups that are not deleted. */
  groups: number
  /** Notes that are not deleted. */
  notes: number
  /** Sign-ups per UTC day, oldest first, {@link ADMIN_STATS_DAYS} days ending today. */
  signUpsPerDay: AdminDailyCount[]
  /** Active people per UTC day, oldest first, the same days. */
  activePerDay: AdminDailyCount[]
  /** Guest accounts started, kept and cleaned up over the same days. */
  guests?: GuestStats
  /** Active groups, groups active together, and weekly sign-up cohorts. */
  groupActivity?: AdminGroupStats
}

/** The roles an operator-area page may pick from, lowest first. */
export const ADMIN_ROLE_CHOICES: readonly UserRole[] = [
  UserRole.VIEWER,
  UserRole.OPERATOR,
  UserRole.SUPERVISOR,
  UserRole.ADMIN,
]

/**
 * The body of `POST /api/admin/users/:id/role`: the new role, as its number. Only a number
 * that names a role passes; a role name or any other value is refused.
 */
export const adminUserRoleSchema = type({
  role: type.enumerated(UserRole.VIEWER, UserRole.OPERATOR, UserRole.SUPERVISOR, UserRole.ADMIN),
})
export type AdminUserRoleBody = typeof adminUserRoleSchema.infer

/** The roles `operatorRole` may give: every role below its own. */
export function adminGrantableRoles(operatorRole: UserRole): UserRole[] {
  return ADMIN_ROLE_CHOICES.filter((role) => role < operatorRole)
}

/** Only an administrator changes a role, and only to one below their own. */
export function canChangeRoles(operatorRole: UserRole): boolean {
  return operatorRole === UserRole.ADMIN
}

/** The address of the CSV of every person `filter` matches, on all its pages, in its sort. */
export function adminUsersExportPath(filter: AdminUserFilter): string {
  const query = adminUserFilterQuery({ ...filter, page: 1 })
  return `/api/admin/users/export.csv${query ? `?${query}` : ""}`
}

/**
 * One push device of a person, as the operator area shows it: never the endpoint or the
 * keys, which let anyone who holds them push to the device.
 */
export interface AdminPushDevice {
  /** The row's id: what the operator's remove names. */
  id: number
  /** "Firefox on Linux", as the person's own profile names the device; '' when unknown. */
  label: string
  /** ISO 8601: when the device was first registered. */
  createdAt: string
  /** ISO 8601: when the browser last renewed its subscription. */
  updatedAt: string
}

/** The answer of `GET /api/admin/users/:id/devices`: the live devices, newest first. */
export interface AdminPushDevicesResponse {
  devices: AdminPushDevice[]
}
