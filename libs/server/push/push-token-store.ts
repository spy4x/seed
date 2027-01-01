import type { Sql } from "@spy4x/server/db"
import { createPostgresSessionStore } from "@spy4x/server/auth/postgres"
import { SessionStatus } from "@spy4x/server/sign-in"
import type { PushSubscriptionStore } from "@spy4x/integrations/push"

/** One stored Web Push subscription: a single browser on a single device of one user. */
export interface PushTokenRecord {
  id: number
  userId: number
  deviceId: string
  endpoint: string
  auth: string
  p256dh: string
  /** "Firefox on Linux": the name of the session that stored the row; '' when unknown. */
  deviceName: string
  createdAt: Date
  updatedAt: Date
}

/** One subscription to store: whose, which device, and what the browser handed over. */
export interface PushTokenInput {
  userId: number
  deviceId: string
  endpoint: string
  auth: string
  p256dh: string
}

/**
 * The most devices of one person that get their notifications. Every notification is sent to each,
 * so this bounds what one costs; more browsers than a person uses.
 */
export const PUSH_DEVICES_MAX = 20

/**
 * New devices one person may add in an hour. Each is sent a welcome push at once; nobody signs in
 * on this many browsers in an hour.
 */
export const PUSH_REGISTRATIONS_PER_HOUR = 20

/** Thrown when a person adds more than {@link PUSH_REGISTRATIONS_PER_HOUR} devices. */
export class PushRegistrationLimitError extends Error {
  constructor() {
    super("Too many devices were added in the last hour. Try again later.")
    this.name = "PushRegistrationLimitError"
  }
}

/**
 * What `WebPushService` needs from storage. `deleteByEndpoint` is the half of the library's
 * `PushSubscriptionStore` the sender calls for a subscription the push service reports gone.
 */
export interface PushTokenStore extends Pick<PushSubscriptionStore, "deleteByEndpoint"> {
  /** Live subscriptions of one user, newest first. */
  listByUser(userId: number): Promise<PushTokenRecord[]>
  /**
   * Creates the user's subscription for this device, or replaces the one already there. The row
   * records no session, so ending the user's other sessions removes it.
   */
  upsert(input: PushTokenInput): Promise<PushTokenRecord>
  /**
   * {@link upsert}, but only while session `sessionId` of the user is live; `null`, and nothing
   * stored, when it has ended. A request that authenticated before a password reset and stores
   * after it is refused here.
   *
   * A device past {@link PUSH_DEVICES_MAX} replaces the one that registered longest ago. A new
   * device past the hourly limit throws {@link PushRegistrationLimitError} and stores nothing;
   * one that is already there may register again at any time.
   */
  upsertForSession(input: PushTokenInput & { sessionId: number }): Promise<PushTokenRecord | null>
  /** Marks the user's subscription for this device deleted. Other users' rows are never touched. */
  remove(input: { userId: number; deviceId: string }): Promise<void>
}

/**
 * Creates the user's subscription for this device, or replaces the one already there. The row is
 * named after session `sessionId`: the name sign-in worked out from that browser's user agent
 * (`deviceOf` in `sign-in.ts`), never anything the client sent. No session, no name.
 */
async function upsertWith(
  sql: Sql,
  { userId, deviceId, endpoint, auth, p256dh }: PushTokenInput,
  sessionId: number | null = null,
): Promise<PushTokenRecord> {
  const rows = await sql<PushTokenRecord[]>`
    INSERT INTO user_push_tokens (user_id, device_id, endpoint, auth, p256dh, session_id,
      device_name)
    VALUES (${userId}, ${deviceId}, ${endpoint}, ${auth}, ${p256dh}, ${sessionId},
      COALESCE((
        SELECT device_name FROM auth_sessions WHERE id = ${sessionId} AND user_id = ${userId}
      ), ''))
    ON CONFLICT (user_id, device_id) WHERE deleted_at IS NULL
    DO UPDATE SET endpoint = EXCLUDED.endpoint, auth = EXCLUDED.auth,
      p256dh = EXCLUDED.p256dh, session_id = EXCLUDED.session_id,
      device_name = EXCLUDED.device_name, updated_at = NOW()
    RETURNING id, user_id, device_id, endpoint, auth, p256dh, device_name, created_at, updated_at`
  return rows[0]
}

