import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { GroupError } from "@domain/groups"
import { createKeysetCursorCodec } from "@spy4x/platform/keyset-cursor"
import { createActivityCursor } from "./activity-cursor.ts"
import { createInvitationCursor } from "./invitation-cursor.ts"

const secret = "invitation-cursor-test-secret-0123456789"
const groupId = "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111002"
const otherGroupId = "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111003"
const invitationId = "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111001"
const createdAt = new Date("2026-08-18T10:00:00.123Z")

async function codeOf(promise: Promise<unknown>): Promise<string | null> {
  const error = await promise.then(() => null, (caught) => caught)
  return error instanceof GroupError ? error.code : error === null ? null : String(error)
}

describe("invitation cursor", () => {
  it("round-trips a page key for the same user and group", async () => {
    const codec = await createInvitationCursor(secret)
    const cursor = await codec.encode(7, groupId, { createdAt, id: invitationId })

    expect(await codec.decode(cursor, 7, groupId)).toEqual({ createdAt, id: invitationId })
  })

  it("refuses a cursor handed to another user or another group", async () => {
    const codec = await createInvitationCursor(secret)
    const cursor = await codec.encode(7, groupId, { createdAt, id: invitationId })

    expect(await codeOf(codec.decode(cursor, 8, groupId))).toBe("INVALID_CURSOR")
    expect(await codeOf(codec.decode(cursor, 7, otherGroupId))).toBe("INVALID_CURSOR")
  })

  it("refuses an activity cursor and a tampered one", async () => {
    const codec = await createInvitationCursor(secret)
    const activityCursor = await (await createActivityCursor(secret)).encode(7, groupId, {
      id: "12",
    })
    const cursor = await codec.encode(7, groupId, { createdAt, id: invitationId })

    expect(await codeOf(codec.decode(activityCursor, 7, groupId))).toBe("INVALID_CURSOR")
    expect(await codeOf(codec.decode(`${cursor.slice(0, -2)}AA`, 7, groupId))).toBe(
      "INVALID_CURSOR",
    )
  })

  it("refuses a signed page key with the wrong field shape", async () => {
    const forged = await createKeysetCursorCodec({
      secret,
      purpose: "groups.invitations",
      scope: ["userId", "groupId"],
    })
    const cursor = await forged.encode(
      { updatedAt: createdAt, id: invitationId },
      { userId: 7, groupId },
    )

    expect(await codeOf((await createInvitationCursor(secret)).decode(cursor, 7, groupId))).toBe(
      "INVALID_CURSOR",
    )
  })
})
