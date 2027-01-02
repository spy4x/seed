/**
 * Checked one-time-code verification against the persistent failure counter in
 * `@server/auth/totp-failures.ts`. Kept here because it logs refund failures with the API logger.
 *
 * @module
 */

import type { Lockout } from "@spy4x/server/lockout"
import { logger } from "./log.ts"

/**
 * What {@link checkCounted} saw: a running lock (`waitMs` over 0, nothing checked) or the check's
 * result, `false` for a wrong code.
 */
export interface CountedCheck<T> {
  waitMs: number
  valid: T | false
}

/**
 * Runs one one-time-code check of `userId` under `failures`. While the user is locked the check
 * does not run at all, so not even a right code gets through. A wrong code is recorded, a right one
 * gives its slot back. Call it on the pool, outside any transaction: each update commits alone.
 */
export async function checkCounted<T>(
  failures: Lockout,
  userId: number,
  check: () => Promise<T | false>,
): Promise<CountedCheck<T>> {
  const waitMs = await failures.begin(userId)
  if (waitMs > 0) return { waitMs, valid: false }
  const valid = await check()
  if (valid) {
    // The code may already be spent. Keep the result even if one slot stays used.
    try {
      await failures.refund(userId)
    } catch {
      logger.warn(`Could not refund a one-time code check`)
    }
  } else await failures.fail(userId)
  return { waitMs: 0, valid }
}
