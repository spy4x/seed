/**
 * The SQL of blog upload tokens (`blog_upload_tokens`, docs/blog.md "Videos"): an operator lets a
 * script upload a post's video and Short, and nothing else. Minted and hashed like personal API
 * tokens (`mintApiToken` and `hashApiToken` with `BLOG_UPLOAD_TOKEN_PREFIX`), kept in a table
 * of their own. Every action writes an `auth_audits` row on the operator who made the token, in
 * the statement that acts.
 *
 * @module
 */
import type postgres from "postgres"
import type { BlogUploadToken } from "@domain/blog"
import { ADMIN_MIN_ROLE, AuthAuditEventType } from "@domain/identity"
import {
  API_TOKEN_USE_RESOLUTION_MS,
  type ApiTokenAuditRequest,
  auditRequest,
} from "@server/api-tokens/api-tokens.ts"

/** Why an upload token was revoked, as its audit row says it. */
export type BlogUploadTokenRevokeReason =
  /** An operator revoked it in the admin app; names the operator, as `operator:7`. */
  | `operator:${number}`
  /** Its maker changed the password. */
  | `password-change`
  /** Its maker reset a forgotten password. */
  | `password-reset`

/** Why a request with an upload token was refused, as its audit row says it. */
export type BlogUploadTokenRefusalReason = `revoked` | `expired`

/** The fields a new upload token row is written with. */
export interface BlogUploadTokenRowInput {
  id: string
  createdBy: number
  name: string
  hash: string
  expiresAt: Date
}

/** An upload token a request presented, and why it may not act now, if it may not. */
export interface FoundBlogUploadToken {
  token: { id: string; createdBy: number }
  refused: BlogUploadTokenRefusalReason | null
}

/** What {@link BlogUploadTokenRows.revokeOne} found. */
export type BlogUploadTokenRevokeOutcome = `revoked` | `already-revoked` | `not-found`

interface BlogUploadTokenRow {
  id: string
  name: string
  createdBy: number
  createdAt: Date
  expiresAt: Date
  lastUsedAt: Date | null
}

/** The operations on `blog_upload_tokens`, bound to one client or transaction. */
export interface BlogUploadTokenRows {
  /** Writes the token and its {@link AuthAuditEventType.BLOG_UPLOAD_TOKEN_CREATED} row. */
  create(input: BlogUploadTokenRowInput, request?: ApiTokenAuditRequest): Promise<BlogUploadToken>
  /** Every live upload token, of every operator: not revoked, not expired, newest first. */
  listLive(): Promise<BlogUploadToken[]>
  /**
   * Revokes token `tokenId` and writes its {@link AuthAuditEventType.BLOG_UPLOAD_TOKEN_REVOKED}
   * row, in one statement. An expired token can still be revoked.
   */
  revokeOne(
    tokenId: string,
    reason: BlogUploadTokenRevokeReason,
    request?: ApiTokenAuditRequest,
  ): Promise<BlogUploadTokenRevokeOutcome>
  /** Revokes every live token operator `userId` made, each with its audit row. Answers how many. */
  revokeAllOf(
    userId: number,
    reason: BlogUploadTokenRevokeReason,
    request?: ApiTokenAuditRequest,
  ): Promise<number>
  /**
   * The token whose hash is `hash`, while its maker's account is live, not blocked and still may
   * open the operator area; otherwise it answers as no token does. `refused` says why it may not
   * act now, when it was revoked or has expired.
   */
  find(hash: string): Promise<FoundBlogUploadToken | null>
  /**
   * Writes one `auth_audits` row of `eventType` for the maker of token `tokenId`, naming the token
   * and `detail` (`reason=expired`, `post=<id> kind=video`). Writes nothing when the row is gone.
   */
  audit(
    tokenId: string,
    eventType: AuthAuditEventType,
    detail: string | null,
    request?: ApiTokenAuditRequest,
  ): Promise<void>
  /** Records that token `tokenId` was used at `now`, at most every few minutes. */
  touch(tokenId: string, now?: Date): Promise<void>
}

