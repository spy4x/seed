import { createListCursor } from "@server/cursors/list-cursor.ts"
import { NoteError, type NoteListPageKey } from "@domain/notes"

/** Signs and verifies the paging cursors of a group's note list. */
export interface NoteListCursor {
  encode(userId: number, groupId: string, pageKey: NoteListPageKey): Promise<string>
  /** @throws {NoteError} `INVALID_CURSOR` for every cursor it refuses. */
  decode(cursor: string, userId: number, groupId: string): Promise<NoteListPageKey>
}

/**
 * The note list's cursor: a keyset cursor under the purpose `notes.list`, bound to the user and the
 * group, so a cursor copied to another account or another group is refused. Every refusal is
 * `NoteError("INVALID_CURSOR")`.
 *
 * @throws {TokenError} When the cookie secret is shorter than 32 printable characters.
 */
export async function createNoteListCursor(cookieSecret: string): Promise<NoteListCursor> {
  const cursor = await createListCursor({
    secret: cookieSecret,
    purpose: "notes.list",
    scope: ["userId", "groupId"],
    invalid: () => new NoteError("INVALID_CURSOR", "Note list cursor is invalid"),
  })
  return {
    encode: (userId, groupId, pageKey) => cursor.encode(pageKey, { userId, groupId }),
    decode: (c, userId, groupId) => cursor.decode(c, { userId, groupId }),
  }
}
