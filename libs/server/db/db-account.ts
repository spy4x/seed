/**
 * Account, sign-in and user-facing database accessors built per access from a `Sql` handle, used
 * by {@link AppDbBase} so every call inside `begin()` shares its transaction.
 *
 * @module
 */

import type postgres from "postgres"
import type { AttachmentUploadBudget } from "@domain/attachments"
import type {
  AccountDeletionBlocker,
  AuthAuditBase,
  GuestEventKind,
  GuestReminderKind,
  OnboardingMark,
  OnboardingStatus,
  PreferencesDevice,
  User,
} from "@domain/identity"
import type { WeeklyDigestSetting, WeeklyDigestState } from "@domain/notifications"
import type { RowCache, Sql } from "@spy4x/server/db"
import { PASSWORD_METHOD } from "@spy4x/server/auth/password"
import {
  anyPicture,
  readablePicture,
  setUserPicture,
  type StoredPicture,
} from "@server/auth/profile-pictures.ts"
import {
  cancelUpload,
  type LedgerUpload,
  queueFileDeletion,
  reserveUpload,
  settleUpload,
  unclaimUpload,
} from "@server/files/upload-ledger.ts"
import { signUpRequests } from "@server/auth/sign-up-requests.ts"
import { signInCodeRequests } from "@server/auth/sign-in-codes.ts"
import { enqueueSignInCodeMail } from "@server/jobs/sign-in-code-mail.ts"
import { passwordResetRequests } from "@server/auth/password-reset.ts"
import { enqueueSignUpCodeMail } from "@server/jobs/sign-up-code-mail.ts"
import { enqueuePasswordResetCodeMail } from "@server/jobs/password-reset-mail.ts"
import { requestTrace } from "@server/http/request-trace.ts"
import {
  accountDeletionBlockers,
  cancelAccountDeletion,
  isAccountDeletionWaiting,
  lockAccountForDeletion,
  recordAccountDeletion,
} from "@server/auth/account-deletion.ts"
import {
  scheduleAccountDeletionJobs,
  scheduleAccountRestoredMail,
} from "@server/jobs/account-deletion.ts"
import {
  createGuestIdentity,
  deleteGuest,
  dropGuestSwitch,
  findGuestSwitch,
  guestHoldings,
  guestStats,
  type GuestSwitch,
  isGuestUser,
  keepGuest,
  moveGuestGroups,
  recordGuestEvent,
  remindGuest,
  renewGuestSession,
  saveGuestSwitch,
} from "@server/auth/guests.ts"
import {
  findPasskey,
  insertPasskey,
  listPasskeys,
  type NewPasskey,
  passkeyDescriptors,
  type PasskeySummary,
  recordPasskeyUse,
  renamePasskey,
  type StoredPasskey,
} from "@server/auth/passkeys.ts"
import {
  endSignInReview,
  listReviewedKeys,
  type ReviewedKey,
  startSignInReview,
} from "@server/auth/sign-in-review.ts"
import { markOnboarding, readOnboarding } from "@server/auth/onboarding.ts"
import { preferencesStore, recordFirstDevice } from "@server/auth/preferences.ts"
import { readWeeklyDigest, saveWeeklyDigest } from "@server/notifications/weekly-digest.ts"
import {
  movePushTokensToSession,
  removeAllPushTokensOf,
  removeExpiredSessionPushTokens,
  removePushTokensOfKey,
  removePushTokensOfOtherSessions,
  removePushTokensOfSession,
} from "@server/push/push-token-store.ts"

/** A user's authenticator-app enrolment, one row of `user_totp`. */
export interface UserTotp {
  userId: number
  /** The stored secret: sealed, or readable when it is older (`totp-secret.ts` opens both). */
  secret: string
  /** `null` while enrolment is not finished. */
  confirmedAt: Date | null
  /** Time step of the last accepted code, or `null` when none was accepted yet. */
  lastAcceptedStep: number | null
}

