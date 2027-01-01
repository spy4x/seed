/**
 * How `user_totp.secret` is stored: sealed with a key derived from `AUTH_PEPPER`, so a copy of the
 * database gives away nobody's authenticator codes. A row written before sealing holds the Base32
 * secret itself; it still opens, and the API's start seals it ({@link sealStoredTotpSecrets}).
 *
 * @module
 */
import type { Sql } from "postgres"
import { deriveSecret } from "@spy4x/platform/tokens"
import { CryptoError, CryptoService } from "@spy4x/server/crypto"
import { logger } from "./log.ts"

/** Starts every sealed value. Base32 has no `:`, so no readable secret starts with it. */
const SEALED_PREFIX = `sealed:`

/** Seals and opens the authenticator secrets of one deployment. */
export interface TotpSecrets {
  /** What to store for the Base32 `secret` of `userId`. Two calls give different values. */
  seal(userId: number, secret: string): Promise<string>
  /**
   * The Base32 secret in the `stored` value of `userId`, or `null` when it cannot be opened: the
   * pepper changed, the value is damaged, or it was sealed for another user.
   */
  open(userId: number, stored: string): Promise<string | null>
}

/** Builds {@link TotpSecrets} over `pepper` (`AUTH_PEPPER`), at least 32 characters. */
export function createTotpSecrets(pepper: string): TotpSecrets {
  let derived: Promise<CryptoService> | undefined
  const cipher = () =>
    derived ??= deriveSecret(pepper, `totp-secrets`).then((key) => CryptoService.fromHexKey(key))
  // Bound to the user, so a value copied to another user's row does not open there.
  const contextOf = (userId: number) => `user_totp.secret:${userId}`
  return {
    seal: async (userId, secret) =>
      SEALED_PREFIX + await (await cipher()).encrypt(secret, contextOf(userId)),
    open: async (userId, stored) => {
      if (!stored.startsWith(SEALED_PREFIX)) return stored
      const key = await cipher()
      try {
        return await key.decrypt(stored.slice(SEALED_PREFIX.length), contextOf(userId))
      } catch (error) {
        if (error instanceof CryptoError) return null
        throw error
      }
    },
  }
}

/**
 * Seals every secret still stored readable, `batchSize` rows at a time. The API runs it before it
 * serves. Safe to run again and in two processes at once: a row changes only while it still holds
 * the secret that was read.
 *
 * When the most recently updated sealed secret does not open, `AUTH_PEPPER` is probably not the one
 * that sealed it. Sealing more with it would break the rows that still work, so this logs an error
 * and changes nothing.
 */
export async function sealStoredTotpSecrets(
  sql: Sql,
  pepper: string,
  batchSize = 100,
): Promise<void> {
  const secrets = createTotpSecrets(pepper)
  const [latest] = await sql<{ id: number; secret: string }[]>`
    SELECT user_id AS id, secret FROM user_totp WHERE starts_with(secret, ${SEALED_PREFIX})
    ORDER BY updated_at DESC LIMIT 1
  `
  if (latest && await secrets.open(latest.id, latest.secret) === null) {
    logger.error(
      `cannot open the latest stored authenticator secret, so none was sealed: check that AUTH_PEPPER is the value that sealed it`,
      { userId: latest.id },
    )
    return
  }
  // By id, so each row is read once and the loop ends whatever the updates do.
  let after = 0
  while (true) {
    const rows = await sql<{ id: number; secret: string }[]>`
      SELECT user_id AS id, secret FROM user_totp
      WHERE user_id > ${after} AND NOT starts_with(secret, ${SEALED_PREFIX})
      ORDER BY user_id LIMIT ${batchSize}
    `
    if (rows.length === 0) return
    await Promise.all(rows.map(async ({ id, secret }) => {
      const sealed = await secrets.seal(id, secret)
      await sql`UPDATE user_totp SET secret = ${sealed} WHERE user_id = ${id} AND secret = ${secret}`
    }))
    after = rows[rows.length - 1].id
  }
}
