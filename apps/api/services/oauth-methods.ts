/**
 * Listing an account's sign-in methods, checking whether a recent non-password sign-in still
 * stands in for the password (`proofUntil`), and unlinking a provider method or passkey.
 *
 * @module
 */

import type { Context } from "hono"
import type { AuthKey, AuthSessionRecord, AuthStore, AuthUser } from "@spy4x/server/auth"
import type { ConfirmableOAuthSignIn, OAuthProviderConfig } from "@spy4x/server/auth/oauth"
import { PASSWORD_METHOD } from "@spy4x/server/auth/password"
import { hasProvenAddress } from "@server/auth/email-verification.ts"
import type {
  SecondFactorStatus,
  SessionCookie,
  SessionManager,
  SessionStore,
} from "@spy4x/server/sign-in"
import {
  AuthAuditEventType,
  type OAuthProviderId,
  oauthProviderId,
  PROVIDER_PROOF_MINUTES,
  SIGN_IN_LINK_METHOD,
  type SignInMethod,
  type SignInMethodsResponse,
} from "@domain/identity"
import { PASSKEY_METHOD, passkeyIdentifier, type PasskeySummary } from "@server/auth/passkeys.ts"
import type { AppDbBase } from "./db-base.ts"
import type { AppAuthState } from "./sign-in.ts"
import { type AuditRowBuilder, recordMethodChange } from "./oauth-audit.ts"

/** What {@link OAuthOperations.unlink} did. */
export enum UnlinkOutcome {
  Unlinked = 1,
  /** Unlinked, and it was the method this device signed in with: the cookie is cleared. */
  UnlinkedAndSignedOut = 2,
  /** No provider method or passkey with this id on the account. The password is never unlinked. */
  NotFound = 3,
  /** It is the only way in. Nothing changed. */
  LastMethod = 4,
}

/** Dependencies needed to inspect and unlink an account's sign-in methods. */
export interface OAuthMethodsDeps {
  db: AppDbBase
  enabled: ReadonlyMap<OAuthProviderId, OAuthProviderConfig>
  sessions: SessionManager<AuthSessionRecord>
  sessionsOver(store: SessionStore<AuthSessionRecord>): SessionManager<AuthSessionRecord>
  secondFactorAtSignUp(user: AuthUser): Promise<SecondFactorStatus>
  cookie: SessionCookie
  clock: { now(): number }
  auditRow: AuditRowBuilder
  signInWith(
    id: OAuthProviderId,
    over: {
      store: AuthStore
      sessions: SessionManager<AuthSessionRecord>
      secondFactorFor: (user: AuthUser) => Promise<SecondFactorStatus>
    },
  ): ConfirmableOAuthSignIn
}

