/**
 * The SQL of operator tokens (`operator_tokens`, docs/operator-access.md "Operator tokens"): an
 * operator lets an agent act in the operator area with a role no higher than their own. Minted
 * and hashed like personal API tokens (`mintApiToken` and `hashApiToken` with
 * `OPERATOR_TOKEN_PREFIX`), kept in a table of their own. Every action writes an `auth_audits` row
 * on the operator who made the token, in the statement that acts. Copied from the blog upload
 * tokens (`@server/blog/upload-tokens.ts`).
 *
 * @module
 */
import type postgres from "postgres"
import type { ApiTokenAccess } from "@domain/api-tokens"
import { ADMIN_MIN_ROLE, AuthAuditEventType, USER_ROLE_NAMES, UserRole } from "@domain/identity"
import type { OperatorToken } from "@domain/operator-tokens"
import {
  API_TOKEN_USE_RESOLUTION_MS,
  type ApiTokenAuditRequest,
  auditRequest,
} from "./api-tokens.ts"

/** Why an operator token was revoked, as its audit row says it. */
export type OperatorTokenRevokeReason =
  /** An operator revoked it; names the operator, as `operator:7`. */
  | `operator:${number}`
  /** Its maker changed the password. */
  | `password-change`
  /** Its maker reset a forgotten password. */
  | `password-reset`

/**
 * Why a request with an operator token was refused, as its audit row says it, checked in this
 * order: `revoked`, `expired`, `blocked` (its maker is blocked), `role` (its maker's role is now
 * below the token's or below operator).
 */
export type OperatorTokenRefusalReason = `revoked` | `expired` | `blocked` | `role`

/** The fields a new operator token row is written with. */
export interface OperatorTokenRowInput {
  id: string
  createdBy: number
  name: string
  hash: string
  role: UserRole
  access: ApiTokenAccess
  expiresAt: Date
}

/** What an operator token acts as: what a later request needs to know about it. */
export interface OperatorTokenIdentity {
  id: string
  /** The operator who made it. */
  createdBy: number
  role: UserRole
  access: ApiTokenAccess
  name: string
}

/** An operator token a request presented, and why it may not act now, if it may not. */
export interface FoundOperatorToken {
  token: OperatorTokenIdentity
  refused: OperatorTokenRefusalReason | null
}

/** What {@link OperatorTokenRows.revokeOne} found. */
export type OperatorTokenRevokeOutcome = `revoked` | `already-revoked` | `not-found`

interface OperatorTokenRow {
  id: string
  name: string
  role: UserRole
  access: ApiTokenAccess
  createdBy: number
  createdAt: Date
  expiresAt: Date
  lastUsedAt: Date | null
}

