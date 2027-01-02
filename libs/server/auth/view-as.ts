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
import { UserRole } from "@domain/identity"

/** Whether a view's session is marked in `view_as_sessions` and its operator is still active. */
export interface ViewAsState {
  operatorId: number
  active: boolean
}

/** The queries of `view_as_sessions` and the key a view's session is created under. */
export interface ViewAsRows {
  /** The person's first sign-in key, which a view's session names; `null` when they have none. */
  firstKeyOf(userId: number): Promise<number | null>
  /** Marks session `sessionId` of person `userId` as a view by operator `operatorId`. */
  insert(view: { sessionId: number; userId: number; operatorId: number }): Promise<void>
  /**
   * The operator of view session `sessionId` and whether they remain active (not deleted, not
   * blocked, role at least operator); `null` when the session is not a view.
   */
  stateOf(sessionId: number): Promise<ViewAsState | null>
  /** Ends view session `sessionId`; the delete trigger signs it out and writes `VIEW_AS_ENDED`. */
  endSession(sessionId: number): Promise<void>
  /** Ends every view started by `operatorId`; the delete trigger signs each out and audits it. */
  endOfOperator(operatorId: number): Promise<void>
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
    async stateOf(sessionId) {
      const [row] = await sql<ViewAsState[]>`
        SELECT
          v.operator_id,
          (
            u.id IS NOT NULL
            AND u.deleted_at IS NULL
            AND u.blocked_at IS NULL
            AND u.role >= ${UserRole.OPERATOR}
          ) AS active
        FROM view_as_sessions v
        LEFT JOIN users u ON u.id = v.operator_id
        WHERE v.session_id = ${sessionId}
      `
      return row ?? null
    },
    async endSession(sessionId) {
      await sql`DELETE FROM view_as_sessions WHERE session_id = ${sessionId}`
    },
    async endOfOperator(operatorId) {
      await sql`DELETE FROM view_as_sessions WHERE operator_id = ${operatorId}`
    },
  }
}
