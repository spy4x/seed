import type { Command, Query } from "@spy4x/platform/cqrs"
import type { ChangesAnswer } from "@spy4x/realtime/changes"
import type { Actor } from "@domain/identity"
import type {
  CreatedGroup,
  DeletedGroupSummary,
  GroupDetails,
  GroupListPage,
  GroupListResult,
  GroupMembersResult,
  GroupMemberSummary,
  GroupRole,
  GroupSummary,
  SelectedGroup,
} from "./group.ts"

export interface GroupCreatePayload extends Partial<GroupDetails> {
  actor: Actor
  id: string
  name: string
  requestId?: string
  /** Makes a retry of this command safe; see the idempotency middleware on the command bus. */
  idempotencyKey?: string
}

export type GroupCreateResult = CreatedGroup

export class GroupCreateCommand implements Command<GroupCreatePayload, GroupCreateResult> {
  __resultType?: GroupCreateResult
  constructor(public data: GroupCreatePayload) {}
}

export interface GroupRenamePayload {
  actor: Actor
  groupId: string
  name: string
  requestId?: string
  /** Makes a retry of this command safe; see the idempotency middleware on the command bus. */
  idempotencyKey?: string
}

/**
 * Renames a group. An admin or the owner may; a viewer or editor is refused with
 * `ROLE_INSUFFICIENT`, and a non-member is told `GROUP_NOT_FOUND`.
 */
export class GroupRenameCommand implements Command<GroupRenamePayload, { group: GroupSummary }> {
  __resultType?: { group: GroupSummary }
  constructor(public data: GroupRenamePayload) {}
}

export interface GroupUpdateDetailsPayload extends Partial<GroupDetails> {
  actor: Actor
  groupId: string
  requestId?: string
  /** Makes a retry of this command safe; see the idempotency middleware on the command bus. */
  idempotencyKey?: string
}

/**
 * Sets a group's description, colour, emoji and time zone. Whoever may rename the group may ({@link
 * canRename}); a viewer or editor is refused with `ROLE_INSUFFICIENT`, and a non-member is told
 * `GROUP_NOT_FOUND`. It announces the change like a rename, so every member's page reads again.
 */
export class GroupUpdateDetailsCommand
  implements Command<GroupUpdateDetailsPayload, { group: GroupSummary }> {
  __resultType?: { group: GroupSummary }
  constructor(public data: GroupUpdateDetailsPayload) {}
}

export interface GroupDeletePayload {
  actor: Actor
  groupId: string
  requestId?: string
  /** Makes a retry of this command safe; see the idempotency middleware on the command bus. */
  idempotencyKey?: string
}

/**
 * Soft-deletes a group: it is hidden from every member and its owner can restore it for
 * {@link GROUP_RESTORE_DAYS} days. Only the owner may. The actor's last group is refused with
 * `LAST_GROUP`.
 */
export class GroupDeleteCommand
  implements Command<GroupDeletePayload, { group: DeletedGroupSummary }> {
  __resultType?: { group: DeletedGroupSummary }
  constructor(public data: GroupDeletePayload) {}
}

export interface GroupRestorePayload {
  actor: Actor
  groupId: string
  requestId?: string
  /** Makes a retry of this command safe; see the idempotency middleware on the command bus. */
  idempotencyKey?: string
}

/**
 * Brings back a group deleted less than {@link GROUP_RESTORE_DAYS} days ago, with all its data.
 * Only the owner may; an older or never-deleted group answers `GROUP_NOT_FOUND`.
 */
export class GroupRestoreCommand implements Command<GroupRestorePayload, { group: GroupSummary }> {
  __resultType?: { group: GroupSummary }
  constructor(public data: GroupRestorePayload) {}
}

export interface GroupDeletedListPayload {
  actor: Actor
}

/** The groups the actor owns that can still be restored, most recently deleted first. */
export class GroupDeletedListQuery
  implements Query<GroupDeletedListPayload, { groups: DeletedGroupSummary[] }> {
  __resultType?: { groups: DeletedGroupSummary[] }
  constructor(public data: GroupDeletedListPayload) {}
}

export interface GroupMembersPayload {
  actor: Actor
  groupId: string
}

/**
 * The members of a group, in the order they joined. Any member may read them; a non-member is told
 * `GROUP_NOT_FOUND`.
 */
export class GroupMembersQuery implements Query<GroupMembersPayload, GroupMembersResult> {
  __resultType?: GroupMembersResult
  constructor(public data: GroupMembersPayload) {}
}

export interface GroupChangesPayload {
  actor: Actor
  groupId: string
  /** The sequence the device's copy is complete through; `0` for a device with no copy. */
  after: number
  /** Keep the newest `window` notes only; see `readGroupChanges`. Absent: every note. */
  window?: number
  /** The first page's current sequence, only on later pages of a full read. */
  fullReadSince?: number
}

/**
 * One page of what changed in a group after `after`: its notes and tags written since, and the
 * ones gone (`docs/offline-data.md`, "Notes and tags: the changes pull"). Any member may read it; a non-member
 * is told `GROUP_NOT_FOUND`.
 */
