/**
 * The signed cookie and confirmation flow for a provider callback that meets an unknown person:
 * holding the profile until the person confirms, creating the account and first group in one
 * transaction, or dropping the held profile when they cancel.
 *
 * @module
 */

import type { Context } from "hono"
import { deleteCookie, getCookie, setCookie } from "hono/cookie"
import { type } from "arktype"
import {
  type AuthKey,
  type AuthSessionRecord,
  type AuthStore,
  type AuthUser,
  normalizeEmail,
} from "@spy4x/server/auth"
import {
  type ConfirmableOAuthSignIn,
  type OAuthFlowStore,
  OAuthOutcome,
  type OAuthProviderConfig,
  OAuthSignInError,
} from "@spy4x/server/auth/oauth"
import { PASSWORD_METHOD } from "@spy4x/server/auth/password"
import type {
  SecondFactorStatus,
  SessionCookie,
  SessionDevice,
  SessionManager,
  SessionStore,
} from "@spy4x/server/sign-in"
import {
  AuthAuditEventType,
  OAUTH_PROVIDERS,
  type OAuthProviderId,
  type PendingSignUp,
  providerAvatarUrl,
  type User,
  UserMFAStatus,
  UserRole,
} from "@domain/identity"
import { createSignedPayloadCodec } from "@spy4x/platform/signed-payload"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { firstGroupName } from "@server/groups/group-store.ts"
import type { AppDbBase } from "@server/db/db-base.ts"
import { signUpLanguage } from "./sign-up-language.ts"
import type { AppAuthState, SignedIn } from "./sign-in.ts"
import type { StartInGroup } from "./sign-up-gate.ts"
import {
  type AuditRowBuilder,
  reportingTakenClaims,
  writeSignInAudit,
  writeTakenClaims,
} from "./oauth-audit.ts"

/**
 * Holds the token of a sign-up that waits for its confirmation, and what the page shows, as a
 * value signed with the cookie secret.
 */
const SIGN_UP_COOKIE = "oauth_sign_up"

/** What the sign-up cookie's signature is for: a value signed for anything else is refused. */
const SIGN_UP_COOKIE_PURPOSE = "oauth.sign-up"

/** Longest address the confirmation page is given to show. */
const MAX_SHOWN_EMAIL = 320

/**
 * Longest picture address the confirmation page is given to show; a longer one shows initials.
 * Keeps the signed cookie that carries it well under a browser's 4 KB limit.
 */
const MAX_SHOWN_AVATAR_URL = 1024

const signUpCookieSchema = type({
  provider: type.enumerated(...OAUTH_PROVIDERS),
  token: "string > 0",
  /** Where the flow store keeps the held profile, so "go back" can take it out. */
  held: "string > 0",
  email: "string | null",
  /** Whether the provider vouches for `email`. */
  verified: "boolean",
  /** The provider's name of the person, already cut to a length by the library. */
  "name?": "string | null",
  /** The provider's picture, kept only on `PROVIDER_AVATAR_ORIGINS`. */
  "avatarUrl?": "string | null",
  expiresAt: "string.date.iso",
})

/** The pending-sign-up result returned by the OAuth package's callback handler. */
export interface HeldProviderProfile {
  token: string
  expiresAt: Date
  profile: {
    email?: string | null
    emailVerified?: boolean
    name?: string | null
    avatarUrl?: string | null
  }
}

/** Dependencies for the held OAuth sign-up confirmation flow. */
export interface PendingSignUpDeps {
  db: AppDbBase
  enabled: ReadonlyMap<OAuthProviderId, OAuthProviderConfig>
  flows: OAuthFlowStore
  clock: { now(): number }
  cookie: SessionCookie
  cookieSecret: string
  cookieOptions: {
    readonly httpOnly: true
    readonly secure: boolean
    readonly sameSite: "Lax"
    readonly path: string
  }
  sessionsOver(store: SessionStore<AuthSessionRecord>): SessionManager<AuthSessionRecord>
  secondFactorAtSignUp(tx: AppDbBase, user: AuthUser): Promise<SecondFactorStatus>
  deviceOf(c: Context): SessionDevice
  auditRow: AuditRowBuilder
  startInGroup: StartInGroup
  endReplaced(tx: AppDbBase, previous: AppAuthState, next: AuthSessionRecord): Promise<void>
  signInWith(
    id: OAuthProviderId,
    over: {
      store: AuthStore
      sessions: SessionManager<AuthSessionRecord>
      secondFactorFor: (user: AuthUser) => Promise<SecondFactorStatus>
    },
  ): ConfirmableOAuthSignIn
}

/**
 * The password key that claims the waiting sign-up's address without having proven it, or
 * `null`. Only an address the provider vouches for can take such a claim away. This is what the
 * question warns about; what was really taken is read by {@link reportingTakenClaims}.
 */
async function unconfirmedClaim(
  store: AuthStore,
  waiting: typeof signUpCookieSchema.infer,
): Promise<AuthKey | null> {
  const email = waiting.verified ? normalizeEmail(waiting.email) : null
  const key = email === null ? null : await store.findKey(PASSWORD_METHOD, email)
  return key && key.provenAt === null ? key : null
}

