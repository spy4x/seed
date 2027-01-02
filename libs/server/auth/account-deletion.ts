/**
 * Deleting one's own account: what stops it, the request that starts the wait, the restore
 * that a sign-in during the wait performs, and the delete for good once the wait is over.
 *
 * - **The wait.** A request soft-deletes the `users` row (the caller does that through its cached
 *   user methods, so the cache entry goes too) and writes one `account_deletions` row with
 *   `delete_after` {@link ACCOUNT_DELETION_GRACE_DAYS} days ahead, on the database clock. A
 *   soft-deleted person is hidden from every group query and refused by sign-in, except that a
 *   group's members list shows them, and its owner or an admin may remove them.
 * - **What stops it.** A group the person owns that other active people still use, or a personal
 *   or owned group plan that is not cancelled: deletion would drop the others' content or
 *   leave the provider charging a card nobody can reach. The person hands the group over, removes
 *   the members or cancels the plan first. The same check runs again under row locks inside the
 *   request, and once more before the delete for good.
 * - **The delete for good.** First hands each group of theirs that sits in the bin and has another
 *   admin to that admin ({@link handOverBinnedGroups}), so its members keep it. Then removes the
 *   person's other owned groups (their rows, members, billing and invitations go with them), their
 *   outbox rows, then the auth user. Rows they wrote in a remaining group, in any table of
 *   `authored-tables.ts`, lose the author, and those with a `change_sequence` take a new one, so
 *   devices pull them; rows of a `deletedWithUser` table go with the person. Everything else that
 *   pointed at the person either goes with the auth user (keys, sessions, profile, settings, push
 *   devices, audit rows) or is emptied (authors, who added a member, who acted in a group's audit
 *   log), so content in shared groups stays, by "Deleted user".
 *   The dashboard's sign-up weeks keep counting the removed groups, as numbers without an id.
 *   Surviving groups keep the windows when one or two deleted people were active, without ids.
 * - **Lock order.** Every path that meets account deletion takes its row locks in one order:
 *   the auth user, then the password key, then the deletion request (`account_deletions`), then
 *   the `users` row, then `groups` (in id order). The delete for good and a password reset take the
 *   first four. For an unproven key, a reset claims the address before locking that key.
 *   A sign-in's restore takes the request, then the `users` row. Group writes
 *   (`lockActorRole` — notes, attachments, tags, group edits) and membership changes take `users`
 *   before `groups`, matching this order so concurrent writes and deletions wait instead of
 *   deadlocking. A new path that takes these locks in a different order deadlocks against deletion.
 *   The week counts (`departed_group_cohorts`) come last, after every delete.
 *
 * Reads no environment and imports no singleton: the API and the worker both use it.
 *
 * @module
 */

import type postgres from "postgres"
import { PASSWORD_METHOD } from "@spy4x/server/auth/password"
import { BillingStatus } from "@domain/billing"
import {
  ACCOUNT_DELETION_GRACE_DAYS,
  type AccountDeletionBlocker,
  AccountDeletionBlockReason,
} from "@domain/identity"
import { GroupRole } from "@domain/groups"
import { INVITATION_EVENTS } from "../groups/invitation-revocation.ts"
import { writeAuditEvent } from "../groups/audit.ts"
import { recordAccessChange } from "../groups/group-change-log.ts"
import { LARGE_ROWS_PER_SEQUENCE } from "../groups/group-changes.ts"
import { notifyOwnershipReceived } from "../groups/group-notifications.ts"
import { OWNERSHIP_TRANSFERRED_EVENT } from "../groups/postgres-group-repository.ts"
import { handOverBilling } from "../billing/handover.ts"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { AUTHORED_TABLES, type AuthoredTable } from "./authored-tables.ts"
import {
  deletedActorActivity,
  departingGroupWeeks,
  keepDepartedGroupWeeks,
} from "./admin-group-stats.ts"
import { expireAccountDataExports } from "./data-export.ts"
import { lockAuthUserRow } from "./lock-auth-user.ts"

