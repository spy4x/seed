import type postgres from "postgres"

/**
 * Order password changes, address moves, resets, unlinks and permanent deletion before any
 * of them locks a key or an address. Unlike a password key this row survives another user's
 * claim. NO KEY UPDATE still lets foreign keys take KEY SHARE (including a sign-in's restore).
 */
export async function lockAuthUserRow(
  sql: postgres.Sql | postgres.TransactionSql,
  userId: number,
): Promise<void> {
  await sql`SELECT 1 FROM auth_users WHERE id = ${userId} FOR NO KEY UPDATE`
}
