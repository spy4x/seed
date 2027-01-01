/**
 * OAuth providers, pending provider sign-ups, passkeys, sign-in methods and OAuth callback notices.
 *
 * This module imports nothing from `+lib.ts` at run time: `+lib.ts` re-exports it.
 *
 * @module
 */

import { type } from "arktype"
import { hasUnsafeTextCharacters } from "@spy4x/platform/universal/text"

/** The providers a person can sign in with besides a password, as the API's paths name them. */
export const OAUTH_PROVIDERS = ["google", "github"] as const
export type OAuthProviderId = typeof OAUTH_PROVIDERS[number]

/** What each provider is called on a button and in a sentence. */
export const OAUTH_PROVIDER_NAMES: Record<OAuthProviderId, string> = {
  google: "Google",
  github: "GitHub",
}

/**
 * The only origins a provider's picture of a person is shown from: Google's and GitHub's image
 * hosts. The SPA's `img-src` allows exactly these (docs/security-headers.md); a picture from any
 * other host is dropped before it reaches the page, and the page shows initials instead.
 */
export const PROVIDER_AVATAR_ORIGINS = [
  "https://lh3.googleusercontent.com",
  "https://avatars.githubusercontent.com",
] as const

/** `url` when it is an `https:` address on one of {@link PROVIDER_AVATAR_ORIGINS}, else `null`. */
export function providerAvatarUrl(url: unknown): string | null {
  if (typeof url !== "string" || !URL.canParse(url)) return null
  const parsed = new URL(url)
  const allowed: readonly string[] = PROVIDER_AVATAR_ORIGINS
  return allowed.includes(parsed.origin) && parsed.username === "" && parsed.password === ""
    ? parsed.href
    : null
}

/** `value` as a provider id, or `null` when it names none. */
export function oauthProviderId(value: unknown): OAuthProviderId | null {
  return OAUTH_PROVIDERS.find((id) => id === value) ?? null
}

/** The answer of `GET /api/auth/providers`: the providers whose credentials are set. */
export interface OAuthProvidersResponse {
  providers: OAuthProviderId[]
}

/**
 * A provider sign-in that would create a new account and waits for the person to confirm it,
 * as `GET /api/auth/sign-up/pending` answers it.
 */
export interface PendingSignUp {
  provider: OAuthProviderId
  /** The address the provider reported, vouched for or not; `null` when it shared none. */
  email: string | null
  /** The person's name as the provider shows it; `null` when it shared none. */
  name: string | null
  /**
   * The provider's picture of the person, an `https:` address on one of
   * {@link PROVIDER_AVATAR_ORIGINS}; `null` when it shared none, or one from anywhere else.
   */
  avatarUrl: string | null
  /** ISO 8601. After this the sign-up can no longer be confirmed. */
  expiresAt: string
  /**
   * An account here signed up with a password and this address but never confirmed it. The
   * provider vouches that the person at the question owns the address, so creating the new
   * account takes the password away from that one. The question page says so first.
   */
  unconfirmedAccount: boolean
}

/** What `GET /auth/sign-up/pending` answers: the sign-up that waits, or `null` when none does. */
export interface PendingSignUpResponse {
  pending: PendingSignUp | null
}

/** Longest name a passkey may have, in characters. */
export const PASSKEY_NAME_MAX_LENGTH = 64

/**
 * The name of a passkey from a rename's body, trimmed, or `null` when the body has none a passkey
 * may carry: empty, longer than {@link PASSKEY_NAME_MAX_LENGTH} characters, or holding a character
 * a one-line name must not (`hasUnsafeTextCharacters`). The name goes into the audit trail as it is.
 */
export function parsePasskeyName(body: unknown): string | null {
  const raw = (body as { name?: unknown } | null)?.name
  if (typeof raw !== "string") return null
  const name = raw.trim()
  const length = Array.from(name).length
  if (length < 1 || length > PASSKEY_NAME_MAX_LENGTH || hasUnsafeTextCharacters(name)) return null
  return name
}

