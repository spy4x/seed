/**
 * Framework-free password account creation shared by the API (`apps/api/services/sign-up.ts`) and
 * the worker (`apps/worker/sign-up.ts`).
 *
 * - Password hashing runs before `db.begin()` so no pool connection waits on PBKDF2.
 * - The auth user and password key, profile row, first group, starter-data marker, `SIGNED_UP`
 *   audit row, and optional `onCreated` callback share one transaction.
 *
 * @module
 */

import { AuthConflictError, normalizeEmail } from "@spy4x/server/auth"
import { PASSWORD_METHOD } from "@spy4x/server/auth/password"
import type { PasswordHasher } from "@spy4x/server/sign-in"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import {
  type AuthAuditBase,
  AuthAuditEventType,
  type Language,
  type User,
  UserMFAStatus,
  UserRole,
} from "@domain/identity"
import type { AppDbBase } from "@server/db/db-base.ts"
import { firstGroupName } from "@server/groups/group-store.ts"

/** Inputs to {@link createPasswordAccount}. */
export interface PasswordAccountOptions<T = undefined> {
  db: AppDbBase
  email: string
  password: string
  hasher: PasswordHasher
  /** Id of the person's first group. Defaults to a new UUIDv7. */
  firstGroupId?: string
  /** Language for the first group name and starter data. Defaults to English (`"en"`). */
  language?: Language
  /** Builds the `SIGNED_UP` audit row. Defaults to no IP or user agent. */
  audit?: (userId: number, normalizedEmail: string) => AuthAuditBase
  /** Runs inside the same transaction after the account and audit row are written. */
  onCreated?: (tx: AppDbBase, created: { user: User; keyId: number }) => Promise<T>
}

/** Result of {@link createPasswordAccount}. */
export interface PasswordAccountResult<T = undefined> {
  user: User
  extra: T
}

/**
 * Creates a password account with an unproven key, its profile, first group, starter-data job, and
 * `SIGNED_UP` audit row in one transaction. Returns `null` when `email` is rejected by
 * `normalizeEmail`, `password` is not a non-empty string, `hasher.hash` throws `RangeError` or
 * `TypeError`, an account already owns the proven address, or `createUserWithKey` hits
 * `AuthConflictError`.
 */
export async function createPasswordAccount<T = undefined>(
  options: PasswordAccountOptions<T>,
): Promise<PasswordAccountResult<T> | null> {
  const {
    db,
    email,
    password,
    hasher,
    firstGroupId = uuidV7(),
    language = `en`,
    audit,
    onCreated,
  } = options
  const normalized = normalizeEmail(email)
  if (normalized === null) return null
  // The API route schema enforces its own length rule; match `minPasswordLength: 1` here.
  if (typeof password !== `string` || password.length < 1) return null
  // Hash before `db.begin()` so no pool connection is held during PBKDF2.
  let secret: string
  try {
    secret = await hasher.hash(password)
  } catch (error) {
    if (error instanceof RangeError || error instanceof TypeError) return null
    throw error
  }
  try {
    return await db.begin(async (tx) => {
      // `auth_keys` enforces uniqueness on `(method, subject)`, not on proven emails across
      // methods, so refuse when another sign-in method already proved this address.
      if (await tx.authStore.findUserIdByProvenEmail(normalized) !== null) return null
      const authCreated = await tx.authStore.createUserWithKey({
        method: PASSWORD_METHOD,
        subject: normalized,
        email: normalized,
        secret,
        provenAt: null,
      })
      const user = await tx.user.createForAuthUser(authCreated.user.id, {
        firstName: ``,
        lastName: ``,
        mfa: UserMFAStatus.NOT_CONFIGURED,
        role: UserRole.VIEWER,
        lastLoginAt: new Date(),
      })
      await tx.group.createFirst({ id: firstGroupId, name: firstGroupName(language) }, user.id)
      await tx.starterData.queue(user.id, language)
      await tx.authAudit.insert(
        audit?.(user.id, normalized) ?? {
          userId: user.id,
          eventType: AuthAuditEventType.SIGNED_UP,
          identifier: normalized,
          ip: null,
          userAgent: null,
        },
      )
      const extra = onCreated
        ? await onCreated(tx, { user, keyId: authCreated.key.id })
        : undefined as T
      return { user, extra }
    })
  } catch (error) {
    if (error instanceof AuthConflictError) return null
    throw error
  }
}