/**
 * Throws when the device is a new one and the person added the hour's last already. Removed devices
 * count too, so removing one makes no room.
 */
async function refusePastHourlyLimit(
  sql: Sql,
  { userId, deviceId }: Pick<PushTokenInput, "userId" | "deviceId">,
): Promise<void> {
  const [{ known, added }] = await sql<{ known: boolean; added: number }[]>`
    SELECT COALESCE(bool_or(deleted_at IS NULL AND device_id = ${deviceId}), false) AS known,
      (count(*) FILTER (WHERE created_at > NOW() - INTERVAL '1 hour'))::int AS added
    FROM user_push_tokens WHERE user_id = ${userId}`
  if (!known && added >= PUSH_REGISTRATIONS_PER_HOUR) throw new PushRegistrationLimitError()
}

/** Marks deleted the person's devices past {@link PUSH_DEVICES_MAX}, never the one just stored. */
async function removeOldestPastMax(
  sql: Sql,
  { id, userId }: Pick<PushTokenRecord, "id" | "userId">,
): Promise<void> {
  await sql`
    UPDATE user_push_tokens
    SET deleted_at = NOW(), updated_at = NOW()
    WHERE id IN (
      SELECT id FROM user_push_tokens
      WHERE deleted_at IS NULL AND user_id = ${userId} AND id <> ${id}
      ORDER BY updated_at DESC, id DESC
      OFFSET ${PUSH_DEVICES_MAX - 1}
    )`
}

/**
 * The store over `user_push_tokens`. Needs a client built with `postgres.camel` (as `db.ts` does),
 * so columns come back as `userId`, `deviceId` and so on. Reads and writes go straight to
 * Postgres, never through a cache: a subscription that was removed must not be sent to.
 */
export function createPushTokenStore(sql: Sql): PushTokenStore {
  return {
    async listByUser(userId) {
      return await sql<PushTokenRecord[]>`
        SELECT p.id, p.user_id, p.device_id, p.endpoint, p.auth, p.p256dh, p.device_name,
          p.created_at, p.updated_at
        FROM user_push_tokens p
        WHERE p.deleted_at IS NULL AND p.user_id = ${userId}
          AND (
            p.session_id IS NULL OR EXISTS (
              SELECT 1 FROM auth_sessions s
              WHERE s.id = p.session_id AND s.user_id = p.user_id
                AND s.status = ${SessionStatus.Active} AND s.expires_at > NOW()
            )
          )
        ORDER BY p.created_at DESC, p.id DESC`
    },
    upsert: (input) => upsertWith(sql, input),
    async upsertForSession({ sessionId, ...input }) {
      return await sql.begin(async (tx) => {
        // The lock a password reset takes (`AppDbBase.lockUser`): this write either commits
        // before the reset removes every subscription, or runs after it and finds the session
        // ended. The session is read in a statement of its own, after the lock: one statement's
        // snapshot is taken before it waits, and would still see the session live.
        await tx`SELECT 1 FROM users WHERE id = ${input.userId} FOR UPDATE`
        const session = await createPostgresSessionStore(tx as unknown as Sql).findById(sessionId)
        const live = session !== null && session.userId === input.userId &&
          session.status === SessionStatus.Active && session.expiresAt.getTime() > Date.now()
        if (!live) return null
        // The same lock makes registrations of one person take turns, so both counts are exact.
        await refusePastHourlyLimit(tx as unknown as Sql, input)
        const stored = await upsertWith(tx as unknown as Sql, input, sessionId)
        await removeOldestPastMax(tx as unknown as Sql, stored)
        return stored
      })
    },
    async remove({ userId, deviceId }) {
      await sql`
        UPDATE user_push_tokens
        SET deleted_at = NOW(), updated_at = NOW()
        WHERE deleted_at IS NULL AND user_id = ${userId} AND device_id = ${deviceId}`
    },
    async deleteByEndpoint(userId, endpoint) {
      await sql`
        UPDATE user_push_tokens
        SET deleted_at = NOW(), updated_at = NOW()
        WHERE deleted_at IS NULL AND user_id = ${userId} AND endpoint = ${endpoint}`
    },
  }
}

