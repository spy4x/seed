import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { personalReference, personalReferenceUserId } from "./+lib.ts"

describe("the checkout reference of a person", () => {
  it("names the person it was made for, up to the largest user id", () => {
    expect(personalReference(7)).toBe("user:7")
    expect(personalReferenceUserId(personalReference(7))).toBe(7)
    expect(personalReferenceUserId("user:2147483647")).toBe(2_147_483_647)
  })

  it("names nobody for anything else", () => {
    const others = [
      null,
      "",
      "user:",
      "user:0",
      "user:07",
      "user:-1",
      "user:1x",
      "user:1\n",
      " user:1",
      "USER:1",
      "user:2147483648",
      "user:99999999999",
      "0199f0c4-6a1e-7c2d-9b3a-4d5e6f708192",
    ]

    expect(others.filter((reference) => personalReferenceUserId(reference) !== null)).toEqual([])
  })
})