/**
 * A person's stored push subscriptions. Built per access, so a reset's transaction removes them
 * inside it.
 */
export function pushTokensAccess(sql: Sql) {
  return {
    removeAllOf: (userId: number): Promise<void> => removeAllPushTokensOf(sql, userId),
    /** Every subscription but the ones session `keep` stored. */
    removeAllBut: (userId: number, keep: number): Promise<void> =>
      removePushTokensOfOtherSessions(sql, userId, keep),
    removeOfSession: (userId: number, sessionId: number): Promise<void> =>
      removePushTokensOfSession(sql, userId, sessionId),
    moveToSession: (userId: number, from: number, to: number): Promise<void> =>
      movePushTokensToSession(sql, userId, from, to),
    /** The ones stored by the sessions key `keyId` signed in, before the key is deleted. */
    removeOfKey: (userId: number, keyId: number): Promise<void> =>
      removePushTokensOfKey(sql, userId, keyId),
    /** Every live subscription whose session is missing, expired, or no longer active. */
    removeOfExpiredSessions: (): Promise<void> => removeExpiredSessionPushTokens(sql),
  }
}

/** The passkey part of `passkey` keys. Built per access. */
export function passkeysAccess(sql: Sql) {
  return {
    insert: (passkey: NewPasskey): Promise<void> => insertPasskey(sql, passkey),
    list: (userId: number): Promise<PasskeySummary[]> => listPasskeys(sql, userId),
    descriptors: (userId: number) => passkeyDescriptors(sql, userId),
    find: (credentialId: string): Promise<StoredPasskey | null> => findPasskey(sql, credentialId),
    recordUse: (keyId: number, use: { counter: number; backedUp: boolean }): Promise<void> =>
      recordPasskeyUse(sql, keyId, use),
    rename: (userId: number, keyId: number, name: string): Promise<string | null> =>
      renamePasskey(sql, userId, keyId, name),
  }
}

/** The review of a person's other ways in after a password reset. Built per access. */
export function signInReviewAccess(sql: Sql) {
  return {
    start: (userId: number): Promise<void> => startSignInReview(sql, userId),
    end: (userId: number): Promise<void> => endSignInReview(sql, userId),
    list: (userId: number): Promise<ReviewedKey[]> => listReviewedKeys(sql, userId),
  }
}

/**
 * Takes the time of the last reset off a whole `users` row, in place, so no answer, event or cache
 * carries it: {@link signInReviewAccess} is its only reader.
 */
export function withoutReviewTime<T extends User | null | undefined>(row: T): T {
  if (row) delete (row as { signInReviewSince?: Date | null }).signInReviewSince
  return row
}

/**
 * Locks the user's row until the transaction ends. A token create, a password change and a
 * password reset all take it, so a create cannot commit a token made with the old password after
 * the change revoked the others. Inside `begin()` only.
 */
export async function lockUserRow(sql: Sql, userId: number): Promise<void> {
  await sql`SELECT 1 FROM users WHERE id = ${userId} FOR UPDATE`
}

/** A reset locks only the exact proven key it read, never another user's replacement. */
export async function lockPasswordKeyRow(
  sql: Sql,
  where: { userId: number } | { keyId: number },
): Promise<void> {
  if ("userId" in where) {
    await sql`
      SELECT 1 FROM auth_keys
      WHERE method = ${PASSWORD_METHOD} AND user_id = ${where.userId}
      FOR UPDATE
    `
  } else {
    await sql`
      SELECT 1 FROM auth_keys
      WHERE method = ${PASSWORD_METHOD} AND id = ${where.keyId}
      FOR UPDATE
    `
  }
}

/**
 * The `auth_audits` rows. Built per access: each row is written inside the transaction of the
 * action it records, so the action and its row are kept or undone together.
 */
