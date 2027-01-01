/**
 * Listing an account's sign-in methods, checking whether a recent non-password sign-in still
 * stands in for the password (`proofUntil`), unlinking a provider method or passkey, and the review
 * of the passkeys and providers a password reset left in place, with a Telegram chat linked since.
 *
 * @module
 */

import type { Context } from "hono"
import type { AuthKey, AuthSessionRecord, AuthStore, AuthUser } from "@spy4x/server/auth"
import type { ConfirmableOAuthSignIn, OAuthProviderConfig } from "@spy4x/server/auth/oauth"
import { PASSWORD_METHOD } from "@spy4x/server/auth/password"
import { holdsProvenAddress } from "@server/auth/email-verification.ts"
import {
  type SecondFactorStatus,
  type SessionCookie,
  type SessionManager,
  SessionStatus,
  type SessionStore,
} from "@spy4x/server/sign-in"
import {
  AuthAuditEventType,
  type OAuthProviderId,
  oauthProviderId,
  PROVIDER_PROOF_MINUTES,
  SIGN_IN_LINK_METHOD,
  type SignInMethod,
  signInMethodPolicy,
  type SignInMethodsResponse,
  type SignInReview,
  type SignInReviewAnswer,
  TELEGRAM_METHOD,
} from "@domain/identity"
import { PASSKEY_METHOD, passkeyIdentifier, type PasskeySummary } from "@server/auth/passkeys.ts"
import type { AppDbBase } from "@server/db/db-base.ts"
import type { AppAuthState } from "./sign-in.ts"
import type { SignInParts } from "./sign-in-parts.ts"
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

/** What {@link OAuthOperations.answerReview} did. */
export enum ReviewOutcome {
  Kept = 1,
  Removed = 2,
  /** Removed, and one of them was what this device signed in with: the cookie is cleared. */
  RemovedAndSignedOut = 3,
  /** This session has ended, or no password would be left to sign in with. Nothing changed. */
  Refused = 4,
  AlreadyEnded = 5,
}

/** Dependencies needed to inspect and unlink an account's sign-in methods. */
export interface OAuthMethodsDeps {
  db: AppDbBase
  enabled: ReadonlyMap<OAuthProviderId, OAuthProviderConfig>
  sessions: SessionManager<AuthSessionRecord>
  sessionsOver(store: SessionStore<AuthSessionRecord>): SessionManager<AuthSessionRecord>
  secondFactorAtSignUp(tx: AppDbBase, user: AuthUser): Promise<SecondFactorStatus>
  cookie: SessionCookie
  clock: { now(): number }
  auditRow: AuditRowBuilder
  unlinkTelegramOf: SignInParts["unlinkTelegramOf"]
  signInWith(
    id: OAuthProviderId,
    over: {
      store: AuthStore
      sessions: SessionManager<AuthSessionRecord>
      secondFactorFor: (user: AuthUser) => Promise<SecondFactorStatus>
    },
  ): ConfirmableOAuthSignIn
}

