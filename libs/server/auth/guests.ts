/**
 * Guest accounts in Postgres: making one, keeping one (it gains a sign-in method and stays
 * the same user), moving a guest's groups into another account, deleting a guest, the clean-up of
 * empty and idle guests, the once-only inbox reminders and the counts the dashboard shows.
 *
 * A guest is a `users` row whose `guest_since` is set. A session must name a key, so a guest also
 * has one `auth_keys` row of method {@link GUEST_METHOD} with a random subject; no route signs in
 * with it, and keeping the account deletes it with every session made on it.
 *
 * Reads no environment and imports no singleton: the API and the worker both use it.
 *
 * @module
 */

import type postgres from "postgres"
import { ONE_DAY_IN_MILLISECONDS as DAY_MS } from "@spy4x/platform/universal/time-constants"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { SessionStatus } from "@spy4x/server/sign-in"
import { GROUP_RESTORE_DAYS } from "@domain/groups"
import {
  GUEST_EMPTY_DAYS,
  GUEST_IDLE_DAYS,
  GUEST_METHOD,
  GUEST_SESSION_DAYS,
  GUEST_SWITCH_MINUTES,
  GuestEventKind,
  GuestReminderKind,
  type GuestStats,
} from "@domain/identity"
import { NotificationKind } from "@domain/notifications"
import type { AttachmentKind } from "../attachments/kind.ts"
import { attachmentKinds } from "../attachments/registry.ts"
import { NOTES_ON } from "../notes/setup.ts"
import { createNotification } from "../notifications/create-notification.ts"
import { AUTHORED_TABLES, type AuthoredTable } from "./authored-tables.ts"
import { writeAuditEvent } from "../groups/audit.ts"
import { recordAccessChange } from "../groups/group-change-log.ts"
import { LARGE_ROWS_PER_SEQUENCE, passRowSequences } from "../groups/group-changes.ts"
import { INVITATION_EVENTS } from "../groups/invitation-revocation.ts"
import { OWNERSHIP_TRANSFERRED_EVENT } from "../groups/postgres-group-repository.ts"
import {
  accountDeletionBlockers,
  authoredBy,
  authorsReplaced,
  lockOwnedAndAuthoredGroups,
  stampAuthoredRows,
} from "./account-deletion.ts"
import { expireAccountDataExports } from "./data-export.ts"

/** The auth user and the guest key of a new guest, made by {@link createGuestIdentity}. */
export interface GuestIdentity {
  userId: number
  keyId: number
}

/**
 * Writes the `auth_users` row and the guest key of a new guest in the caller's transaction. The
 * caller writes the `users` row (with `guest_since`), the first group and the session after it.
 */
export async function createGuestIdentity(
  tx: postgres.Sql | postgres.TransactionSql,
): Promise<GuestIdentity> {
  const [user] = await tx<{ id: number }[]>`INSERT INTO auth_users DEFAULT VALUES RETURNING id`
  const [key] = await tx<{ id: number }[]>`
    INSERT INTO auth_keys (user_id, method, subject)
    VALUES (${user.id}, ${GUEST_METHOD}, ${uuidV7()})
    RETURNING id
  `
  return { userId: user.id, keyId: key.id }
}

/** Writes one row of the dashboard's guest counts. */
export async function recordGuestEvent(
  tx: postgres.Sql | postgres.TransactionSql,
  kind: GuestEventKind,
): Promise<void> {
  await tx`INSERT INTO guest_events (id, kind) VALUES (${uuidV7()}, ${kind})`
}

/** Whether `userId` is a guest who has not kept the account. */
export async function isGuestUser(sql: postgres.Sql, userId: number): Promise<boolean> {
  const rows = await sql`SELECT 1 FROM users WHERE id = ${userId} AND guest_since IS NOT NULL`
  return rows.length > 0
}

/**
 * Turns guest `userId` into a kept account, in the transaction that added the account's first
 * sign-in method: every session of the guest ends, the guest key goes, a waiting switch and the
 * unread reminders go, and the dashboard counts one kept guest. The caller signs the browser that
 * kept the account in with a new session on the new method's key: a guest's token was never
 * protected by a password, so it must not become the key to the kept account. `false`, and nothing
 * written, when the user is no guest (any more): keeping twice keeps once.
 */
