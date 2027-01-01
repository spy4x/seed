import type { Query } from "@spy4x/platform/cqrs"
import type { Actor } from "@domain/identity"
import { GroupError, GroupRole } from "./group.ts"
import type { ProductEntityType } from "./product-activity.ts"

/**
 * How long the worker keeps a group's activity: events older than this many days are deleted. A
 * product that must keep its log longer passes its own number to `purgeOldAuditEvents`.
 */
export const AUDIT_RETENTION_DAYS = 365

/** The most events one page of the activity log holds, and the default. */
export const ACTIVITY_PAGE_MAX = 100
export const ACTIVITY_PAGE_DEFAULT = 50

/**
 * What an audit event can point at besides a member: the thing the event is about. A product adds
 * its own things through `ProductEntityType` (`product-activity.ts`).
 */
export type AuditEntityType = "note" | "invitation" | "tag" | ProductEntityType

/** Short facts an event keeps for its sentence: names, roles, a count. Never a body or an address. */
export type AuditDetails = Record<string, string | number>

/**
 * The kinds of event the activity log writes, as they are stored in `audit_events.event_kind`.
 */
export const ACTIVITY_KINDS = [
  "group.created",
  "group.renamed",
  "group.details_updated",
  "group.time_zone_changed",
  "group.deleted",
  "group.restored",
  "group.member_role_changed",
  "group.member_removed",
  "group.member_left",
  "group.ownership_transferred",
  "group.invitation_created",
  "group.invitation_accepted",
  "group.invitation_revoked",
  "group.invitation_declined",
  "group.data_moved_out",
  "group.data_moved_in",
  "group.exported",
  "group.imported",
  "note.created",
  "note.deleted",
  "note.restored",
  "note.moved_out",
  "note.moved_in",
  "note.attachment.added",
  "note.attachment.removed",
  "tag.created",
  "tag.updated",
  "tag.deleted",
] as const

/**
 * An amount a sentence shows as money, in the person's region format: `amount` is an integer in
 * the currency's smallest unit (cents for `EUR`, yen for `JPY`), `currency` an ISO 4217 code.
 */
export interface ActivityMoney {
  /** `decimals` is for a currency outside ISO 4217, such as a coin: its own, at most 8. */
  money: { amount: number; currency: string; decimals?: number }
}

/** A value a sentence fills in: text, a number, or money. */
export type ActivityValue = string | number | ActivityMoney

/** The `app` catalog key of an event's sentence, and the values it fills in. */
export interface ProductActivityMessage {
  key: string
  values: Record<string, ActivityValue>
}

/**
 * A kind of group activity a product adds to Seed's: how its event reads in the group's activity
 * panel and in the admin audit log. A product lists its kinds in
 * `PRODUCT_ACTIVITY_KINDS` (`product-activity.ts`); a Seed kind of the same name wins.
 */
export interface ProductActivityKind {
  /**
   * The stored `audit_events.event_kind`, such as `household.base_currency_changed`: two lower-case
   * words joined by a dot, each of at most 31 letters and underscores, or the admin audit filter
   * cannot name it.
   */
  kind: string
  /** The `admin` catalog key of the event's title in the admin audit log and its event filter. */
  label: string
  /**
   * The sentence of the activity panel, from the event's details. The panel fills in `{who}` and
   * `{target}`; a message marks what members typed with `<value>…</value>`, as Seed's do. A value
   * `{ money: { amount, currency } }` reads as that amount in the currency and the person's region
   * format, such as `€6,000.00`.
   */
  message(details: AuditDetails): ProductActivityMessage
  /**
   * The numeric details an operator's admin app receives for this kind; its sentence's `message`
   * reads only these there. Any other number never leaves the admin API, so a private amount is
   * left out. A Seed kind of the same name keeps Seed's list.
   */
  adminNumbers?: readonly string[]
}

/**
 * The key an operator's action from the admin area adds to its audit row's details. Its presence,
 * whatever the value, marks the row as the operator's.
 */
export const OPERATOR_DETAIL = "operator"

/**
 * How a group's log names an operator who acted on the group from the admin area. Its members
 * never see who the operator is: not their name, not their sign-in e-mail, not their account id.
 */
export const SUPPORT_TEAM_LABEL = "Support team"

/** A person named in the log. `userId` is `null` once the account is gone. */
export interface ActivityPerson {
  userId: number | null
  /** Their name; empty when they set none or the account is gone. */
  name: string
}

/** What an event points at, and whether it can still be opened. */
export interface ActivityEntity {
  type: AuditEntityType
  id: string
  /** The note is still in the group; it is gone after a delete or a move. */
  exists: boolean
}

/** One line of a group's activity log. */
export interface ActivityEvent {
  /** A decimal string: the database's bigint is larger than a JavaScript number is exact for. */
  id: string
  kind: string
  at: Date
  actor: ActivityPerson
  /** The member a role change, removal or transfer is about. */
  target: ActivityPerson | null
  entity: ActivityEntity | null
  details: AuditDetails
}

/** Where the next page starts: after this event id, going back in time. */
export interface ActivityPageKey {
  id: string
}

export interface ActivityPage {
  limit: number
  after?: ActivityPageKey
}

export interface ActivityResult {
  events: ActivityEvent[]
  nextPageKey: ActivityPageKey | null
}

export interface GroupActivityPayload {
  actor: Actor
  groupId: string
  page: ActivityPage
}

/**
 * A page of the group's activity, newest first. Only an admin or the owner may read it: an editor
 * or a viewer is told `ROLE_INSUFFICIENT`, and a person who is not a member is told the group does
 * not exist.
 */
export class GroupActivityQuery implements Query<GroupActivityPayload, ActivityResult> {
  __resultType?: ActivityResult
  constructor(public data: GroupActivityPayload) {}
}

/** The read side of the log. The access check is the handler's, before it calls this. */
export interface GroupActivityRepository {
  list(groupId: string, page: ActivityPage): Promise<ActivityResult>
}

/** Whether `role` may read the group's activity: an admin or the owner. */
export function canViewActivity(role: GroupRole): boolean {
  return role >= GroupRole.ADMIN
}

/**
 * Throws unless `role` may read the group's activity. `null` means the actor is not a member,
 * which answers "group not found" so a stranger cannot tell a group exists.
 */
export function assertCanViewActivity(role: GroupRole | null): void {
  if (role === null) throw new GroupError("GROUP_NOT_FOUND", "Group not found")
  if (!canViewActivity(role)) {
    throw new GroupError("ROLE_INSUFFICIENT", "Only an admin or the owner can see the activity")
  }
}