/** Binds the upload token operations to `sql`, a client or a transaction. */
export function blogUploadTokenRows(sql: postgres.Sql): BlogUploadTokenRows {
  return {
    async create(input, request) {
      const { ip, userAgent } = auditRequest(request)
      const [row] = await sql<BlogUploadTokenRow[]>`
        WITH inserted AS (
          INSERT INTO blog_upload_tokens (id, name, token_hash, created_by, expires_at)
          VALUES (${input.id}, ${input.name}, ${input.hash}, ${input.createdBy}, ${input.expiresAt})
          RETURNING *
        ),
        audited AS (
          INSERT INTO auth_audits (user_id, event_type, identifier, ip, user_agent)
          SELECT created_by, ${AuthAuditEventType.BLOG_UPLOAD_TOKEN_CREATED},
            ${identifier(sql, null)}, ${ip}, ${userAgent}
          FROM inserted
        )
        SELECT id, name, created_by, created_at, expires_at, last_used_at FROM inserted
      `
      return toBlogUploadToken(row)
    },

    async listLive() {
      const rows = await sql<BlogUploadTokenRow[]>`
        SELECT id, name, created_by, created_at, expires_at, last_used_at
        FROM blog_upload_tokens
        WHERE revoked_at IS NULL AND expires_at > now()
        ORDER BY created_at DESC, id
      `
      return rows.map(toBlogUploadToken)
    },

    async revokeOne(tokenId, reason, request) {
      const { ip, userAgent } = auditRequest(request)
      const [{ found, revoked }] = await sql<{ found: number; revoked: number }[]>`
        WITH target AS (
          SELECT id FROM blog_upload_tokens WHERE id = ${tokenId}
        ),
        revoked AS (
          UPDATE blog_upload_tokens SET revoked_at = now()
          WHERE id = ${tokenId} AND revoked_at IS NULL
          RETURNING *
        ),
        audited AS (
          INSERT INTO auth_audits (user_id, event_type, identifier, ip, user_agent)
          SELECT created_by, ${AuthAuditEventType.BLOG_UPLOAD_TOKEN_REVOKED},
            ${identifier(sql, `reason=${reason}`)}, ${ip}, ${userAgent}
          FROM revoked
        )
        SELECT (SELECT count(*)::int FROM target) AS found,
          (SELECT count(*)::int FROM revoked) AS revoked
      `
      return revoked > 0 ? `revoked` : found > 0 ? `already-revoked` : `not-found`
    },

    async revokeAllOf(userId, reason, request) {
      const { ip, userAgent } = auditRequest(request)
      const [{ count }] = await sql<{ count: number }[]>`
        WITH revoked AS (
          UPDATE blog_upload_tokens SET revoked_at = now()
          WHERE created_by = ${userId} AND revoked_at IS NULL AND expires_at > now()
          RETURNING *
        ),
        audited AS (
          INSERT INTO auth_audits (user_id, event_type, identifier, ip, user_agent)
          SELECT created_by, ${AuthAuditEventType.BLOG_UPLOAD_TOKEN_REVOKED},
            ${identifier(sql, `reason=${reason}`)}, ${ip}, ${userAgent}
          FROM revoked
        )
        SELECT count(*)::int AS count FROM revoked
      `
      return count
    },

    async find(hash) {
      const [row] = await sql<
        { id: string; createdBy: number; refused: BlogUploadTokenRefusalReason | null }[]
      >`
        SELECT blog_upload_tokens.id, blog_upload_tokens.created_by,
          CASE
            WHEN blog_upload_tokens.revoked_at IS NOT NULL THEN 'revoked'
            WHEN blog_upload_tokens.expires_at <= now() THEN 'expired'
          END AS refused
        FROM blog_upload_tokens
        INNER JOIN users ON users.id = blog_upload_tokens.created_by
          AND users.deleted_at IS NULL AND users.blocked_at IS NULL
          AND users.role >= ${ADMIN_MIN_ROLE}
        WHERE blog_upload_tokens.token_hash = ${hash}
      `
      return row ? { token: { id: row.id, createdBy: row.createdBy }, refused: row.refused } : null
    },

    async audit(tokenId, eventType, detail, request) {
      const { ip, userAgent } = auditRequest(request)
      await sql`
        INSERT INTO auth_audits (user_id, event_type, identifier, ip, user_agent)
        SELECT created_by, ${eventType}, ${identifier(sql, detail)}, ${ip}, ${userAgent}
        FROM blog_upload_tokens
        WHERE id = ${tokenId}
      `
    },

    async touch(tokenId, now = new Date()) {
      await sql`
        UPDATE blog_upload_tokens SET last_used_at = ${now}
        WHERE id = ${tokenId}
          AND (last_used_at IS NULL
            OR last_used_at <= ${new Date(now.getTime() - API_TOKEN_USE_RESOLUTION_MS)})
      `
    },
  }
}

/**
 * The SQL expression of an upload token audit row's `identifier`, over one `blog_upload_tokens`
 * row: `<id>[ <detail>] name=<name>`. At most 180 characters, inside the column's 320.
 */
function identifier(
  sql: postgres.Sql,
  detail: string | null,
): postgres.PendingQuery<postgres.Row[]> {
  const detailPart = detail === null ? `` : ` ${detail}`
  return sql`id::text || ${detailPart}::text || ' name=' || name`
}

function toBlogUploadToken(row: BlogUploadTokenRow): BlogUploadToken {
  return {
    id: row.id,
    name: row.name,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
  }
}
