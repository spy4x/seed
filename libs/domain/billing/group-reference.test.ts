import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import {
  groupReference,
  parseGroupReference,
  personalReference,
  personalReferenceUserId,
} from "./+lib.ts"

const groupId = "0199f0c4-6a1e-7c2d-9b3a-4d5e6f708192"

describe("the checkout reference of a group", () => {
  it("names the group and who paid, up to the largest user id", () => {
    expect(groupReference(groupId, 7)).toBe(`${groupId}:7`)
    expect(parseGroupReference(groupReference(groupId, 7))).toEqual({ groupId, payerUserId: 7 })
    expect(parseGroupReference(`${groupId}:2147483647`)?.payerUserId).toBe(2_147_483_647)
  })

  it("names no payer when it is the bare group id", () => {
    expect(parseGroupReference(groupId)).toEqual({ groupId, payerUserId: null })
  })

  it("names nothing when it is malformed", () => {
    const others = [
      null,
      "",
      "user:1",
      `${groupId}:`,
      `${groupId}:0`,
      `${groupId}:01`,
      `${groupId}:-1`,
      `${groupId}:2147483648`,
      `${groupId}:99999999999`,
      `${groupId}:1x`,
      `${groupId}:1:2`,
      `${groupId}:1\n`,
      `${groupId}\n`,
      ` ${groupId}:1`,
      groupId.toUpperCase(),
      `${groupId.slice(1)}:1`,
    ]

    expect(others.filter((reference) => parseGroupReference(reference) !== null)).toEqual([])
  })

  it("never reads as a person's, nor a person's as a group's", () => {
    expect(personalReferenceUserId(groupReference(groupId, 7))).toBeNull()
    expect(parseGroupReference(personalReference(7))).toBeNull()
  })
})
