import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { type } from "arktype"
import { createListCursor } from "./list-cursor.ts"

const secret = "list-cursor-test-secret-0123456789-abcdef"
const pageKey = {
  updatedAt: new Date("2026-08-18T10:00:00.000Z"),
  id: "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111001",
}

class TestInvalid extends Error {}

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  return await promise.then(() => null, (caught) => caught)
}

function make(purpose = "test.list") {
  return createListCursor({
    secret,
    purpose,
    scope: ["userId", "groupId"],
    invalid: () => new TestInvalid(`invalid`),
  })
}

describe("list cursor", () => {
  it("round-trips a page key under the same scope", async () => {
    const cursor = await make()
    const encoded = await cursor.encode(pageKey, { userId: 7, groupId: `g1` })

    expect(await cursor.decode(encoded, { userId: 7, groupId: `g1` })).toEqual(pageKey)
  })

  it("refuses a cursor of another scope with the given error", async () => {
    const cursor = await make()
    const encoded = await cursor.encode(pageKey, { userId: 7, groupId: `g1` })

    expect(await rejection(cursor.decode(encoded, { userId: 8, groupId: `g1` }))).toBeInstanceOf(
      TestInvalid,
    )
  })

  it("refuses a tampered cursor with the given error", async () => {
    const cursor = await make()
    const encoded = await cursor.encode(pageKey, { userId: 7, groupId: `g1` })
    const tampered = encoded.slice(0, -2) + (encoded.endsWith("AA") ? "BB" : "AA")

    expect(await rejection(cursor.decode(tampered, { userId: 7, groupId: `g1` }))).toBeInstanceOf(
      TestInvalid,
    )
  })

  it("refuses a cursor of another purpose with the given error", async () => {
    const other = await make("test.other")
    const encoded = await other.encode(pageKey, { userId: 7, groupId: `g1` })
    const cursor = await make()

    expect(await rejection(cursor.decode(encoded, { userId: 7, groupId: `g1` }))).toBeInstanceOf(
      TestInvalid,
    )
  })

  it("refuses a page key that fails the page-key schema with the given error", async () => {
    const options = {
      secret,
      purpose: "test.custom",
      scope: ["userId"],
      invalid: () => new TestInvalid(`invalid`),
    }
    const wide = await createListCursor({ ...options, pageKey: type({ id: "string" }) })
    const narrow = await createListCursor({ ...options, pageKey: type({ id: /^[0-9]+$/ }) })
    const encoded = await wide.encode({ id: `not-a-number` }, { userId: 7 })

    expect(await rejection(narrow.decode(encoded, { userId: 7 }))).toBeInstanceOf(TestInvalid)
  })

  it("builds a fresh error for every refusal", async () => {
    const cursor = await make()
    const scope = { userId: 7, groupId: `g1` }
    const first = await rejection(cursor.decode(`garbage`, scope))
    const second = await rejection(cursor.decode(`garbage`, scope))

    expect(first).toBeInstanceOf(TestInvalid)
    expect(second).not.toBe(first)
  })

  it("lets a missing scope value through as a TypeError, not the given error", async () => {
    const cursor = await make()
    const encoded = await cursor.encode(pageKey, { userId: 7, groupId: `g1` })
    const error = await rejection(
      cursor.decode(encoded, { userId: 7 } as unknown as { userId: number; groupId: string }),
    )

    expect(error).toBeInstanceOf(TypeError)
    expect(error).not.toBeInstanceOf(TestInvalid)
  })
})
