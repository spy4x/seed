import type { MiddlewareHandler } from "hono"
import { InFlightLimit } from "@spy4x/platform/universal/concurrency"
import { type NowFn, systemNow } from "@spy4x/platform/universal/time"
import type { APIContext } from "../_types.ts"
import { errorResponse } from "../services/error-response.ts"

/**
 * Uploads one person may have in progress. The group import page can start a second when another
 * file is chosen during a check.
 */
export const UPLOADS_PER_PERSON = 1

/**
 * Uploads in progress per API process, everybody's together. Each holds its whole file in memory,
 * up to 20 MiB, so four stay a small part of a 512 MiB container.
 */
export const UPLOADS_MAX = 4

/** How long a whole file has to arrive: enough for 20 MiB at 1 Mbit/s. */
export const UPLOAD_DEADLINE_MS = 3 * 60_000

/** Sliding window over which one person's open upload time is summed. */
export const UPLOAD_TIME_WINDOW_MS = 60 * 60_000

/**
 * Maximum cumulative time one person's uploads may stay open per window: five full uploads at
 * {@link UPLOAD_DEADLINE_MS}, keeping one account's share bounded on slow connections.
 */
export const UPLOAD_TIME_MAX_MS = 15 * 60_000

/** Maximum retained spans per person, bounding memory and lookup work per account. */
const MAX_SPANS_PER_USER = 256

/** Options for {@link OpenUploads}'s per-person open upload time cap. */
export interface OpenUploadsOptions {
  /** Sliding window length in milliseconds. Defaults to {@link UPLOAD_TIME_WINDOW_MS}. */
  windowMs?: number
  /** Cumulative open time allowed per person per window. Defaults to {@link UPLOAD_TIME_MAX_MS}. */
  maxTimeMs?: number
  /** Current time in milliseconds. Defaults to {@link systemNow}. */
  now?: NowFn
}

interface UploadSpan {
  start: number
  end: number
}

function assertPositiveFinite(name: string, value: number): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`OpenUploads ${name} must be a positive finite number, got ${value}`)
  }
}

/**
 * The files the API is taking right now, and how long each person's uploads have stayed open over
 * a sliding window. One instance serves every route that reads a file, so its limits hold across
 * them.
 */
export class OpenUploads {
  readonly #open = new InFlightLimit({ perKey: UPLOADS_PER_PERSON, total: UPLOADS_MAX })
  readonly #windowMs: number
  readonly #maxTimeMs: number
  readonly #now: NowFn
  readonly #usage = new Map<string, UploadSpan[]>()
  #lastSweepAt: number | undefined
  #opsSinceSweep = 0

  /** `deadlineMs` is what a route passes to its body reader; a test passes a short one. */
  constructor(readonly deadlineMs: number = UPLOAD_DEADLINE_MS, options: OpenUploadsOptions = {}) {
    const windowMs = options.windowMs ?? UPLOAD_TIME_WINDOW_MS
    const maxTimeMs = options.maxTimeMs ?? UPLOAD_TIME_MAX_MS
    assertPositiveFinite(`windowMs`, windowMs)
    assertPositiveFinite(`maxTimeMs`, maxTimeMs)
    if (maxTimeMs > windowMs) {
      throw new RangeError(
        `OpenUploads maxTimeMs (${maxTimeMs}) must not exceed windowMs (${windowMs})`,
      )
    }
    this.#windowMs = windowMs
    this.#maxTimeMs = maxTimeMs
    this.#now = options.now ?? systemNow
  }

  /** Number of accounts with recorded upload time still retained in memory. */
  get trackedUsers(): number {
    return this.#usage.size
  }

