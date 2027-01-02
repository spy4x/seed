import type { Context } from "hono"
import type { RateLimitDecision } from "@spy4x/platform/rate-limit"
import {
  type AdminUserDetail,
  type AdminUserFilter,
  adminUserFilterQuery,
  type AdminUserListResponse,
  type AdminUserRow,
  AuthAuditEventType,
  canChangeRoles,
  type User,
  UserMFAStatus,
  UserRole,
} from "@domain/identity"
import { operatorIdentifier } from "@server/auth/admin-audit.ts"
import { roleChangeIdentifier } from "@server/auth/admin-users.ts"
import type { AppDbBase } from "@server/db/db-base.ts"
import { type AppAuthState, auditRow } from "./sign-in.ts"
import { telegramIdentifier } from "./telegram.ts"

/** What an operator may do to a person. */
export enum AdminActionKind {
  /** Refuse every sign-in and end every session, until unblocked. */
  Block = 1,
  Unblock = 2,
  /** End every session; the person may sign in again. */
  EndSessions = 3,
  /** End one session, named by `input.sessionId`. */
  EndSession = 4,
  /** Give the role `input.role`. Administrators only, to a role below their own. */
  ChangeRole = 5,
  /** Mail the "Forgot password" link to the person's password address. */
  SendPasswordReset = 6,
  /** Delete a guest account with everything in it, at once. Guests only. */
  DeleteGuest = 7,
  /** Unlink the person's Telegram account: its chat stops acting for them. */
  UnlinkTelegram = 8,
  /** Remove the person's profile picture; their initials show instead. */
  RemovePicture = 9,
  /** Remove a confirmed authenticator and end every session, including pending ones. */
  ResetTotp = 10,
}

/** What an action needs besides its kind: the session to end, or the role to give. */
export interface AdminActInput {
  sessionId?: number
  role?: UserRole
}

/** How an operator action ended. */
export enum AdminActOutcome {
  Done = 1,
  /** No live person has that id. */
  NotFound = 2,
  /** The operator named themselves. */
  Self = 3,
  /** The person's role is the operator's own or higher. */
  Outranked = 4,
  /**
   * A block of a blocked person, an unblock of one who is not, the role they already have, or an
   * unlink of a Telegram account that is not linked.
   */
  Unchanged = 5,
  /** A role change by anyone but an administrator. */
  NotAdministrator = 6,
  /** A role change to the operator's own role or higher. */
  RoleTooHigh = 7,
  /** The person has no live session with that id. */
  SessionNotFound = 8,
  /** The person has no password with an address, so no reset link can reach them. */
  NoPassword = 9,
  /**
   * The address has had its reset links for now: the same budget "Forgot password" spends, so no
   * one, operator or stranger, mails one inbox more often than it allows.
   */
  TooManyResets = 10,
  /** A guest delete of an account that is no guest. */
  NotGuest = 11,
}

/** What came of an operator action, and the person after it when it was done. */
export interface AdminActResult {
  outcome: AdminActOutcome
  user?: AdminUserRow
  /** The person's profile, when the action changed it: their open tabs are told to read it. */
  profile?: User
  retryAfterMs?: number
}

/** How many rows the CSV export reads from the database at a time. */
export const ADMIN_EXPORT_BATCH = 500

/** The operator area's reads and actions. Who may call them is the route's business. */
export interface AdminService {
  /** One page of people matching `filter`, newest first. */
  list(filter: AdminUserFilter): Promise<AdminUserListResponse>
  /** Everything the detail page shows, or `null` when there is no live person `userId`. */
  detail(userId: number): Promise<AdminUserDetail | null>
  /**
   * Does `action` to the person `targetId` on behalf of `actor`, with its audit row on the person
   * in the same transaction. An operator never acts on themselves or on a role at or above their
   * own; that is decided here, on rows locked for the transaction, not by the page.
   */
  act(
    c: Context,
    actor: { user: Pick<User, `id` | `role`>; tokenId?: string },
    targetId: number,
    action: AdminActionKind,
    input?: AdminActInput,
  ): Promise<AdminActResult>
  /**
   * Every person `filter` matches, on all its pages, in batches. The audit row on `actor`
   * is written before the first row is read, so an export that fails half-way is recorded too.
   */
  export(
    c: Context,
    actor: AppAuthState,
    filter: AdminUserFilter,
  ): Promise<AsyncIterable<AdminUserRow[]>>
}

/**
 * Locks the operator's row and the target's inside `tx`, and answers the target (`null` when no
 * live person has that id) and the role the operator has now. The rows are locked in id order so
 * two operators acting on each other wait instead of deadlocking. The role is read again under the
 * lock, so an operator lowered, blocked or deleted since the request began acts with what they
 * have now (a blocked or deleted one with nothing, the viewer's role).
 */