export async function keepGuest(tx: postgres.Sql, userId: number): Promise<boolean> {
  const kept = await tx`
    UPDATE users SET guest_since = NULL, updated_at = now()
    WHERE id = ${userId} AND guest_since IS NOT NULL
    RETURNING id
  `
  if (kept.length === 0) return false
  // Deleting the guest key below would cascade to them too; said here, so nobody repoints them.
  await tx`
    DELETE FROM auth_sessions
    WHERE user_id = ${userId}
      AND key_id IN (SELECT id FROM auth_keys WHERE user_id = ${userId} AND method = ${GUEST_METHOD})
  `
  await tx`DELETE FROM auth_keys WHERE user_id = ${userId} AND method = ${GUEST_METHOD}`
  await tx`DELETE FROM guest_switches WHERE guest_user_id = ${userId}`
  await tx`
    DELETE FROM notifications
    WHERE user_id = ${userId} AND kind = ${NotificationKind.GuestReminder} AND read_at IS NULL
  `
  await recordGuestEvent(tx, GuestEventKind.Kept)
  return true
}

/**
 * Renews the session `sessionId` of guest `userId` to a full {@link GUEST_SESSION_DAYS} again, at
 * most once a day, and counts that day of use. Answers the new expiry when it renewed, so the
 * caller sends the cookie again, and how many days of use the guest has had; `null` when the
 * session was renewed less than a day ago, is not a guest's, or is no longer active.
 */
export async function renewGuestSession(
  sql: postgres.Sql,
  userId: number,
  sessionId: number,
  now: Date = new Date(),
): Promise<{ expiresAt: Date; visitDays: number } | null> {
  const expiresAt = new Date(now.getTime() + GUEST_SESSION_DAYS * DAY_MS)
  const renewedBefore = new Date(expiresAt.getTime() - DAY_MS)
  const due = await sql`
    SELECT 1 FROM auth_sessions
    WHERE id = ${sessionId} AND user_id = ${userId} AND status = ${SessionStatus.Active}
      AND expires_at <= ${renewedBefore}
      AND EXISTS (SELECT 1 FROM users WHERE id = ${userId} AND guest_since IS NOT NULL)
  `
  if (due.length === 0) return null
  // The update repeats the conditions: two requests can both read "due", and one counts the day.
  return await sql.begin(async (tx) => {
    const renewed = await tx`
      UPDATE auth_sessions SET expires_at = ${expiresAt}
      WHERE id = ${sessionId} AND user_id = ${userId} AND status = ${SessionStatus.Active}
        AND expires_at <= ${renewedBefore}
        AND EXISTS (SELECT 1 FROM users WHERE id = ${userId} AND guest_since IS NOT NULL)
      RETURNING id
    `
    if (renewed.length === 0) return null
    const [user] = await tx<{ visitDays: number }[]>`
      UPDATE users SET guest_visit_days = LEAST(guest_visit_days + 1, 32767)
      WHERE id = ${userId}
      RETURNING guest_visit_days AS "visitDays"
    `
    return { expiresAt, visitDays: user?.visitDays ?? 0 }
  })
}

/** The inbox text of each reminder. The action is the notification's link: "Keep your account". */
export const GUEST_REMINDERS: Record<GuestReminderKind, { title: string; text: string }> = {
  [GuestReminderKind.FirstNote]: {
    title: "Keep the note you just wrote",
    text: "It lives only in this browser for now. Add a sign-in method to open it on any device.",
  },
  [GuestReminderKind.ThirdVisit]: {
    title: "Open this account on your other devices",
    text: "So far only this browser can open it. Add a sign-in method to reach it anywhere.",
  },
  [GuestReminderKind.Invite]: {
    title: "Add a sign-in method to invite people",
    text: "The people you invite see who invited them, and a guest account has no sign-in yet. " +
      "Add one, then invite from the group's settings.",
  },
}

/** The page every reminder opens. */
export const GUEST_KEEP_PATH = "/keep"

/**
 * Puts reminder `kind` in guest `userId`'s inbox, once ever: a second call, or a call for an
 * account that is no guest (any more), writes nothing. `true` when it wrote the notification.
 */
