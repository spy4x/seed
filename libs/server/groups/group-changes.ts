import type postgres from "postgres"
import { type ChangesAnswer, planChangesPage, type Tombstone } from "@spy4x/realtime/changes"
import { ONE_DAY_IN_MILLISECONDS } from "@spy4x/platform/universal/time-constants"

/**
 * One aggregate's part in the changes pull of a group (`docs/aggregate-offline.md`, "Take part in
 * the changes pull"). Both functions run in the read's repeatable-read transaction, so they see the
 * same snapshot as the group's sequence.
 */
export interface ChangesAggregate {
  /** Its name in the answer's `upserts` and tombstones, such as `notes`. Never rename it. */
  kind: string
  /**
   * A query fragment that selects two columns of every live row of the group above `after`:
   * `sequence` (a `bigint`), its `change_sequence`, and `bytes` (an `integer`), the size of its long
   * texts in the answer, or `0` when it has none. The reader unions the fragments of every
   * aggregate to find where a page ends, limiting each one, so it holds no `ORDER BY` or `LIMIT`.
   */
  sequences(sql: postgres.TransactionSql, groupId: string, after: number): postgres.PendingQuery<
    postgres.Row[]
  >
  /**
   * With a window: the sequence below which this aggregate's rows are left out, the `change_sequence`
   * of its `window`-th newest live row minus 1, or `0` when it has fewer. Only an aggregate that
   * can be large has one; the rest are always read in full.
   */
  floor?(sql: postgres.TransactionSql, groupId: string, window: number): Promise<number>
  /** The live rows of the group with `after < change_sequence <= through`, as the wire sends them. */
  rows(
    sql: postgres.TransactionSql,
    groupId: string,
    after: number,
    through: number,
  ): Promise<unknown[]>
}

/** How many changes one page holds before it ends; a page never splits one sequence. */
export const CHANGES_PAGE_LIMIT = 500

/**
 * How much text one page holds before it ends, counted as the answer carries it. Only a first
 * sequence larger than this passes it, and {@link LARGE_ROWS_PER_SEQUENCE} bounds that one.
 */
export const CHANGES_PAGE_BYTES = 1024 * 1024

/**
 * How many rows of a large kind, such as notes, one write gives the same change sequence. A page
 * never splits a sequence, so this bounds the smallest page: 25 of the longest notes.
 */
export const LARGE_ROWS_PER_SEQUENCE = 25

/** How long a tombstone is kept. A device that was away longer reads its groups in full. */
export const CHANGE_TOMBSTONE_DAYS = 90

/**
 * Writes that rows of `kind` left the group at `sequence`: deleted, or moved to another group. Runs
 * in the write's transaction, after the write recorded its change (`recordGroupChange`). A row that
 * left before keeps one tombstone, at the newer sequence.
 */
export async function recordTombstones(
  sql: postgres.TransactionSql,
  groupId: string,
  kind: string,
  ids: readonly string[],
  sequence: string,
): Promise<void> {
  if (ids.length === 0) return
  await sql`
    INSERT INTO group_change_tombstones ${
    sql(ids.map((id) => ({ group_id: groupId, kind, entity_id: id, change_sequence: sequence })))
  }
    ON CONFLICT (group_id, kind, entity_id) DO UPDATE
      SET change_sequence = EXCLUDED.change_sequence, created_at = CURRENT_TIMESTAMP
  `
}

/**
 * Moves the group's counter past the sequences that `rows` rows took from `first` on, each
 * {@link LARGE_ROWS_PER_SEQUENCE} of them the next one, so its next change is newer than them all.
 * Runs in the write's transaction, which recorded `first` and so holds the group's lock.
 */
export async function passRowSequences(
  sql: postgres.TransactionSql,
  groupId: string,
  first: string,
  rows: number,
): Promise<void> {
  const next = BigInt(first) + BigInt(Math.ceil(rows / LARGE_ROWS_PER_SEQUENCE))
  // The counter is past `first` already, so most writes change nothing here.
  await sql`
    UPDATE groups SET next_change_sequence = ${next.toString()}::bigint
    WHERE id = ${groupId} AND next_change_sequence < ${next.toString()}::bigint
  `
}

/**
 * Makes every cursor of the group below `sequence` too old, so a device that held one reads the
 * group in full: for a write that takes many rows out at once ("move all data"), where one
 * tombstone per row would be a log as large as the group.
 */
export async function forgetChangesBefore(
  sql: postgres.TransactionSql,
  groupId: string,
  sequence: string,
): Promise<void> {
  await sql`
    UPDATE groups SET changes_oldest_sequence = GREATEST(changes_oldest_sequence, ${sequence}::bigint)
    WHERE id = ${groupId}
  `
}

/**
 * Reads one page of the changes of a group after `after`: the live rows of every aggregate whose
 * sequence is in the page's window and the tombstones in it, all from one snapshot. `null` when the
 * group is missing or deleted. The caller checks that the reader is a member.
 *
 * `after = 0` answers the live rows only: a device with no copy needs no tombstones. A tombstone
 * whose row is live again in the group on the same page (a restored note, a note moved back) is
 * left out, because the device applies upserts before tombstones and would delete the row it just
 * put. The row's own sequence is always newer than its tombstone's, so when the row is on a later
 * page the tombstone comes first and the row puts it back. Only `aggregates` are read, their
 * tombstones too: an aggregate left out (notes with `NOTES=false`) sends nothing.
 *
 * `window` keeps a device's copy to the newest notes: an aggregate with a `floor` reads from the
 * larger of `after` and its floor, so its rows and its page boundaries leave out the older ones.
 * Up to {@link LARGE_ROWS_PER_SEQUENCE} notes written together share one sequence, so a window may
 * hold up to 24 more than `window`.
 *
 * A page ends before the sequence that takes it past `limit` changes or past
 * {@link CHANGES_PAGE_BYTES} of text, and always holds at least one sequence.
 */
