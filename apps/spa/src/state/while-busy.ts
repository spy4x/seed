import { RealtimeRequestError } from "@spy4x/realtime"
import { ReadRefused } from "@spy4x/realtime/read-cache"

/** How long to wait at least before each new try. */
const WAITS_MS = [1_000, 2_000, 4_000]

/** Whether the server refused a read only because too much was asked for at once. */
export function isBusy(error: unknown): boolean {
  return error instanceof RealtimeRequestError
    ? error.code === `rate_limited`
    : error instanceof ReadRefused && error.status === 429
}

/**
 * `read`, tried again after a short wait while the server is busy (429), so a person with many tabs
 * or devices waits a moment instead of seeing an error. Any other error is thrown at once, so a
 * lost connection still shows the device's copy without a wait. Each wait is up to half as long
 * again, at random, so clients refused together do not come back together.
 */
export async function whileBusy<T>(
  read: () => Promise<T>,
  waitsMs: readonly number[] = WAITS_MS,
): Promise<T> {
  for (const waitMs of waitsMs) {
    try {
      return await read()
    } catch (error) {
      if (!isBusy(error)) throw error
      const spreadMs = waitMs * (1 + Math.random() / 2)
      await new Promise((resolve) => setTimeout(resolve, spreadMs))
    }
  }
  return await read()
}
