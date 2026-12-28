/**
 * Every table whose rows belong to a group and name the person who wrote them, in one list
 * (docs/aggregates.md). A product adds its table here; the group locks and author stamps of a
 * deleted account, the move of a guest's rows into an account and the clean-up of empty guests all
 * loop over it. Every name is fixed here, in code, so no request ever names a table or a column.
 *
 * @module
 */

import type postgres from "postgres"

/** One table of the list. Its rows name their group in `group_id`. */
export interface AuthoredTable {
  table: string
  /** The columns naming a user, such as `created_by_user_id` or `user_id`. */
  authorColumns: readonly [string, ...string[]]
  /** Whether rows carry `change_sequence`, which a change of author then moves on. */
  hasChangeSequence: boolean
  /**
   * Whether a row in a guest's group keeps the guest from the early clean-up. A function answers
   * the SQL condition of the rows that do not count, naming them by the table's name and the guest
   * by `users.id`; a row counts unless the condition is true.
   */
  keepsGuest:
    | boolean
    | ((sql: postgres.Sql | postgres.TransactionSql) => postgres.PendingQuery<postgres.Row[]>)
  /**
   * The row goes with its author (`ON DELETE CASCADE`), so deleting an account leaves it to the
   * foreign key instead of emptying the author. A guest's move still gives it to the account.
   */
  deletedWithUser?: boolean
}

export const AUTHORED_TABLES: readonly AuthoredTable[] = [
  {
    table: `notes`,
    authorColumns: [`created_by_user_id`, `updated_by_user_id`],
    hasChangeSequence: true,
    // The welcome note every new account is given, still as it was written.
    keepsGuest: (sql) =>
      sql`notes.version = 1 AND notes.id IN (
        SELECT starter_data_requests.id FROM starter_data_requests
        WHERE starter_data_requests.user_id = users.id
      )`,
  },
  {
    table: `tags`,
    authorColumns: [`created_by_user_id`, `updated_by_user_id`],
    hasChangeSequence: true,
    keepsGuest: true,
  },
]
