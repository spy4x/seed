import type { MiddlewareHandler } from "hono"
import { InFlightLimit } from "@spy4x/platform/universal/concurrency"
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

/**
 * The files the API is taking right now. One instance serves every route that reads a file, so its
 * limits hold across them.
 */
export class OpenUploads {
  readonly #open = new InFlightLimit({ perKey: UPLOADS_PER_PERSON, total: UPLOADS_MAX })

  /** `deadlineMs` is what a route passes to its body reader; a test passes a short one. */
  constructor(readonly deadlineMs: number = UPLOAD_DEADLINE_MS) {}

  /**
   * Counts the request as an upload until it is answered, however it ends, or refuses it with 429
   * before its body is read. Mount it behind the route's session and permission checks.
   */
  readonly limit: MiddlewareHandler<APIContext> = async (c, next) => {
    const release = this.#open.tryEnter(String(c.get(`auth`)!.user.id))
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
    }
  }
}