export async function readGroupChanges(
  sql: postgres.Sql,
  aggregates: readonly ChangesAggregate[],
  groupId: string,
  after: number,
  limit = CHANGES_PAGE_LIMIT,
  window?: number,
  fullReadSince?: number,
): Promise<ChangesAnswer | null> {
  return await sql.begin(
    "isolation level repeatable read read only",
    async (transaction: postgres.TransactionSql) => {
      const group = (
        await transaction<{ current: string; oldest: string }[]>`
          SELECT (next_change_sequence - 1)::text AS current, changes_oldest_sequence::text AS oldest
          FROM groups WHERE id = ${groupId} AND deleted_at IS NULL
        `
      )[0]
      if (!group) return null
      const current = Number(group.current)
      const starts = new Map<ChangesAggregate, number>()
      for (const aggregate of aggregates) {
        const floor = window && aggregate.floor
          ? await aggregate.floor(transaction, groupId, window)
          : 0
        starts.set(aggregate, Math.max(after, floor))
      }
      const parts = aggregates.map((aggregate) =>
        aggregate.sequences(transaction, groupId, starts.get(aggregate)!)
      )
      if (after > 0) {
        parts.push(transaction`
          SELECT change_sequence AS sequence, 0 AS bytes FROM group_change_tombstones
          WHERE group_id = ${groupId} AND change_sequence > ${after}
        `)
      }
      // No aggregate and no tombstones to read (a first pull with every aggregate off): no page end.
      // Each part stops at limit + 1 rows: the row at index `limit` of the union is among the
      // limit + 1 smallest of its own part, so the index reads no more than that of every part.
      // Both running totals include every row of the same sequence, and the first sequence past
      // either limit ends the scan, so no text beyond it is measured.
      const union = parts.length > 0
        ? parts
          .map((part) =>
            transaction`(SELECT sequence, bytes FROM (${part}) AS part ORDER BY sequence LIMIT ${
              limit + 1
            })`
          )
          .reduce((all, part) => transaction`${all} UNION ALL ${part}`)
        : null
      const boundary = union && (
        await transaction<{ boundary: string }[]>`
          SELECT totals.sequence::text AS boundary
          FROM (
            SELECT sequence, count(*) OVER running AS changes, sum(bytes) OVER running AS bytes
            FROM (${union}) AS changes
            WINDOW running AS (ORDER BY sequence)
          ) AS totals
          WHERE totals.changes > ${limit} OR totals.bytes > ${CHANGES_PAGE_BYTES}
          ORDER BY totals.sequence LIMIT 1
        `
      )[0]
      const plan = planChangesPage({
        after,
        current,
        oldest: Number(group.oldest),
        fullReadSince,
        boundary: boundary ? Number(boundary.boundary) : null,
      })
      if (plan.status === "too-old") return { status: "too-old", current }
      const upserts: Record<string, unknown[]> = {}
      const live = new Set<string>()
      // Only the tombstones of the aggregates read: one switched off leaves none of its ids.
      const kinds = new Set(aggregates.map((aggregate) => aggregate.kind))
      for (const aggregate of aggregates) {
        const rows = await aggregate.rows(
          transaction,
          groupId,
          starts.get(aggregate)!,
          plan.through,
        )
        upserts[aggregate.kind] = rows
        for (const row of rows) live.add(`${aggregate.kind}:${(row as { id: string }).id}`)
      }
      const tombstones = after === 0 ? [] : (
        await transaction<Tombstone[]>`
          SELECT kind, entity_id::text AS id FROM group_change_tombstones
          WHERE group_id = ${groupId}
            AND change_sequence > ${after}
            AND change_sequence <= ${plan.through}
          ORDER BY change_sequence, kind, entity_id
        `
      ).filter((gone) => kinds.has(gone.kind) && !live.has(`${gone.kind}:${gone.id}`))
      return {
        status: "changes",
        after,
        through: plan.through,
        current,
        more: plan.more,
        upserts,
        tombstones: tombstones.map(({ kind, id }) => ({ kind, id })),
      }
    },
  )
}

/**
 * Forgets the tombstones written more than {@link CHANGE_TOMBSTONE_DAYS} days before `now` and
 * raises each affected group's oldest answerable cursor to the newest sequence it forgot, so a
 * device behind it reads the group in full instead of keeping a row that is gone. Answers how many
 * tombstones it forgot.
 */
export async function purgeChangeTombstones(
  sql: postgres.Sql,
  now: Date = new Date(),
): Promise<number> {
  const cutoff = new Date(now.getTime() - CHANGE_TOMBSTONE_DAYS * ONE_DAY_IN_MILLISECONDS)
  return await sql.begin(async (transaction: postgres.TransactionSql) => {
    const [{ count }] = await transaction<{ count: number }[]>`
      WITH forgotten AS (
        DELETE FROM group_change_tombstones WHERE created_at < ${cutoff}
        RETURNING group_id, change_sequence
      ),
      raised AS (
        UPDATE groups
        SET changes_oldest_sequence = GREATEST(groups.changes_oldest_sequence, cut.sequence)
        FROM (
          SELECT group_id, max(change_sequence) AS sequence FROM forgotten GROUP BY group_id
        ) AS cut
        WHERE groups.id = cut.group_id
      )
      SELECT count(*)::int AS count FROM forgotten
    `
    return count
  })
}