export async function remindGuest(
  sql: postgres.Sql,
  userId: number,
  kind: GuestReminderKind,
): Promise<boolean> {
  const owed = await sql`
    SELECT 1 FROM users
    WHERE id = ${userId} AND guest_since IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM guest_reminders WHERE user_id = ${userId} AND kind = ${kind})
  `
  if (owed.length === 0) return false
  // The insert repeats the conditions: two calls can both read "owed", and one sends it.
  return await sql.begin(async (tx) => {
    const claimed = await tx`
      INSERT INTO guest_reminders (user_id, kind)
      SELECT id, ${kind} FROM users WHERE id = ${userId} AND guest_since IS NOT NULL
      ON CONFLICT DO NOTHING
      RETURNING user_id
    `
    if (claimed.length === 0) return false
    const { title, text } = GUEST_REMINDERS[kind]
    await createNotification(tx, {
      userId,
      kind: NotificationKind.GuestReminder,
      payload: { title, text },
      link: GUEST_KEEP_PATH,
    })
    return true
  })
}

/** Match the owner's restore window without restarting it on transfer. */
function liveOrRestorable(sql: postgres.Sql | postgres.TransactionSql) {
  return sql`(
    groups.deleted_at IS NULL
    OR groups.deleted_at > now() - make_interval(days => ${GROUP_RESTORE_DAYS})
  )`
}

/** The groups a guest owns and the notes in them, for the switch page. */
export async function guestHoldings(
  sql: postgres.Sql,
  userId: number,
): Promise<{ groups: { id: string; name: string }[]; notes: number }> {
  const groups = await sql<{ id: string; name: string }[]>`
    SELECT id, name FROM groups
    WHERE groups.owner_user_id = ${userId} AND ${liveOrRestorable(sql)}
    ORDER BY created_at, id
  `
  const [{ notes }] = await sql<{ notes: number }[]>`
    SELECT count(*)::int AS notes FROM notes
    INNER JOIN groups ON groups.id = notes.group_id
    WHERE groups.owner_user_id = ${userId} AND ${liveOrRestorable(sql)}
      AND notes.deleted_at IS NULL
  `
  return { groups, notes }
}

/** The choice that waits after a guest's new sign-in method turned out to be another account's. */
export interface GuestSwitch {
  targetUserId: number
  targetKeyId: number
  method: string
  needsPassword: boolean
}

/** Records the switch that waits for guest `userId`, replacing any older one. */
export async function saveGuestSwitch(
  sql: postgres.Sql,
  userId: number,
  sw: GuestSwitch,
  now: Date = new Date(),
): Promise<void> {
  const expiresAt = new Date(now.getTime() + GUEST_SWITCH_MINUTES * 60_000)
  await sql`
    INSERT INTO guest_switches
      (guest_user_id, target_user_id, target_key_id, method, needs_password, expires_at)
    VALUES (${userId}, ${sw.targetUserId}, ${sw.targetKeyId}, ${sw.method}, ${sw.needsPassword},
      ${expiresAt})
    ON CONFLICT (guest_user_id) DO UPDATE SET
      target_user_id = EXCLUDED.target_user_id, target_key_id = EXCLUDED.target_key_id,
      method = EXCLUDED.method, needs_password = EXCLUDED.needs_password,
      expires_at = EXCLUDED.expires_at, created_at = now()
  `
}

/** The switch that waits for guest `userId` and has not expired, or `null`. */
export async function findGuestSwitch(
  sql: postgres.Sql,
  userId: number,
  now: Date = new Date(),
): Promise<GuestSwitch | null> {
  const [row] = await sql<GuestSwitch[]>`
    SELECT target_user_id AS "targetUserId", target_key_id AS "targetKeyId", method,
      needs_password AS "needsPassword"
    FROM guest_switches
    WHERE guest_user_id = ${userId} AND expires_at > ${now}
  `
  return row ?? null
}

/** Forgets the switch that waits for guest `userId`, if any. */
export async function dropGuestSwitch(sql: postgres.Sql, userId: number): Promise<void> {
  await sql`DELETE FROM guest_switches WHERE guest_user_id = ${userId}`
}

/**
 * Moves live and restorable memberships and authorship before the caller deletes the guest.
 * An existing membership of `targetId` stops the whole move for a guest-owned group (null,
 * nothing written). In a joined group the account keeps its role. Returns the group count.
 */