/** The answer to adding a passkey: its key id and the name it was given. */
export interface PasskeyAdded {
  keyId: number
  name: string
  /** Present only when this passkey kept a guest account. */
  kept?: true
}

/** What a passkey row adds to a {@link SignInMethod}. Dates are ISO 8601. */
export interface PasskeyDetails {
  name: string
  createdAt: string
  lastUsedAt: string | null
}

/** One way into the account, as `GET /api/auth/methods` lists it. */
export interface SignInMethod {
  /** The id to unlink it by. */
  id: number
  kind: "password" | "passkey" | OAuthProviderId
  /** The address this method proved or signs in with; `null` when it carries none. */
  email: string | null
  /** This device signed in with it, so unlinking it signs this device out. */
  current: boolean
  /**
   * A provider method or passkey that is not the last way in. An address another key holds proven
   * is a way in, through a sign-in code. The password is never unlinked.
   */
  canUnlink: boolean
  /** ISO 8601: when it became a way into the account. */
  createdAt: string
  /** The passkey's name and dates, on a passkey row only. */
  passkey?: PasskeyDetails
}

/** The linked Telegram chat in a {@link SignInReview}: it signs nobody in, but acts as the person. */
export interface ReviewedTelegramChat {
  id: number
  kind: "telegram"
  /** Always `false`: a chat holds no session. */
  current: boolean
  /** ISO 8601: when it was linked. */
  createdAt: string
}

/**
 * The other ways in a person reviews after a password reset, as `GET /api/auth/methods/review`
 * lists them.
 */
export interface SignInReview {
  /** ISO 8601: when the password was reset. */
  resetAt: string
  /**
   * The passkeys and linked providers added up to then, and the Telegram chat linked since, newest
   * first; never empty.
   */
  methods: (Omit<SignInMethod, "canUnlink"> | ReviewedTelegramChat)[]
}

/** The answer of `GET /api/auth/methods/review`: `null` when there is nothing to review. */
export interface SignInReviewResponse {
  review: SignInReview | null
}

/** The answer of `GET /api/auth/methods`. */
export interface SignInMethodsResponse {
  methods: SignInMethod[]
  /** Providers that are on and not linked to this account yet. */
  available: OAuthProviderId[]
  /**
   * ISO 8601. Until then this session confirms a step that an account with no password cannot
   * confirm with one: it was started by a sign-in with a provider less than
   * `PROVIDER_PROOF_MINUTES` minutes ago. `null` for any other session.
   */
  providerProofUntil: string | null
  /**
   * The account has a proven address, so a mailed sign-in code reaches it: an account with
   * no password can confirm a step with a code sign-in of a moment ago.
   */
  emailLink: boolean
}

/** What an auth key contributes to {@link signInMethodPolicy}. */
export interface SignInKeySummary {
  id: number
  /** The sign-in method this key enables, or `null` for a key nobody signs in with directly. */
  kind: SignInMethod["kind"] | null
  /** Whether this key holds a proven e-mail address. */
  provenEmail: boolean
}

/**
 * Derives `emailLink` and each key's `canUnlink` from the same snapshot of keys.
 *
 * - `emailLink` is `true` when any key holds a proven e-mail address (so a mailed sign-in code
 *   finds the account).
 * - `canUnlink(keyId)` is `true` when that key is a provider or passkey and either another active
 *   method remains or another key still holds a proven address after this key goes.
 *
 * Because both read the same `provenEmail` flag on the same keys, `emailLink` can never be `false`
 * while a sole active method reports `canUnlink: true`.
 */
export function signInMethodPolicy(
  keys: readonly SignInKeySummary[],
): { emailLink: boolean; canUnlink: (keyId: number) => boolean } {
  const activeCount = keys.filter((key) => key.kind !== null).length
  const provenCount = keys.filter((key) => key.provenEmail).length
  return {
    emailLink: provenCount > 0,
    canUnlink(keyId: number): boolean {
      const key = keys.find((candidate) => candidate.id === keyId)
      if (!key || key.kind === null || key.kind === `password`) return false
      const otherProven = provenCount - (key.provenEmail ? 1 : 0)
      return activeCount > 1 || otherProven > 0
    },
  }
}

