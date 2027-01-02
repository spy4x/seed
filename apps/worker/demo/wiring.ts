import { isDemoMode } from "@server/auth/demo-accounts.ts"
import type { TimerPort } from "@spy4x/platform/server/throttled-saver"
import { type DemoResetDeps, startDemoReset } from "./reset.ts"

/** What {@link wireWorkerDemo} needs from the worker process. */
export interface WorkerDemoDeps extends DemoResetDeps {
  signal: AbortSignal
  onError: (error: unknown) => void
  timers?: TimerPort
  /** Seeds sample workspace data for a newly created account when demo mode is on. */
  seedUser: (userId: number) => Promise<void>
}

/** The worker's demo-mode hooks: `sampleData` is `null` and `startReset` is a no-op when off. */
export interface WorkerDemo {
  sampleData: ((userId: number) => Promise<void>) | null
  startReset: () => void
}

/**
 * Turns `DEMO_MODE` into the worker's sample-data hook and nightly reset starter, so both follow
 * {@link isDemoMode} together.
 */
export function wireWorkerDemo(
  env: Record<string, string | undefined>,
  deps: WorkerDemoDeps,
): WorkerDemo {
  const demo = isDemoMode(env)
  if (!demo) {
    return { sampleData: null, startReset: () => {} }
  }
  return {
    sampleData: deps.seedUser,
    startReset: () =>
      startDemoReset({
        signal: deps.signal,
        isSeeded: deps.isSeeded,
        reset: deps.reset,
        now: deps.now,
        timeZone: deps.timeZone,
        onError: deps.onError,
        timers: deps.timers,
      }),
  }
}