/** Builds the `methods`, `proofUntil` and `unlink` operations of {@link createOAuthOperations}. */
export function createOAuthMethods(deps: OAuthMethodsDeps) {
  const { db, enabled, sessions, cookie, clock } = deps

  /** Which way in a key is, or `null` for a key nobody can sign in with now. */
  function kindOf(key: AuthKey): SignInMethod["kind"] | null {
    if (key.method === PASSWORD_METHOD) return key.secret ? "password" : null
    if (key.method === PASSKEY_METHOD) return "passkey"
    const id = key.method.startsWith("oauth:") ? oauthProviderId(key.method.slice(6)) : null
    return id !== null && enabled.has(id) ? id : null
  }

  function describe(
    keys: AuthKey[],
    currentKeyId: number,
    passkeys: readonly PasskeySummary[],
  ): Omit<SignInMethodsResponse, "providerProofUntil" | "emailLink"> {
    const passkeyOf = (keyId: number) => {
      const found = passkeys.find((passkey) => passkey.keyId === keyId)
      return found
        ? {
          name: found.name,
          createdAt: found.createdAt.toISOString(),
          lastUsedAt: found.lastUsedAt?.toISOString() ?? null,
        }
        : undefined
    }
    const ways = keys.flatMap((key) => {
      const kind = kindOf(key)
      return kind === null ? [] : [{ key, kind }]
    })
    // A sign-in code reaches the account while another key holds its address proven: the address
    // stays the account's after `key` goes, so a code still finds it.
    const linkOutlives = (key: AuthKey) =>
      keys.some((other) => other.id !== key.id && other.email !== null && other.provenAt !== null)
    return {
      methods: ways.map(({ key, kind }) => ({
        id: key.id,
        kind,
        // An older account's password key carries a username and no address.
        email: key.email ?? (kind === "password" ? key.subject : null),
        current: key.id === currentKeyId,
        canUnlink: kind !== "password" && (ways.length > 1 || linkOutlives(key)),
        passkey: kind === "passkey" ? passkeyOf(key.id) : undefined,
      })),
      available: [...enabled.keys()].filter((id) => !ways.some((way) => way.kind === id)),
    }
  }

  async function proofUntil({ session }: AppAuthState): Promise<Date | null> {
    const key = await db.authStore.findKeyById(session.keyId)
    // A passkey sign-in proves as much as a provider's: the device verified the person. A
    // sign-in code proves the mailbox, which is what a reset code proves too.
    const proves = key &&
      (key.method.startsWith("oauth:") || key.method === PASSKEY_METHOD ||
        key.method === SIGN_IN_LINK_METHOD)
    if (!proves) return null
    // The session row the request carries has no start time; the devices list has it.
    const started = (await sessions.listForUser(session.userId))
      .find((row) => row.id === session.id)?.createdAt
    if (!started) return null
    const until = started.getTime() + PROVIDER_PROOF_MINUTES * 60_000
    return until > clock.now() ? new Date(until) : null
  }

  async function methods(state: AppAuthState): Promise<SignInMethodsResponse> {
    const { user, session } = state
    return {
      ...describe(
        await db.authStore.listKeys(user.id),
        session.keyId,
        await db.passkeys.list(user.id),
      ),
      providerProofUntil: (await proofUntil(state))?.toISOString() ?? null,
      emailLink: await hasProvenAddress(db.authStore, user.id),
    }
  }

  async function unlink(
    c: Context,
    { user, session }: AppAuthState,
    keyId: number,
  ): Promise<UnlinkOutcome> {
    const outcome = await db.begin(async (tx) => {
      // Two unlinks at once each see the other's method as the one that remains; the lock makes
      // the second read after the first has finished.
      await tx.lockUser(user.id)
      const { methods: currentMethods } = describe(
        await tx.authStore.listKeys(user.id),
        session.keyId,
        await tx.passkeys.list(user.id),
      )
      const method = currentMethods.find((candidate) => candidate.id === keyId)
      if (!method || method.kind === "password") return UnlinkOutcome.NotFound
      if (!method.canUnlink) return UnlinkOutcome.LastMethod
      // The devices that signed in with this method stop getting the account's notifications.
      // Their sessions go with the key, so their subscriptions are found first; a
      // refusal below rolls this back with the rest.
      await tx.pushTokens.removeOfKey(user.id, keyId)
      if (method.kind === "passkey") {
        // The key's sessions go with it (`auth_sessions` cascades), and so does its passkey row.
        if (!(await tx.authStore.deleteKey(user.id, keyId))) return UnlinkOutcome.NotFound
        await recordMethodChange(
          c,
          tx,
          user.id,
          AuthAuditEventType.SIGN_IN_METHOD_UNLINKED,
          PASSKEY_METHOD,
          deps.auditRow,
          passkeyIdentifier(method.passkey?.name ?? ""),
        )
        return method.current ? UnlinkOutcome.UnlinkedAndSignedOut : UnlinkOutcome.Unlinked
      }
      const removed = await deps.signInWith(method.kind, {
        store: tx.authStore,
        sessions: deps.sessionsOver(tx.sessionStore),
        secondFactorFor: deps.secondFactorAtSignUp,
      }).disconnect(user.id, keyId)
      if (!removed) return UnlinkOutcome.NotFound
      await recordMethodChange(
        c,
        tx,
        user.id,
        AuthAuditEventType.SIGN_IN_METHOD_UNLINKED,
        `oauth:${method.kind}`,
        deps.auditRow,
      )
      return method.current ? UnlinkOutcome.UnlinkedAndSignedOut : UnlinkOutcome.Unlinked
    })
    if (outcome === UnlinkOutcome.UnlinkedAndSignedOut) {
      cookie.clear(c)
      c.set("auth", null)
    }
    return outcome
  }

  return { methods, proofUntil, unlink }
}
