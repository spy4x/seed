import type { GroupRole } from "@domain/groups"

/**
 * Reads a user's role in a group from the membership in Postgres, never a cache, since the role
 * decides who may write. A non-member gets `null`.
 */
export function memberRole(
  groups: {
    getForMember(groupId: string, userId: number): Promise<{ role: GroupRole } | null>
  },
): (groupId: string, userId: number) => Promise<GroupRole | null> {
  return async (groupId, userId) => (await groups.getForMember(groupId, userId))?.role ?? null
}
