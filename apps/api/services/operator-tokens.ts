import type { Context } from "hono"
import {
  OPERATOR_TOKEN_PREFIX,
  type OperatorToken,
  type OperatorTokenCreateRequest,
  type OperatorTokenCreateResponse,
  OperatorTokenError,
} from "@domain/operator-tokens"
import { AuthAuditEventType } from "@domain/identity"
import { apiTokenExpiresAt } from "@domain/api-tokens"
import { hashApiToken, mintApiToken } from "@server/api-tokens/api-tokens.ts"
import type {
  FoundOperatorToken,
  OperatorTokenRefusalReason,
} from "@server/api-tokens/operator-tokens.ts"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import type { BlogUploadTokensOptions } from "./blog-upload-tokens.ts"
import { PASSWORD_NOT_SET_MESSAGE, requestOf } from "./api-tokens.ts"

/** Options for {@link createOperatorTokens}: the upload tokens' own, with the same meaning. */
export type OperatorTokensOptions = BlogUploadTokensOptions

/** The operator token operations the routes, and later the operator MCP server, call. */
export interface OperatorTokens {
  /** Every live operator token, of every operator, newest first. Never a secret or a hash. */
  list(): Promise<OperatorToken[]>
  /**
   * Creates a token made by operator `userId`, with its audit row, and returns it with the secret,
   * which is never available again. Throws `PASSWORD_INVALID` unless `request.password` is the
   * operator's current password, which a stolen session does not have, and `ROLE_TOO_HIGH` when
   * `request.role` is above the operator's current role.
   */
  create(
    c: Context,
    userId: number,
    request: OperatorTokenCreateRequest,
  ): Promise<OperatorTokenCreateResponse>
  /**
   * Revokes token `tokenId` for operator `operatorId`, with its audit row. Throws
   * `TOKEN_NOT_FOUND` or `TOKEN_ALREADY_REVOKED`.
   */
  revoke(c: Context, operatorId: number, tokenId: string): Promise<void>
  /**
   * The operator token `presented` names, and why it may not act now, if it may not; `null` for a
   * token nobody has, one whose maker is deleted, or anything that is no operator token (a
   * personal or an upload token, a malformed value), which is answered without a query. Reads
   * Postgres on every call and caches nothing. A refusal writes an
   * {@link AuthAuditEventType.OPERATOR_TOKEN_REFUSED} row; a token that may act has its use
   * recorded, at most every few minutes.
   */
  lookup(c: Context, presented: string | undefined): Promise<FoundOperatorToken | null>
}

/** Builds the operator token operations over `options.db`. Copied from the upload tokens'. */
export function createOperatorTokens(
  {
    db,
    key,
    checkPassword,
    countPasswordCheck,
    mayAuditRefusal,
    logError,
    now = () => new Date(),
  }: OperatorTokensOptions,
): OperatorTokens {
  async function auditRefusal(
    c: Context,
    tokenId: string,
    reason: OperatorTokenRefusalReason,
  ): Promise<void> {
    try {
      if (!(await mayAuditRefusal(`${tokenId}:${reason}`))) return
      await db.operatorTokens.audit(
        tokenId,
        AuthAuditEventType.OPERATOR_TOKEN_REFUSED,
        `reason=${reason}`,
        requestOf(c),
      )
    } catch (error) {
      // An audit row is a record, never a reason to answer the refusal differently.
      logError(`error: cannot record that an operator token was refused`, error)
    }
  }

  return {
    list: () => db.operatorTokens.listLive(),

    async create(c, userId, { password, name, role, access, expiresInDays }) {
      const { secret, hash } = await mintApiToken(key, OPERATOR_TOKEN_PREFIX)
      const run = () =>
        db.begin(async (tx) => {
          // Under the lock a password change and a reset take, as an upload token's create is: the
          // create commits before their revoke runs, or reads the new password and is refused.
          await tx.lockUser(userId)
          const valid = await checkPassword(tx, userId, password)
          if (valid === null) return { refused: `PASSWORD_NOT_SET` as const }
          if (!valid) return { refused: `PASSWORD_INVALID` as const }
          const created = await tx.operatorTokens.create(
            {
              id: uuidV7(),
              createdBy: userId,
              name,
              hash,
              role,
              access,
              expiresAt: apiTokenExpiresAt(now(), expiresInDays)!,
            },
            requestOf(c),
          )
          return created ? { created } : { refused: `ROLE_TOO_HIGH` as const }
        })
      const held: { outcome?: Awaited<ReturnType<typeof run>> } = {}
      await countPasswordCheck(userId, async () => {
        const outcome = held.outcome = await run()
        const refused = `refused` in outcome ? outcome.refused : null
        return refused === `PASSWORD_INVALID` ? false : refused === `PASSWORD_NOT_SET` ? null : true
      })
      const outcome = held.outcome!
      if (!(`refused` in outcome)) return { token: outcome.created, secret }
      if (outcome.refused === `ROLE_TOO_HIGH`) {
        throw new OperatorTokenError(
          `ROLE_TOO_HIGH`,
          `A token's role can be no higher than your own`,
        )
      }
      throw new OperatorTokenError(
        `PASSWORD_INVALID`,
        outcome.refused === `PASSWORD_NOT_SET`
          ? PASSWORD_NOT_SET_MESSAGE
          : `The password is incorrect`,
      )
    },

    async revoke(c, operatorId, tokenId) {
      const outcome = await db.operatorTokens.revokeOne(
        tokenId,
        `operator:${operatorId}`,
        requestOf(c),
      )
      if (outcome === `not-found`) {
        throw new OperatorTokenError(`TOKEN_NOT_FOUND`, `Operator token not found`)
      }
      if (outcome === `already-revoked`) {
        throw new OperatorTokenError(
          `TOKEN_ALREADY_REVOKED`,
          `This operator token was already revoked`,
        )
      }
    },

    async lookup(c, presented) {
      if (presented === undefined) return null
      const hash = await hashApiToken(presented, key, OPERATOR_TOKEN_PREFIX)
      if (hash === null) return null
      const found = await db.operatorTokens.find(hash)
      if (!found) return null
      if (found.refused) {
        await auditRefusal(c, found.token.id, found.refused)
        return found
      }
      try {
        await db.operatorTokens.touch(found.token.id, now())
      } catch (error) {
        // The time shown is a record, never a reason to refuse the request.
        logError(`error: cannot record that an operator token was used`, error)
      }
      return found
    },
  }
}