/** One waiting request, as {@link recordAccountDeletion} wrote it. */
export interface AccountDeletionRequest {
  /** The id the worker's jobs point at. */
  id: string
  deleteAfter: Date
}

/** What {@link hardDeleteAccount} did with one request. */
export enum HardDeleteOutcome {
  /** The auth user and everything that hung off it are gone. */
  Deleted = 1,
  /** No due request with that id: the person signed in meanwhile, or it ran already. */
  NothingDue = 2,
  /** Something stops it again, such as a subscription stored after the request: kept for later. */
  Blocked = 3,
}

/**
 * Lists blocking groups by name, then the person's own plan until cancelled.
 * A live group counts while another member is active or waiting to be deleted, since a sign-in may
 * still restore that one; any group they own, deleted ones included, counts while
 * its subscription is not cancelled, since the delete for good would remove that group too, even one
 * cancelled at the end of its period or on a date: that one names the day it ends. A group with both
 * reasons is listed once, for its members: handing it over takes its billing along.
 */
export async function accountDeletionBlockers(
  sql: postgres.Sql | postgres.TransactionSql,
  userId: number,
): Promise<AccountDeletionBlocker[]> {
  return await sql<AccountDeletionBlocker[]>`
    WITH owned AS (
      SELECT
        groups.id,
        groups.name,
        groups.deleted_at IS NULL AND EXISTS (
          SELECT 1 FROM group_members
          INNER JOIN users ON users.id = group_members.user_id AND (
            users.deleted_at IS NULL
            OR EXISTS (SELECT 1 FROM account_deletions WHERE account_deletions.user_id = users.id)
          )
          WHERE group_members.group_id = groups.id AND group_members.user_id <> ${userId}
        ) AS shared,
        EXISTS (
          SELECT 1 FROM subscriptions
          WHERE subscriptions.group_id = groups.id
            AND subscriptions.status <> ${BillingStatus.Canceled}
        ) AS paid,
        EXISTS (
          SELECT 1 FROM subscriptions
          WHERE subscriptions.group_id = groups.id
            AND subscriptions.status <> ${BillingStatus.Canceled}
            AND subscriptions.cancel_at IS NULL
            AND NOT (subscriptions.cancel_at_period_end
              AND subscriptions.current_period_end IS NOT NULL)
        ) AS renewing,
        (
          -- As in cancellationEndsAt: the earlier of the two ends.
          SELECT max(LEAST(
            CASE WHEN subscriptions.cancel_at_period_end
              THEN subscriptions.current_period_end END,
            subscriptions.cancel_at
          )) FROM subscriptions
          WHERE subscriptions.group_id = groups.id
            AND subscriptions.status <> ${BillingStatus.Canceled}
        ) AS ends_at
      FROM groups
      WHERE groups.owner_user_id = ${userId}
      UNION ALL
      SELECT NULL, NULL, false, status <> ${BillingStatus.Canceled},
        cancel_at IS NULL AND NOT (cancel_at_period_end AND current_period_end IS NOT NULL),
        LEAST(
          CASE WHEN cancel_at_period_end THEN current_period_end END,
          cancel_at
        )
      FROM user_subscriptions
      WHERE user_id = ${userId}
    )
    SELECT
      id AS "groupId",
      name,
      CASE WHEN shared THEN ${AccountDeletionBlockReason.Members}::int
        WHEN renewing THEN ${AccountDeletionBlockReason.Subscription}::int
        ELSE ${AccountDeletionBlockReason.PlanEnding}::int END AS reason,
      CASE WHEN NOT shared AND NOT renewing
        THEN to_char(ends_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
      END AS "endsAt"
    FROM owned
    WHERE shared OR paid
    ORDER BY name NULLS LAST, id
  `
}

/**
 * Locks, until the transaction ends, the person's live `users` row and then every group they own
 * (`users` -> `groups` in id order, matching `lockActorRole` and group membership changes). The
 * group locks conflict with the one an invitation's acceptance takes, so nobody joins a group of
 * theirs between the check and the request. `false` when the user is gone or already deleted.
 */
