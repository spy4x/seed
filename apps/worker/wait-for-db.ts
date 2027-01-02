import { type RetryPolicy, runWithRetry } from "@spy4x/platform/universal/async"
import type { Logger } from "@spy4x/platform/universal/logger"
import type { NowFn } from "@spy4x/platform/universal/time"

/**
 * Default start-up wait policy: retries up to 20 times over 60 seconds with capped, jittered
 * exponential backoff, covering Postgres cold-backup restarts (observed up to 34 s) plus start-up.
 */
export const DEFAULT_DB_WAIT_POLICY: RetryPolicy = {
  totalBudgetMs: 60_000,
  maxAttempts: 20,
  baseDelayMs: 500,
  maxDelayMs: 5_000,
  jitterRatio: 0.2,
}

const UNAVAILABLE_CODES = new Set([
  "57P01",
  "57P02",
  "57P03",
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "EPIPE",
  "EAI_AGAIN",
  "ENOTFOUND",
  "CONNECTION_CLOSED",
  "CONNECTION_ENDED",
  "CONNECTION_DESTROYED",
  "CONNECT_TIMEOUT",
])

const CONNECTION_EXCEPTION_CLASS = /^08[0-9A-Z]{3}$/

const UNAVAILABLE_MESSAGES = [
  "server login has been failing",
  "connect failed",
  "cannot connect to server",
  "the database system is starting up",
  "the database system is shutting down",
  "terminating connection due to administrator command",
  "server closed the connection unexpectedly",
  "econnrefused",
]

const MAX_CAUSE_DEPTH = 3

/**
 * Returns `true` when `error` (or one of its `cause` errors up to depth 3) indicates Postgres,
 * PgBouncer or the network path between them is transiently unavailable. Non-connection errors such
 * as undefined tables (`42P01`), syntax errors (`42601`) or bad credentials (`28P01`) return
 * `false` so start-up fails immediately instead of retrying.
 */
export function isDatabaseUnavailableError(error: unknown): boolean {
  let current: unknown = error
  for (let depth = 0; depth <= MAX_CAUSE_DEPTH && current != null; depth++) {
    if (typeof current === "string") {
      return hasUnavailableMessage(current)
    }
    if (typeof current !== "object") {
      return false
    }
    const record = current as { code?: unknown; message?: unknown; cause?: unknown }
    if (typeof record.code === "string") {
      if (UNAVAILABLE_CODES.has(record.code) || CONNECTION_EXCEPTION_CLASS.test(record.code)) {
        return true
      }
    }
    if (typeof record.message === "string" && hasUnavailableMessage(record.message)) {
      return true
    }
    current = record.cause
  }
  return false
}

function hasUnavailableMessage(message: string): boolean {
  const lower = message.toLowerCase()
  return UNAVAILABLE_MESSAGES.some((pattern) => lower.includes(pattern))
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function abortReason(signal: AbortSignal): unknown {
  return signal.reason ?? new DOMException("Aborted", "AbortError")
}

/** Waits `ms` milliseconds, clearing the timer and rejecting at once if `signal` aborts. */
function abortableSleep(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.reject(abortReason(signal))
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer)
      reject(abortReason(signal))
    }
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort)
      resolve()
    }, ms)
    signal.addEventListener("abort", onAbort, { once: true })
  })
}

/** What {@link waitForDatabase} needs. */
export interface WaitForDatabaseOptions {
  /** Lightweight query run on each attempt, e.g. `() => sql\`SELECT 1\``. */
  probe: () => Promise<unknown>
  /** Shutdown signal: stops waiting at once without finishing the current sleep. */
  signal: AbortSignal
  /** Logger for retry warnings and recovery. */
  log: Pick<Logger, "info" | "warn" | "error">
  /** Retry timing and budget. Defaults to {@link DEFAULT_DB_WAIT_POLICY}. */
  policy?: RetryPolicy
  /** Abortable wait between attempts. Defaults to a `setTimeout` cleared on abort. */
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>
  /** Current time in milliseconds, for the retry budget. */
  clock?: NowFn
}

type ProbeOutcome = { ok: true } | { ok: false; error: unknown }

/**
 * Waits until `probe()` succeeds or `signal` aborts.
 *
 * Uses {@link runWithRetry} with {@link DEFAULT_DB_WAIT_POLICY} by default. Transient database or
 * PgBouncer availability errors are logged with `warn` and retried until the database answers or
 * the policy budget/attempts run out. Non-connection errors fail immediately without sleeping.
 */
export async function waitForDatabase(options: WaitForDatabaseOptions): Promise<void> {
  const {
    probe,
    signal,
    log,
    policy = DEFAULT_DB_WAIT_POLICY,
    sleep = abortableSleep,
    clock,
  } = options
  if (signal.aborted) throw abortReason(signal)

  const maxAttempts = Math.max(policy.maxAttempts, 1)
  const { attempts, waitedMs, result } = await runWithRetry<ProbeOutcome>({
    policy,
    clock,
    sleep: (ms) => sleep(ms, signal),
    attempt: async (attempt) => {
      if (signal.aborted) {
        return { failed: false, value: { ok: false, error: abortReason(signal) } }
      }
      try {
        await probe()
        return { failed: false, value: { ok: true } }
      } catch (error) {
        if (signal.aborted) {
          return { failed: false, value: { ok: false, error: abortReason(signal) } }
        }
        if (!isDatabaseUnavailableError(error)) {
          return { failed: false, value: { ok: false, error } }
        }
        if (attempt < maxAttempts) {
          log.warn("Database unavailable, retrying start-up", {
            attempt,
            error: errorMessage(error),
          })
        }
        return { failed: true, value: { ok: false, error } }
      }
    },
  })

  if (signal.aborted) throw abortReason(signal)
  if (result.ok) {
    if (attempts > 1) {
      log.info(`Database reachable after ${attempts} attempts (${waitedMs} ms)`)
    }
    return
  }
  if (!isDatabaseUnavailableError(result.error)) {
    throw result.error
  }
  throw new Error(`Database stayed unreachable after ${attempts} attempts (${waitedMs} ms)`, {
    cause: result.error,
  })
}
