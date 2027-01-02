import { type } from "arktype"
import { parseSort, serializeSort, type SortRule } from "@spy4x/platform/universal/sort"
import type { AdminReferrals, GroupPurchase } from "@domain/billing"
import { UserRole } from "@domain/identity"
import type { GroupColor, GroupRole } from "./group.ts"
import type { GroupExportFormat } from "./export-import.ts"

// ---------------------------------------------------------------------------------------------
// The operator area's groups module: `/api/admin/groups/...`. Counts and account facts
// only: no note body, tag or description text ever reaches these shapes. The one exception is a
// file's name and its note's title on the Files tab, so an operator can find a file.
// ---------------------------------------------------------------------------------------------

/** How many groups one page of the operator's group list shows. */
export const ADMIN_GROUPS_PAGE_SIZE = 25

/** The longest search the group list takes, in characters. */
export const ADMIN_GROUP_SEARCH_MAX_LENGTH = 100

/** How many activity events, and how many invitations, a group's page shows. */
export const ADMIN_GROUP_ACTIVITY_LIMIT = 50
export const ADMIN_GROUP_INVITATION_LIMIT = 100

/**
 * The lowest role that may hand a group to another member. A transfer moves billing and every
 * owner's right, so it takes a supervisor; an operator may remove members and revoke invitations.
 */
export const ADMIN_GROUP_TRANSFER_ROLE = UserRole.SUPERVISOR

/** A person a group's page names: the owner, a member, an invitation's creator. */
export interface AdminGroupPerson {
  id: number
  /** First and last name; empty when they set none. */
  name: string
  /** The address they sign in with, or `null` for an older account with a username only. */
  email: string | null
}

/** One group in the operator's group list. Dates are ISO 8601. */
export interface AdminGroupRow {
  id: string
  name: string
  emoji: string | null
  color: GroupColor | null
  /** The zone the group's days are cut in, such as `Europe/Berlin`. */
  timeZone: string
  owner: AdminGroupPerson
  memberCount: number
  /** Notes that are not deleted. A count, never their text. */
  noteCount: number
  /**
   * The plan in force: the highest of a bought plan and what a gift or the subscription gives;
   * without a bought plan, the gift, then the subscription; else `free`.
   */
  planId: string
  /**
   * The group bought a plan with one payment. {@link planId} is that plan, or a higher one a gift
   * or a subscription gives.
   */
  planOwned: boolean
  createdAt: string
  /** The newest entry in the group's activity log, or `null` when it has none. */
  lastActivityAt: string | null
  /** When the group went to the trash, or `null` while it is active. */
  deletedAt: string | null
}

/** The answer of `GET /api/admin/groups`. */
export interface AdminGroupListResponse {
  groups: AdminGroupRow[]
  /** How many groups match the search and filter, over every page. */
  total: number
  /** The page shown, 1-based. */
  page: number
  pageSize: number
}

/** One member of a group, as the operator sees them. */
export interface AdminGroupMember extends AdminGroupPerson {
  /** Their profile picture; `null` or absent for none. */
  pictureId?: string | null
  role: GroupRole
  /** The person's role in the product, which decides whether an operator may act on them. */
  userRole: UserRole
  /** A guest account: no sign-in method yet (docs/guests.md). */
  guest: boolean
  blocked: boolean
  /** They asked to delete their account and wait out the delay. */
  waiting: boolean
  joinedAt: string
}

/** Where an invitation stands: still usable, or why it no longer is. */
export type AdminInvitationState = "pending" | "revoked" | "declined" | "used" | "expired"

/** One invitation of the group. Never its token or the token's hash. */
export interface AdminGroupInvitation {
  id: string
  role: GroupRole
  /** The address it is tied to, or `null` for a link anyone may use. */
  email: string | null
  uses: number
  maxUses: number
  state: AdminInvitationState
  createdBy: AdminGroupPerson | null
  createdAt: string
  expiresAt: string
}

/** A person the activity log names. `userId` is `null` once the account is gone. */
export interface AdminActivityPerson {
  userId: number | null
  name: string
}

/**
 * One entry of the group's activity log. Only the numbers its kind lists are kept (roles, counts):
 * any other number, a note's title or a tag's name never leaves the API, so a sentence names the
 * act alone.
 */
export interface AdminGroupActivityEvent {
  id: string
  kind: string
  at: string
  actor: AdminActivityPerson
  target: AdminActivityPerson | null
  details: Record<string, number>
  /** An operator did this from the admin app. */
  byOperator: boolean
}

/** How many of a group's exports its page lists. */
export const ADMIN_GROUP_EXPORTS_LIMIT = 10