export async function lockAccountForDeletion(
  tx: postgres.Sql | postgres.TransactionSql,
  userId: number,
): Promise<boolean> {
  const [user] = await tx`
    SELECT id FROM users WHERE id = ${userId} AND deleted_at IS NULL FOR UPDATE
  `
  if (!user) return false
  await tx`SELECT id FROM groups WHERE owner_user_id = ${userId} ORDER BY id FOR UPDATE`
  return true
}

/**
 * Writes the waiting request and revokes every pending invitation the person made or that leads
 * into a group they own, with one audit row each, so nobody joins one of their groups while it
 * waits to be deleted. Inside the caller's transaction, after {@link lockAccountForDeletion}. A
 * restore does not bring the invitations back: they are made again in a moment.
 */
export async function recordAccountDeletion(
  tx: postgres.Sql | postgres.TransactionSql,
  userId: number,
): Promise<AccountDeletionRequest> {
  const [request] = await tx<AccountDeletionRequest[]>`
    INSERT INTO account_deletions (id, user_id, delete_after)
    VALUES (
      ${uuidV7()}, ${userId},
      now() + make_interval(days => ${ACCOUNT_DELETION_GRACE_DAYS})
    )
    RETURNING id, delete_after AS "deleteAfter"
  `
  const revoked = await tx<{ groupId: string }[]>`
    UPDATE group_invitations
    SET revoked_at = CURRENT_TIMESTAMP
    WHERE revoked_at IS NULL
      AND declined_at IS NULL
      AND uses < max_uses
      AND expires_at > CURRENT_TIMESTAMP
      AND (
        created_by_user_id = ${userId}
        OR group_id IN (SELECT id FROM groups WHERE owner_user_id = ${userId})
      )
    RETURNING group_id AS "groupId"
  `
  for (const { groupId } of revoked) {
    await tx`
      INSERT INTO audit_events (event_kind, actor_user_id, group_id)
      VALUES (${INVITATION_EVENTS.revoked}, ${userId}, ${groupId})
    `
  }
  return request
}

/**
 * Removes the waiting request of `userId`, inside the caller's transaction. `true` when there was
 * one: the sign-in that called it then restores the `users` row. A request whose delete for good
 * is running holds its row lock, so this waits, then finds nothing.
 */
export async function cancelAccountDeletion(tx: postgres.Sql, userId: number): Promise<boolean> {
  const removed = await tx`DELETE FROM account_deletions WHERE user_id = ${userId} RETURNING id`
  return removed.length === 1
}

/** `true` while `userId` has a deletion request waiting. */
export async function isAccountDeletionWaiting(
  sql: postgres.Sql,
  userId: number,
): Promise<boolean> {
  const rows = await sql`SELECT 1 FROM account_deletions WHERE user_id = ${userId}`
  return rows.length === 1
}

/**
 * Deletes for good the account of request `deletionId` once its wait is over, in one transaction.
 * Nothing happens when the request is gone (the person signed in) or not due yet. When something
 * stops it again, the request is kept for the nightly run and the account stays soft-deleted.
 *
 * Locks the auth user, password key, request, then the `users` row, then, in id order, the
 * `groups` they own or wrote a row in. A password change and a password reset take the key
 * before the user's row, a reset or a sign-in removes the request before the row, and group writes
 * (`lockActorRole`) take `users` before `groups`, so each of them waits for this delete, or it for
 * them, and Postgres never has to abort one of the two as a deadlock.
 */
