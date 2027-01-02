/**
 * Auth-store proxies and audit/mail writers shared across OAuth sign-in, pending sign-up
 * confirmation and sign-in method linking/unlinking.
 *
 * @module
 */

import type { Context } from "hono"
import type { AuthKey, AuthStore, NewAuthKey } from "@spy4x/server/auth"
import { OAuthOutcome, type OAuthSignInResult } from "@spy4x/server/auth/oauth"
import { PASSWORD_METHOD } from "@spy4x/server/auth/password"
import { type AuthAuditBase, AuthAuditEventType } from "@domain/identity"
import type { SignInMethodChange } from "@server/jobs/sign-in-method-mail.ts"
import type { AppDbBase } from "@server/db/db-base.ts"

/** Builds an `auth_audits` row for the request context `c`. */
export type AuditRowBuilder = (
  c: Context,
  userId: number,
  eventType: AuthAuditEventType,
  identifier?: string | null,
) => AuthAuditBase

/** `store`, noting in `found` every key a lookup by method and subject answered. */
export function notingFoundKeys(store: AuthStore, found: AuthKey[]): AuthStore {
  return new Proxy(store, {
    get(target, name, receiver) {
      if (name === "findKey") {
        return async (method: string, subject: string) => {
          const key = await target.findKey(method, subject)
          if (key) found.push(key)
          return key
        }
      }
      const value = Reflect.get(target, name, receiver)
      return typeof value === "function" ? value.bind(target) : value
    },
  })
}

/**
 * `store`, running `lock` before each read of a user. A link reads its user once the provider has
 * answered and before it touches a key or an address. A lock taken here is therefore never held
 * while the provider answers, and comes before the rows a removal takes after the account's.
 */
export function lockingBeforeUser(
  store: AuthStore,
  lock: (userId: number) => Promise<void>,
): AuthStore {
  return new Proxy(store, {
    get(target, name, receiver) {
      if (name === "findUser") {
        return async (userId: number) => {
          await lock(userId)
          return await target.findUser(userId)
        }
      }
      const value = Reflect.get(target, name, receiver)
      return typeof value === "function" ? value.bind(target) : value
    },
  })
}

/**
 * `store`, noting in `taken` each password claim to an address that a write took away. The
 * package deletes every other user's unproven claim to an address as it writes a key that
 * proves it (a new user's first key, or a key added to a user) and reports nothing. So the
 * claim is read before the write and looked for again after. That it is gone afterwards is the
 * fact the audit row records: only another user's unproven claim is ever deleted by the write.
 */
export function reportingTakenClaims(store: AuthStore, taken: AuthKey[]): AuthStore {
  const noting = async <T>(key: NewAuthKey, write: () => Promise<T>): Promise<T> => {
    const claim = key.email === null ? null : await store.findKey(PASSWORD_METHOD, key.email)
    const written = await write()
    if (claim && await store.findKeyById(claim.id) === null) taken.push(claim)
    return written
  }
  return new Proxy(store, {
    get(target, name, receiver) {
      if (name === "addKey") {
        return (userId: number, key: NewAuthKey) => noting(key, () => target.addKey(userId, key))
      }
      if (name === "createUserWithKey") {
        return (key: NewAuthKey) => noting(key, () => target.createUserWithKey(key))
      }
      const value = Reflect.get(target, name, receiver)
      return typeof value === "function" ? value.bind(target) : value
    },
  })
}

/** One audit row for each account whose unconfirmed claim to an address a new `method` key took. */
export async function writeTakenClaims(
  c: Context,
  tx: AppDbBase,
  taken: AuthKey[],
  method: string,
  auditRow: AuditRowBuilder,
): Promise<void> {
  for (const claim of taken) {
    await tx.authAudit.insert(
      auditRow(c, claim.userId, AuthAuditEventType.UNCONFIRMED_ADDRESS_TAKEN, method),
    )
  }
}

/**
 * A sign-in method linked to or unlinked from user `userId`: its audit row, and the mail that
 * tells the person, both in the change's transaction `tx`, so the mail goes exactly when
 * the change stands.
 */
export async function recordMethodChange(
  c: Context,
  tx: AppDbBase,
  userId: number,
  change: SignInMethodChange,
  method: string,
  auditRow: AuditRowBuilder,
  identifier: string = method,
): Promise<void> {
  await tx.authAudit.insert(auditRow(c, userId, change, identifier))
  await tx.signInMethodMail.queue(userId, change, method)
}

/** The audit rows of a provider sign-in of an existing user: the link, when one was made, then the sign-in. */
export async function writeSignInAudit(
  c: Context,
  tx: AppDbBase,
  { user, key, outcome }: OAuthSignInResult,
  auditRow: AuditRowBuilder,
): Promise<void> {
  if (outcome === OAuthOutcome.Linked) {
    await recordMethodChange(
      c,
      tx,
      user.id,
      AuthAuditEventType.SIGN_IN_METHOD_LINKED,
      key.method,
      auditRow,
    )
  }
  await tx.authAudit.insert(auditRow(c, user.id, AuthAuditEventType.SIGNED_IN, key.method))
}