  /**
   * Counts the request as an upload until it is answered, however it ends, or refuses it with 429
   * before its body is read. Mount it behind the route's session and permission checks.
   */
  readonly limit: MiddlewareHandler<APIContext> = async (c, next) => {
    const userId = String(c.get(`auth`)!.user.id)
    const now = this.#now()
    const retryAfterMs = this.#retryAfterMs(userId, now)
    if (retryAfterMs !== null) {
      c.header(`Retry-After`, String(Math.max(1, Math.ceil(retryAfterMs / 1000))))
      return errorResponse(c, `rate_limited`, {
        message: `Upload time limit reached. Try again later.`,
      })
    }
    const release = this.#open.tryEnter(userId)
    if (!release) {
      c.header(`Retry-After`, `1`)
      return errorResponse(c, `rate_limited`, {
        message: `Another upload is in progress. Try again in a moment.`,
      })
    }
    try {
      await next()
    } finally {
      release()
      this.#record(userId, now, this.#now())
    }
  }

  #sweep(now: number, cutoff: number): void {
    this.#opsSinceSweep++
    if (this.#lastSweepAt === undefined) {
      this.#lastSweepAt = now
      return
    }
    if (
      now - this.#lastSweepAt < this.#windowMs &&
      this.#opsSinceSweep < Math.max(512, this.#usage.size)
    ) {
      return
    }
    this.#lastSweepAt = now
    this.#opsSinceSweep = 0
    for (const [id, spans] of this.#usage) {
      if (spans[spans.length - 1].end <= cutoff) this.#usage.delete(id)
    }
  }

  #retryAfterMs(userId: string, now: number): number | null {
    const cutoff = now - this.#windowMs
    this.#sweep(now, cutoff)
    const stored = this.#usage.get(userId)
    if (!stored) return null

    let firstLive = 0
    while (firstLive < stored.length && stored[firstLive].end <= cutoff) firstLive++
    if (firstLive === stored.length) {
      this.#usage.delete(userId)
      return null
    }
    const spans = firstLive > 0 ? stored.slice(firstLive) : stored
    if (firstLive > 0) this.#usage.set(userId, spans)

    let usedMs = 0
    for (const span of spans) {
      const start = Math.max(span.start, cutoff)
      const end = Math.min(span.end, now)
      if (end > start) usedMs += end - start
    }
    if (usedMs < this.#maxTimeMs) return null

    // Advance `cutoff` across live spans until strictly less than `maxTimeMs` remains.
    let need = usedMs - this.#maxTimeMs + 1
    for (const span of spans) {
      const start = Math.max(span.start, cutoff)
      const end = Math.min(span.end, now)
      if (end <= start) continue
      const duration = end - start
      if (need <= duration) return start + need - cutoff
      need -= duration
    }
    return this.#windowMs
  }

  #record(userId: string, startedAt: number, endedAt: number): void {
    if (endedAt <= startedAt) return
    const spans = this.#usage.get(userId)
    if (!spans) {
      this.#usage.set(userId, [{ start: startedAt, end: endedAt }])
      return
    }
    const prev = spans[spans.length - 1]
    if (startedAt <= prev.end) {
      prev.end = Math.max(prev.end, endedAt)
      return
    }
    if (spans.length >= MAX_SPANS_PER_USER) {
      const cutoff = endedAt - this.#windowMs
      let firstLive = 0
      while (firstLive < spans.length && spans[firstLive].end <= cutoff) firstLive++
      if (firstLive > 0) spans.splice(0, firstLive)
    }
    spans.push({ start: startedAt, end: endedAt })
    if (spans.length > MAX_SPANS_PER_USER) {
      // Merge the smallest adjacent gap so retained spans stay bounded and never under-count time.
      let best = 0
      let bestGap = spans[1].start - spans[0].end
      for (let i = 1; i < spans.length - 1; i++) {
        const gap = spans[i + 1].start - spans[i].end
        if (gap < bestGap) {
          best = i
          bestGap = gap
        }
      }
      spans[best].end = Math.max(spans[best].end, spans[best + 1].end)
      spans.splice(best + 1, 1)
    }
  }
}
