import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { GroupAccess, GroupRepository } from "@domain/groups"
import { GroupRole } from "@domain/groups"
import { memberRole } from "./member-role.ts"

function groupsReturning(access: GroupAccess | null) {
  const calls: Array<[string, number]> = []
  const groups: Pick<GroupRepository, "getForMember"> = {
    getForMember: (groupId, userId) => {
      calls.push([groupId, userId])
      return Promise.resolve(access)
    },
  }
  return { groups, calls }
}

describe("memberRole", () => {
  it("returns the member's role", async () => {
    const { groups } = groupsReturning({ role: GroupRole.EDITOR } as GroupAccess)

    expect(await memberRole(groups)(`group-1`, 7)).toBe(GroupRole.EDITOR)
  })

  it("returns null for a non-member", async () => {
    const { groups } = groupsReturning(null)

    expect(await memberRole(groups)(`group-1`, 7)).toBeNull()
  })

  it("passes the group id and user id to getForMember unchanged", async () => {
    const { groups, calls } = groupsReturning(null)

    await memberRole(groups)(`group-1`, 7)

    expect(calls).toEqual([[`group-1`, 7]])
  })
})