export function authAuditAccess(sql: Sql) {
  return {
    /**
     * Writes one row. The client sends the IP and the user agent, so both are cut to their
     * column width: a long header must never fail the action the row records.
     */
    insert: async (row: AuthAuditBase): Promise<void> => {
      const ip = row.ip?.slice(0, 45) ?? null
      const userAgent = row.userAgent?.slice(0, 300) ?? null
      await sql`
        INSERT INTO auth_audits (user_id, event_type, identifier, ip, user_agent)
        VALUES (${row.userId}, ${row.eventType}, ${row.identifier}, ${ip}, ${userAgent})
      `
    },
  }
}

/**
 * Deleting one's own account (`@server/auth/account-deletion.ts`). Built per access: `lock`,
 * `request` and `cancel` belong inside `begin()`.
 */
export function accountDeletionAccess(sql: Sql) {
  return {
    /** The groups or plans that stop the user from deleting their account. */
    blockers: (userId: number): Promise<AccountDeletionBlocker[]> =>
      accountDeletionBlockers(sql, userId),
    /** Locks the live user row and their groups; `false` when the user is not live. */
    lock: (userId: number): Promise<boolean> => lockAccountForDeletion(sql, userId),
    /** Writes the waiting request and queues its mail and its delete for good. */
    request: async (userId: number) => {
      const request = await recordAccountDeletion(sql, userId)
      await scheduleAccountDeletionJobs(sql, request)
      return request
    },
    /** Removes the waiting request; `true` when there was one. */
    cancel: (userId: number): Promise<boolean> => cancelAccountDeletion(sql, userId),
    /** `true` while the user has a request waiting. */
    waiting: (userId: number): Promise<boolean> => isAccountDeletionWaiting(sql, userId),
    /** Records that a sign-in restored the account and queues the mail that says so. */
    restored: (userId: number): Promise<void> => scheduleAccountRestoredMail(sql, userId),
  }
}

/**
 * Guest accounts (`@server/auth/guests.ts`). Built per access, so inside `begin()` every write
 * joins the transaction. Keeping a guest also drops the cached `users` row, whose `guestSince`
 * the profile shows.
 */
export function guestsAccess(sql: Sql, cache: RowCache<User>) {
  const transaction = () => {
    if (!("savepoint" in sql)) throw new Error("A guest change must run inside begin()")
    return sql as unknown as postgres.TransactionSql
  }
  return {
    createIdentity: () => createGuestIdentity(sql),
    isGuest: (userId: number) => isGuestUser(sql, userId),
    event: (kind: GuestEventKind) => recordGuestEvent(sql, kind),
    keep: async (userId: number): Promise<boolean> => {
      const kept = await keepGuest(sql, userId)
      if (kept) await cache.delete(userId)
      return kept
    },
    renew: (userId: number, sessionId: number, now?: Date) =>
      renewGuestSession(sql, userId, sessionId, now),
    remind: (userId: number, kind: GuestReminderKind) => remindGuest(sql, userId, kind),
    holdings: (userId: number) => guestHoldings(sql, userId),
    saveSwitch: (userId: number, sw: GuestSwitch) => saveGuestSwitch(sql, userId, sw),
    findSwitch: (userId: number) => findGuestSwitch(sql, userId),
    dropSwitch: (userId: number) => dropGuestSwitch(sql, userId),
    moveGroups: (guestId: number, targetId: number) =>
      moveGuestGroups(transaction(), guestId, targetId),
    delete: async (userId: number): Promise<boolean> => {
      const deleted = await deleteGuest(transaction(), userId)
      if (deleted) await cache.delete(userId)
      return deleted
    },
    stats: (since?: Date) => guestStats(sql, since),
  }
}

/** The first-steps checklist and the tour (`@server/auth/onboarding.ts`). Built per access. */
export function onboardingAccess(sql: Sql) {
  return {
    /** What the person has done so far and what they closed, or `null` for no such person. */
    read: (userId: number): Promise<OnboardingStatus | null> => readOnboarding(sql, userId),
    /** Records that the person closed the checklist or ended the tour. */
    mark: (userId: number, mark: OnboardingMark): Promise<void> =>
      markOnboarding(sql, userId, mark),
  }
}

