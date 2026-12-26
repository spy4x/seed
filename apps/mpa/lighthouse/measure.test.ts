import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { FakeTime } from "@std/testing/time"
import type { LighthouseConfig } from "./quick.ts"
import { measure } from "./measure.ts"

const CPUS = 16
const ORIGIN = `http://127.0.0.1:40000`

/**
 * An entry of `assertion-results.json`, copied from a run of @lhci/cli 0.15.1 whose performance
 * budget was raised to 1.01 to make it fail.
 */
function entry(path: string, category = `performance`, level = `error`, passed = false) {
  return {
    name: `minScore`,
    expected: 1.01,
    actual: 0.99,
    values: [0.99],
    operator: `>=`,
    passed,
    auditProperty: category,
    auditId: `categories`,
    level,
    url: `${ORIGIN}${path}`,
  }
}

const config: LighthouseConfig = {
  ci: {
    collect: {
      url: [`/`, `/app`, `/docs`].map((path) => `${ORIGIN}${path}`),
      numberOfRuns: 1,
      settings: { chromeFlags: `--headless=new` },
    },
    assert: { assertions: { "categories:performance": [`error`, { minScore: 0.95 }] } },
    upload: { target: `filesystem` },
  },
}

/** One Lighthouse run: its exit code, results file and the host's load before and during it. */
interface Run {
  code: number
  results?: unknown
  /** The load when the run starts, at each 5 s sample, and last when it ends. */
  loads: number[]
}

/** Measures with faked runs on a {@link CPUS}-thread host that is quiet once the wait sleeps. */
async function measured(...runs: Run[]) {
  using time = new FakeTime()
  let load = runs[0].loads[0]
  let results: string | null = null
  const calls: string[] = []
  const lines: string[] = []
  const written: LighthouseConfig[] = []
  let reads = 0
  const code = await measure(`full.json`, `again.json`, `out`, {
    run: (file, reports) => {
      // A run no test asked for passes, so the assertion on `calls` is what fails.
      const run = runs.shift() ?? { code: 0, loads: [0, 0] }
      calls.push(`run ${file} ${reports}`)
      for (const next of run.loads.slice(1, -1)) {
        load = next
        time.tick(5000)
      }
      load = run.loads.at(-1)!
      results = run.results === undefined
        ? null
        : typeof run.results === `string`
        ? run.results
        : JSON.stringify(run.results)
      return Promise.resolve(run.code)
    },
    readResults: () => Promise.resolve(results),
    readConfig: () => Promise.resolve(config),
    writeConfig: (_, again) => {
      written.push(again)
      // The host is busy when the second wait starts, and the next run sets its own load.
      load = CPUS + 4
      return Promise.resolve()
    },
    readLoad: () => {
      reads++
      return load
    },
    cpus: CPUS,
    sleep: (ms) => {
      // One entry per wait, however many polls it takes; a host still busy waits to the deadline.
      if (calls.at(-1) !== `sleep`) calls.push(`sleep`)
      time.tick(ms)
      load = runs[0]?.loads[0] ?? 0
      return Promise.resolve()
    },
    now: () => Date.now(),
    log: (line) => lines.push(line),
  })
  const readsAtEnd = reads
  time.tick(60_000)
  expect(reads).toBe(readsAtEnd)
  return { code, calls, lines, written }
}

const FIRST = `run full.json out/reports`
const SECOND = `run again.json out/reports-again`
const BUSY = [CPUS + 1, CPUS + 1]
const QUIET = [3, 3]
const slow = [entry(`/app`)]

