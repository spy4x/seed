import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { GroupRole } from "@domain/groups"
import { memberRole } from "./member-role.ts"

function groupsReturning(access: { role: GroupRole } | null) {
  const calls: Array<[string, number]> = []
  const groups = {
    getForMember: (groupId: string, userId: number) => {
      calls.push([groupId, userId])
      return Promise.resolve(access)
    },
  }
  return { groups, calls }
}

describe("memberRole", () => {
  it("returns the member's role", async () => {
    const { groups } = groupsReturning({ role: GroupRole.EDITOR })

    expect(await memberRole(groups)(`group-1`, 7)).toBe(GroupRole.EDITOR)
  })

  it("returns null on the next read after membership removal", async () => {
    const { groups } = groupsReturning({ role: GroupRole.VIEWER })
    const read = memberRole(groups)

    expect(await read(`group-1`, 7)).toBe(GroupRole.VIEWER)
    groups.getForMember = () => Promise.resolve(null)
    expect(await read(`group-1`, 7)).toBeNull()
  })

  it("propagates membership lookup failures", async () => {
    const error = new Error(`lookup failed`)
    const read = memberRole({ getForMember: () => Promise.reject(error) })

    await expect(read(`group-1`, 7)).rejects.toBe(error)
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
