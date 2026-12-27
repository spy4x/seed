/** What {@link waitForQuietHost} reads, waits on and writes, injected so a test fakes the host. */
export interface QuietHostDeps {
  /** The host's 1-minute load average. */
  readLoad(): number
  /** The host's CPU thread count. */
  cpus: number
  sleep(ms: number): Promise<void>
  /** The current time in milliseconds. */
  now(): number
  log(line: string): void
  /** How long to wait for a quiet host before measuring anyway. */
  deadlineMs: number
  /** How long to sleep between two reads of the load. */
  pollMs: number
}

/** How the wait ended: `quiet` is false when the deadline came first. */
export interface QuietHostResult {
  quiet: boolean
  load: number
  waitedMs: number
}

const seconds = (ms: number) => `${Math.round(ms / 1000)} s`
const round = (load: number) => Math.round(load * 100) / 100

/**
 * Waits until the host's 1-minute load is below its thread count, so a Lighthouse run
 * measures the website, not the other jobs on the host: lab performance falls on a busy
 * CPU. Never throws: at the deadline it returns `quiet: false` and the run measures anyway, so a
 * real regression still fails the budget. Logs one line when it starts and one when it ends, each
 * naming the load and the thread count, so a red run's log says whether the host was busy.
 */
export async function waitForQuietHost(deps: QuietHostDeps): Promise<QuietHostResult> {
  const { cpus, deadlineMs, pollMs } = deps
  const start = deps.now()
  let load = deps.readLoad()
  deps.log(
    load < cpus
      ? `host load ${round(load)} on ${cpus} threads: quiet`
      : `host load ${round(load)} on ${cpus} threads: busy, waiting up to ${
        seconds(deadlineMs)
      } for it to fall below ${cpus}`,
  )
  let waitedMs = 0
  while (load >= cpus && waitedMs < deadlineMs) {
    await deps.sleep(Math.min(pollMs, deadlineMs - waitedMs))
    load = deps.readLoad()
    waitedMs = deps.now() - start
  }
  const quiet = load < cpus
  deps.log(
    `host load ${round(load)} on ${cpus} threads after waiting ${seconds(waitedMs)}: ${
      quiet ? `quiet, measuring` : `still busy at the deadline, measuring anyway`
    }`,
  )
  return { quiet, load, waitedMs }
}

// `deno run --allow-sys=loadavg quiet.ts <deadline in seconds>`: run.sh waits here before every
// run, 480 seconds before the full run and 180 before a pull request's quick run (a second
// measurement waits in measure.ts). Exits 0 after the wait, whatever the load; a missing or
// non-positive deadline is a mistake in run.sh and throws.
if (import.meta.main) {
  const deadlineSeconds = Number(Deno.args[0])
  if (!(deadlineSeconds > 0)) {
    throw new Error(`quiet.ts needs a deadline in seconds, not ${Deno.args[0]}`)
  }
  await waitForQuietHost({
    readLoad: () => Deno.loadavg()[0],
    cpus: navigator.hardwareConcurrency,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: () => Date.now(),
    log: (line) => console.log(line),
    deadlineMs: deadlineSeconds * 1000,
    pollMs: 15_000,
  })
}
