import { type } from "arktype"
import { UUID_PATTERN } from "@spy4x/platform/universal/uuid"
import { createListCursor } from "@server/cursors/list-cursor.ts"
import { GroupError, type InvitationPageKey } from "@domain/groups"

/** Signs and verifies the paging cursors of a group's pending invitations. */
export interface InvitationCursor {
  encode(userId: number, groupId: string, pageKey: InvitationPageKey): Promise<string>
  /** @throws {GroupError} `INVALID_CURSOR` for every cursor it refuses. */
  decode(cursor: string, userId: number, groupId: string): Promise<InvitationPageKey>
}

const isoInstant = type("string").narrow((value, ctx) => {
  const date = new Date(value)
  return (!Number.isNaN(date.valueOf()) && date.toISOString() === value) ||
    ctx.mustBe("an ISO instant as toISOString prints it")
})

const pageKeySchema = type({
  createdAt: isoInstant.pipe((value) => new Date(value)),
  id: type(UUID_PATTERN),
  "+": "reject",
})

/**
 * The pending invitations list's cursor: a keyset cursor under the purpose `groups.invitations`,
 * bound to the user and the group, so a cursor copied to another account or another group is
 * refused. Every refusal is `GroupError("INVALID_CURSOR")`.
 *
 * @throws {TokenError} When the cookie secret is shorter than 32 printable characters.
 */
export async function createInvitationCursor(cookieSecret: string): Promise<InvitationCursor> {
  const cursor = await createListCursor({
    secret: cookieSecret,
    purpose: "groups.invitations",
    scope: ["userId", "groupId"],
    pageKey: pageKeySchema,
    invalid: () => new GroupError("INVALID_CURSOR", "Invitation list cursor is invalid"),
  })
  return {
    encode: (userId, groupId, pageKey) => cursor.encode(pageKey, { userId, groupId }),
    decode: (c, userId, groupId) => cursor.decode(c, { userId, groupId }),
  }
}