export async function hardDeleteAccount(
  sql: postgres.Sql,
  deletionId: string,
  tables: readonly AuthoredTable[] = AUTHORED_TABLES,
): Promise<HardDeleteOutcome> {
  return await sql.begin(async (tx) => {
    // Read without a lock to learn whose key to lock; checked again under the lock below.
    const [owner] = await tx<{ userId: number }[]>`
      SELECT user_id AS "userId" FROM account_deletions WHERE id = ${deletionId}
    `
    if (!owner) return HardDeleteOutcome.NothingDue
    await lockAuthUserRow(tx, owner.userId)
    await tx`
      SELECT 1 FROM auth_keys
      WHERE method = ${PASSWORD_METHOD} AND user_id = ${owner.userId}
      FOR UPDATE
    `
    const [request] = await tx<{ userId: number }[]>`
      SELECT user_id AS "userId" FROM account_deletions
      WHERE id = ${deletionId} AND delete_after <= now()
      FOR UPDATE
    `
    if (!request) return HardDeleteOutcome.NothingDue
    const { userId } = request
    const [user] = await tx<{ live: boolean }[]>`
      SELECT deleted_at IS NULL AS live FROM users WHERE id = ${userId} FOR UPDATE
    `
    // Restored without its request removed: nothing writes that, but a live account is never
    // deleted by a stale row.
    if (user?.live) {
      await tx`DELETE FROM account_deletions WHERE id = ${deletionId}`
      return HardDeleteOutcome.NothingDue
    }
    await lockOwnedAndAuthoredGroups(tx, userId, tables)
    if ((await accountDeletionBlockers(tx, userId)).length > 0) return HardDeleteOutcome.Blocked
    // Their group-change rows in other groups name them as actor; the rows of their own groups
    // go with those groups.
    await tx`DELETE FROM outbox_events WHERE actor_user_id = ${userId}`
    await handOverBinnedGroups(tx, userId)
    const owned = await tx<{ id: string }[]>`SELECT id FROM groups WHERE owner_user_id = ${userId}`
    const weeks = await departingGroupWeeks(tx, owned.map((group) => group.id))
    await tx`DELETE FROM groups WHERE owner_user_id = ${userId}`
    await expireAccountDataExports(tx, userId)
    await stampAuthoredRows(tx, userId, tables)
    await tx`DELETE FROM auth_users WHERE id = ${userId}`
    await keepDepartedGroupWeeks(tx, weeks)
    return HardDeleteOutcome.Deleted
  })
}

/** The rows of `table` that name `userId` in one of its author columns. */
export function authoredBy(
  tx: postgres.TransactionSql,
  { table, authorColumns }: AuthoredTable,
  userId: number,
) {
  return authorColumns.reduce(
    (any, column) => tx`${any} OR ${tx(`${table}.${column}`)} = ${userId}`,
    tx`FALSE`,
  )
}

/** The assignments that put `heirId` in the author columns of a row of `table` naming `userId`. */
export function authorsReplaced(
  tx: postgres.TransactionSql,
  { table, authorColumns: [first, ...others] }: AuthoredTable,
  userId: number,
  heirId: number | null,
) {
  const replaced = (column: string) => {
    const author = tx(`${table}.${column}`)
    return tx`${
      tx(column)
    } = CASE WHEN ${author} = ${userId} THEN ${heirId}::int ELSE ${author} END`
  }
  return others.reduce((set, column) => tx`${set}, ${replaced(column)}`, replaced(first))
}

/** The ids of the groups holding a row of `tables` that `userId` wrote, as a subquery. */
function authoredGroupIds(
  tx: postgres.TransactionSql,
  tables: readonly AuthoredTable[],
  userId: number,
) {
  return tables.reduce(
    (ids, entry) =>
      tx`${ids} UNION SELECT group_id FROM ${tx(entry.table)}
        WHERE ${authoredBy(tx, entry, userId)}`,
    tx`SELECT NULL::uuid WHERE FALSE`,
  )
}

/**
 * Locks the groups `userId` owns and those holding their content or audit events, for a delete of their
 * account: in one statement, so all are taken in id order.
 */
export async function lockOwnedAndAuthoredGroups(
  tx: postgres.TransactionSql,
  userId: number,
  tables: readonly AuthoredTable[],
): Promise<void> {
  const kept = tables.filter((entry) => !entry.deletedWithUser)
  await tx`
    SELECT id FROM groups
    WHERE owner_user_id = ${userId} OR id IN (
      ${authoredGroupIds(tx, kept, userId)}
      UNION SELECT group_id FROM audit_events WHERE actor_user_id = ${userId}
    )
    ORDER BY id
    FOR UPDATE
  `
}

