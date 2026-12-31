import type postgres from "postgres"

/**
 * Starts `first` and then `second` while another connection holds the row of `userId`, so both have
 * passed their password check and wait for the row before either changes anything, and lets the row
 * go: Postgres hands it to them in the order they came.
 */
export async function inTurn<First, Second>(
  sql: postgres.Sql,
  userId: number,
  first: () => Promise<First>,
  second: () => Promise<Second>,
): Promise<[First, Second]> {
  const waiting = async (expected: number) => {
    const deadline = Date.now() + 30_000
    while (Date.now() < deadline) {
      const [{ count }] = await sql`
        SELECT count(*)::int AS count FROM pg_stat_activity
        WHERE datname = current_database() AND cardinality(pg_blocking_pids(pid)) > 0`
      if (count === expected) return
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
    throw new Error(`${expected} requests never waited for the user's row`)
  }
  let both!: Promise<[First, Second]>
  await sql.begin(async (tx) => {
    await tx`SELECT 1 FROM users WHERE id = ${userId} FOR UPDATE`
    const started = first()
    await waiting(1)
    both = Promise.all([started, second()])
    await waiting(2)
  })
  return await both
}
