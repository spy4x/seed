/** For tests that pass a screen's pauses on a fake clock instead of sleeping through them. */
import type { FakeTime } from "@std/testing/time"

/**
 * Moves `time` on by `ms`, 50 ms at a time with pending promises run between the steps, so a timer
 * that a promise sets on the way fires too, as it would while sleeping.
 */
export async function passTime(time: FakeTime, ms: number): Promise<void> {
  for (let passed = 0; passed < ms; passed += 50) await time.tickAsync(Math.min(50, ms - passed))
  await time.runMicrotasks()
}
