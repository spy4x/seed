/**
 * The hand-off of a provider sign-in started in the Android app (docs/android.md). The provider's
 * pages run in the phone's browser, not in the app, so the callback cannot set its cookies where
 * they are needed. It holds them here instead and sends the browser to the app link with a code;
 * the app posts the code with its PKCE verifier and gets the cookies.
 *
 * - **Single use.** `redeem` takes the value out in one atomic step before it checks anything, so
 *   a second try, and a try after a wrong verifier, finds nothing.
 * - **Short-lived.** A code works for {@link HAND_OFF_SECONDS} by the clock; the store's TTL is
 *   the backstop.
 * - **Bound to the flow.** Only the verifier whose S256 challenge started the flow redeems it, so a
 *   code read off the app link by another app on the phone is useless.
 * - **Never stored as itself.** The key is the code's SHA-256, so a key listing gives no code.
 *
 * @module
 */
import { type } from "arktype"
import type { RedisKvStore } from "@spy4x/server/kv"
import { pkceChallenge } from "@spy4x/server/auth/oauth"
import { constantTimeEqualsText, randomBase64Url, sha256Hex } from "@spy4x/platform/tokens"

/** How long a code works. */
const HAND_OFF_SECONDS = 60

const KEY_PREFIX = "oauth-app-hand-off:"

const heldSchema = type({
  challenge: "string",
  cookies: "string[]",
  next: "string",
  expiresAt: "number",
})

/** What a redeemed code gives: the `Set-Cookie` values and the web app's page to open. */
export interface AppHandOff {
  cookies: string[]
  /** Path and query under the web app's origin. */
  next: string
}

/** Holds a sign-in's cookies for the app, and gives them out once. */
export interface AppHandOffStore {
  /** Holds `cookies` and `next` for the flow `challenge` started; returns the code. */
  hold(handOff: AppHandOff & { challenge: string }): Promise<string>
  /**
   * The hand-off of `code`, when it was held less than {@link HAND_OFF_SECONDS} ago and `verifier`
   * is its challenge's; otherwise `null`. Either way the code is spent.
   */
  redeem(code: string, verifier: string): Promise<AppHandOff | null>
}

/** The hand-off over `kv` (the API's Valkey). `clock` is the time, for expiry. */
export function createAppHandOffStore(
  kv: Pick<RedisKvStore, "set" | "take">,
  clock: { now(): number } = { now: () => Date.now() },
): AppHandOffStore {
  const keyOf = async (code: string) => KEY_PREFIX + await sha256Hex(code)
  return {
    async hold({ challenge, cookies, next }) {
      const code = randomBase64Url(32)
      const expiresAt = clock.now() + HAND_OFF_SECONDS * 1000
      const held: typeof heldSchema.infer = { challenge, cookies, next, expiresAt }
      await kv.set(await keyOf(code), JSON.stringify(held), HAND_OFF_SECONDS)
      return code
    },

    async redeem(code, verifier) {
      const raw = await kv.take(await keyOf(code))
      if (raw === null) return null
      let parsed: unknown
      try {
        parsed = JSON.parse(raw)
      } catch {
        return null
      }
      const held = heldSchema(parsed)
      if (held instanceof type.errors || held.expiresAt <= clock.now()) return null
      if (!await constantTimeEqualsText(await pkceChallenge(verifier), held.challenge)) return null
      return { cookies: held.cookies, next: held.next }
    },
  }
}
