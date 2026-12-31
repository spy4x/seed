import type postgres from "postgres"

/**
 * Waits until another connection of this file's pool is stuck behind a lock that backend `pid`
 * holds, and answers that connection's backend. Only this pool's connections count: on CI the test
 * files run in parallel on one Postgres server, and a connection of another file must never pass
 * for the request. When `request` is the call expected to queue and it finishes first,
 * this fails with its result rather than a bare timeout. The default 30 s deadline is a margin for a
 * stalled CI host: locally the wait takes under 200 ms even with every CPU busy. A request that
 * works for long before it reaches the lock needs a longer `seconds`.
 */
export async function waitUntilBlockedBy(
  sql: postgres.Sql,
  pid: number,
  request?: Promise<unknown>,
  seconds = 30,
): Promise<number> {
  // The filter below matches nothing on a connection that is not named after its database.
  const [{ named }] = await sql<{ named: boolean }[]>`
    SELECT current_setting('application_name') = current_database() AS named
  `
  if (!named) throw new Error(`the connection is not named after its database (withSchema)`)
  let settled: { value: unknown } | null = null
  request?.then((value) => settled = { value }, (value) => settled = { value })
  const deadline = Date.now() + seconds * 1000
  while (Date.now() < deadline) {
    if (settled) {
      const { value } = settled as { value: unknown }
      const result = value instanceof Response ? `status ${value.status}` : String(value)
      throw new Error(`the request finished before it waited for backend ${pid}: ${result}`)
    }
    const [row] = await sql<{ pid: number }[]>`
      SELECT pid FROM pg_stat_activity
      WHERE application_name = current_setting('application_name')
        AND ${pid} = ANY(pg_blocking_pids(pid))
      LIMIT 1
    `
    if (row) return row.pid
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  throw new Error(`nothing waited for backend ${pid} within ${seconds} s`)
}