export async function moveGuestGroups(
  tx: postgres.TransactionSql,
  guestId: number,
  targetId: number,
  kinds: readonly AttachmentKind[] = attachmentKinds(NOTES_ON),
  tables: readonly AuthoredTable[] = AUTHORED_TABLES,
): Promise<number | null> {
  const locked = await tx<{ id: string }[]>`
    SELECT id FROM groups
    WHERE id IN (SELECT group_id FROM group_members WHERE user_id = ${guestId})
      AND ${liveOrRestorable(tx)}
    ORDER BY id
    FOR UPDATE
  `
  // A removal or join may have committed while we waited. Read both memberships under the locks.
  const groups = await tx<{ id: string; owned: boolean; present: boolean }[]>`
    SELECT groups.id, groups.owner_user_id = ${guestId} AS owned, target.user_id IS NOT NULL AS present
    FROM groups
    JOIN group_members guest ON guest.group_id = groups.id AND guest.user_id = ${guestId}
    LEFT JOIN group_members target ON target.group_id = groups.id AND target.user_id = ${targetId}
    WHERE groups.id = ANY(${locked.map(({ id }) => id)}::uuid[])
  `
  if (groups.some(({ owned, present }) => owned && present)) return null
  for (const { id, owned, present } of groups) {
    if (present) {
      await tx`DELETE FROM group_members WHERE group_id = ${id} AND user_id = ${guestId}`
    } else {
      await tx`
        UPDATE group_members SET user_id = ${targetId}, updated_at = CURRENT_TIMESTAMP
        WHERE group_id = ${id} AND user_id = ${guestId}
      `
    }
    if (owned) {
      await tx`
        UPDATE groups SET owner_user_id = ${targetId}, created_by_user_id = ${targetId}
        WHERE id = ${id}
      `
      await writeAuditEvent(tx, {
        eventKind: OWNERSHIP_TRANSFERRED_EVENT,
        actorId: targetId,
        groupId: id,
        targetUserId: targetId,
      })
    }
    // Devices pull by sequence, so the rows whose author changes take new ones from this change's on.
    const { sequence } = await recordAccessChange(
      tx,
      id,
      targetId,
      owned
        ? OWNERSHIP_TRANSFERRED_EVENT
        : present
        ? `group.member_left`
        : INVITATION_EVENTS.memberJoined,
      [guestId],
      { allowDeleted: true },
    )
    for (const entry of tables) {
      const { table, hasChangeSequence } = entry
      const authors = authorsReplaced(tx, entry, guestId, targetId)
      const own = tx`${tx(`${table}.group_id`)} = ${id} AND (${authoredBy(tx, entry, guestId)})`
      if (!hasChangeSequence) {
        await tx`UPDATE ${tx(table)} SET ${authors} WHERE ${own}`
        continue
      }
      const moved = await tx`
        UPDATE ${tx(table)}
        SET ${authors}, change_sequence = ${sequence}::bigint + paged.batch
        FROM (
          SELECT id,
            (row_number() OVER (ORDER BY change_sequence, id) - 1)
              / ${LARGE_ROWS_PER_SEQUENCE}::int AS batch
          FROM ${tx(table)}
          WHERE ${own}
        ) AS paged
        WHERE ${tx(`${table}.id`)} = paged.id
      `
      await passRowSequences(tx, id, sequence, moved.count)
    }
    // Keep authors even for kinds currently switched off, before guest deletion clears them.
    for (const { table, records } of kinds) {
      await tx`
        UPDATE ${tx(table)} a SET created_by_user_id = ${targetId}
        FROM ${tx(records.table)} r
        WHERE r.id = a.${tx(records.key)} AND r.group_id = ${id}
          AND a.created_by_user_id = ${guestId}
      `
    }
    await tx`
      UPDATE audit_events SET actor_user_id = ${targetId}
      WHERE group_id = ${id} AND actor_user_id = ${guestId}
    `
  }
  // The group change rows the guest's work wrote name them as actor, and that foreign key does not
  // let the guest go; they are the same person's changes, so they name the other account now.
  await tx`UPDATE outbox_events SET actor_user_id = ${targetId} WHERE actor_user_id = ${guestId}`
  return groups.length
}

/**
 * Deletes guest `userId` with everything they own, in the caller's transaction, as the delete for
 * good of an account does: their group change rows, their groups (with everything in them) and
 * the auth user, which takes the `users` row, the keys, the sessions and the rest along. Rows the
 * guest wrote in another person's group lose the author, and those with a `change_sequence` take
 * a new one ({@link stampAuthoredRows}), so devices pull them; rows of a `deletedWithUser` table
 * are deleted. Only a guest: `false`, and nothing deleted,
 * for an account that is no guest, or a guest whose group someone else belongs to (nothing lets
 * that happen today, but such a group is not theirs alone).
 */
