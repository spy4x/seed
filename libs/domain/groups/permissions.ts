import { GroupError, GroupRole } from "./group.ts"

export function canRead(role: GroupRole): boolean {
  return isGroupRole(role)
}

export function canMutateNotes(role: GroupRole): boolean {
  return isGroupRole(role) && role >= GroupRole.EDITOR
}

export function canManageMember(
  actor: GroupRole,
  target: GroupRole,
  next?: GroupRole,
): boolean {
  if (!isGroupRole(actor) || !isGroupRole(target) || (next !== undefined && !isGroupRole(next))) {
    return false
  }
  if (actor === GroupRole.OWNER) {
    return true
  }
  if (actor !== GroupRole.ADMIN || target > GroupRole.EDITOR) {
    return false
  }
  return next === undefined || next <= GroupRole.EDITOR
}

/**
 * Whether `role` may rename the group: an admin or the owner. Every group follows the same rule.
 */
export function canRename(role: GroupRole): boolean {
  return isGroupRole(role) && role >= GroupRole.ADMIN
}

/**
 * Whether `role` may read the sign-in addresses of the group's members: an admin or the owner,
 * who manage the members. Viewers and editors see names only.
 */
export function canSeeMemberEmails(role: GroupRole): boolean {
  return isGroupRole(role) && role >= GroupRole.ADMIN
}

/** Whether `role` may read when members were last active: an admin or the owner. */
export function canSeeMemberLastSeen(role: GroupRole): boolean {
  return isGroupRole(role) && role >= GroupRole.ADMIN
}

/** Whether `role` may delete or restore the group: only the owner. */
export function canDelete(role: GroupRole): boolean {
  return isGroupRole(role) && role === GroupRole.OWNER
}

/** Whether `role` may pay for the group and change its plan: only the owner. */
export function canManageBilling(role: GroupRole): boolean {
  return isGroupRole(role) && role === GroupRole.OWNER
}

/**
 * Throws unless `role` may rename the group. `null` means the actor is not a member, which answers
 * "group not found" so a stranger cannot tell a group exists.
 */
export function assertCanRename(role: GroupRole | null): void {
  if (role === null || !canRead(role)) throw new GroupError("GROUP_NOT_FOUND", "Group not found")
  if (!canRename(role)) {
    throw new GroupError("ROLE_INSUFFICIENT", "Only an admin or the owner can rename a group")
  }
}

/**
 * Throws unless `role` may edit the group's description, colour and emoji: whoever may rename it.
 * See {@link assertCanRename}.
 */
export function assertCanEditDetails(role: GroupRole | null): void {
  if (role === null || !canRead(role)) throw new GroupError("GROUP_NOT_FOUND", "Group not found")
  if (!canRename(role)) {
    throw new GroupError(
      "ROLE_INSUFFICIENT",
      "Only an admin or the owner can edit a group's details",
    )
  }
}

/** Throws unless `role` may delete or restore the group: only the owner. See {@link assertCanRename}. */
export function assertCanDelete(role: GroupRole | null): void {
  if (role === null || !canRead(role)) throw new GroupError("GROUP_NOT_FOUND", "Group not found")
  if (!canDelete(role)) {
    throw new GroupError("ROLE_INSUFFICIENT", "Only the owner can delete or restore a group")
  }
}

/**
 * The roles `actor` may give a member who holds `target`, other than the one they hold: by
 * {@link canManageMember}, never the owner role (it moves only by a transfer of ownership), and
 * nothing for the owner, whose role changes only by that transfer. Empty when there is no choice.
 */
export function assignableRoles(actor: GroupRole, target: GroupRole): GroupRole[] {
  if (target === GroupRole.OWNER) return []
  return [GroupRole.VIEWER, GroupRole.EDITOR, GroupRole.ADMIN].filter((next) =>
    next !== target && canManageMember(actor, target, next)
  )
}

/** Whether `actor` may remove a member who holds `target`: by {@link canManageMember}, never the owner. */
export function canRemoveMember(actor: GroupRole, target: GroupRole): boolean {
  return target !== GroupRole.OWNER && canManageMember(actor, target)
}

/** Whether a member with `role` may leave the group: anyone but the owner. */
export function canLeave(role: GroupRole): boolean {
  return canRead(role) && role !== GroupRole.OWNER
}

