/**
 * How the worker retries a failing outbox row: the waits double from one second up to fifteen
 * minutes, and the twentieth attempt starts about two and a half hours after the first. A mail
 * server or a billing provider that is down for an hour or two therefore loses no job, and once it
 * is back the job runs within fifteen minutes.
 *
 * `leaseSeconds` is how long a claim hides a row from other workers. `@spy4x/server/outbox`'s
 * `OutboxProcessor` renews the lease every half-lease (30 seconds) while a handler runs by
 * advancing `claimed_at` and `available_at` together so `available_at = claimed_at + leaseSeconds`
 * stays true, keeping the row hidden from other workers and shown as Running in the admin's Jobs
 * module (`libs/server/jobs/admin-jobs.ts`).
 */
export const JOB_RETRY = {
  maxAttempts: 20,
  baseRetryDelayMs: 1_000,
  maxRetryDelayMs: 15 * 60_000,
  leaseSeconds: 60,
} as const
