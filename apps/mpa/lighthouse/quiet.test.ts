import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { waitForQuietHost } from "./quiet.ts"

const MINUTE = 60_000

/**
 * A host whose 1-minute load reads, in turn, each of `loads` (the last one repeats), on a fake
 * clock that only `sleep` moves. Records every sleep and log line.
 */
function host(loads: number[], cpus = 16) {
  let clock = 0
  let read = 0
  const sleeps: number[] = []
  const lines: string[] = []
  const deps = {
    readLoad: () => loads[Math.min(read++, loads.length - 1)],
    cpus,
    sleep: (ms: number) => {
      sleeps.push(ms)
      clock += ms
      return Promise.resolve()
    },
    now: () => clock,
    log: (line: string) => lines.push(line),
    deadlineMs: 15 * MINUTE,
    pollMs: 15_000,
  }
  return { deps, sleeps, lines }
}

describe(`waiting for a quiet host before the full Lighthouse run`, () => {
  it(`measures at once when the load is below the thread count`, async () => {
    const { deps, sleeps } = host([15.9])
    expect(await waitForQuietHost(deps)).toEqual({ quiet: true, load: 15.9, waitedMs: 0 })
    expect(sleeps).toEqual([])
  })

  it(`waits when the load equals the thread count`, async () => {
    const { deps, sleeps } = host([16, 3])
    expect(await waitForQuietHost(deps)).toEqual({ quiet: true, load: 3, waitedMs: 15_000 })
    expect(sleeps).toEqual([15_000])
  })

  it(`stops waiting once the load falls below the thread count before the deadline`, async () => {
    const { deps, sleeps } = host([58, 40, 20, 9])
    expect(await waitForQuietHost(deps)).toEqual({ quiet: true, load: 9, waitedMs: 45_000 })
    expect(sleeps).toEqual([15_000, 15_000, 15_000])
  })

  it(`gives up at the deadline on a host busy throughout, without throwing`, async () => {
    const { deps, sleeps } = host([60])
    expect(await waitForQuietHost(deps)).toEqual({
      quiet: false,
      load: 60,
      waitedMs: 15 * MINUTE,
    })
    expect(sleeps.reduce((sum, ms) => sum + ms, 0)).toBe(15 * MINUTE)
  })

  it(`logs the load and the thread count when it starts and when it ends`, async () => {
    const { deps, lines } = host([42.5, 7.25])
    await waitForQuietHost(deps)
    expect(lines).toHaveLength(2)
    expect(lines[0]).toContain(`42.5`)
    expect(lines[1]).toContain(`7.25`)
    for (const line of lines) expect(line).toContain(`16 threads`)
  })
})