/**
 * Empties `userId` as author of every listed row in the remaining groups and gives each row with a
 * `change_sequence` a new one of its group, so devices pull it: each `LARGE_ROWS_PER_SEQUENCE` rows
 * of a table, in the order of their old sequence, share one, and the newest take the group's last.
 * No outbox row, which would need a live actor: devices see the higher sequence in the groups list
 * at their next check.
 * Rows that go with their user are left to their foreign key.
 *
 * The author columns, `groups.created_by_user_id` included, are emptied here and not left to
 * `ON DELETE SET NULL`: Postgres rechecks every foreign key of a row its transaction updates
 * twice, which would lock another author's or the owner's `users` row after `groups` and deadlock
 * against that person's deletion. So each row is written once, all its author columns together.
 */
export async function stampAuthoredRows(
  tx: postgres.TransactionSql,
  userId: number,
  tables: readonly AuthoredTable[],
): Promise<void> {
  const kept = tables.filter((entry) => !entry.deletedWithUser)
  const sequenced = kept.filter((entry) => entry.hasChangeSequence)
  // The sequences each group's rows take: as many as its table with the most rows needs.
  const taken = sequenced.reduce(
    (counts, entry) =>
      tx`${counts} UNION ALL
        SELECT group_id, ceil(count(*) / ${LARGE_ROWS_PER_SEQUENCE}::numeric)::int
        FROM ${tx(entry.table)} WHERE ${authoredBy(tx, entry, userId)} GROUP BY group_id`,
    tx`SELECT NULL::uuid AS group_id, 0 AS sequences WHERE FALSE`,
  )
  await tx`
    UPDATE groups g SET
      next_change_sequence = g.next_change_sequence + COALESCE(s.sequences, 0),
      created_by_user_id = NULLIF(g.created_by_user_id, ${userId}),
      deleted_actor_active = g.deleted_actor_active + COALESCE(a.windows, '{}'),
      deleted_actors_together = g.deleted_actors_together +
        (g.deleted_actor_active * COALESCE(a.windows, '{}'))
    FROM (
      SELECT group_id, max(sequences) AS sequences FROM (${taken}) AS counts GROUP BY group_id
    ) s
    FULL JOIN (${deletedActorActivity(tx, userId)}) a USING (group_id)
    WHERE g.id = COALESCE(s.group_id, a.group_id)
  `
  for (const entry of kept) {
    const { table, hasChangeSequence } = entry
    const emptied = authorsReplaced(tx, entry, userId, null)
    const own = authoredBy(tx, entry, userId)
    if (!hasChangeSequence) {
      await tx`UPDATE ${tx(table)} SET ${emptied} WHERE ${own}`
      continue
    }
    // Counted back from the group's last sequence, so a table with fewer rows ends there too.
    await tx`
      UPDATE ${tx(table)} SET ${emptied}, change_sequence = stamped.sequence
      FROM (
        SELECT ${tx(`${table}.id`)}, groups.next_change_sequence - 1 - (
          row_number() OVER (
            PARTITION BY groups.id
            ORDER BY ${tx(`${table}.change_sequence`)} DESC, ${tx(`${table}.id`)} DESC
          ) - 1
        ) / ${LARGE_ROWS_PER_SEQUENCE}::int AS sequence
        FROM ${tx(table)}
        INNER JOIN groups ON groups.id = ${tx(`${table}.group_id`)}
        WHERE ${own}
      ) AS stamped
      WHERE ${tx(`${table}.id`)} = stamped.id
    `
  }
}

