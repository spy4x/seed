import { tryGetContext } from "hono/context-storage"
import type postgres from "postgres"
import { isUuid } from "@spy4x/platform/universal/uuid"
import type { AccessTokenRecord, CodeRecord, RefreshTokenRecord } from "@spy4x/server/mcp-oauth"
import { PostgresOAuthStore } from "@spy4x/server/mcp-oauth/postgres-store"
import {
  type ApiTokenAuditRequest,
  type ApiTokenRevokeReason,
  type ApiTokenRows,
  apiTokenRows,
} from "@server/api-tokens/api-tokens.ts"
import { requestOf } from "./api-tokens.ts"

/** What an OAuth record says about its approval: the subject is the approval's row id. */
type ApprovalOf = Pick<AccessTokenRecord, "subject" | "clientId">

/**
 * The store for the library's authorization server. It keeps the approval's `api_tokens` row true
 * to what happens to the grant, because that row is what the person sees and what every request is
 * checked against.
 *
 * - The library ends a grant for two reasons and calls `revokeGrant` for both: the app gave its
 *   access back, or a code or refresh token came a second time. The second use is already known when
 *   the token is consumed, so the row ends there with that reason, and the `revokeGrant` that
 *   follows finds it ended.
 * - The row always ends before the grant. A crash in between leaves tokens that every request
 *   refuses, and a row that could not be ended fails the revoke, so the app can ask again.
 * - Saving the access token is the last step of handing out tokens. Only then does this approval
 *   replace the earlier ones, and tokens of an approval that has ended are refused.
 */
export class ApprovalOAuthStore extends PostgresOAuthStore {
  readonly #sql: postgres.Sql
  readonly #approvals: ApiTokenRows

  constructor({ sql }: { sql: postgres.Sql }) {
    super({ sql })
    this.#sql = sql
    this.#approvals = apiTokenRows(sql)
  }

  override async consumeCode(key: string): Promise<CodeRecord | undefined> {
    const record = await super.consumeCode(key)
    if (record?.usedAt !== undefined) await this.#end(record, "code-replay")
    return record
  }

  override async consumeRefreshToken(key: string): Promise<RefreshTokenRecord | undefined> {
    const record = await super.consumeRefreshToken(key)
    if (record?.usedAt !== undefined) await this.#end(record, "refresh-replay")
    return record
  }

  override async revokeGrant(grantId: string, until: number): Promise<void> {
    const [row] = await this.#sql<{ payload: string }[]>`
      SELECT payload FROM mcp_oauth WHERE grant_id = ${grantId} LIMIT 1
    `
    if (row) await this.#end(JSON.parse(row.payload), "client")
    await super.revokeGrant(grantId, until)
  }

  override async saveAccessToken(key: string, record: AccessTokenRecord): Promise<boolean> {
    if (!await super.saveAccessToken(key, record)) return false
    const { subject, clientId } = record
    // The subject is text in the store: only a UUID may reach the row's `uuid` column.
    return subject !== undefined && isUuid(subject) &&
      await this.#approvals.settleApproval(subject, clientId, currentRequest())
  }

  async #end({ subject, clientId }: ApprovalOf, reason: ApiTokenRevokeReason): Promise<void> {
    if (!subject || !isUuid(subject)) return
    await this.#approvals.revoke(
      { approvalId: subject, oauthClientId: clientId },
      reason,
      currentRequest(),
    )
  }
}

/** The request being answered, for the audit row. The library's store is not told about it. */
function currentRequest(): ApiTokenAuditRequest | undefined {
  const c = tryGetContext()
  return c && requestOf(c)
}
