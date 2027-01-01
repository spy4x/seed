/// <reference lib="deno.ns" />
import type postgres from "postgres"
import * as OTPAuth from "@hectorm/otpauth"
import { SecondFactorStatus } from "@spy4x/server/sign-in"
import { randomBase64Url, sha256Hex } from "@spy4x/platform/tokens"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import type { AccessTokenRecord } from "@spy4x/server/mcp-oauth"
import { PostgresOAuthStore } from "@spy4x/server/mcp-oauth/postgres-store"
import { UserMFAStatus } from "@domain/identity"
import { ApiTokenAccess } from "@domain/api-tokens"
import { apiTokenRows } from "@server/api-tokens/api-tokens.ts"

/** Turns on an authenticator app for the person; their session has passed it. */
export async function enrol(
  sql: postgres.Sql,
  { userId, cookie }: { userId: number; cookie: string },
): Promise<string> {
  const secret = new OTPAuth.Secret({ size: 20 }).base32
  await sql`
    INSERT INTO user_totp (user_id, secret, confirmed_at) VALUES (${userId}, ${secret}, now())
  `
  await sql`UPDATE users SET mfa = ${UserMFAStatus.CONFIGURED} WHERE id = ${userId}`
  await sql`UPDATE auth_sessions SET second_factor = ${SecondFactorStatus.Completed}
    WHERE user_id = ${userId}`
  if (!cookie) throw new Error("the person is not signed in")
  return secret
}

export const totpCode = (secret: string, timestamp: number) =>
  new OTPAuth.TOTP({
    secret: OTPAuth.Secret.fromBase32(secret),
    algorithm: "SHA1",
    digits: 6,
    period: 30,
  }).generate({ timestamp })

/** The client the seeded approvals name: an OAuth client id is the URL of its metadata document. */
export const OAUTH_CLIENT_ID = "https://client.example.org/client.json"

/** The approval's row alone, one hour long, as the person's click on "Approve" writes it. */
export async function createApproval(
  sql: postgres.Sql,
  {
    userId,
    groupId,
    access = ApiTokenAccess.WRITE,
    clientId = OAUTH_CLIENT_ID,
    loopback = false,
    expiresAt = Date.now() + 3_600_000,
  }: {
    userId: number
    groupId: string
    access?: ApiTokenAccess
    clientId?: string
    loopback?: boolean
    expiresAt?: number
  },
): Promise<string> {
  const id = uuidV7()
  const result = await sql.begin((tx) =>
    apiTokenRows(tx).create({
      id,
      userId,
      groupId,
      name: "Claude",
      oauthClientId: clientId,
      oauthLoopback: loopback,
      access,
      expiresAt: new Date(expiresAt),
    })
  )
  if ("refused" in result) throw new Error(`the approval was refused: ${result.refused}`)
  return id
}

/**
 * Seeds what a consent leaves behind: an approval of `userId` in `groupId`, and a grant with one
 * access and one refresh token whose subject is the approval. `token` changes the access token's
 * record, for the tests of a token that does not fit its approval. Answers the approval's id and
 * the two secrets.
 */
export async function approveOAuthClient(
  sql: postgres.Sql,
  { userId, groupId, access, token = {} }: {
    userId: number
    groupId: string
    access?: ApiTokenAccess
    token?: Partial<AccessTokenRecord>
  },
): Promise<{ id: string; secret: string; refreshSecret: string }> {
  const expiresAt = Date.now() + 3_600_000
  const id = await createApproval(sql, { userId, groupId, access, expiresAt })

  const record: AccessTokenRecord = {
    grantId: uuidV7(),
    clientId: OAUTH_CLIENT_ID,
    resource: "https://app.example.com/api/v1/mcp",
    scope: "read write",
    subject: id,
    expiresAt,
  }
  const store = new PostgresOAuthStore({ sql })
  const secret = randomBase64Url(32)
  const refreshSecret = randomBase64Url(32)
  const saved = [
    await store.saveGrant({ ...record, createdAt: Date.now() }),
    await store.saveRefreshToken(await sha256Hex(refreshSecret), record),
    // Last: every save deletes the expired records, and a test may ask for an expired token.
    await store.saveAccessToken(await sha256Hex(secret), { ...record, ...token }),
  ]
  if (saved.includes(false)) throw new Error("the store refused the grant")
  return { id, secret, refreshSecret }
}