/** Builds the pending sign-up cookie, read, confirm and cancel operations. */
export function createPendingSignUp(deps: PendingSignUpDeps) {
  const { db, enabled, flows, clock, cookie, cookieOptions } = deps
  const signUpCookie = createSignedPayloadCodec({
    secret: deps.cookieSecret,
    purpose: SIGN_UP_COOKIE_PURPOSE,
    version: 1,
    schema: signUpCookieSchema,
  })

  /**
   * The waiting sign-up in the request's cookie, token included, or `null`. A cookie this API did
   * not sign, or one changed since, is no cookie.
   */
  async function readSignUp(c: Context): Promise<typeof signUpCookieSchema.infer | null> {
    const raw = getCookie(c, SIGN_UP_COOKIE)
    const read = raw ? await signUpCookie.verify(raw) : null
    if (!read?.ok || !enabled.has(read.value.provider)) return null
    return Date.parse(read.value.expiresAt) > clock.now() ? read.value : null
  }

  /** Stores the signed confirmation cookie for a profile held in `flows` under `held`. */
  async function hold(
    c: Context,
    id: OAuthProviderId,
    held: string,
    result: HeldProviderProfile,
  ): Promise<void> {
    const { email, name, avatarUrl } = result.profile
    const picture = providerAvatarUrl(avatarUrl)
    const shown: typeof signUpCookieSchema.infer = {
      provider: id,
      token: result.token,
      held,
      email: typeof email === "string" && email.length <= MAX_SHOWN_EMAIL ? email : null,
      verified: result.profile.emailVerified === true,
      name: name || null,
      avatarUrl: picture && picture.length <= MAX_SHOWN_AVATAR_URL ? picture : null,
      expiresAt: result.expiresAt.toISOString(),
    }
    setCookie(c, SIGN_UP_COOKIE, await signUpCookie.sign(shown), {
      ...cookieOptions,
      expires: result.expiresAt,
    })
  }

  async function pendingSignUp(c: Context): Promise<PendingSignUp | null> {
    const waiting = await readSignUp(c)
    if (!waiting) return null
    return {
      provider: waiting.provider,
      email: waiting.email,
      name: waiting.name ?? null,
      avatarUrl: providerAvatarUrl(waiting.avatarUrl),
      expiresAt: waiting.expiresAt,
      unconfirmedAccount: await unconfirmedClaim(db.authStore, waiting) !== null,
    }
  }

  async function confirmSignUp(
    c: Context,
    current: AppAuthState | null,
    invitation: string | null = null,
    referral: string | null = null,
    firstGroupId: string = uuidV7(),
  ): Promise<SignedIn & { invitationAccepted: boolean } | null> {
    const waiting = await readSignUp(c)
    deleteCookie(c, SIGN_UP_COOKIE, cookieOptions)
    if (!waiting) return null
    let created
    try {
      created = await db.begin(async (tx) => {
        const taken: AuthKey[] = []
        // Built over the transaction's stores, so the auth user, key and session join it.
        const result = await deps.signInWith(waiting.provider, {
          store: reportingTakenClaims(tx.authStore, taken),
          sessions: deps.sessionsOver(tx.sessionStore),
          secondFactorFor: (user) => deps.secondFactorAtSignUp(tx, user),
        }).confirmSignUp(waiting.token, deps.deviceOf(c))
        let user: User | undefined
        let invitationAccepted = false
        if (result.outcome === OAuthOutcome.SignedUp) {
          user = await tx.user.createForAuthUser(result.user.id, {
            firstName: "",
            lastName: "",
            mfa: UserMFAStatus.NOT_CONFIGURED,
            role: UserRole.VIEWER,
            lastLoginAt: new Date(),
          })
          const language = signUpLanguage(null, c.req.header("accept-language"))
          // Here, not before, so a confirm that signs an existing user in is never refused;
          // throwing undoes the auth user and key the package just wrote. The key keeps only an
          // address the provider verified, so no other can match an address-bound invitation.
          invitationAccepted = await deps.startInGroup(
            tx,
            user.id,
            { id: firstGroupId, name: firstGroupName(language) },
            { invitation, referral },
          )
          await tx.starterData.queue(user.id, language)
          await tx.authAudit.insert(
            deps.auditRow(
              c,
              user.id,
              AuthAuditEventType.SIGNED_UP,
              result.key.email ?? result.key.method,
            ),
          )
        } else {
          // Someone signed up with this provider account, or proved its address, while the
          // question was open: the package signed that user in instead of making a second one.
          // A blocked user is refused as a deleted one is, and the session goes with
          // the transaction.
          if (await tx.admin.isBlocked(result.user.id)) throw new OAuthSignInError("user-deleted")
          user = await tx.user.updateOne({
            id: result.user.id,
            data: { lastLoginAt: new Date() },
          })
          if (!user) throw new OAuthSignInError("user-deleted")
          await writeSignInAudit(c, tx, result, deps.auditRow)
        }
        // The package took an unproven claim to this address away: say so where the owner of
        // the product will look when that account's person asks what happened.
        await writeTakenClaims(c, tx, taken, result.key.method, deps.auditRow)
        return { user, invitationAccepted, ...result.session }
      })
    } catch (error) {
      if (error instanceof OAuthSignInError) return null
      throw error
    }
    await cookie.set(c, created.session, created.cookieValue)
    if (current) await db.begin((tx) => deps.endReplaced(tx, current, created.session))
    return {
      user: created.user,
      session: created.session,
      invitationAccepted: created.invitationAccepted,
    }
  }

  async function cancelSignUp(c: Context): Promise<void> {
    const waiting = await readSignUp(c)
    deleteCookie(c, SIGN_UP_COOKIE, cookieOptions)
    if (waiting) await flows.take(waiting.held)
  }

  return { hold, pendingSignUp, confirmSignUp, cancelSignUp }
}
