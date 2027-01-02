/**
 * Waits for what Postgres does, in place of a fixed pause. Each fails after a deadline.
 */
import type postgres from "postgres"
import { uuidV7 } from "@spy4x/platform/universal/uuid"

const DEADLINE_MS = 30_000

/**
 * Resolves once `count` statements in this test's own database wait on a lock, or once `request`
 * settles, for a caller that lets it run as far as it can.
 */
export async function waitForLockWaiters(
  sql: postgres.Sql,
  count = 1,
  request?: Promise<unknown>,
): Promise<void> {
  let settled = false
  const done = () => {
    settled = true
  }
  request?.then(done, done)
  const deadline = Date.now() + DEADLINE_MS
  while (!settled) {
    const [{ waiting }] = await sql<{ waiting: number }[]>`
      SELECT count(*)::int AS waiting FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock'
    `
    if (waiting >= count) return
    if (Date.now() > deadline) throw new Error(`${waiting} of ${count} statements wait on a lock`)
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}

/** Resolves once the database's clock is past `time`. */
export async function waitUntilDbPasses(sql: postgres.Sql, time: Date): Promise<void> {
  const deadline = Date.now() + DEADLINE_MS
  while (true) {
    // A `Date` drops the microseconds, so one more millisecond is past the stored time.
    const [{ passed }] = await sql<{ passed: boolean }[]>`
      SELECT now() > ${time}::timestamptz + INTERVAL '1 millisecond' AS passed
    `
    if (passed) return
    if (Date.now() > deadline) throw new Error(`the database's clock never passed ${time}`)
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}

/**
 * Resolves once `sql`'s listeners have heard every notification committed before this call:
 * Postgres delivers them to one listening connection in commit order, and postgres.js listens on
 * one connection per client.
 */
export async function notificationsDelivered(sql: postgres.Sql): Promise<void> {
  const channel = `delivered_${uuidV7().replaceAll("-", "")}`
  const arrived = Promise.withResolvers<void>()
  const { unlisten } = await sql.listen(channel, () => arrived.resolve())
  const timer = setTimeout(
    () => arrived.reject(new Error(`no notification arrived within ${DEADLINE_MS} ms`)),
    DEADLINE_MS,
  )
  try {
    await sql.notify(channel, "")
    await arrived.promise
  } finally {
    clearTimeout(timer)
    await unlisten()
  }
}