/** The operations on `operator_tokens`, bound to one client or transaction. */
export interface OperatorTokenRows {
  /**
   * Writes the token and its {@link AuthAuditEventType.OPERATOR_TOKEN_CREATED} row, unless its
   * maker's current role is below `input.role` or below operator: then `null`, and no row of
   * either kind.
   */
  create(
    input: OperatorTokenRowInput,
    request?: ApiTokenAuditRequest,
  ): Promise<OperatorToken | null>
  /** Every live operator token, of every operator: not revoked, not expired, newest first. */
  listLive(): Promise<OperatorToken[]>
  /**
   * Revokes token `tokenId` and writes its {@link AuthAuditEventType.OPERATOR_TOKEN_REVOKED} row,
   * in one statement. An expired token can still be revoked.
   */
  revokeOne(
    tokenId: string,
    reason: OperatorTokenRevokeReason,
    request?: ApiTokenAuditRequest,
  ): Promise<OperatorTokenRevokeOutcome>
  /** Revokes every live token operator `userId` made, each with its audit row. Answers how many. */
  revokeAllOf(
    userId: number,
    reason: OperatorTokenRevokeReason,
    request?: ApiTokenAuditRequest,
  ): Promise<number>
  /**
   * The token whose hash is `hash`, while its maker's account is not deleted; otherwise it answers
   * as no token does. `refused` says why it may not act now ({@link OperatorTokenRefusalReason}).
   */
  find(hash: string): Promise<FoundOperatorToken | null>
  /**
   * Writes one `auth_audits` row of `eventType` for the maker of token `tokenId`, naming the token
   * and `detail` (`reason=expired`). Writes nothing when the row is gone.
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

/** Binds the operator token operations to `sql`, a client or a transaction. */
export function operatorTokenRows(sql: postgres.Sql): OperatorTokenRows {
  return {
    async create(input, request) {
      const { ip, userAgent } = auditRequest(request)
      const [row] = await sql<OperatorTokenRow[]>`
        WITH maker AS (
          SELECT id FROM users
          WHERE id = ${input.createdBy} AND deleted_at IS NULL
            AND role >= ${input.role}::int2 AND role >= ${ADMIN_MIN_ROLE}::int2
        ),
        inserted AS (
          INSERT INTO operator_tokens
            (id, name, token_hash, created_by, role, access, expires_at)
          SELECT ${input.id}::uuid, ${input.name}::text, ${input.hash}::text, maker.id,
            ${input.role}::int2, ${input.access}::int2, ${input.expiresAt}::timestamptz
          FROM maker
          RETURNING *
        ),
        audited AS (
          INSERT INTO auth_audits (user_id, event_type, identifier, ip, user_agent)
          SELECT created_by, ${AuthAuditEventType.OPERATOR_TOKEN_CREATED},
            ${identifier(sql, null)}, ${ip}, ${userAgent}
          FROM inserted
        )
        SELECT id, name, role, access, created_by, created_at, expires_at, last_used_at
        FROM inserted
      `
      return row ? toOperatorToken(row) : null
    },

    async listLive() {
      const rows = await sql<OperatorTokenRow[]>`
        SELECT id, name, role, access, created_by, created_at, expires_at, last_used_at
        FROM operator_tokens
        WHERE revoked_at IS NULL AND expires_at > now()
        ORDER BY created_at DESC, id
      `
      return rows.map(toOperatorToken)
    },

    async revokeOne(tokenId, reason, request) {
      const { ip, userAgent } = auditRequest(request)
      const [{ found, revoked }] = await sql<{ found: number; revoked: number }[]>`
        WITH target AS (
          SELECT id FROM operator_tokens WHERE id = ${tokenId}
        ),
        revoked AS (
          UPDATE operator_tokens SET revoked_at = now()
          WHERE id = ${tokenId} AND revoked_at IS NULL
          RETURNING *
        ),
        audited AS (
          INSERT INTO auth_audits (user_id, event_type, identifier, ip, user_agent)
          SELECT created_by, ${AuthAuditEventType.OPERATOR_TOKEN_REVOKED},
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
          UPDATE operator_tokens SET revoked_at = now()
          WHERE created_by = ${userId} AND revoked_at IS NULL AND expires_at > now()
          RETURNING *
        ),
        audited AS (
          INSERT INTO auth_audits (user_id, event_type, identifier, ip, user_agent)
          SELECT created_by, ${AuthAuditEventType.OPERATOR_TOKEN_REVOKED},
            ${identifier(sql, `reason=${reason}`)}, ${ip}, ${userAgent}
          FROM revoked
        )
        SELECT count(*)::int AS count FROM revoked
      `
      return count
    },

    async find(hash) {
      const [row] = await sql<
        (OperatorTokenIdentity & { refused: OperatorTokenRefusalReason | null })[]
      >`
        SELECT operator_tokens.id, operator_tokens.created_by, operator_tokens.role,
          operator_tokens.access, operator_tokens.name,
          CASE
            WHEN operator_tokens.revoked_at IS NOT NULL THEN 'revoked'
            WHEN operator_tokens.expires_at <= now() THEN 'expired'
            WHEN users.blocked_at IS NOT NULL THEN 'blocked'
            WHEN users.role < operator_tokens.role OR users.role < ${ADMIN_MIN_ROLE} THEN 'role'
          END AS refused
        FROM operator_tokens
        INNER JOIN users ON users.id = operator_tokens.created_by AND users.deleted_at IS NULL
        WHERE operator_tokens.token_hash = ${hash}
      `
      if (!row) return null
      const { refused, ...token } = row
      return { token, refused }
    },

    async audit(tokenId, eventType, detail, request) {
      const { ip, userAgent } = auditRequest(request)
      await sql`
        INSERT INTO auth_audits (user_id, event_type, identifier, ip, user_agent)
        SELECT created_by, ${eventType}, ${identifier(sql, detail)}, ${ip}, ${userAgent}
        FROM operator_tokens
        WHERE id = ${tokenId}
      `
    },

    async touch(tokenId, now = new Date()) {
      await sql`
        UPDATE operator_tokens SET last_used_at = ${now}
        WHERE id = ${tokenId}
          AND (last_used_at IS NULL
            OR last_used_at <= ${new Date(now.getTime() - API_TOKEN_USE_RESOLUTION_MS)})
      `
    },
  }
}

/**
 * The SQL expression of an operator token audit row's `identifier`, over one `operator_tokens`
 * row: `<id>[ <detail>] role=<role name> access=<read|write> name=<name>`. At most 220
 * characters, inside the column's 320.
 */
function identifier(
  sql: postgres.Sql,
  detail: string | null,
): postgres.PendingQuery<postgres.Row[]> {
  const detailPart = detail === null ? `` : ` ${detail}`
  return sql`id::text || ${detailPart}::text
    || ' role=' || CASE role
      WHEN ${UserRole.OPERATOR} THEN ${USER_ROLE_NAMES[UserRole.OPERATOR]}::text
      WHEN ${UserRole.SUPERVISOR} THEN ${USER_ROLE_NAMES[UserRole.SUPERVISOR]}::text
      ELSE ${USER_ROLE_NAMES[UserRole.ADMIN]}::text
    END
    || ' access=' || CASE access WHEN 1 THEN 'read' ELSE 'write' END
    || ' name=' || name`
}

function toOperatorToken(row: OperatorTokenRow): OperatorToken {
  return {
    id: row.id,
    name: row.name,
    role: row.role,
    access: row.access,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
  }
}
