import { createMemoryStorage } from "./memory-storage.ts"

/** The page as the sync runner reads it: visible. */
export function visiblePage() {
  const globals = globalThis as { document?: unknown }
  globals.document = {
    visibilityState: "visible",
    addEventListener: () => {},
    removeEventListener: () => {},
  }
}

/**
 * A device holding one queued edit of `userId`'s note `n-1`. Each test has its own user: a send
 * that never ends holds that user's queue lock for the rest of the file.
 */
export async function deviceWithQueue(userId: number) {
  const storage = createMemoryStorage()
  await storage.of(userId).queue.putEntry({
    key: "key-n-1",
    entityId: "n-1",
    kind: "update",
    payload: { groupId: "g-1", title: "Plan", body: "" },
    baseVersion: 1,
    attempted: false,
    status: "pending",
    queuedAt: "2026-10-01T08:00:00.000Z",
  })
  return storage
}

/** Waits for `done`, one macrotask at a time; fails rather than wait for ever. */
export async function until(done: () => boolean): Promise<void> {
  for (let turns = 0; !done(); turns++) {
    if (turns > 200) throw new Error("the condition never held")
    await pause(0)
  }
}

/** What `work` resolves to; fails when it takes longer than `ms`, so a hang fails the test. */
export async function answersWithin<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, reject) =>
    timer = setTimeout(() => reject(new Error(`no answer within ${ms} ms`)), ms)
  )
  try {
    return await Promise.race([work, late])
  } finally {
    clearTimeout(timer)
  }
}

/** Lets `ms` pass, timers included. */
export function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
