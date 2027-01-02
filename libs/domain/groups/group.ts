/**
 * The group aggregate: its shapes, roles, limits, errors and repository port. The package's other
 * modules import these from here, never from `+lib.ts`, so the Vite dev server loads each class
 * once and `instanceof GroupError` holds (`tests/no-lib-back-imports.test.ts`).
 *
 * @module
 */
import type { FieldErrors } from "@spy4x/validation"

/**
 * The aggregate a group's changes are recorded and announced under: the `aggregate_type` of its
 * outbox rows (whose `aggregate_version` is the change's sequence) and the `aggregate` of its
 * `change.hint`.
 */
export const GROUP_AGGREGATE = "group"

/**
 * The `groupId` of the `change.hint` that names no group: group news may have been missed, so the
 * client reads its groups again.
 */
export const GROUPS_RECOVERY_ID = "groups:recovery"

/**
 * How long a deleted group can be restored. After this many days the worker removes the group and
 * its data for good, and the group is gone for its owner too.
 */
export const GROUP_RESTORE_DAYS = 30

/** Longest group description, in characters. */
export const GROUP_DESCRIPTION_MAX = 500

/** The longest emoji a group may carry, in characters: a family or a flag is under ten. */
export const GROUP_EMOJI_MAX = 16

/**
 * A group's colour: any `#rrggbb`, kept in lower case. The mark draws the emoji on it, and the
 * screens pick black or white for anything written on it (`readableTextColor`).
 */
export type GroupColor = string

/** The zone a group falls back to when nothing better is known: its owner had none. */
export const GROUP_DEFAULT_TIME_ZONE = "UTC"

export enum GroupRole {
  VIEWER = 1,
  EDITOR = 2,
  ADMIN = 3,
  OWNER = 4,
}

export type GroupErrorCode =
  | "FREE_GROUP_LIMIT_REACHED"
  | "FREE_IMPORT_LIMIT_REACHED"
  | "GROUP_NOT_FOUND"
  | "GROUP_SUBSCRIBED"
  | "ID_ALREADY_EXISTS"
  | "IMPORT_BUSY"
  | "IMPORT_UPLOAD_FINISHED"
  | "IMPORT_UPLOAD_INCOMPLETE"
  | "INVALID_CURSOR"
  | "INVALID_REQUEST"
  | "LAST_GROUP"
  | "LAST_OWNER"
  | "MEMBER_NOT_FOUND"
  | "NAME_MISMATCH"
  | "NOTHING_TO_MOVE"
  | "PASSWORD_INVALID"
  | "PROVIDER_PROOF_REQUIRED"
  | "ROLE_INSUFFICIENT"
  | "SAME_GROUP"
  | "UPLOAD_NOT_FOUND"
  | "USER_NOT_ACTIVE"

/** A competing write held the group past the wait limit. */
export class GroupBusyError extends Error {
  constructor() {
    super(`The group is busy. Try again in a few seconds.`)
  }
}

export class GroupError extends Error {
  constructor(
    public readonly code: GroupErrorCode,
    message: string,
    /** Each failed field's code and rule, when a field of the request is wrong. */
    public readonly fields?: FieldErrors,
  ) {
    super(message)
    this.name = "GroupError"
  }
}

export interface Group {
  id: string
  name: string
  /** Up to {@link GROUP_DESCRIPTION_MAX} characters; empty when unset. */
  description: string
  /** `null` when the group has no colour. */
  color: GroupColor | null
  /** One emoji, or `null` when the group has none. */
  emoji: string | null
  /**
   * The IANA zone the group's days and months are cut in, such as `Europe/Berlin`, the same for
   * every member and for jobs that run for the group. Read it with {@link groupTimeZone}.
   */
  timeZone: string
  ownerUserId: number
  /** `null` once the creator deleted their account. */
  createdByUserId: number | null
  authorizationRevision: string
  nextChangeSequence: string
  createdAt: Date
  updatedAt: Date
  deletedAt: Date | null
}

export interface GroupMembership {
  groupId: string
  userId: number
  role: GroupRole
  /** `null` once whoever added them deleted their account. */
  addedByUserId: number | null
  createdAt: Date
  updatedAt: Date
}

