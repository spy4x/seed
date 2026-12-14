/**
 * The server half of the bot check (Cloudflare Turnstile, docs/bot-check.md): it asks Cloudflare
 * whether a form's token was solved by a person, on this site and on that form. Off until both
 * keys are set; then it fails closed, so no answer from Cloudflare means no mail.
 *
 * @module
 */
import { type BotCheckAction, TURNSTILE_ORIGIN } from "@domain/identity"

/** Cloudflare's endpoint that checks a Turnstile token. */
export const TURNSTILE_VERIFY_URL = `${TURNSTILE_ORIGIN}/turnstile/v0/siteverify`

/**
 * Adds `frame-src 'self' <sources>` to the Content-Security-Policy in `headers`. The policy of
 * `@spy4x/server/http/security-headers` takes no `frameSrc` source, and without the directive a
 * frame falls back to `default-src 'self'`, which blocks Cloudflare's widget. It throws on a policy
 * that names `frame-src` already, so a library that gains the option cannot make it appear twice.
 */
export function withFrameSources(
  headers: readonly (readonly [string, string])[],
  sources: readonly string[],
): [string, string][] {
  return headers.map(([name, value]) => {
    if (name.toLowerCase() !== `content-security-policy`) return [name, value]
    if (/(^|;)\s*frame-src\b/.test(value)) {
      throw new Error(`The policy names frame-src already: add the bot check's source there.`)
    }
    return [name, `${value}; frame-src 'self' ${sources.join(` `)}`]
  })
}

/** How long the API waits for Cloudflare before it refuses the request as unavailable. */
export const BOT_CHECK_TIMEOUT_MS = 5_000

/** The two Turnstile keys. The secret one never leaves the server. */
export interface BotCheckSetup {
  siteKey: string
  secretKey: string
}

/** What the bot check made of a form's token. */
export enum BotCheckResult {
  /** A person solved it on this site and form, or the bot check is off. */
  Passed = 1,
  /** Missing, invalid, expired, used before, or solved on another site or form. */
  Refused = 2,
  /** Cloudflare did not answer in time or answered with an error. */
  Unavailable = 3,
}

/** The bot check the routes call before they mail an address. */
export interface BotCheck {
  /** Whether the keys are set: the admin System page shows it. */
  readonly enabled: boolean
  /**
   * Checks `token` for the form `action`, or for any of several forms that post to the same
   * route, from the client at `remoteIp` when it is known.
   */
  verify(
    token: string | undefined,
    action: BotCheckAction | readonly BotCheckAction[],
    remoteIp: string | undefined,
  ): Promise<BotCheckResult>
}

/**
 * Reads `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`: both unset is off (`null`), both set is
 * on, and only one of them is a mistake the server refuses to start with.
 */
export function readBotCheckSetup(
  env: { get(name: string): string | undefined },
): BotCheckSetup | null {
  const siteKey = env.get(`TURNSTILE_SITE_KEY`)?.trim() ?? ``
  const secretKey = env.get(`TURNSTILE_SECRET_KEY`)?.trim() ?? ``
  if (siteKey === `` && secretKey === ``) return null
  if (siteKey === `` || secretKey === ``) {
    throw new Error(
      `Set both TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY to turn the bot check on, or neither`,
    )
  }
  return { siteKey, secretKey }
}

/** The part of siteverify's answer the check reads. */
interface SiteverifyAnswer {
  success?: unknown
  hostname?: unknown
  action?: unknown
  metadata?: { result_with_testing_key?: unknown }
}

/**
 * Makes the bot check. `hostnames` are the hosts whose forms carry the widget (the web app and the
 * website); a token solved anywhere else is refused. Cloudflare's testing keys answer the host
 * `example.com` and no action, so a token they mark as a test skips those two checks.
 */
export function createBotCheck(options: {
  setup: BotCheckSetup | null
  hostnames: readonly string[]
  fetch?: typeof globalThis.fetch
  timeoutMs?: number
}): BotCheck {
  const { setup, hostnames, fetch = globalThis.fetch, timeoutMs = BOT_CHECK_TIMEOUT_MS } = options
  if (setup === null) {
    return { enabled: false, verify: () => Promise.resolve(BotCheckResult.Passed) }
  }
  return {
    enabled: true,
    async verify(token, action, remoteIp) {
      if (!token) return BotCheckResult.Refused
      const form = new URLSearchParams({ secret: setup.secretKey, response: token })
      if (remoteIp) form.set(`remoteip`, remoteIp)
      let answer: SiteverifyAnswer
      try {
        const response = await fetch(TURNSTILE_VERIFY_URL, {
          method: `POST`,
          body: form,
          signal: AbortSignal.timeout(timeoutMs),
        })
        if (!response.ok) return BotCheckResult.Unavailable
        answer = await response.json()
      } catch {
        return BotCheckResult.Unavailable
      }
      if (answer.success !== true) return BotCheckResult.Refused
      if (answer.metadata?.result_with_testing_key === true) return BotCheckResult.Passed
      const fromHere = typeof answer.hostname === `string` && hostnames.includes(answer.hostname)
      const forms: readonly unknown[] = typeof action === `string` ? [action] : action
      return fromHere && forms.includes(answer.action)
        ? BotCheckResult.Passed
        : BotCheckResult.Refused
    },
  }
}