/**
 * Marks every stored subscription of `userId` deleted, so no browser of the account gets its
 * notifications any more. A password reset calls it inside its transaction: whoever had
 * the account before the owner took it back keeps no browser that the account pushes to. Other
 * users' rows are never touched.
 */
export async function removeAllPushTokensOf(sql: Sql, userId: number): Promise<void> {
  await sql`
    UPDATE user_push_tokens
    SET deleted_at = NOW(), updated_at = NOW()
    WHERE deleted_at IS NULL AND user_id = ${userId}`
}

/**
 * Marks deleted every subscription of `userId` that session `keepSessionId` did not store, so the
 * devices whose sessions were just ended stop getting the account's notifications. A row
 * stored before subscriptions recorded their session has none, and goes too. Other users' rows
 * are never touched.
 */
export async function removePushTokensOfOtherSessions(
  sql: Sql,
  userId: number,
  keepSessionId: number,
): Promise<void> {
  await sql`
    UPDATE user_push_tokens
    SET deleted_at = NOW(), updated_at = NOW()
    WHERE deleted_at IS NULL AND user_id = ${userId}
      AND session_id IS DISTINCT FROM ${keepSessionId}`
}

/** Marks deleted the subscription session `sessionId` of `userId` stored, if any. */
export async function removePushTokensOfSession(
  sql: Sql,
  userId: number,
  sessionId: number,
): Promise<void> {
  await sql`
    UPDATE user_push_tokens
    SET deleted_at = NOW(), updated_at = NOW()
    WHERE deleted_at IS NULL AND user_id = ${userId} AND session_id = ${sessionId}`
}

/**
 * Hands the subscriptions session `from` of `userId` stored to session `to`, for a step that
 * replaces this device's session with a new one (a password change, an address move): the device
 * keeps its notifications, and a later "sign out other devices" from it keeps them too.
 */
export async function movePushTokensToSession(
  sql: Sql,
  userId: number,
  from: number,
  to: number,
): Promise<void> {
  await sql`
    UPDATE user_push_tokens
    SET session_id = ${to}, updated_at = NOW()
    WHERE deleted_at IS NULL AND user_id = ${userId} AND session_id = ${from}`
}

/**
 * Marks deleted the subscriptions stored by the sessions of `userId` that key `keyId` signed in.
 * Unlinking a method deletes its key, and its sessions go with it by cascade, so this runs
 * first, while those sessions still name the key. Other users' rows are never touched.
 */
export async function removePushTokensOfKey(
  sql: Sql,
  userId: number,
  keyId: number,
): Promise<void> {
  await sql`
    UPDATE user_push_tokens
    SET deleted_at = NOW(), updated_at = NOW()
    WHERE deleted_at IS NULL AND user_id = ${userId}
      AND session_id IN (
        SELECT id FROM auth_sessions WHERE user_id = ${userId} AND key_id = ${keyId}
      )`
}

/**
 * Marks deleted every live subscription whose session is missing, expired, or no longer active
 * (including one pointing at another user's session). Rows without a session (`session_id IS NULL`)
 * are left intact. Setting `deleted_at` scrubs credentials via `erase_deleted_push_credentials`.
 */
export async function removeExpiredSessionPushTokens(sql: Sql): Promise<void> {
  await sql`
    UPDATE user_push_tokens
    SET deleted_at = NOW(), updated_at = NOW()
    WHERE deleted_at IS NULL AND session_id IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM auth_sessions s
        WHERE s.id = user_push_tokens.session_id AND s.user_id = user_push_tokens.user_id
          AND s.status = ${SessionStatus.Active} AND s.expires_at > NOW()
      )`
}