export class GroupChangesQuery implements Query<GroupChangesPayload, ChangesAnswer> {
  __resultType?: ChangesAnswer
  constructor(public data: GroupChangesPayload) {}
}

/** Reads a page of a group's changes; `null` when the group is missing or deleted. */
export interface GroupChangesReader {
  read(
    groupId: string,
    after: number,
    window?: number,
    fullReadSince?: number,
  ): Promise<ChangesAnswer | null>
}

export interface GroupMemberRolePayload {
  actor: Actor
  groupId: string
  userId: number
  role: GroupRole
  requestId?: string
  /** Makes a retry of this command safe; see the idempotency middleware on the command bus. */
  idempotencyKey?: string
}

/**
 * Gives a member another role, by {@link assertCanChangeRole}: the owner may make anyone else a
 * viewer, editor or admin; an admin may move viewers and editors between those two.
 */
export class GroupMemberRoleCommand
  implements Command<GroupMemberRolePayload, { member: GroupMemberSummary }> {
  __resultType?: { member: GroupMemberSummary }
  constructor(public data: GroupMemberRolePayload) {}
}

export interface GroupMemberRemovePayload {
  actor: Actor
  groupId: string
  userId: number
  requestId?: string
  /** Makes a retry of this command safe; see the idempotency middleware on the command bus. */
  idempotencyKey?: string
}

/**
 * Removes a member, by {@link assertCanRemoveMember}. What they wrote stays in the group under
 * their name. A member left with no group gets a new one, as a delete gives them.
 */
export class GroupMemberRemoveCommand
  implements Command<GroupMemberRemovePayload, { removed: true }> {
  __resultType?: { removed: true }
  constructor(public data: GroupMemberRemovePayload) {}
}

export interface GroupLeavePayload {
  actor: Actor
  groupId: string
  requestId?: string
  /** Makes a retry of this command safe; see the idempotency middleware on the command bus. */
  idempotencyKey?: string
}

/**
 * The actor leaves a group. Any member but the owner may (`LAST_OWNER`: ownership must move
 * first); nobody may leave their last group (`LAST_GROUP`).
 */
export class GroupLeaveCommand implements Command<GroupLeavePayload, { left: true }> {
  __resultType?: { left: true }
  constructor(public data: GroupLeavePayload) {}
}

export interface GroupTransferPayload {
  actor: Actor
  groupId: string
  /** The member who becomes the owner. */
  userId: number
  /** The group's name as the owner typed it, to confirm which group they hand over. */
  name: string
  /**
   * The owner's current password, checked as a password change checks it. Ignored for an account
   * with no password, which sends an empty one.
   */
  password: string
  /**
   * The request's session started with a sign-in a moment ago (`PROVIDER_PROOF_MINUTES`), which
   * confirms the transfer for an account with no password. Set only by the HTTP route from the
   * request's own session; the command is never accepted over the socket.
   */
  providerProof: boolean
  requestId?: string
}

/**
 * Hands the group to another member, by {@link assertCanTransfer}: the member becomes the owner
 * and the owner becomes an admin, in one transaction, so the group never has zero or two owners.
 * The owner confirms with the group's name and their password, or, with no password, a sign-in a
 * moment ago. It carries no retry key: a retry
 * after it landed is refused, since the person is no longer the owner, and no stored answer should
 * stand in for a password check.
 */
export class GroupTransferCommand implements Command<GroupTransferPayload, { transferred: true }> {
  __resultType?: { transferred: true }
  constructor(public data: GroupTransferPayload) {}
}

export interface GroupListPayload {
  actor: Actor
  page: GroupListPage
}

export class GroupListQuery implements Query<GroupListPayload, GroupListResult> {
  __resultType?: GroupListResult
  constructor(public data: GroupListPayload) {}
}

export interface GroupGetPayload {
  actor: Actor
  groupId: string
}

export type GroupGetResult = { group: GroupSummary }

/** One group of the actor, as the list shows it. Throws `GROUP_NOT_FOUND` for a non-member. */
export class GroupGetQuery implements Query<GroupGetPayload, GroupGetResult> {
  __resultType?: GroupGetResult
  constructor(public data: GroupGetPayload) {}
}

export interface GroupSelectPayload {
  actor: Actor
  groupId: string
  requestId?: string
  /** Makes a retry of this command safe; see the idempotency middleware on the command bus. */
  idempotencyKey?: string
}

/**
 * Selects one of the actor's groups. A group the actor is not a member of answers
 * `GROUP_NOT_FOUND`, as a missing group does.
 */
export class GroupSelectCommand implements Command<GroupSelectPayload, SelectedGroup> {
  __resultType?: SelectedGroup
  constructor(public data: GroupSelectPayload) {}
}

export interface GroupSelectedPayload {
  actor: Actor
}

/**
 * The actor's selected group. When the stored one is gone (the group was deleted, or the person
 * left it) or never chosen, the answer is another of their groups, the oldest one: the server
 * decides, so every device gets the same answer. A deleted group is never the answer.
 */
export class GroupSelectedQuery implements Query<GroupSelectedPayload, SelectedGroup> {
  __resultType?: SelectedGroup
  constructor(public data: GroupSelectedPayload) {}
}