/**
 * Hands every group of `userId` that sits in the bin to another admin of it, so the delete for good
 * that follows leaves it to its members (decision 7). The heir is the group's longest-standing
 * admin: the earliest `group_members.created_at`, then the lowest user id, among live accounts
 * only, since one waiting to be deleted may never come back. A group with no such admin is left
 * to go with the account. Inside the delete's transaction, after the owner's groups are locked;
 * the group stays in the bin, where its new owner may restore it. Answers the ids handed over.
 *
 * Each handover does what a transfer does (`PostgresGroupRepository.transferOwnership`): billing
 * customers recorded as handed over, the owner role moved, an audit row naming the old owner (it
 * reads "Deleted user" once the account is gone), the heir notified, and an access change. That
 * change names the heir as actor: an outbox row may not name the account about to be deleted.
 */
export async function handOverBinnedGroups(
  tx: postgres.TransactionSql,
  userId: number,
): Promise<string[]> {
  const handovers = await tx<{ groupId: string; heirId: number }[]>`
    SELECT groups.id AS "groupId", heir.user_id AS "heirId"
    FROM groups
    CROSS JOIN LATERAL (
      SELECT group_members.user_id FROM group_members
      INNER JOIN users ON users.id = group_members.user_id AND users.deleted_at IS NULL
      WHERE group_members.group_id = groups.id
        AND group_members.user_id <> ${userId}
        AND group_members.role = ${GroupRole.ADMIN}
      ORDER BY group_members.created_at, group_members.user_id
      LIMIT 1
    ) AS heir
    WHERE groups.owner_user_id = ${userId} AND groups.deleted_at IS NOT NULL
    ORDER BY groups.id
  `
  for (const { groupId, heirId } of handovers) {
    // Every subscription of the group is cancelled, or the blockers above would have stopped the
    // delete, so this records the customers and never refuses.
    await handOverBilling(tx, groupId)
    // The old owner's row goes first: the unique index on the owner role allows one at a time.
    await tx`DELETE FROM group_members WHERE group_id = ${groupId} AND user_id = ${userId}`
    await tx`
      UPDATE group_members
      SET role = ${GroupRole.OWNER}, updated_at = CURRENT_TIMESTAMP
      WHERE group_id = ${groupId} AND user_id = ${heirId}
    `
    await tx`UPDATE groups SET owner_user_id = ${heirId} WHERE id = ${groupId}`
    await writeAuditEvent(tx, {
      eventKind: OWNERSHIP_TRANSFERRED_EVENT,
      actorId: userId,
      groupId,
      targetUserId: heirId,
    })
    await notifyOwnershipReceived(tx, groupId, heirId)
    await recordAccessChange(tx, groupId, heirId, OWNERSHIP_TRANSFERRED_EVENT, [], {
      allowDeleted: true,
    })
  }
  return handovers.map((handover) => handover.groupId)
}

/** What one nightly run of {@link hardDeleteDueAccounts} did. */
export interface DueDeletions {
  deleted: number
  blocked: number
  /** Accounts whose delete threw; each is kept for the next run. */
  failed: number
}

/**
 * Deletes for good every account whose wait is over: the backstop for a job that gave up, and the
 * retry of one that was blocked. Each account in its own transaction, so one blocked account
 * holds up no other, and neither does one whose delete throws: that one is told to `log` with the
 * request's id and the error's message, counted as failed and left for the next run.
 */
export async function hardDeleteDueAccounts(
  sql: postgres.Sql,
  log: (line: string) => void = () => {},
): Promise<DueDeletions> {
  const due = await sql<{ id: string }[]>`
    SELECT id FROM account_deletions WHERE delete_after <= now() ORDER BY delete_after
  `
  const result: DueDeletions = { deleted: 0, blocked: 0, failed: 0 }
  for (const { id } of due) {
    try {
      const outcome = await hardDeleteAccount(sql, id)
      if (outcome === HardDeleteOutcome.Deleted) result.deleted++
      if (outcome === HardDeleteOutcome.Blocked) result.blocked++
    } catch (error) {
      result.failed++
      const text = error instanceof Error ? error.message : String(error)
      log(`error: the account of deletion request ${id} was not deleted: ${text}`)
    }
  }
  return result
}