/** A person's display preferences (`@server/auth/preferences.ts`). Built per access. */
export function preferencesAccess(sql: Sql) {
  return {
    /** The versioned record, keyed by the person's id; the write is a compare-and-set. */
    store: preferencesStore(sql),
    /** Keeps the first device's zone and region format: the ones the person signed up with. */
    recordFirstDevice: (userId: number, device: PreferencesDevice): Promise<void> =>
      recordFirstDevice(sql, userId, device),
  }
}

/** A person's weekly digest setting (`@server/notifications/weekly-digest.ts`). Built per access. */
export function weeklyDigestAccess(sql: Sql) {
  return {
    read: (userId: number): Promise<WeeklyDigestState> => readWeeklyDigest(sql, userId),
    save: (userId: number, setting: WeeklyDigestSetting): Promise<WeeklyDigestState> =>
      saveWeeklyDigest(sql, userId, setting),
  }
}

/**
 * Profile pictures (`@server/auth/profile-pictures.ts`) and their signed uploads in the ledger
 * every feature shares (`@server/files/upload-ledger.ts`). Built per access, so inside `begin()`
 * every write joins the transaction. A change of picture also drops the cached `users` row.
 */
export function picturesAccess(sql: Sql, cache: RowCache<User>) {
  return {
    reserve: (upload: LedgerUpload, budget: AttachmentUploadBudget) =>
      reserveUpload(sql, upload, budget),
    claim: (id: string, userId: number) => settleUpload(sql, id, userId, `picture`),
    unclaim: (id: string, userId: number): Promise<void> =>
      unclaimUpload(sql, id, userId, `picture`),
    /** Queues an object for the worker to delete when the store did not answer. */
    queueDeletion: (objectKey: string): Promise<void> => queueFileDeletion(sql, objectKey),
    /** Forgets a queued deletion once its object is gone. */
    forgetDeletion: async (objectKey: string): Promise<void> => {
      await sql`DELETE FROM file_deletions WHERE object_key = ${objectKey}`
    },
    release: async (id: string, userId: number): Promise<void> => {
      await cancelUpload(sql, id, userId, `picture`)
    },
    set: async (userId: number, picture: StoredPicture | null) => {
      const result = await setUserPicture(sql, userId, picture)
      if (!result) return null
      await cache.delete(userId)
      return { ...result, user: withoutReviewTime(result.user) }
    },
    readable: (pictureId: string, viewerId: number) => readablePicture(sql, pictureId, viewerId),
    any: (pictureId: string) => anyPicture(sql, pictureId),
  }
}

/**
 * Sign-ups waiting for their code, and the code mails they ask for. Built per access, so a
 * transaction's copy writes inside the transaction.
 */
export function signUpRequestAccess(sql: Sql) {
  return {
    ...signUpRequests(sql),
    /** Queues a code mail to the address of the waiting sign-up `id`. */
    queueCode: (id: string): Promise<void> => enqueueSignUpCodeMail(sql, id, requestTrace()),
  }
}

/**
 * Sign-in codes: the requests, and queueing a code's mail. Built per access, so a transaction's
 * copy writes inside the transaction.
 */
export function signInCodeAccess(sql: Sql) {
  return {
    ...signInCodeRequests(sql),
    /** Queues a new code mail for the request `id`. */
    queueCode: (id: string): Promise<void> => enqueueSignInCodeMail(sql, id, requestTrace()),
  }
}

/**
 * Password resets waiting for their code, and the code mails they ask for. Built per access, so a
 * transaction's copy writes inside the transaction.
 */
