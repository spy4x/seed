import { RealtimeRequestError } from "@spy4x/realtime"
import { ReadRefused } from "@spy4x/realtime/read-cache"

/** How long to wait before each new try. */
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
 * lost connection still shows the device's copy without a wait.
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
      await new Promise((resolve) => setTimeout(resolve, waitMs))
    }
  }
  return await read()
}