/** One time a group's file was downloaded. */
export interface AdminGroupExport {
  id: string
  at: string
  actor: AdminActivityPerson
  /** The file's format; `null` when the log holds no format this version knows. */
  format: GroupExportFormat | null
}

/** The group's subscription as stored, or `null` when it never had one. */
export interface AdminGroupBilling {
  planId: string | null
  /** `BillingStatus`: 1 trialing, 2 active, 3 past due, 4 canceled, 5 incomplete, 6 paused. */
  status: number
  cancelAtPeriodEnd: boolean
  /** The date the subscription ends on, if one is set. */
  cancelAt: string | null
  currentPeriodEnd: string | null
}

/** How much the group holds. Counts only. */
export interface AdminGroupCounts {
  notes: number
  deletedNotes: number
  tags: number
  pendingInvitations: number
  /** Files on the group's notes, those in the trash included, and their bytes. */
  files: number
  fileBytes: number
}

/** How many files one page of the operator's Files tab shows, newest first. */
export const ADMIN_GROUP_FILES_PAGE_SIZE = 25

/** The longest file-name search the Files tab takes, in characters. */
export const ADMIN_GROUP_FILE_SEARCH_MAX_LENGTH = 100

/**
 * One file on a record of the group (a note, or a record of any other attachment kind), as the
 * operator sees it: its name, type, size, uploader, date and its record's title. The name and the
 * title are the exception to "counts only": an operator needs them to find an abusive file among
 * many.
 */
export interface AdminGroupFile {
  id: string
  name: string
  contentType: string
  size: number
  /** `null` once the account is gone. */
  uploader: AdminGroupPerson | null
  createdAt: string
  /** The attachment kind of the record the file sits on: `note`. */
  kind: string
  /** The title of the record the file sits on, at most 100 characters; empty for an untitled one. */
  recordTitle: string
  /** The file's record is in the trash; the file goes when the record is purged. */
  recordDeleted: boolean
}

/** The search and page of the Files tab, as the page's address and the API's query carry them. */
export interface AdminGroupFileFilter {
  /** Part of a file's name, any case; empty for every file. */
  query: string
  /** 1-based. */
  page: number
}

/** Every file of the group, first page. */
export const ADMIN_GROUP_FILE_NO_FILTER: AdminGroupFileFilter = { query: "", page: 1 }

/** Reads the Files tab's search and page (`q`, `page`); anything it does not understand is dropped. */
export function parseAdminGroupFileFilter(params: URLSearchParams): AdminGroupFileFilter {
  const query = (params.get("q") ?? "").trim().slice(0, ADMIN_GROUP_FILE_SEARCH_MAX_LENGTH)
  const pageNumber = Number(params.get("page"))
  const page = Number.isInteger(pageNumber) && pageNumber >= 1 && pageNumber <= 100_000
    ? pageNumber
    : 1
  return { query, page }
}

/** The query string of `filter`, leaving out every part at its default. No leading `?`. */
export function adminGroupFileFilterQuery(filter: AdminGroupFileFilter): string {
  const params = new URLSearchParams()
  if (filter.query) params.set("q", filter.query)
  if (filter.page > 1) params.set("page", String(filter.page))
  return params.toString()
}

/**
 * What the admin API answers about one file: its bytes for the 40 px tile (`thumbnail`, images
 * only, not audited), shown in place (`open`) or saved (`download`), each of the last two audited.
 */
export type AdminGroupFileAccess = "thumbnail" | "open" | "download"

/**
 * The query parameter that names one Open or Download: a UUID the admin app makes per action. The
 * audit row keeps it, and a second request with the same one writes no second row, so a browser
 * that fetches the address again (Chromium's download machinery does) is counted once.
 */
export const ADMIN_GROUP_FILE_REQUEST_PARAM = "requestId"

/** The admin API's path of one file's bytes: `/api/admin/groups/:id/files/:fileId/open`. */
export function adminGroupFilePath(
  groupId: string,
  fileId: string,
  access: AdminGroupFileAccess,
): string {
  return `/api/admin/groups/${encodeURIComponent(groupId)}/files/${
    encodeURIComponent(fileId)
  }/${access}`
}

/** The answer of `GET /api/admin/groups/:id/files?q=&page=`. */
export interface AdminGroupFiles {
  /** One page of the files that match `query`, newest first. */
  files: AdminGroupFile[]
  /** How many files match `query`: every file of the group when it is empty. */
  total: number
  page: number
  pageSize: number
  query: string
  /** Every file of the group and the plan's caps for them, `null` for none. */
  usage: { files: number; bytes: number; maxFiles: number | null; maxBytes: number | null }
}

