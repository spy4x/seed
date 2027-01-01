/**
 * The rows of a "view as" session: an operator reads the product as one person, through a
 * session of that person's that writes nothing. `view_as_sessions` marks the session; its triggers
 * keep the session's expiry and write the one `VIEW_AS_ENDED` audit row when the view ends.
 *
 * Reads no environment and imports no singleton.
 *
 * @module
 */

import type postgres from "postgres"

/** The queries of `view_as_sessions` and the key a view's session is created under. */
export interface ViewAsRows {
  /** The person's first sign-in key, which a view's session names; `null` when they have none. */
  firstKeyOf(userId: number): Promise<number | null>
  /** Marks session `sessionId` of person `userId` as a view by operator `operatorId`. */
  insert(view: { sessionId: number; userId: number; operatorId: number }): Promise<void>
  /** The operator who views through session `sessionId`; `null` when it is not a view. */
  operatorOf(sessionId: number): Promise<number | null>
}

/** {@link ViewAsRows} over `sql`, which may be a transaction. */
export function viewAsRows(sql: postgres.Sql): ViewAsRows {
  return {
    async firstKeyOf(userId) {
      const [row] = await sql<{ id: number }[]>`
        SELECT id FROM auth_keys WHERE user_id = ${userId} ORDER BY id LIMIT 1
      `
      return row?.id ?? null
    },
    async insert({ sessionId, userId, operatorId }) {
      await sql`
        INSERT INTO view_as_sessions (session_id, user_id, operator_id)
        VALUES (${sessionId}, ${userId}, ${operatorId})
      `
    },
    async operatorOf(sessionId) {
      const [row] = await sql<{ operatorId: number }[]>`
        SELECT operator_id FROM view_as_sessions WHERE session_id = ${sessionId}
      `
      return row?.operatorId ?? null
    },
  }
}
