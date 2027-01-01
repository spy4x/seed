import type { Context } from "hono"
import { randomBase64Url, sha256Hex } from "@spy4x/platform/tokens"
import { isUuid, uuidV7 } from "@spy4x/platform/universal/uuid"
import { type ClientMetadataSource } from "@spy4x/server/mcp-oauth"
import type {
  AppCredentials,
  AppCredentialsCreateRequest,
  AppCredentialsCreateResponse,
} from "@domain/api-tokens"
import type { AppCredentialsRows } from "@server/api-tokens/app-credentials.ts"
import type { AppDbBase } from "@server/db/db-base.ts"
import { type PasswordCheckedWrite, requestOf } from "./api-tokens.ts"

/** The operations on a person's own app credentials that the routes call. */
export interface AppCredentialsService {
  /** The person's credentials, newest first. */
  list(userId: number): Promise<AppCredentials[]>
  /**
   * Creates credentials with their audit row and the mail that tells the person, in one
   * transaction, and returns them with the secret, which is never available again. Throws as the
   * create of an API token does, and `TOO_MANY_CREDENTIALS` at the cap.
   */
  create(
    c: Context,
    userId: number,
    request: AppCredentialsCreateRequest,
  ): Promise<AppCredentialsCreateResponse>
  /**
   * Deletes the person's credentials `id` and ends every approval of them, in one transaction.
   * `false` when the person has none with that id, the answer for another person's too.
   */
  remove(c: Context, userId: number, id: string): Promise<boolean>
}

/** Builds the operations on app credentials over `db`. */
export function createAppCredentials(
  { db, checkedWrite }: { db: AppDbBase; checkedWrite: PasswordCheckedWrite },
): AppCredentialsService {
  return {
    list: (userId) => db.appCredentials.list(userId),

    async create(c, userId, { name, redirectUri, password }) {
      const secret = randomBase64Url()
      const row = { id: uuidV7(), userId, name, redirectUri, secretHash: await sha256Hex(secret) }
      const credentials = await checkedWrite(userId, password, async (tx) => {
        const result = await tx.appCredentials.create(row, requestOf(c))
        if ("created" in result) await tx.appCredentialsMail.queue(row.id)
        return result
      })
      return { credentials, secret }
    },

    remove: (c, userId, id) =>
      db.begin(async (tx) => {
        await tx.lockUser(userId)
        return await tx.appCredentials.remove(userId, id, "owner", requestOf(c))
      }),
  }
}

/**
 * Finds a client by its id: a UUID in `credentials`, anything else in `documents`, the apps that
 * publish their own address. So an unknown UUID is an unknown app and fetches nothing. An error of
 * the database is thrown on, so an outage never reads as an unknown app.
 */
export function clientSource(
  credentials: Pick<AppCredentialsRows, "find">,
  documents: ClientMetadataSource,
): ClientMetadataSource {
  return {
    async load(clientId) {
      if (!isUuid(clientId)) return await documents.load(clientId)
      const found = await credentials.find(clientId)
      if (!found) return undefined
      return {
        clientId,
        clientName: found.name,
        redirectUris: [found.redirectUri],
        secretHash: found.secretHash,
      }
    },
  }
}