/** The answer of `GET /api/admin/groups/:id`. */
export interface AdminGroupDetail {
  group: AdminGroupRow
  counts: AdminGroupCounts
  billing: AdminGroupBilling | null
  /** Groups with a subscription show their referrals on the billing page instead. */
  referrals: AdminReferrals | null
  /** The newest one-time purchases, newest first; `null` whenever `referrals` is. */
  purchases: GroupPurchase[] | null
  members: AdminGroupMember[]
  /** The newest {@link ADMIN_GROUP_INVITATION_LIMIT} invitations, newest first. */
  invitations: AdminGroupInvitation[]
  /** The newest {@link ADMIN_GROUP_ACTIVITY_LIMIT} entries of the activity log, newest first. */
  activity: AdminGroupActivityEvent[]
  /** The newest {@link ADMIN_GROUP_EXPORTS_LIMIT} downloads of the group's file, newest first. */
  exports: AdminGroupExport[]
  /** The group has older exports than {@link exports} lists. */
  exportsMore: boolean
  /**
   * When the group was made from an export file, and by whom (`null` once that account is gone);
   * `null` for a group created empty.
   */
  imported: { at: string; by: AdminGroupPerson | null } | null
}

/** Whether the list shows active groups, groups in the trash, or both. */
export type AdminGroupStatusFilter = "any" | "active" | "deleted"

/** A column the group list sorts by, on the server. */
export type AdminGroupSortKey = "name" | "memberCount" | "createdAt" | "lastActivityAt"

/** Every {@link AdminGroupSortKey}, in the order the list's columns show them. */
export const ADMIN_GROUP_SORT_KEYS: readonly AdminGroupSortKey[] = [
  "name",
  "memberCount",
  "lastActivityAt",
  "createdAt",
]

/** The order of the group list when the address names none: newest first. */
export const ADMIN_GROUP_DEFAULT_SORT: SortRule<AdminGroupSortKey>[] = [
  { key: "createdAt", direction: "desc" },
]

/** The search and filter of the group list, as the page's address and the API's query carry them. */
export interface AdminGroupFilter {
  /** Words that must each appear in the group's name or its owner's name or address. */
  query: string
  status: AdminGroupStatusFilter
  /** The order, most significant rule first; empty means newest first. Ties go by id. */
  sort: SortRule<AdminGroupSortKey>[]
  /** 1-based. */
  page: number
}

/** The filter that shows every group, first page, newest first. */
export const ADMIN_GROUP_NO_FILTER: AdminGroupFilter = {
  query: "",
  status: "any",
  sort: ADMIN_GROUP_DEFAULT_SORT,
  page: 1,
}

/**
 * Reads the group list's filter from query parameters (`q`, `status`, `sort`, `page`). A value it
 * does not understand falls back to the default for that part, so a hand-edited address still
 * shows a list.
 */
export function parseAdminGroupFilter(params: URLSearchParams): AdminGroupFilter {
  const query = (params.get("q") ?? "").trim().slice(0, ADMIN_GROUP_SEARCH_MAX_LENGTH)
  const rawStatus = params.get("status")
  const status: AdminGroupStatusFilter = rawStatus === "active" || rawStatus === "deleted"
    ? rawStatus
    : "any"
  const pageNumber = Number(params.get("page"))
  const page = Number.isInteger(pageNumber) && pageNumber >= 1 && pageNumber <= 100_000
    ? pageNumber
    : 1
  const sort = parseSort(params.get("sort"), ADMIN_GROUP_SORT_KEYS, ADMIN_GROUP_DEFAULT_SORT)
  return { query, status, sort, page }
}

/** The query string of `filter`, leaving out every part at its default. No leading `?`. */
export function adminGroupFilterQuery(filter: AdminGroupFilter): string {
  const params = new URLSearchParams()
  if (filter.query) params.set("q", filter.query)
  if (filter.status !== "any") params.set("status", filter.status)
  const sort = serializeSort(filter.sort)
  if (sort !== serializeSort(ADMIN_GROUP_DEFAULT_SORT)) params.set("sort", sort)
  if (filter.page > 1) params.set("page", String(filter.page))
  return params.toString()
}

/** The body of `POST /api/admin/groups/:id/transfer`: the member who becomes the owner. */
export const adminGroupTransferSchema = type({
  userId: "1 <= number.integer <= 2147483647",
  "+": "reject",
})
export type AdminGroupTransferRequest = typeof adminGroupTransferSchema.infer