export async function lockOperatorAndTarget(
  tx: AppDbBase,
  operatorId: number,
  targetId: number,
): Promise<{ target: { role: UserRole; blocked: boolean } | null; operatorRole: UserRole }> {
  const [first, second] = [operatorId, targetId].sort((a, b) => a - b)
  const locked = new Map([
    [first, await tx.admin.lockTarget(first)],
    [second, await tx.admin.lockTarget(second)],
  ])
  const self = locked.get(operatorId)
  return {
    target: locked.get(targetId) ?? null,
    operatorRole: self && !self.blocked ? self.role : UserRole.VIEWER,
  }
}

/**
 * The `identifier` of an export's audit row: the operator and the filter as its query string,
 * without the page, such as `operator:7 q=ada&role=2`. Cut to the column's 320 characters.
 */
export function exportIdentifier(operatorId: number, filter: AdminUserFilter): string {
  const query = adminUserFilterQuery({ ...filter, page: 1 })
  const text = query ? `${operatorIdentifier(operatorId)} ${query}` : operatorIdentifier(operatorId)
  return text.slice(0, 320)
}

/** Builds the operator area's service over the app's database. */
export function createAdmin(
  { db, pageSize, resetByAddress, now = () => new Date() }: {
    db: AppDbBase
    pageSize: number
    /**
     * Spends one of the address's reset links: the address's total, which "Forgot password" spends
     * too (`createAuthRateLimits().resetByAddress`). It throws when its store fails, so no link leaves.
     */
    resetByAddress(email: string): Promise<RateLimitDecision>
    now?: () => Date
  },
): AdminService {
  return {
    async list(filter) {
      const { users, total } = await db.admin.list(filter, pageSize)
      return { users, total, page: filter.page, pageSize }
    },

    async detail(userId) {
      const user = await db.admin.find(userId)
      if (!user) return null
      const sessions = await db.sessionStore.listForUser(userId, now())
      const parts = await db.admin.parts(userId)
      return {
        user,
        sessions: sessions.map((session) => ({
          id: session.id,
          deviceName: session.deviceName,
          ipHint: session.ipHint,
          createdAt: session.createdAt.toISOString(),
          lastUsedAt: session.lastUsedAt.toISOString(),
        })),
        ...parts,
      }
    },

    async act(c, actor, targetId, action, input = {}) {
      if (targetId === actor.user.id) return { outcome: AdminActOutcome.Self }
      if (action === AdminActionKind.ChangeRole) {
        if (!canChangeRoles(actor.user.role)) return { outcome: AdminActOutcome.NotAdministrator }
        if (input.role === undefined || input.role >= actor.user.role) {
          return { outcome: AdminActOutcome.RoleTooHigh }
        }
      }
      let retryAfterMs: number | undefined
      let profile: User | undefined
      const outcome = await db.begin(async (tx) => {
        const { target, operatorRole: actorRole } = await lockOperatorAndTarget(
          tx,
          actor.user.id,
          targetId,
        )
        if (!target) return AdminActOutcome.NotFound
        if (target.role >= actorRole) return AdminActOutcome.Outranked
        // An operator may give a token less authority than the locked account has.
        if (actor.tokenId && target.role >= actor.user.role) return AdminActOutcome.Outranked
        if (action === AdminActionKind.ChangeRole) {
          if (!canChangeRoles(actorRole)) return AdminActOutcome.NotAdministrator
          if (input.role! >= actorRole) return AdminActOutcome.RoleTooHigh
        }
        const identifier = operatorIdentifier(actor.user.id)
        switch (action) {
          case AdminActionKind.Block:
            if (target.blocked) return AdminActOutcome.Unchanged
            await tx.admin.setBlocked(targetId, now())
            await tx.sessionStore.signOutUser(targetId, null)
            await tx.viewAs.endOfOperator(targetId)
            // Its devices stop getting the account's notifications too.
            await tx.pushTokens.removeAllOf(targetId)
            await tx.telegram.dropPending(targetId)
            await tx.authAudit.insert(
              auditRow(c, targetId, AuthAuditEventType.USER_BLOCKED, identifier),
            )
            break
          case AdminActionKind.Unblock:
            if (!target.blocked) return AdminActOutcome.Unchanged
            await tx.admin.setBlocked(targetId, null)
            await tx.authAudit.insert(
              auditRow(c, targetId, AuthAuditEventType.USER_UNBLOCKED, identifier),
            )
            break
          case AdminActionKind.EndSessions:
          case AdminActionKind.ResetTotp: {
            const reset = action === AdminActionKind.ResetTotp
            if (reset) {
              if (!(await tx.userTotp.deleteConfirmed(targetId))) return AdminActOutcome.Unchanged
              await tx.user.updateOne({
                id: targetId,
                data: { mfa: UserMFAStatus.NOT_CONFIGURED },
              })
            }
            await tx.sessionStore.signOutUser(targetId, null)
            await tx.viewAs.endOfOperator(targetId)
            // Its devices stop getting the account's notifications too.
            await tx.pushTokens.removeAllOf(targetId)
            // A "Link" press prepared with an ended session must not link Telegram later.
            await tx.telegram.dropPending(targetId)
            if (reset) {
              const change = AuthAuditEventType.SIGN_IN_METHOD_UNLINKED
              await tx.authAudit.insert(auditRow(c, targetId, change, `${identifier} TOTP`))
              await tx.signInMethodMail.queue(targetId, change, "TOTP")
            } else {
              await tx.authAudit.insert(
                auditRow(c, targetId, AuthAuditEventType.SESSIONS_ENDED, identifier),
              )
            }
            break
          }
          case AdminActionKind.EndSession: {
            const sessionId = input.sessionId
            if (sessionId === undefined) return AdminActOutcome.SessionNotFound
            if (!(await tx.sessionStore.deleteForUser(targetId, sessionId))) {
              return AdminActOutcome.SessionNotFound
            }
            await tx.pushTokens.removeOfSession(targetId, sessionId)
            await tx.authAudit.insert(
              auditRow(
                c,
                targetId,
                AuthAuditEventType.SESSIONS_ENDED,
                `${identifier} session ${sessionId}`,
              ),
            )
            break
          }
          case AdminActionKind.ChangeRole: {
            // Checked above, on the locked row: an administrator, giving a role below their own.
            const role = input.role!
            if (target.role === role) return AdminActOutcome.Unchanged
            await tx.admin.setRole(targetId, role)
            if (role < UserRole.OPERATOR) await tx.viewAs.endOfOperator(targetId)
            await tx.authAudit.insert(
              auditRow(
                c,
                targetId,
                AuthAuditEventType.USER_ROLE_CHANGED,
                roleChangeIdentifier(identifier, target.role, role),
              ),
            )
            break
          }
          case AdminActionKind.SendPasswordReset: {
            const email = await tx.admin.resetAddress(targetId)
            if (email === null) return AdminActOutcome.NoPassword
            const decision = await resetByAddress(email)
            if (!decision.allowed) {
              retryAfterMs = decision.retryAfterMs
              return AdminActOutcome.TooManyResets
            }
            // The same request "Forgot password" queues: the worker issues the code and mails it.
            await tx.admin.queuePasswordReset(email)
            await tx.authAudit.insert(
              auditRow(
                c,
                targetId,
                AuthAuditEventType.PASSWORD_RESET_SENT,
                actor.tokenId
                  ? `${identifier} token=${actor.tokenId} request=${c.get(`requestId`)}`
                  : identifier,
              ),
            )
            break
          }
          case AdminActionKind.UnlinkTelegram: {
            // Also with no chat linked: returning Unchanged still commits, so the drop stays.
            await tx.telegram.dropPending(targetId)
            const telegramUserId = await tx.telegram.unlink(targetId)
            if (telegramUserId === null) return AdminActOutcome.Unchanged
            await tx.authAudit.insert(
              auditRow(
                c,
                targetId,
                AuthAuditEventType.TELEGRAM_UNLINKED,
                `${identifier} ${telegramIdentifier(telegramUserId)}`,
              ),
            )
            break
          }
          case AdminActionKind.RemovePicture: {
            // The `users` trigger queues the object; the worker deletes it from the store.
            const removed = await tx.pictures.set(targetId, null)
            if (!removed?.previous) return AdminActOutcome.Unchanged
            profile = removed.user
            await tx.authAudit.insert(
              auditRow(c, targetId, AuthAuditEventType.PICTURE_REMOVED_BY_OPERATOR, identifier),
            )
            break
          }
          case AdminActionKind.DeleteGuest:
            // Only a guest: a full account goes through its owner's delete and its grace period.
            if (!(await tx.guests.delete(targetId))) return AdminActOutcome.NotGuest
            await tx.authAudit.insert(
              auditRow(
                c,
                actor.user.id,
                AuthAuditEventType.GUEST_DELETED_BY_OPERATOR,
                `user:${targetId}`,
              ),
            )
            break
        }
        return AdminActOutcome.Done
      })
      if (outcome === AdminActOutcome.TooManyResets) return { outcome, retryAfterMs }
      if (outcome !== AdminActOutcome.Done) return { outcome }
      return { outcome, user: (await db.admin.find(targetId)) ?? undefined, profile }
    },

    async export(c, actor, filter) {
      await db.authAudit.insert(
        auditRow(
          c,
          actor.user.id,
          AuthAuditEventType.USERS_EXPORTED,
          exportIdentifier(actor.user.id, filter),
        ),
      )
      return db.admin.export(filter, ADMIN_EXPORT_BATCH)
    },
  }
}