/**
 * Throws unless `actor` may give the member who holds `target` the role `next`. `actor` is `null`
 * for a non-member (`GROUP_NOT_FOUND`, as a missing group answers) and `target` for a person who
 * is not a member (`MEMBER_NOT_FOUND`). The owner's own role, and the owner role itself, change
 * only by a transfer of ownership (`LAST_OWNER`). Giving a member the role they hold is allowed
 * and changes nothing.
 */
export function assertCanChangeRole(
  actor: GroupRole | null,
  target: GroupRole | null,
  next: GroupRole,
): void {
  if (actor === null || !canRead(actor)) throw new GroupError("GROUP_NOT_FOUND", "Group not found")
  if (target === null || !canRead(target)) {
    throw new GroupError("MEMBER_NOT_FOUND", "This person is not a member of the group")
  }
  if (target === GroupRole.OWNER || next === GroupRole.OWNER) {
    throw new GroupError("LAST_OWNER", "The owner's role changes only by transferring ownership")
  }
  if (!canManageMember(actor, target, next)) {
    throw new GroupError(
      "ROLE_INSUFFICIENT",
      "Only the owner, or an admin for viewers and editors, can change a role",
    )
  }
}

/** Throws unless `actor` may remove the member who holds `target`. See {@link assertCanChangeRole}. */
export function assertCanRemoveMember(actor: GroupRole | null, target: GroupRole | null): void {
  if (actor === null || !canRead(actor)) throw new GroupError("GROUP_NOT_FOUND", "Group not found")
  if (target === null || !canRead(target)) {
    throw new GroupError("MEMBER_NOT_FOUND", "This person is not a member of the group")
  }
  if (target === GroupRole.OWNER) {
    throw new GroupError("LAST_OWNER", "The owner cannot be removed from the group")
  }
  if (!canRemoveMember(actor, target)) {
    throw new GroupError(
      "ROLE_INSUFFICIENT",
      "Only the owner, or an admin for viewers and editors, can remove a member",
    )
  }
}

/** Throws unless a member with `role` may leave: anyone but the owner. `null` is a non-member. */
export function assertCanLeave(role: GroupRole | null): void {
  if (role === null || !canRead(role)) throw new GroupError("GROUP_NOT_FOUND", "Group not found")
  if (!canLeave(role)) {
    throw new GroupError(
      "LAST_OWNER",
      "The owner cannot leave the group. Transfer ownership to another member first.",
    )
  }
}

/** Whether `actor` may hand the group to a member who holds `target`: the owner, to anyone else. */
export function canTransfer(actor: GroupRole, target: GroupRole): boolean {
  return actor === GroupRole.OWNER && canRead(target) && target !== GroupRole.OWNER
}

/**
 * Throws unless `actor` may hand the group to the member who holds `target`: only the owner may,
 * to another member. `null` is a non-member, as in {@link assertCanChangeRole}.
 */
export function assertCanTransfer(actor: GroupRole | null, target: GroupRole | null): void {
  if (actor === null || !canRead(actor)) throw new GroupError("GROUP_NOT_FOUND", "Group not found")
  if (actor !== GroupRole.OWNER) {
    throw new GroupError("ROLE_INSUFFICIENT", "Only the owner can transfer ownership")
  }
  if (target === null || !canRead(target)) {
    throw new GroupError("MEMBER_NOT_FOUND", "This person is not a member of the group")
  }
  if (!canTransfer(actor, target)) {
    throw new GroupError("INVALID_REQUEST", "You already own this group")
  }
}

/**
 * Throws `NAME_MISMATCH` unless `typed` is the group's name: the owner confirms which group they
 * hand over. Spaces around it are ignored; letters must match exactly.
 */
export function assertTransferNameMatches(typed: string, name: string): void {
  if (typed.trim() !== name.trim()) {
    throw new GroupError("NAME_MISMATCH", "Type the group's name exactly as it is shown")
  }
}

export function assertOwnerRemains(ownerCount: number): void {
  if (ownerCount < 1) {
    throw new GroupError("LAST_OWNER", "A shared group must retain an owner")
  }
}

function isGroupRole(role: GroupRole): boolean {
  return Number.isInteger(role) && role >= GroupRole.VIEWER && role <= GroupRole.OWNER
}