export function passwordResetAccess(sql: Sql) {
  return {
    ...passwordResetRequests(sql),
    /** Queues a new code mail for the reset request `id`. */
    queueCode: (id: string): Promise<void> => enqueuePasswordResetCodeMail(sql, id, requestTrace()),
  }
}

/** Authenticator-app enrolments (`user_totp`). Built per access. */
export function userTotpAccess(sql: Sql) {
  const columns = () =>
    sql`
      user_id AS "userId", secret, confirmed_at AS "confirmedAt",
      last_accepted_step AS "lastAcceptedStep"
    `
  return {
    find: async (userId: number): Promise<UserTotp | null> =>
      (await sql<UserTotp[]>`SELECT ${columns()} FROM user_totp WHERE user_id = ${userId}`)[0] ??
        null,
    /** Starts (or restarts) an unfinished enrolment. Never touches a confirmed one. */
    savePending: async (userId: number, secret: string): Promise<boolean> =>
      (await sql`
        INSERT INTO user_totp (user_id, secret) VALUES (${userId}, ${secret})
        ON CONFLICT (user_id) DO UPDATE
          SET secret = EXCLUDED.secret, last_accepted_step = NULL, updated_at = NOW()
          WHERE user_totp.confirmed_at IS NULL
        RETURNING user_id
      `).length === 1,
    /**
     * Finishes enrolment with the step of the code that proved `secret`, given as stored, never
     * opened. Conditional, so a step that is not later than the last accepted one changes nothing,
     * and neither does a code for a secret that a new start replaced meanwhile. The recovery codes'
     * hashes are stored with it.
     */
    confirm: async (
      userId: number,
      secret: string,
      step: number,
      recoveryCodeHashes: string[],
    ): Promise<boolean> =>
      (await sql`
        UPDATE user_totp
        SET confirmed_at = NOW(), last_accepted_step = ${step}, updated_at = NOW(),
          recovery_code_hashes = ${recoveryCodeHashes}
        WHERE user_id = ${userId} AND secret = ${secret} AND confirmed_at IS NULL
          AND (last_accepted_step IS NULL OR last_accepted_step < ${step})
        RETURNING user_id
      `).length === 1,
    /**
     * Records the step of an accepted code on a confirmed enrolment. Conditional, so of two
     * requests carrying the same code only one succeeds.
     */
    acceptStep: async (userId: number, step: number): Promise<boolean> =>
      (await sql`
        UPDATE user_totp SET last_accepted_step = ${step}, updated_at = NOW()
        WHERE user_id = ${userId} AND confirmed_at IS NOT NULL
          AND (last_accepted_step IS NULL OR last_accepted_step < ${step})
        RETURNING user_id
      `).length === 1,
    /**
     * Removes a recovery code's hash from a confirmed enrolment. Conditional, so of two requests
     * carrying the same code only one succeeds.
     */
    spendRecoveryCode: async (userId: number, hash: string): Promise<boolean> =>
      (await sql`
        UPDATE user_totp
        SET recovery_code_hashes = array_remove(recovery_code_hashes, ${hash}), updated_at = NOW()
        WHERE user_id = ${userId} AND confirmed_at IS NOT NULL
          AND ${hash} = ANY(recovery_code_hashes)
        RETURNING user_id
      `).length === 1,
    /** Removes the enrolment, finished or not. */
    remove: async (userId: number): Promise<void> => {
      await sql`DELETE FROM user_totp WHERE user_id = ${userId}`
    },
    /** Removes an unfinished enrolment; `true` when there was one. Never touches a confirmed one. */
    removePending: async (userId: number): Promise<boolean> =>
      (await sql`
        DELETE FROM user_totp WHERE user_id = ${userId} AND confirmed_at IS NULL
        RETURNING user_id
      `).length === 1,
    deleteConfirmed: async (userId: number): Promise<boolean> =>
      (await sql`
        DELETE FROM user_totp WHERE user_id = ${userId} AND confirmed_at IS NOT NULL
        RETURNING user_id
      `).length === 1,
  }
}