/**
 * How a provider sign-in or a link ended, as the API's callback puts it in the `oauth` query
 * parameter of the page it sends the browser to.
 */
export type OAuthNotice =
  /** The sign-in failed: the provider refused, the attempt expired, or the account is gone. */
  | "failed"
  /** Linked: the provider is now a way into the signed-in account. */
  | "linked"
  /** Nothing changed: that provider account was already a way into the signed-in account. */
  | "link-exists"
  /** Not linked: another account here already signs in with that provider account. */
  | "link-taken"
  /** Too many attempts from this address in a minute; nothing was tried. */
  | "busy"
  /** A guest linked the provider: the account is kept. */
  | "kept"
  /** A guest's provider account signs in to another account here: the switch page asks. */
  | "guest-taken"

/**
 * The web app's pages a provider's callback redirects to. `apps/spa` routes each one
 * (`spa-paths.ts`), and its tests fail when one is missing there.
 */
export const OAUTH_PAGES = {
  /** Sign-in: where a failed provider sign-in says so. */
  signIn: "/sign-in",
  /** Asks "Create a new account?" before a provider signs anyone up. */
  confirmSignUp: "/sign-up/confirm",
  /** Asks for the authenticator code a provider sign-in still owes. */
  oneTimeCode: "/totp",
  /** The app's home, where sign-in lands without a `next`: the notes, or a new owner's plan. */
  home: "/",
  /** The profile's sign-in methods: where linking a provider reports how it ended. */
  signInMethods: "/profile/security",
  /** Keeping a guest account: where a guest's link reports. */
  keep: "/keep",
  /** "That sign-in belongs to another account": where a guest's taken link lands. */
  keepTaken: "/keep/taken",
} as const

/**
 * The app link a provider sign-in started from the Android app ends on, with `?code=`. The app
 * catches it, not the web app, so it is not one of {@link OAUTH_PAGES}, which the SPA routes.
 */
export const APP_SIGN_IN_PAGE = "/app-sign-in"

/** 32 bytes in unpadded base64url: an app sign-in's code, and an RFC 7636 S256 challenge. */
const BASE64URL_32 = "/^[A-Za-z0-9_-]{43}$/"

/** The `app` parameter a provider's start page takes from the app: its S256 PKCE challenge. */
export const appSignInChallengeSchema = type(BASE64URL_32)

/** The body of `POST /api/auth/app-sign-in`: the code of the app link and its PKCE verifier. */
export const appSignInSchema = type({
  code: BASE64URL_32,
  /** RFC 7636's code verifier: 43 to 128 unreserved characters. */
  verifier: "/^[A-Za-z0-9._~-]{43,128}$/",
})
export type AppSignIn = typeof appSignInSchema.infer

/** What `POST /api/auth/app-sign-in` answers: the web app's page to open, path and query. */
export interface AppSignInResponse {
  next: string
}

/** The query parameter that carries an {@link OAuthNotice}. */
export const OAUTH_NOTICE_PARAM = "oauth"

/** What each {@link OAuthNotice} tells the person. */
export const OAUTH_NOTICES: Record<OAuthNotice, string> = {
  "failed": "That sign-in did not work. Try again.",
  "linked": "Linked. You can now sign in with it.",
  "link-exists": "Already linked. You can sign in with it as before.",
  "link-taken": "Not linked: that account is already linked to another account here.",
  "busy": "Too many attempts. Wait a minute, then try again.",
  "kept": "Sign-in method added. You can now sign in with it on any device.",
  "guest-taken": "That sign-in method belongs to another account.",
}

/** `value` as a notice, or `null` when it is none. */
export function oauthNotice(value: unknown): OAuthNotice | null {
  return typeof value === "string" && Object.hasOwn(OAUTH_NOTICES, value)
    ? value as OAuthNotice
    : null
}
