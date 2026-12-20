import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { ProductActivityKind } from "@domain/groups"
import { numericDetails } from "./admin-groups.ts"

const productKind = (kind: string, adminNumbers: string[]): ProductActivityKind => ({
  kind,
  label: `x`,
  adminNumbers,
  message: () => ({ key: `x`, values: {} }),
  describe: () => `x`,
})

describe("numericDetails", () => {
  it("keeps a moved note count and drops the other numbers", () => {
    expect(numericDetails(`note.moved_out`, { count: 3, notes: 3, groupName: `x` })).toEqual({
      count: 3,
    })
  })

  it("keeps a role change's roles and drops the operator marker", () => {
    expect(numericDetails(`group.member_role_changed`, { from: 3, to: 2, operator: 1 })).toEqual({
      from: 3,
      to: 2,
    })
  })

  it("keeps an invitation's role and drops an unlisted amount", () => {
    expect(numericDetails(`group.invitation_created`, { role: 2, amount: 5000 })).toEqual({
      role: 2,
    })
  })

  it("keeps a deleted tag's note count and drops its name", () => {
    expect(numericDetails(`tag.deleted`, { notes: 4, name: `x` })).toEqual({ notes: 4 })
  })

  it("drops every number of a kind with no list", () => {
    expect(numericDetails(`group.ownership_transferred`, { previousOwnerId: 7, operator: 1 }))
      .toEqual({})
  })

  it("drops strings of a kind that lists no numbers", () => {
    expect(numericDetails(`group.renamed`, { from: `a`, to: `b` })).toEqual({})
  })

  it("drops a number of an unknown kind", () => {
    expect(numericDetails(`household.amount_changed`, { amount: 5000 }, [])).toEqual({})
  })

  it("keeps the numbers a product kind lists", () => {
    const kinds = [productKind(`household.amount_changed`, [`count`])]
    expect(numericDetails(`household.amount_changed`, { amount: 5000, count: 2 }, kinds))
      .toEqual({ count: 2 })
  })

  it("lets a Seed kind win over a product kind of the same name", () => {
    const kinds = [productKind(`note.moved_out`, [`amount`])]
    expect(numericDetails(`note.moved_out`, { amount: 1, count: 2 }, kinds)).toEqual({ count: 2 })
  })

  it("drops a listed key whose value is a string", () => {
    expect(numericDetails(`group.member_role_changed`, { from: 3, to: `x` })).toEqual({ from: 3 })
  })

  it("returns nothing for empty or missing details", () => {
    expect(numericDetails(`note.moved_out`, {})).toEqual({})
    expect(numericDetails(`note.moved_out`, null as never)).toEqual({})
  })
})
