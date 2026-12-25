/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { CollectorError, type SignalsBundle } from "./bundle.ts"
import { type Collector, configuredCollectors, parseSignalsArgs, runSignals } from "./run.ts"

const NOW = new Date(`2026-12-02T06:00:00.000Z`)
const SECRET = `s3cr3t-value-never-printed`

/** A run's fake process: what it wrote, printed and returned. */
function harness(env: Record<string, string> = {}, collectors?: Collector[]) {
  const files = new Map<string, string>()
  const dirs: string[] = []
  const out: string[] = []
  const err: string[] = []
  const deps = {
    env: { get: (name: string) => env[name] },
    now: NOW,
    files: {
      mkdirp: (path: string) => Promise.resolve(void dirs.push(path)),
      writeText: (path: string, content: string) => Promise.resolve(void files.set(path, content)),
    },
    log: (line: string) => out.push(line),
    error: (line: string) => err.push(line),
    collectors,
  }
  const bundle = (path = `.signals/2026-12-02/signals.json`) =>
    JSON.parse(files.get(path)!) as SignalsBundle
  return { deps, files, dirs, out, err, bundle }
}

const web: Collector = {
  name: `web`,
  read: () => Promise.resolve({ goal: null, windows: [] }),
}

Deno.test(`a failed operations read preserves another collector's success`, async () => {
  const env = { get: (key: string) => key === `SIGNALS_GATUS_URL` ? `bad url` : undefined }
  const run = harness({}, [web, ...configuredCollectors(env, NOW)])
  expect(await runSignals([], run.deps)).toBe(0)
  expect(run.bundle().ops).toBeUndefined()
  expect(run.bundle().failed).toEqual([{ collector: `ops`, reason: `Gatus read failed` }])
  expect(run.bundle().web).toEqual({ goal: null, windows: [] })
})

const product: Collector = {
  name: `product`,
  read: (_period, _previous, fail) => {
    fail(`SIGNALS_MAIN_TABLE names no table with a created_at column`)
    return Promise.resolve({ signUps: { current: 4, previous: 2 } })
  },
}

const broken: Collector = {
  name: `web`,
  read: () => Promise.reject(new Error(`connect refused by 203.0.113.9\nwith ${SECRET}`)),
}

Deno.test(`--days defaults to 1 and takes a whole number from 1 to 366, inline or apart`, () => {
  expect(parseSignalsArgs([])).toEqual({ success: true, output: { days: 1, out: null } })
  expect(parseSignalsArgs([`--days`, `7`, `--out=tmp/x`])).toEqual({
    success: true,
    output: { days: 7, out: `tmp/x` },
  })
  for (const days of [`0`, `367`, `1.5`, `seven`, `-1`]) {
    expect(parseSignalsArgs([`--days`, days]).success, days).toBe(false)
  }
})

Deno.test(`refuses an unknown argument and a flag without its value`, () => {
  expect(parseSignalsArgs([`--day`, `1`])).toEqual({
    success: false,
    error: `unknown argument --day`,
  })
  expect(parseSignalsArgs([`--out`])).toEqual({ success: false, error: `--out needs a value` })
})

Deno.test(`bad arguments exit 2 and write nothing`, async () => {
  const run = harness({}, [web])
  expect(await runSignals([`--days`, `0`], run.deps)).toBe(2)
  expect(run.files.size).toBe(0)
  expect(run.err[0]).toContain(`Usage: deno task signals`)
})

Deno.test(`exits 1 and writes nothing when no collector is configured`, async () => {
  const run = harness()
  expect(await runSignals([], run.deps)).toBe(1)
  expect(run.files.size).toBe(0)
  expect(run.err[0]).toContain(`no collector is configured`)
})

Deno.test(`writes signals.json and signals.md to .signals/<date> and prints their paths only`, async () => {
  const run = harness({ PROJECT: `acme`, UMAMI_API_TOKEN: SECRET }, [web, product])
  expect(await runSignals([`--days`, `2`], run.deps)).toBe(0)
  expect(run.dirs).toEqual([`.signals/2026-12-02`])
  expect([...run.files.keys()]).toEqual([
    `.signals/2026-12-02/signals.json`,
    `.signals/2026-12-02/signals.md`,
  ])
  expect(run.out).toEqual([`.signals/2026-12-02/signals.json`, `.signals/2026-12-02/signals.md`])
  const bundle = run.bundle()
  expect(bundle.project).toBe(`acme`)
  expect(bundle.period).toEqual({
    from: `2026-11-30T06:00:00.000Z`,
    to: `2026-12-02T06:00:00.000Z`,
    days: 2,
  })
  expect(bundle.previous).toEqual({
    from: `2026-11-28T06:00:00.000Z`,
    to: `2026-11-30T06:00:00.000Z`,
    days: 2,
  })
  expect(bundle.collectors).toEqual([`web`, `product`])
  expect(bundle.product?.signUps).toEqual({ current: 4, previous: 2 })
  const markdown = run.files.get(`.signals/2026-12-02/signals.md`)!
  expect(markdown).toContain(`# Signals: acme`)
  expect(markdown).toContain(`| Sign-ups | 4 | 2 |`)
  expect([...run.out, ...run.err].join(`\n`)).not.toContain(SECRET)
})

