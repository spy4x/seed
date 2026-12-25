/**
 * Signed unsubscribe tokens and links for a product e-mail, one kind per purpose (the weekly
 * digest's in `weekly-digest.ts`; docs/weekly-digest.md).
 *
 * @module
 */

import { type } from "arktype"
import { createSignedPayloadCodec } from "@spy4x/platform/signed-payload"
import type { SubscribersSetup } from "../subscribers/subscribers.ts"

/** What the token carries: the `users.id` (an `int4`) whose mail it turns off. */
const tokenPayload = type({ userId: `0 < number.integer <= 2147483647`, "+": `reject` })

/** The signer and checker of one kind's unsubscribe tokens. */
export interface UnsubscribeTokens {
  /** The token that turns off `userId`'s mail of this kind. It never expires. */
  sign(userId: number): Promise<string>
  /** The user id `token` turns off, or `null` for a token not signed by any configured secret. */
  verify(token: string): Promise<number | null>
}

/**
 * One kind's unsubscribe tokens: the user id in a signed payload of the kind's `purpose`, so no
 * token of another kind or of the newsletter passes for one. Signed with `SUBSCRIBERS_SECRET`; the
 * previous secrets still verify, as the newsletter's do after a rotation. A token over `maxLength`
 * is refused before any crypto work. A token names only whose mail to turn off, and turning it off
 * is all it can do.
 */
export function createUnsubscribeTokens(
  { setup, purpose, maxLength }: { setup: SubscribersSetup; purpose: string; maxLength: number },
): UnsubscribeTokens {
  const codecs = [setup.secret, ...setup.previousSecrets].map((secret) =>
    createSignedPayloadCodec({ secret, purpose, version: 1, schema: tokenPayload })
  )
  return {
    sign: (userId) => codecs[0].sign({ userId }),
    async verify(token) {
      // Capped before any crypto work, as the route caps it before it reads the token.
      if (token.length > maxLength) return null
      for (const codec of codecs) {
        const result = await codec.verify(token)
        if (result.ok) return result.value.userId
      }
      return null
    },
  }
}

/**
 * The unsubscribe link a mail carries, in its body and in `List-Unsubscribe`: the API's
 * `apiPath` (such as `/api/weekly-digest/unsubscribe`) at the app's address, with the token in
 * the query. A mail client's one-click POST (RFC 8058) lands there; a person's GET is sent on to
 * the app's page.
 */
export function unsubscribeLink(webAppUrl: string, apiPath: string, token: string): string {
  return `${webAppUrl}${apiPath}?${new URLSearchParams({ token })}`
}
