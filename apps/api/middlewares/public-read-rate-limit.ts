import type { MiddlewareHandler } from "hono"
import {
  type Clock,
  createStoreLimiter,
  failOpenLimiter,
  type RateLimiter,
  type RateLimitStore,
} from "@spy4x/platform/rate-limit"
import {
  createRateLimitMiddleware,
  serveRemoteAddr,
  userThenIp,
} from "@spy4x/platform/rate-limit/hono"
import type { APIContext } from "../_types.ts"

/**
 * Reads of the public routes (the blog, the catalog with its photos, the contact links) one client
 * IP may make per {@link PUBLIC_READS_WINDOW_MS}, in one budget for all of them. Every page is one
 * read, and the website forwards the visitor's IP, so a person reading fast, a feed reader and a
 * search engine's crawler stay far below it; a script fetching every post or photo over and over
 * does not.
 */
export const PUBLIC_READS_PER_IP = 300

/** The window of {@link PUBLIC_READS_PER_IP}: one minute. */
export const PUBLIC_READS_WINDOW_MS = 60_000

/**
 * How often a continuing store outage is reported: the first failure at once, then at most one line
 * per this interval, with the number of reads let through since the previous line.
 */
export const STORE_FAILURE_REPORT_INTERVAL_MS = 60_000

export interface PublicReadRateLimitSettings {
  /** Builds the store of the limiter; `name` is its key prefix. See `AuthRateLimitSettings.store`. */
  store: (name: string) => RateLimitStore
  /** Told when a store failure lets a request pass, at most once per report interval. */
  onStoreError: (error: unknown) => void
  /** Told once when the store answers again, after the outage it ends. */
  onStoreRecovered?: (outageMs: number, letThrough: number) => void
  /** Injected by tests. */
  clock?: Clock
}

/**
 * The limit of the public read routes, per client IP from `X-Real-IP`, which only a trusted proxy
 * may send. It answers 429 with `Retry-After` past the limit, and fails open: an outage of Valkey
 * must not take the public routes down.
 */
export function createPublicReadRateLimit(
  settings: PublicReadRateLimitSettings,
): MiddlewareHandler<APIContext> {
  const { store, onStoreError, onStoreRecovered, clock } = settings
  const limit = PUBLIC_READS_PER_IP
  const now = clock ?? Date.now
  const limiter = createStoreLimiter(store(`ratelimit-public-read`), {
    windowMs: PUBLIC_READS_WINDOW_MS,
    limit,
    clock,
  })

  // One outage writes one line, not one per read it lets through. Later failures only increase the
  // count until the report interval ends; a successful store call ends the outage.
  let outageSince: number | undefined
  let lastReportAt = 0
  let letThrough = 0

  const reportFailure = (error: unknown): void => {
    const at = now()
    if (outageSince === undefined) {
      outageSince = at
      lastReportAt = at
      letThrough = 0
      onStoreError(error)
      return
    }
    letThrough += 1
    if (at - lastReportAt < STORE_FAILURE_REPORT_INTERVAL_MS) return
    lastReportAt = at
    const count = letThrough
    letThrough = 0
    onStoreError(
      new Error(
        `${count} public reads let through while the rate limit store kept failing`,
        { cause: error },
      ),
    )
  }

  const reportRecovery = (): void => {
    if (outageSince === undefined) return
    const durationMs = now() - outageSince
    const count = letThrough
    outageSince = undefined
    letThrough = 0
    if (onStoreRecovered === undefined) return
    try {
      onStoreRecovered(durationMs, count)
    } catch {
      // A failing reporter must not fail the read it reports on.
    }
  }

  // A check that rejects is a store failure, which `failOpenLimiter` reports; one that resolves
  // proves the store answers again.
  const refund = limiter.refund?.bind(limiter)
  const observed: RateLimiter = {
    async check(key, at) {
      const decision = await limiter.check(key, at)
      reportRecovery()
      return decision
    },
    reset: (key) => limiter.reset(key),
    refund: refund === undefined ? undefined : async (key, at) => {
      await refund(key, at)
      reportRecovery()
    },
  }

  return createRateLimitMiddleware(
    failOpenLimiter(observed, { limit, onError: reportFailure }),
    {
      remoteAddr: serveRemoteAddr,
      keyResolver: userThenIp<APIContext>(() => undefined, { trustedProxy: `x-real-ip` }),
      keyPrefix: `public-read:`,
    },
  )
}