export interface GroupSummary {
  id: string
  name: string
  /** See {@link Group.description}. */
  description: string
  /** See {@link Group.color}. */
  color: GroupColor | null
  /** See {@link Group.emoji}. */
  emoji: string | null
  /** See {@link Group.timeZone}. */
  timeZone: string
  role: GroupRole
  /**
   * How many members the group has, which the groups list shows on each row, and the first few of
   * them in the order they joined. Only the list read fills these two.
   */
  memberCount?: number
  members?: GroupMemberPreview[]
  authorizationRevision: string
  /**
   * The sequence of the last change committed to the group, as a decimal string (BIGINT). A client
   * that holds a group at this sequence has seen every change up to now; it is the number a pull
   * moves the client's cursor to.
   */
  changeSequence: string
  updatedAt: Date
}

/** Most members a group in the list carries in `members`; the rest are only counted. */
export const GROUP_MEMBER_PREVIEW_LIMIT = 5

/** A member as the groups list shows them in an avatar stack. */
export interface GroupMemberPreview {
  /** Their first and last name; empty when they set none. */
  name: string
}

/** One member of a group, as the group's members list shows them. */
export interface GroupMemberSummary {
  userId: number
  /** Their first and last name; empty when they set none. */
  name: string
  /** Their profile picture (`pictureUrl`); `null` or absent for none. */
  pictureId?: string | null
  /**
   * The address they sign in with, or `null` for an account that has none. Present only for a
   * reader who may see addresses ({@link canSeeMemberEmails}).
   */
  email?: string | null
  /** They have no sign-in method yet: a guest account (docs/guests.md). */
  guest: boolean
  role: GroupRole
  /** When they became a member. */
  joinedAt: Date
  /**
   * When they were last active, or `null` if not since this was recorded. Present only for a
   * reader who may see it ({@link canSeeMemberLastSeen}): an admin or the owner.
   */
  lastSeenAt?: Date | null
  /** They asked to delete their account and wait out the delay; a manager may still remove them. */
  waitingForDeletion: boolean
  /** This member is the person who asked. */
  isYou: boolean
}

/** A deleted group its owner can still restore; `deletedAt` is when it was deleted. */
export interface DeletedGroupSummary extends GroupSummary {
  deletedAt: Date
}

export interface GroupAccess {
  group: Group
  role: GroupRole
}

/** Creation fills in every detail except the optional zone. Edits preserve omitted fields. */
export interface GroupDetails {
  description: string
  color: GroupColor | null
  emoji: string | null
  /** See {@link Group.timeZone}; left out, the zone does not change. */
  timeZone?: string
}

/**
 * A new group from a request: its id and name, and the details the editor filled in. A zone left
 * out is the creator's.
 */
export interface CreateGroupRequest extends GroupDetails {
  id: string
  name: string
}

/**
 * A group to create. Details left out start empty: no description, colour or emoji, and the
 * creator's zone (their preferences, else their first device's, else `UTC`).
 */
export interface CreateGroupInput extends Partial<GroupDetails> {
  id: string
  name: string
  requestId?: string
}

/** The first group a person gets, when they sign up or when they somehow have none. */
export interface FirstGroupInput {
  id: string
  name: string
}

export interface CreatedGroup {
  group: GroupSummary
  created: boolean
}

export interface GroupListPageKey {
  updatedAt: Date
  id: string
}

export interface GroupListPage {
  limit: number
  after?: GroupListPageKey
}

export interface GroupListResult {
  groups: GroupSummary[]
  nextPageKey: GroupListPageKey | null
}

/**
 * The members a read returns and how many the group has. A read stops at a cap the store sets, so
 * `memberCount` can be larger than `members.length`: the page then says the list is cut off.
 */
export interface GroupMembersResult {
  members: GroupMemberSummary[]
  memberCount: number
}

/**
 * Which group the person works in now: the one `/notes` shows. One per user, kept on the server so
 * every device agrees. `groupId` is `null` only for a person who belongs to no group.
 */
export interface SelectedGroup {
  groupId: string | null
  /**
   * Grows by one every time the selection changes; `0` while the person never chose and the
   * answer is the fallback.
   */
  version: number
}

