/**
 * App credentials over the `app_credentials` table: the clients of the authorization server that a
 * person made by hand. The table holds the SHA-256 of each secret, never the secret. What an app
 * may do is not here: that is the person's approval of it, a row of `api_tokens` naming the client.
 *
 * Who may call what is the API's business. Reads no environment and imports no singleton.
 *
 * @module
 */

import type postgres from "postgres"
import {
  type AdminAppCredentials,
  APP_CREDENTIALS_MAX,
  type AppCredentials,
} from "@domain/api-tokens"
import { AuthAuditEventType } from "@domain/identity"
import { type ApiTokenAuditRequest, apiTokenRows, auditRequest } from "./api-tokens.ts"

/** The password method's name in `auth_keys`, as `@spy4x/server/auth/password` stores it. */
const PASSWORD_METHOD = "password"

/** Who deleted credentials, as the audit row says it. */
export type AppCredentialsDeleteReason = "owner" | `operator:${number}`

/** Credentials as the authorization server needs them: whose they are, and the secret's digest. */
export interface FoundAppCredentials {
  id: string
  userId: number
  name: string
  redirectUri: string
  secretHash: string
  createdAt: Date
}

/** What a new row is written with. */
export type AppCredentialsRowInput = Omit<FoundAppCredentials, "createdAt">

/** The operations on `app_credentials`, bound to one client or transaction. */
export interface AppCredentialsRows {
  /**
   * Writes credentials with their audit row, unless the person holds {@link APP_CREDENTIALS_MAX}
   * already. Run it inside a transaction: it locks the person's `users` row, so two creates cannot
   * both take the last place.
   */
  create(
    input: AppCredentialsRowInput,
    request?: ApiTokenAuditRequest,
  ): Promise<{ created: AppCredentials } | { refused: "TOO_MANY_CREDENTIALS" }>
  /** The person's credentials, newest first. */
  list(userId: number): Promise<AppCredentials[]>
  /** The credentials whose Client ID is `id`, a UUID. */
  find(id: string): Promise<FoundAppCredentials | null>
  /**
   * Deletes the person's credentials `id` and ends every approval of them, each change with its
   * audit row. `false` when the person has no such credentials. Run it inside a transaction that
   * holds the lock on the person's `users` row, which an approval takes too, so that none is
   * written for credentials already gone.
   */
  remove(
    userId: number,
    id: string,
    reason: AppCredentialsDeleteReason,
    request?: ApiTokenAuditRequest,
  ): Promise<boolean>
  /** One page of every live person's credentials, newest first, and how many there are. */
  listAll(
    page: number,
    pageSize: number,
  ): Promise<{ credentials: AdminAppCredentials[]; total: number }>
}

/** Binds the operations on app credentials to `sql`, a client or a transaction. */
export function appCredentialsRows(
  sql: postgres.Sql | postgres.TransactionSql,
): AppCredentialsRows {
  return {
    async create({ id, userId, name, redirectUri, secretHash }, request) {
      await sql`SELECT 1 FROM users WHERE id = ${userId} FOR UPDATE`
      const [{ count }] = await sql<{ count: number }[]>`
        SELECT count(*)::int AS count FROM app_credentials WHERE user_id = ${userId}
      `
      if (count >= APP_CREDENTIALS_MAX) return { refused: "TOO_MANY_CREDENTIALS" }
      const { ip, userAgent } = auditRequest(request)
      const [row] = await sql<Omit<FoundAppCredentials, "userId" | "secretHash">[]>`
        WITH audited AS (
          INSERT INTO auth_audits (user_id, event_type, identifier, ip, user_agent)
          VALUES (${userId}, ${AuthAuditEventType.APP_CREDENTIALS_CREATED},
            ${`${id} name=${name}`}, ${ip}, ${userAgent})
        )
        INSERT INTO app_credentials (id, user_id, name, redirect_uri, secret_hash)
        VALUES (${id}, ${userId}, ${name}, ${redirectUri}, ${secretHash})
        RETURNING id, name, redirect_uri, created_at
      `
      return { created: toAppCredentials(row) }
    },

    async list(userId) {
      const rows = await sql<Omit<FoundAppCredentials, "userId" | "secretHash">[]>`
        SELECT id, name, redirect_uri, created_at FROM app_credentials
        WHERE user_id = ${userId}
        ORDER BY created_at DESC, id DESC
      `
      return rows.map(toAppCredentials)
    },

    async find(id) {
      const [row] = await sql<FoundAppCredentials[]>`
        SELECT id, user_id, name, redirect_uri, secret_hash, created_at FROM app_credentials
        WHERE id = ${id}
      `
      return row ?? null
    },

    async remove(userId, id, reason, request) {
      const { ip, userAgent } = auditRequest(request)
      const deleted = await sql`
        WITH deleted AS (
          DELETE FROM app_credentials WHERE id = ${id} AND user_id = ${userId}
          RETURNING id, user_id, name
        )
        INSERT INTO auth_audits (user_id, event_type, identifier, ip, user_agent)
        SELECT user_id, ${AuthAuditEventType.APP_CREDENTIALS_DELETED},
          id::text || ${` reason=${reason}`}::text || ' name=' || name, ${ip}, ${userAgent}
        FROM deleted
        RETURNING id
      `
      if (deleted.length === 0) return false
      await apiTokenRows(sql).revoke({ userId, oauthClientId: id }, "credentials-deleted", request)
      return true
    },

    async listAll(page, pageSize) {
      const [{ total }] = await sql<{ total: number }[]>`
        SELECT count(*)::int AS total FROM app_credentials
        INNER JOIN users ON users.id = app_credentials.user_id AND users.deleted_at IS NULL
      `
      const rows = await sql<AdminRow[]>`
        SELECT app_credentials.id, app_credentials.name, app_credentials.redirect_uri,
          app_credentials.created_at, users.id AS owner_id, users.first_name, users.last_name,
          (
            SELECT COALESCE(k.email, CASE WHEN k.method = ${PASSWORD_METHOD} THEN k.subject END)
            FROM auth_keys k
            WHERE k.user_id = users.id
            ORDER BY (k.method = ${PASSWORD_METHOD}) DESC, k.email IS NULL, k.id
            LIMIT 1
          ) AS email
        FROM app_credentials
        INNER JOIN users ON users.id = app_credentials.user_id AND users.deleted_at IS NULL
        ORDER BY app_credentials.created_at DESC, app_credentials.id DESC
        LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}
      `
      return {
        credentials: rows.map((row) => ({
          ...toAppCredentials(row),
          owner: {
            id: row.ownerId,
            firstName: row.firstName ?? "",
            lastName: row.lastName ?? "",
            email: row.email,
          },
        })),
        total,
      }
    },
  }
}

interface AdminRow extends Omit<FoundAppCredentials, "userId" | "secretHash"> {
  ownerId: number
  firstName: string | null
  lastName: string | null
  email: string | null
}

function toAppCredentials(
  { id, name, redirectUri, createdAt }: Omit<FoundAppCredentials, "userId" | "secretHash">,
): AppCredentials {
  return { id, name, redirectUri, createdAt: createdAt.toISOString() }
}
