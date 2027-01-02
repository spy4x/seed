/**
 * "View as": an operator reads the product as one person, to see what they see. The view is
 * a session of the person's, created here and marked in `view_as_sessions`, that reads and never
 * writes: the command bus (`refuseViewOnly`) and the REST middleware (`refuseViewWrites`) refuse
 * its writes with `VIEW_ONLY`. It lasts {@link VIEW_AS_MINUTES} and use never extends it (a trigger
 * on `auth_sessions` keeps its expiry). Every way it ends writes one `VIEW_AS_ENDED` row, from a
 * trigger on `view_as_sessions`.
 *
 * @module
 */

import type { Context } from "hono"
import { SecondFactorStatus } from "@spy4x/server/sign-in"
import { AuthAuditEventType, UserRole } from "@domain/identity"
import { operatorIdentifier } from "@server/auth/admin-audit.ts"
import { lockOperatorAndTarget } from "./admin.ts"
import type { SignInParts } from "./sign-in-parts.ts"

/** How long a view lasts, in minutes. Use never extends it. */
export const VIEW_AS_MINUTES = 30

/** Why a view could not start. */
export type ViewAsRefusal =
  /** The operator asked to view themself. */
  | "SELF"
  /** The caller has no operator role now, or is blocked or deleted. */
  | "NOT_OPERATOR"
  /** No live person has that id, or they wait to be deleted, or they have no sign-in key. */
  | "NOT_FOUND"
  /** The person has an operator role: an operator never reads as another. */
  | "OPERATOR_TARGET"
  /** The person is blocked. */
  | "BLOCKED"

/** Thrown by `startViewAs` when the view may not start; nothing was written. */
export class ViewAsError extends Error {
  constructor(readonly code: ViewAsRefusal) {
    super(`view as refused: ${code}`)
    this.name = "ViewAsError"
  }
}

/** The view-as operations the routes call. */
export interface ViewAsOperations {
  /** The operator's display name for a view-only session, if available. */
  viewAsOperatorName(operatorId: number): Promise<string | null>
  /**
   * Starts a view of person `userId` by operator `operatorId`, in one transaction: the session,
   * its `view_as_sessions` row and a `VIEW_AS_STARTED` row on the person's trail naming the
   * operator. Returns the session and the cookie value to set. Throws {@link ViewAsError}.
   */
  startViewAs(
    c: Context,
    operatorId: number,
    userId: number,
  ): Promise<Awaited<ReturnType<ReturnType<SignInParts[`sessionsOver`]>[`create`]>>>
  /** Sets the app's cookies only for a live session still marked as a view. */
  openViewAs(c: Context, cookieValue: string): Promise<boolean>
}

/** The view-as operations over `createSignIn`'s parts. */
export function createViewAsOperations(own: SignInParts): ViewAsOperations {
  return {
    async viewAsOperatorName(operatorId) {
      const operator = await own.db.user.findOne({ id: operatorId })
      return [operator?.firstName?.trim(), operator?.lastName?.trim()].filter(Boolean).join(` `) ||
        null
    },

    async openViewAs(c, cookieValue) {
      const sessions = own.sessionsOver(own.db.sessionStore, VIEW_AS_MINUTES)
      const valid = await sessions.validate(cookieValue)
      if (!valid) return false
      const view = await own.db.viewAs.stateOf(valid.session.id)
      if (!view) return false
      if (!view.active) {
        await own.db.viewAs.endSession(valid.session.id)
        return false
      }
      await own.cookie.set(c, valid.session, cookieValue)
      return true
    },

    async startViewAs(c, operatorId, userId) {
      if (operatorId === userId) throw new ViewAsError(`SELF`)
      return await own.db.begin(async (tx) => {
        const { target, operatorRole } = await lockOperatorAndTarget(tx, operatorId, userId)
        if (operatorRole < UserRole.OPERATOR) throw new ViewAsError(`NOT_OPERATOR`)
        if (!target) throw new ViewAsError(`NOT_FOUND`)
        if (target.role >= UserRole.OPERATOR) throw new ViewAsError(`OPERATOR_TARGET`)
        if (target.blocked) throw new ViewAsError(`BLOCKED`)
        const keyId = await tx.viewAs.firstKeyOf(userId)
        if (keyId === null) throw new ViewAsError(`NOT_FOUND`)
        // The operator is signed in with their own second factor; the view never asks the person's.
        const started = await own.sessionsOver(tx.sessionStore, VIEW_AS_MINUTES).create(
          { userId, keyId, secondFactor: SecondFactorStatus.Completed },
          own.deviceOf(c),
        )
        await tx.viewAs.insert({ sessionId: started.session.id, userId, operatorId })
        await tx.authAudit.insert(
          own.auditRow(
            c,
            userId,
            AuthAuditEventType.VIEW_AS_STARTED,
            operatorIdentifier(operatorId),
          ),
        )
        return started
      })
    },
  }
}
