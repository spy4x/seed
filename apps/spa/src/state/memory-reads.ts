import { createMemoryReadCache } from "@spy4x/realtime/testing"
import { createLocalReads, type LocalReads } from "../modules.ts"

/**
 * The read copies of a device in memory, whose clock a test sets. A test that checks which copies
 * were saved passes its own `entries` and looks into it.
 */
export function memoryReads(
  now: () => number = () => 0,
  entries?: Map<string, { value: unknown; savedAt: number }>,
): LocalReads {
  const cache = createMemoryReadCache(now, entries)
  return createLocalReads(() => cache)
}
