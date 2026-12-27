import { createListCursor } from "@server/cursors/list-cursor.ts"
import { GroupError, type GroupListPageKey } from "@domain/groups"

/** Signs and verifies the paging cursors of the group list. */
export interface GroupListCursor {
  encode(userId: number, pageKey: GroupListPageKey): Promise<string>
  /** @throws {GroupError} `INVALID_CURSOR` for every cursor it refuses. */
  decode(cursor: string, expectedUserId: number): Promise<GroupListPageKey>
}

/**
 * The group list's cursor: a keyset cursor under the purpose `groups.list`, bound to the signed-in
 * user, so a cursor copied to another account is refused. Every refusal is
 * `GroupError("INVALID_CURSOR")`.
 *
 * @throws {TokenError} When the cookie secret is shorter than 32 printable characters.
 */
export async function createGroupListCursor(cookieSecret: string): Promise<GroupListCursor> {
  const cursor = await createListCursor({
    secret: cookieSecret,
    purpose: "groups.list",
    scope: ["userId"],
    invalid: () => new GroupError("INVALID_CURSOR", "Group list cursor is invalid"),
  })
  return {
    encode: (userId, pageKey) => cursor.encode(pageKey, { userId }),
    decode: (c, expectedUserId) => cursor.decode(c, { userId: expectedUserId }),
  }
}