/** Builds the sign-in method operations of {@link createOAuthOperations}, from `methods` down. */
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
  ): Omit<SignInMethodsResponse, "providerProofUntil"> {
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
    const entries = keys.map((key) => ({
      key,
      kind: kindOf(key),
      provenEmail: holdsProvenAddress(key),
    }))
    const policy = signInMethodPolicy(
      entries.map(({ key, kind, provenEmail }) => ({ id: key.id, kind, provenEmail })),
    )
    const ways = entries.filter((entry): entry is typeof entry & { kind: SignInMethod["kind"] } =>
      entry.kind !== null
    )
    return {
      methods: ways.map(({ key, kind }) => ({
        id: key.id,
        kind,
        // An older account's password key carries a username and no address.
        email: key.email ?? (kind === "password" ? key.subject : null),
        current: key.id === currentKeyId,
        canUnlink: policy.canUnlink(key.id),
        createdAt: key.createdAt.toISOString(),
        passkey: kind === "passkey" ? passkeyOf(key.id) : undefined,
      })),
      available: [...enabled.keys()].filter((id) => !ways.some((way) => way.kind === id)),
      emailLink: policy.emailLink,
    }
  }

  async function proofUntil({ session }: AppAuthState): Promise<Date | null> {
    const key = await db.authStore.findKeyById(session.keyId)
    // A passkey sign-in proves as much as a provider's: the device verified the person. A
    // sign-in code proves the mailbox, which is what a reset code proves too.
    const proves = key &&
      (key.method.startsWith("oauth:") || key.method === PASSKEY_METHOD ||
        key.method === SIGN_IN_LINK_METHOD)
    return proves ? await sessionProofUntil(session) : null
  }

  async function confirmedByPasskey({ session, user }: AppAuthState): Promise<boolean> {
    const key = await db.authStore.findKeyById(session.keyId)
    return key?.method === PASSKEY_METHOD && key.userId === user.id &&
      session.userId === user.id && (await sessionProofUntil(session)) !== null
  }

  async function sessionProofUntil(session: AuthSessionRecord): Promise<Date | null> {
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
    }
  }

  async function unlink(
    c: Context,
    { user, session }: AppAuthState,
    keyId: number,
  ): Promise<UnlinkOutcome> {
    const outcome = await db.begin(async (tx) => {
      // A reset may claim the address this method releases. Queue before either lock.
      await tx.lockAuthUser(user.id)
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
      // Codes to link a Telegram chat that this person asked for and has not used end too.
      await tx.telegram.dropPending(user.id)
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
        secondFactorFor: (authUser) => deps.secondFactorAtSignUp(tx, authUser),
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

  async function review({ user, session }: AppAuthState): Promise<SignInReview | null> {
    const keys = await db.signInReview.list(user.id)
    if (keys.length === 0) return null
    return {
      resetAt: keys[0].resetAt.toISOString(),
      methods: keys.map((key) =>
        key.method === TELEGRAM_METHOD
          ? {
            id: key.id,
            kind: "telegram",
            current: false,
            createdAt: key.createdAt.toISOString(),
          }
          : {
            id: key.id,
            kind: oauthProviderId(key.method.slice("oauth:".length)) ?? "passkey",
            email: key.email,
            current: key.id === session.keyId,
            createdAt: key.createdAt.toISOString(),
            passkey: key.passkeyName === null ? undefined : {
              name: key.passkeyName,
              createdAt: key.createdAt.toISOString(),
              lastUsedAt: key.lastUsedAt?.toISOString() ?? null,
            },
          }
      ),
    }
  }

  async function answerReview(
    c: Context,
    { user, session }: AppAuthState,
    answer: SignInReviewAnswer["answer"],
  ): Promise<ReviewOutcome> {
    const outcome = await db.begin(async (tx) => {
      // As in `unlink`: an unlink or a second answer at the same time waits for this one.
      await tx.lockUser(user.id)
      // A reset that finished since the password was checked ended this session and asks anew.
      const current = await tx.sessionStore.findById(session.id)
      if (current?.status !== SessionStatus.Active) return ReviewOutcome.Refused
      const keys = await tx.signInReview.list(user.id)
      if (keys.length === 0) return ReviewOutcome.AlreadyEnded
      if (answer === "keep") {
        await tx.signInReview.end(user.id)
        await tx.authAudit.insert(
          deps.auditRow(c, user.id, AuthAuditEventType.SIGN_IN_METHODS_KEPT),
        )
        return ReviewOutcome.Kept
      }
      const password = (await tx.authStore.listKeys(user.id))
        .find((key) => key.method === PASSWORD_METHOD)
      if (!password?.secret) return ReviewOutcome.Refused
      // Also when no chat is listed: a waiting code would link one after this.
      await deps.unlinkTelegramOf(tx, c, user.id, "sign-in-review")
      for (const key of keys.filter((key) => key.method !== TELEGRAM_METHOD)) {
        // The order `unlink` keeps. The key goes through the store, not its provider's
        // `disconnect`, which a provider that is off does not have.
        await tx.pushTokens.removeOfKey(user.id, key.id)
        await tx.authStore.deleteKey(user.id, key.id)
        await recordMethodChange(
          c,
          tx,
          user.id,
          AuthAuditEventType.SIGN_IN_METHOD_UNLINKED,
          key.method,
          deps.auditRow,
          key.passkeyName === null ? undefined : passkeyIdentifier(key.passkeyName),
        )
      }
      await tx.signInReview.end(user.id)
      return keys.some((key) => key.id === session.keyId)
        ? ReviewOutcome.RemovedAndSignedOut
        : ReviewOutcome.Removed
    })
    if (outcome === ReviewOutcome.RemovedAndSignedOut) {
      cookie.clear(c)
      c.set("auth", null)
    }
    return outcome
  }

  return { methods, proofUntil, confirmedByPasskey, unlink, review, answerReview }
}
