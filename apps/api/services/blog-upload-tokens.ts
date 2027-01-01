import type { Context } from "hono"
import {
  BLOG_UPLOAD_TOKEN_PREFIX,
  type BlogUploadToken,
  type BlogUploadTokenCreateRequest,
  type BlogUploadTokenCreateResponse,
  BlogVideoError,
} from "@domain/blog"
import { AuthAuditEventType } from "@domain/identity"
import { apiTokenExpiresAt } from "@domain/api-tokens"
import { hashApiToken, mintApiToken } from "@server/api-tokens/api-tokens.ts"
import type { BlogUploadTokenRefusalReason } from "@server/blog/upload-tokens.ts"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import type { AppDbBase } from "@server/db/db-base.ts"
import { type ApiTokensOptions, PASSWORD_NOT_SET_MESSAGE, requestOf } from "./api-tokens.ts"

/** Options for {@link createBlogUploadTokens}: the personal tokens' own, with the same meaning. */
export type BlogUploadTokensOptions =
  & Pick<
    ApiTokensOptions,
    `key` | `checkPassword` | `countPasswordCheck` | `mayAuditRefusal` | `logError` | `now`
  >
  & { db: AppDbBase }

/** An upload token that may act now. */
export interface LiveBlogUploadToken {
  id: string
  /** The operator who made it. */
  createdBy: number
}

/** The upload token operations the routes call (docs/blog.md, "Videos"). */
export interface BlogUploadTokens {
  /** Every live upload token, of every operator, newest first. Never a secret or a hash. */
  list(): Promise<BlogUploadToken[]>
  /**
   * Creates a token made by operator `userId`, with its audit row, and returns it with the secret,
   * which is never available again. Throws `PASSWORD_INVALID` unless `request.password` is the
   * operator's current password, which a stolen session does not have.
   */
  create(
    c: Context,
    userId: number,
    request: BlogUploadTokenCreateRequest,
  ): Promise<BlogUploadTokenCreateResponse>
  /**
   * Revokes token `tokenId` for operator `operatorId`, with its audit row. Throws
   * `TOKEN_NOT_FOUND` or `TOKEN_ALREADY_REVOKED`.
   */
  revoke(c: Context, operatorId: number, tokenId: string): Promise<void>
  /**
   * The upload token `presented` names, when it may act now; `null` for anything else, a personal
   * API token included. Reads Postgres on every call. Records the use at most every few minutes.
   * A revoked or expired token is audited as refused; a token nobody has leaves no row.
   */
  authenticate(c: Context, presented: string | undefined): Promise<LiveBlogUploadToken | null>
}

/** Builds the upload token operations over `options.db`. */
export function createBlogUploadTokens(
  {
    db,
    key,
    checkPassword,
    countPasswordCheck,
    mayAuditRefusal,
    logError,
    now = () => new Date(),
  }: BlogUploadTokensOptions,
): BlogUploadTokens {
  async function auditRefusal(
    c: Context,
    tokenId: string,
    reason: BlogUploadTokenRefusalReason,
  ): Promise<void> {
    try {
      if (!(await mayAuditRefusal(`${tokenId}:${reason}`))) return
      await db.blogUploadTokens.audit(
        tokenId,
        AuthAuditEventType.BLOG_UPLOAD_TOKEN_REFUSED,
        `reason=${reason}`,
        requestOf(c),
      )
    } catch (error) {
      // An audit row is a record, never a reason to answer the refusal differently.
      logError(`error: cannot record that a blog upload token was refused`, error)
    }
  }

  return {
    list: () => db.blogUploadTokens.listLive(),

    async create(c, userId, { password, name, expiresInDays }) {
      const { secret, hash } = await mintApiToken(key, BLOG_UPLOAD_TOKEN_PREFIX)
      const run = () =>
        db.begin(async (tx) => {
          // Under the lock a password change and a reset take, as a personal token's create is:
          // the create commits before their revoke runs, or reads the new password and is refused.
          await tx.lockUser(userId)
          const valid = await checkPassword(tx, userId, password)
          if (valid === null) return { refused: `PASSWORD_NOT_SET` as const }
          if (!valid) return { refused: `PASSWORD_INVALID` as const }
          const created = await tx.blogUploadTokens.create(
            {
              id: uuidV7(),
              createdBy: userId,
              name,
              hash,
              expiresAt: apiTokenExpiresAt(now(), expiresInDays)!,
            },
            requestOf(c),
          )
          return { created }
        })
      const held: { outcome?: Awaited<ReturnType<typeof run>> } = {}
      await countPasswordCheck(userId, async () => {
        const outcome = held.outcome = await run()
        const refused = `refused` in outcome ? outcome.refused : null
        return refused === `PASSWORD_INVALID` ? false : refused === `PASSWORD_NOT_SET` ? null : true
      })
      const outcome = held.outcome!
      if (`refused` in outcome) {
        throw new BlogVideoError(
          `PASSWORD_INVALID`,
          outcome.refused === `PASSWORD_NOT_SET`
            ? PASSWORD_NOT_SET_MESSAGE
            : `The password is incorrect`,
        )
      }
      return { token: outcome.created, secret }
    },

    async revoke(c, operatorId, tokenId) {
      const outcome = await db.blogUploadTokens.revokeOne(
        tokenId,
        `operator:${operatorId}`,
        requestOf(c),
      )
      if (outcome === `not-found`) {
        throw new BlogVideoError(`TOKEN_NOT_FOUND`, `Upload token not found`)
      }
      if (outcome === `already-revoked`) {
        throw new BlogVideoError(`TOKEN_ALREADY_REVOKED`, `This upload token was already revoked`)
      }
    },

    async authenticate(c, presented) {
      if (presented === undefined) return null
      const hash = await hashApiToken(presented, key, BLOG_UPLOAD_TOKEN_PREFIX)
      if (hash === null) return null
      const found = await db.blogUploadTokens.find(hash)
      if (!found) return null
      if (found.refused) {
        await auditRefusal(c, found.token.id, found.refused)
        return null
      }
      try {
        await db.blogUploadTokens.touch(found.token.id, now())
      } catch (error) {
        // The time shown is a record, never a reason to refuse the request.
        logError(`error: cannot record that a blog upload token was used`, error)
      }
      return found.token
    },
  }
}
