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
  reports?: Record<string, string | Error> | Error
  configError?: boolean
  /** The load when the run starts, at each 5 s sample, and last when it ends. */
  loads: number[]
  /** `numberOfRuns` of the measured config, read from the first run; 1 is the quick config. */
  samples?: number
  /** Do not overwrite `results`, simulating a crash before writing `assertion-results.json`. */
  keepResults?: boolean
}

/** Measures with faked runs on a {@link CPUS}-thread host that is quiet once the wait sleeps. */
async function measured(...runs: Run[]) {
  using time = new FakeTime()
  const numberOfRuns = runs[0].samples ?? config.ci.collect.numberOfRuns
  const measuredConfig = {
    ci: { ...config.ci, collect: { ...config.ci.collect, numberOfRuns } },
  }
  let load = runs[0].loads[0]
  let results: string | null = null
  let files: Record<string, string | Error> | Error = {}
  let configError = false
  const calls: string[] = []
  const lines: string[] = []
  const written: LighthouseConfig[] = []
  let reads = 0
  const code = await measure(`full.json`, `again.json`, `out`, {
    run: (file, reports) => {
      // A run no test asked for passes, so the assertion on `calls` is what fails.
      const run = runs.shift() ?? { code: 0, loads: [0, 0] }
      calls.push(`run ${file} ${reports}`)
      files = run.reports ?? {}
      configError = !!run.configError
      for (const next of run.loads.slice(1, -1)) {
        load = next
        time.tick(5000)
      }
      load = run.loads.at(-1)!
      if (!run.keepResults) {
        results = run.results === undefined
          ? null
          : typeof run.results === `string`
          ? run.results
          : JSON.stringify(run.results)
      }
      return Promise.resolve(run.code)
    },
    readResults: () => Promise.resolve(results),
    clearResults: () => {
      results = null
      return Promise.resolve()
    },
    listReports: () =>
      files instanceof Error ? Promise.reject(files) : Promise.resolve(Object.keys(files)),
    readReport: (name: string) => {
      const value = files instanceof Error ? files : files[name]
      return value instanceof Error ? Promise.reject(value) : Promise.resolve(value)
    },
    readConfig: (path: string) =>
      configError
        ? Promise.reject(new Error(`private config`))
        : Promise.resolve(path === `full.json` ? measuredConfig : written[0]),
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

function report(path: string, score = 0.94) {
  return JSON.stringify({
    requestedUrl: ORIGIN + path,
    title: `private`,
    categories: { performance: { score } },
    audits: {
      "first-contentful-paint": { numericValue: 101.5 },
      "largest-contentful-paint": { numericValue: 212 },
      "speed-index": { numericValue: 303 },
      "total-blocking-time": { numericValue: 0 },
      "cumulative-layout-shift": { numericValue: 0.012 },
    },
  })
}

const metrics = `FCP=101.5ms LCP=212ms SI=303ms TBT=0ms CLS=0.012`
const firstSample = `Lighthouse /app sample=1 performance=0.94 ${metrics}`

describe(`Lighthouse performance samples (#3005)`, () => {
  for (const status of [0, 3]) {
    it(`logs ordered samples per page with exit code ${status}`, async () => {
      const reports = {
        "lhr-11.json": report(`/app`, 1),
        "lhr-9.json": report(`/app`),
        "lhr-10.json": report(`/`, 0.98),
        "lhr-11.html": report(`/`),
      }
      const { lines, code } = await measured({ code: status, loads: QUIET, reports })
      expect(code).toBe(status)
      expect(lines.slice(1, 4)).toEqual([
        firstSample,
        `Lighthouse / sample=1 performance=0.98 ${metrics}`,
        `Lighthouse /app sample=2 performance=1 ${metrics}`,
      ])
      expect(lines.join()).not.toContain(`private`)
    })
  }

  const bad = new Error(`private`)
  const valid = report(`/app`)
  for (
    const [name, value] of Object.entries({
      unreadable: bad,
      truncated: `{"private":`,
      incomplete: `{"audits":"private"}`,
      nonfinite: valid.replace(`101.5`, `1e999`),
      text: valid.replace(`101.5`, `"private"`),
      unconfigured: report(`/private`),
      injected: report(`/app\nprivate`),
      query: report(`/app?private`),
      origin: valid.replace(ORIGIN, `https://private.example.org`),
    })
  ) {
    it(`omits the ${name} report and keeps the next sample`, async () => {
      const { lines, code } = await measured({
        code: 3,
        loads: QUIET,
        reports: { "lhr-1.json": value, "lhr-2.json": valid },
      })
      expect(code).toBe(3)
      expect(lines.slice(1)).toEqual([firstSample, `failure is final: no results to read`])
    })
  }

  for (
    const [name, inputs] of Object.entries<Partial<Run>>({
      "no reports": { reports: {} },
      "an unreadable directory": { reports: bad },
      "an unreadable config": { configError: true, reports: { "lhr-1.json": valid } },
    })
  ) {
    it(`preserves success without diagnostics given ${name}`, async () => {
      const { lines, code } = await measured({ code: 0, loads: QUIET, ...inputs })
      expect(code).toBe(0)
      expect(lines.slice(1)).toEqual([])
    })
  }

  it(`labels retry samples and skips stale or excluded pages`, async () => {
    const reports = { "lhr-1.json": valid }
    const { lines, code, calls } = await measured(
      { code: 1, results: slow, loads: BUSY, reports },
      {
        code: 2,
        loads: QUIET,
        reports: {
          ...reports,
          "lhr-2.json": report(`/`),
          "lhr-3.json": bad,
          "lhr-4.json": valid,
        },
      },
    )
    expect([code, calls]).toEqual([2, [FIRST, `sleep`, SECOND]])
    expect(lines.filter((line) => line.startsWith(`Lighthouse`))).toEqual([
      firstSample,
      `Lighthouse retry /app sample=1 performance=0.94 ${metrics}`,
    ])
    expect(lines.join()).not.toContain(`private`)
  })
})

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
    [`best practices failed`, [entry(`/`, `best-practices`)], `not only performance`],
    [`SEO failed`, [entry(`/`, `seo`)], `not only performance`],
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
    for (const [samples, loads] of [[1, QUIET], [3, BUSY]] as const) {
      it(`fails at once when ${name}, ${samples} samples, load ${loads[0]}`, async () => {
        const { code, calls, lines } = await measured({
          code: 3,
          results,
          loads: [...loads],
          samples,
        })
        expect([code, calls]).toEqual([3, [FIRST]])
        expect(lines.at(-1)).toContain(`failure is final: ${why}`)
      })
    }
  }

  it(`fails a full run at once on performance when the host stayed quiet`, async () => {
    const { code, calls, lines } = await measured({
      code: 1,
      results: slow,
      loads: [3, 15.99, 15.99],
      samples: 3,
    })
    expect([code, calls]).toEqual([1, [FIRST]])
    expect(lines).toEqual([
      `host load 15.99 on 16 threads after Lighthouse, peak 15.99`,
      `failure is final: the host stayed quiet, peak load 15.99 is below 16 threads`,
    ])
  })

  for (const second of [0, 2]) {
    it(`measures a quick run again on a quiet host and returns ${second}`, async () => {
      const { code, calls } = await measured(
        { code: 1, results: slow, loads: QUIET },
        { code: second, results: slow, loads: QUIET },
      )
      expect([code, calls]).toEqual([second, [FIRST, `sleep`, SECOND]])
    })
  }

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
          { code: 1, results: slow, loads, samples: 3 },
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

  it(`passes when the second run passes on a busy host`, async () => {
    const { code, calls } = await measured(
      { code: 1, results: slow, loads: BUSY, samples: 3 },
      { code: 0, results: [], loads: BUSY },
    )
    expect([code, calls]).toEqual([0, [FIRST, `sleep`, SECOND]])
  })

  for (
    const [name, firstLoads, firstSamples, secondLoads, secondResults, expectedPeak] of [
      [
        `after a busy first run with high TBT in both measurements`,
        BUSY,
        3,
        [CPUS + 2, CPUS + 2],
        [entry(`/app`), entry(`/docs`), entry(`/app`)],
        18,
      ],
      [
        `when peak load equals the thread count`,
        BUSY,
        3,
        [CPUS, CPUS],
        [entry(`/app`)],
        16,
      ],
      [
        `after a quiet quick run`,
        QUIET,
        1,
        [3, CPUS + 5, 3],
        [entry(`/app`), entry(`/app`)],
        21,
      ],
    ] as const
  ) {
    it(`does not fail when only performance fails on a busy second run ${name}`, async () => {
      const urls = [...new Set(secondResults.map((item) => item.url))]
      const { code, calls, lines } = await measured(
        { code: 1, results: slow, loads: [...firstLoads], samples: firstSamples },
        { code: 2, results: secondResults, loads: [...secondLoads] },
      )
      expect([code, calls]).toEqual([0, [FIRST, `sleep`, SECOND]])
      expect(lines.at(-1)).toBe(
        `performance check inconclusive: only performance failed and the host stayed busy during ` +
          `the second measurement (peak load ${expectedPeak} on 16 threads): ${urls.join(`, `)}`,
      )
    })
  }

  it(`fails when only performance fails on a quiet second run`, async () => {
    const { code, calls, lines } = await measured(
      { code: 1, results: slow, loads: BUSY, samples: 3 },
      { code: 2, results: slow, loads: [3, 15.99, 15.99] },
    )
    expect([code, calls]).toEqual([2, [FIRST, `sleep`, SECOND]])
    expect(lines.at(-1)).toBe(
      `failure is final: the host stayed quiet, peak load 15.99 is below 16 threads`,
    )
  })

  it(`fails on a busy second run that crashed before writing results`, async () => {
    const { code, calls, lines } = await measured(
      { code: 1, results: slow, loads: BUSY, samples: 3 },
      { code: 2, loads: BUSY, keepResults: true },
    )
    expect([code, calls]).toEqual([2, [FIRST, `sleep`, SECOND]])
    expect(lines.at(-1)).toBe(`failure is final: no results to read`)
  })

  for (const [name, results, why] of final) {
    it(`fails on a busy second run when ${name}`, async () => {
      const { code, calls, lines } = await measured(
        { code: 1, results: slow, loads: BUSY, samples: 3 },
        { code: 2, results, loads: BUSY },
      )
      expect([code, calls]).toEqual([2, [FIRST, `sleep`, SECOND]])
      expect(lines.at(-1)).toContain(`failure is final: ${why}`)
    })
  }

  for (
    const [loads, why] of [
      [BUSY, `the host was busy (peak load 17 on 16 threads)`],
      [QUIET, `each page had one sample (peak load 3 on 16 threads)`],
    ] as const
  ) {
    it(`measures each failed page once, three runs, same budgets, load ${loads[0]}`, async () => {
      const { written, lines } = await measured(
        { code: 1, results: [entry(`/app`), entry(`/docs`), entry(`/app`)], loads: [...loads] },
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
        `measuring again: only performance failed and ${why}: ${ORIGIN}/app, ${ORIGIN}/docs`,
      )
    })
  }
})