describe(`a Lighthouse run that fails on a busy host`, () => {
  for (const loads of [QUIET, BUSY]) {
    it(`passes at once when Lighthouse passes, load ${loads[0]}`, async () => {
      const { code, calls } = await measured({ code: 0, results: [], loads })
      expect([code, calls]).toEqual([0, [FIRST]])
    })
  }

  const final: [string, unknown, string][] = [
    [`Lighthouse left no results`, undefined, `no results to read`],
    [`the results are not JSON`, `{"`, `no results to read`],
    [`the results are not an array`, { url: ORIGIN }, `no results to read`],
    [`an entry has another shape`, [{ url: 1 }], `no results to read`],
    [`no assertion failed`, [], `no failed assertion`],
    [`only passed assertions are listed`, [entry(`/`, `performance`, `error`, true)], `no failed`],
    [`only a warning failed`, [entry(`/`, `performance`, `warn`)], `no failed`],
    [`accessibility failed`, [entry(`/`, `accessibility`)], `not only performance`],
    [
      `accessibility failed beside performance`,
      [entry(`/app`), entry(`/`, `accessibility`)],
      `not only performance`,
    ],
    [
      `an audit that is no category failed`,
      [{ ...entry(`/`), auditId: `uses-http2`, auditProperty: undefined }],
      `not only performance`,
    ],
  ]
  for (const [name, results, why] of final) {
    it(`fails at once when ${name}`, async () => {
      const { code, calls, lines } = await measured({ code: 3, results, loads: BUSY })
      expect([code, calls]).toEqual([3, [FIRST]])
      expect(lines.at(-1)).toContain(`failure is final: ${why}`)
    })
  }

  it(`fails at once on performance when the host stayed quiet`, async () => {
    const { code, calls, lines } = await measured({
      code: 1,
      results: slow,
      loads: [3, 15.99, 15.99],
    })
    expect([code, calls]).toEqual([1, [FIRST]])
    expect(lines).toEqual([
      `host load 15.99 on 16 threads after Lighthouse, peak 15.99`,
      `failure is final: the host stayed quiet, peak load 15.99 is below 16 threads`,
    ])
  })

  const busy: [string, number[]][] = [
    [`equalled the thread count`, [CPUS, CPUS]],
    [`rose only in the middle of the run`, [3, 45, 3]],
    [`was high only at the start`, [CPUS + 1, 4]],
    [`was high only at the end`, [3, CPUS + 1]],
  ]
  for (const [name, loads] of busy) {
    for (const second of [0, 1]) {
      it(`waits, measures again and returns ${second} when the load ${name}`, async () => {
        const { code, calls, lines } = await measured(
          { code: 1, results: slow, loads },
          { code: second, loads: QUIET },
        )
        expect([code, calls]).toEqual([second, [FIRST, `sleep`, SECOND]])
        expect(lines).toContain(
          `host load 20 on 16 threads: busy, waiting up to 480 s for it to fall below 16`,
        )
        expect(lines.filter((line) => line.startsWith(`host load `) && line.includes(`Lighthouse`)))
          .toEqual([
            `host load ${loads.at(-1)} on 16 threads after Lighthouse, peak ${Math.max(...loads)}`,
            `host load 3 on 16 threads after Lighthouse, peak 3`,
          ])
      })
    }
  }

  it(`never measures a third time, even when the second run fails on a busy host`, async () => {
    const { code, calls, lines } = await measured(
      { code: 1, results: slow, loads: BUSY },
      { code: 2, results: slow, loads: BUSY },
    )
    expect([code, calls]).toEqual([2, [FIRST, `sleep`, SECOND]])
    expect(lines.at(-1)).toBe(`failure is final: it is the second measurement`)
  })

  it(`measures each failed page once, three runs, with the same settings and budgets`, async () => {
    const { written, lines } = await measured(
      { code: 1, results: [entry(`/app`), entry(`/docs`), entry(`/app`)], loads: BUSY },
      { code: 0, loads: QUIET },
    )
    expect(written).toEqual([{
      ci: {
        ...config.ci,
        collect: {
          ...config.ci.collect,
          url: [`${ORIGIN}/app`, `${ORIGIN}/docs`],
          numberOfRuns: 3,
        },
      },
    }])
    expect(lines).toContain(
      `measuring again: only performance failed and the host was busy (peak load 17 on 16 ` +
        `threads): ${ORIGIN}/app, ${ORIGIN}/docs`,
    )
  })
})