export async function deleteGuest(
  tx: postgres.TransactionSql,
  userId: number,
  tables: readonly AuthoredTable[] = AUTHORED_TABLES,
): Promise<boolean> {
  const [user] = await tx`
    SELECT id FROM users WHERE id = ${userId} AND guest_since IS NOT NULL FOR UPDATE
  `
  if (!user) return false
  await lockOwnedAndAuthoredGroups(tx, userId, tables)
  if ((await accountDeletionBlockers(tx, userId)).length > 0) return false
  await tx`DELETE FROM outbox_events WHERE actor_user_id = ${userId}`
  await tx`DELETE FROM groups WHERE owner_user_id = ${userId}`
  await expireAccountDataExports(tx, userId)
  await stampAuthoredRows(tx, userId, tables)
  await tx`DELETE FROM auth_users WHERE id = ${userId}`
  return true
}

/**
 * Deletes the guests the clean-up is due to delete at `now`, each in a transaction of its own, and
 * counts each one for the dashboard. Due: a guest made over {@link GUEST_EMPTY_DAYS} days ago who
 * has nothing of their own (no row that keeps them in `tables`, no membership of a group they do
 * not own), and any guest not seen for {@link GUEST_IDLE_DAYS} days. Running it
 * twice deletes nobody twice. Answers how many it deleted.
 */
export async function cleanUpGuests(
  sql: postgres.Sql,
  now: Date = new Date(),
  batch = 500,
  tables: readonly AuthoredTable[] = AUTHORED_TABLES,
): Promise<number> {
  const emptyBefore = new Date(now.getTime() - GUEST_EMPTY_DAYS * DAY_MS)
  const idleBefore = new Date(now.getTime() - GUEST_IDLE_DAYS * DAY_MS)
  const due = await sql<{ id: number }[]>`
    SELECT users.id FROM users
    WHERE users.guest_since IS NOT NULL AND ${dueToCleanUp(sql, emptyBefore, idleBefore, tables)}
    ORDER BY users.id
    LIMIT ${batch}
  `
  let deleted = 0
  for (const { id } of due) {
    const gone = await sql.begin(async (tx) => {
      // Asked again under the lock: a guest who wrote something since the list was read stays.
      await tx`SELECT id FROM users WHERE id = ${id} FOR UPDATE`
      const still = await tx`
        SELECT 1 FROM users
        WHERE id = ${id} AND guest_since IS NOT NULL AND ${
        dueToCleanUp(tx, emptyBefore, idleBefore, tables)
      }
      `
      if (still.length === 0) return false
      if (!(await deleteGuest(tx, id, tables))) return false
      await recordGuestEvent(tx, GuestEventKind.CleanedUp)
      return true
    })
    if (gone) deleted++
  }
  return deleted
}

/** The clean-up's rule for the `users` row in the query around it, as an SQL fragment. */
function dueToCleanUp(
  sql: postgres.Sql | postgres.TransactionSql,
  emptyBefore: Date,
  idleBefore: Date,
  tables: readonly AuthoredTable[],
) {
  const noRows = tables.reduce((conditions, { table, keepsGuest }) => {
    if (keepsGuest === false) return conditions
    const counted = keepsGuest === true ? sql`` : sql`AND (${keepsGuest(sql)}) IS NOT TRUE`
    return sql`${conditions}
          AND NOT EXISTS (
            SELECT 1 FROM ${sql(table)}
            INNER JOIN group_members ON group_members.group_id = ${sql(`${table}.group_id`)}
            WHERE group_members.user_id = users.id ${counted}
          )`
  }, sql``)
  return sql`(
        COALESCE(users.last_seen_at, users.guest_since) <= ${idleBefore}
        OR (
          users.guest_since <= ${emptyBefore}
          ${noRows}
          AND NOT EXISTS (
            SELECT 1 FROM group_members
            INNER JOIN groups ON groups.id = group_members.group_id
            WHERE group_members.user_id = users.id AND groups.owner_user_id <> users.id
          )
        )
  )`
}

/** Guest accounts made, kept and cleaned up since `since` (all time without it). */
export async function guestStats(sql: postgres.Sql, since?: Date): Promise<GuestStats> {
  const rows = await sql<{ kind: number; count: number }[]>`
    SELECT kind, count(*)::int AS count FROM guest_events
    ${since ? sql`WHERE created_at >= ${since}` : sql``}
    GROUP BY kind
  `
  const count = (kind: GuestEventKind) => rows.find((row) => row.kind === kind)?.count ?? 0
  return {
    created: count(GuestEventKind.Created),
    kept: count(GuestEventKind.Kept),
    cleanedUp: count(GuestEventKind.CleanedUp),
  }
}