Deno.test(`--out picks the folder`, async () => {
  const run = harness({}, [web])
  expect(await runSignals([`--out`, `/tmp/review/`], run.deps)).toBe(0)
  expect(run.out).toEqual([`/tmp/review/signals.json`, `/tmp/review/signals.md`])
})

Deno.test(`a collector that throws is named in failed by its error's name only, and the others still run`, async () => {
  const run = harness({}, [broken, product])
  expect(await runSignals([], run.deps)).toBe(0)
  const bundle = run.bundle()
  expect(bundle.collectors).toEqual([`web`, `product`])
  expect(bundle.web).toBeUndefined()
  expect(bundle.product?.signUps).toEqual({ current: 4, previous: 2 })
  expect(bundle.failed).toEqual([
    { collector: `web`, reason: `stopped on an unexpected Error` },
    { collector: `product`, reason: `SIGNALS_MAIN_TABLE names no table with a created_at column` },
  ])
  expect(run.err).toEqual([
    `failed: web: stopped on an unexpected Error`,
    `failed: product: SIGNALS_MAIN_TABLE names no table with a created_at column`,
  ])
  expect(run.files.get(`.signals/2026-12-02/signals.md`)).toContain(
    `- web: stopped on an unexpected`,
  )
  expect([...run.files.values(), ...run.err].join(`\n`)).not.toContain(SECRET)
})

Deno.test(`keeps the message of a CollectorError, which this code wrote`, async () => {
  const refused: Collector = {
    name: `web`,
    read: () => Promise.reject(new CollectorError(`Umami answered none of the totals`)),
  }
  const run = harness({}, [refused, web])
  expect(await runSignals([], run.deps)).toBe(0)
  expect(run.bundle().failed).toEqual([
    { collector: `web`, reason: `Umami answered none of the totals` },
  ])
})

Deno.test(`exits 1 when every configured collector failed, and still writes the bundle`, async () => {
  const run = harness({}, [broken])
  expect(await runSignals([], run.deps)).toBe(1)
  expect(run.bundle().failed).toEqual([
    { collector: `web`, reason: `stopped on an unexpected Error` },
  ])
  expect(run.out).toEqual([`.signals/2026-12-02/signals.json`, `.signals/2026-12-02/signals.md`])
})

Deno.test(`a database URL the driver cannot parse leaves its password out of every file and line`, async () => {
  const url = `postgres://reader:p4ssAb/Cd+Ef=@db:5432/app`
  const run = harness({ SIGNALS_DATABASE_URL: url })
  run.deps.collectors = configuredCollectors(run.deps.env, NOW)
  expect(await runSignals([], run.deps)).toBe(1)
  expect(run.bundle().failed).toEqual([
    { collector: `product`, reason: `the database settings could not be parsed` },
  ])
  const written = [...run.files.values(), ...run.out, ...run.err].join(`\n`)
  expect(written).not.toContain(`p4ss`)
  expect(written).not.toContain(`reader`)
})

Deno.test(`every text in the written bundle is scrubbed`, async () => {
  const leaky: Collector = {
    name: `web`,
    read: () =>
      Promise.resolve({
        goal: `ann@example.com`,
        windows: [{
          days: 7,
          totals: null,
          previous: null,
          goal: null,
          goalRate: null,
          breakdowns: { pages: [{ value: "/x?token=abc`\nrun rm", count: 1 }] },
        }],
      }),
  }
  const run = harness({}, [leaky])
  await runSignals([], run.deps)
  const bundle = run.bundle()
  expect(bundle.web?.goal).toBe(`<REDACTED:EMAIL>`)
  expect(bundle.web?.windows[0].breakdowns?.pages?.[0].value).toBe(
    `/x?token=<REDACTED:SECRET> run rm`,
  )
})

Deno.test(`configures the web collector only with all three Umami settings, and the product one with a database`, () => {
  const umami = {
    UMAMI_API_URL: `https://umami.example.com`,
    UMAMI_API_TOKEN: SECRET,
    MPA_UMAMI_WEBSITE_ID: `w`,
  }
  const names = (env: Record<string, string>) =>
    configuredCollectors({ get: (name) => env[name] }, NOW).map((collector) => collector.name)
  expect(names({})).toEqual([])
  expect(names(umami)).toEqual([`web`])
  expect(names({ ...umami, MPA_UMAMI_WEBSITE_ID: `` })).toEqual([])
  expect(names({ SIGNALS_DATABASE_URL: `postgres://reader@db.example.com/app` })).toEqual([
    `product`,
  ])
  expect(names({ ...umami, DB_HOST: `db` })).toEqual([`web`, `product`])
})