export interface GroupRepository {
  /** See {@link GroupSelectedQuery}. */
  getSelected(userId: number): Promise<SelectedGroup>
  /**
   * Stores the user's selection, in one transaction. `null` when the user is not a member of the
   * group (or it is missing): nothing is stored. The repository announces nothing: the handler
   * emits `GroupSelectedEvent`, which tells the user's other devices.
   */
  select(userId: number, groupId: string): Promise<SelectedGroup | null>
  listForUser(userId: number, page: GroupListPage): Promise<GroupListResult>
  /** The group as the list shows it, or `null` when it is missing or the user is not a member. */
  getSummaryForMember(groupId: string, userId: number): Promise<GroupSummary | null>
  /**
   * The ids of the active users who can see a group now: its members while it is not deleted. A
   * group change is pushed to them, read again for every hint, so someone who lost access stops
   * getting the group's hints. The change that took their access away tells them itself (the
   * server's `recordAccessChange`).
   */
  listMemberUserIds(groupId: string): Promise<number[]>
  /** The actor's access to an active group, or `null` for a missing, deleted or foreign group. */
  getForMember(groupId: string, userId: number): Promise<GroupAccess | null>
  /**
   * The actor's access to a group deleted less than {@link GROUP_RESTORE_DAYS} days ago, or `null`
   * for any other group: active, purged, older or not theirs.
   */
  getRestorableForMember(groupId: string, userId: number): Promise<GroupAccess | null>
  create(input: CreateGroupInput, actorId: number): Promise<CreatedGroup>
  /**
   * Creates the person's first group in the caller's transaction, as sign-up does. The group is an
   * ordinary one: the person owns it, and it follows every rule other groups follow.
   */
  createFirst(input: FirstGroupInput, userId: number): Promise<void>
  /**
   * Gives a person with no active group one, in its own transaction; does nothing for a person who
   * has a group. Sign-in calls it, so an account always has somewhere to work. Without a `name`,
   * the group is named in the person's language.
   */
  ensureFirst(input: { id: string; name?: string }, userId: number): Promise<void>
  /** Renames the group and announces the change. `null` when it is missing or deleted. */
  rename(
    groupId: string,
    name: string,
    actorId: number,
    requestId?: string,
  ): Promise<GroupSummary | null>
  /**
   * Sets only the supplied details and announces the change. `null` when
   * the actor may not edit them or the group is missing or deleted.
   */
  updateDetails(
    groupId: string,
    details: Partial<GroupDetails>,
    actorId: number,
    requestId?: string,
  ): Promise<GroupSummary | null>
  /**
   * Soft-deletes the group, in one transaction: refuses with `LAST_GROUP` when it is the actor's
   * only active group; gives every other member who would be left with no group a new one; and
   * announces the change. `null` when the group is missing or already deleted.
   */
  softDelete(
    groupId: string,
    actorId: number,
    requestId?: string,
  ): Promise<DeletedGroupSummary | null>
  /** Brings a group back inside its restore window. `null` when it is not restorable. */
  restore(groupId: string, actorId: number, requestId?: string): Promise<GroupSummary | null>
  /** The groups the user owns that can still be restored, most recently deleted first. */
  listRestorable(userId: number): Promise<DeletedGroupSummary[]>
  /** The ids of the groups the user owns that are not deleted, for the Free plan's group cap. */
  listOwnedIds(userId: number): Promise<string[]>
  /**
   * The ids of the stored groups the user imported from a file, deleted ones and ones another person
   * owns now included, for the cap on stored Free imports.
   */
  listImportedIds(userId: number): Promise<string[]>
  /**
   * The members of an active group, in the order they joined, as `actorId` sees them (`isYou`).
   * `null` when the group is missing or deleted, or `actorId` is not a member.
   */
  listMembers(groupId: string, actorId: number): Promise<GroupMembersResult | null>
  /**
   * Gives a member a new role and announces the change, in one transaction that checks
   * {@link assertCanChangeRole} again on locked rows. `null` when the group is missing or deleted.
   */
  changeMemberRole(
    groupId: string,
    userId: number,
    role: GroupRole,
    actorId: number,
    requestId?: string,
  ): Promise<GroupMemberSummary | null>
  /**
   * Removes a member and announces it, in one transaction that checks
   * {@link assertCanRemoveMember} again on locked rows; gives them a new group when this was their
   * last. `false` when the group is missing or deleted.
   */
  removeMember(
    groupId: string,
    userId: number,
    actorId: number,
    requestId?: string,
  ): Promise<boolean>
  /**
   * The actor leaves the group, in one transaction that checks {@link assertCanLeave} and the
   * last-group rule. `false` when the group is missing or deleted.
   */
  leave(groupId: string, actorId: number, requestId?: string): Promise<boolean>
  /**
   * Makes `userId` the owner and `actorId` an admin and announces it, in one transaction that checks
   * {@link assertCanTransfer} again on locked rows. `false` when the group is missing or deleted.
   */
  transferOwnership(
    groupId: string,
    userId: number,
    actorId: number,
    requestId?: string,
  ): Promise<boolean>
}
