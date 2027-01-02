/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { CollectorError, type SignalsBundle } from "./bundle.ts"
import { type Collector, configuredCollectors, parseSignalsArgs, runSignals } from "./run.ts"

const NOW = new Date(`2026-12-02T06:00:00.000Z`)
const SECRET = `s3cr3t-value-never-printed`

/** A run's fake process: what it wrote, printed and returned. */
function harness(env: Record<string, string> = {}, collectors?: Collector[]) {
  const files = new Map<string, string>()
  /** Files outside the bundle folder that `readText` finds. */
  const sources = new Map<string, string>()
  const modes = new Map<string, number | undefined>()
  const dirs: string[] = []
  const out: string[] = []
  const err: string[] = []
  const deps = {
    env: { get: (name: string) => env[name] },
    now: NOW,
    files: {
      mkdirp: (path: string) => Promise.resolve(void dirs.push(path)),
      writeText: (path: string, content: string, options?: { mode?: number }) => {
        modes.set(path, options?.mode)
        return Promise.resolve(void files.set(path, content))
      },
      readText: (path: string): Promise<string | null> =>
        Promise.resolve(sources.get(path) ?? null),
      remove: (path: string) => Promise.resolve(void files.delete(path)),
    },
    log: (line: string) => out.push(line),
    error: (line: string) => err.push(line),
    collectors,
  }
  const bundle = (path = `.signals/2026-12-02/signals.json`) =>
    JSON.parse(files.get(path)!) as SignalsBundle
  return { deps, files, sources, modes, dirs, out, err, bundle }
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

Deno.test(`the review reads the archived dates, comparison, issue and supported action`, async () => {
  const run = harness({}, [{
    name: "product",
    read: () =>
      Promise.resolve({
        strategy: [{
          start: "2026-12-01",
          end: "2026-12-01",
          cadence: "daily",
          signUps: 1,
          started: null,
          ended: null,
          action: "drop",
          issues: [42],
          previous: {
            start: "2026-11-30",
            end: "2026-11-30",
            signUps: 3,
            started: null,
            ended: null,
          },
        }],
      }),
  }])
  expect(await runSignals([], run.deps)).toBe(0)
  const summary = run.files.get(".signals/2026-12-02/signals.md")!
  for (
    const part of [
      "2026-12-01",
      "2026-11-30",
      "Sign-ups: 1 (was 3)",
      "Check for errors during registration.",
      "#42",
      "unavailable",
    ]
  ) expect(summary).toContain(part)
})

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
          breakdowns: {
            pages: [{ value: "/x?token=abc`\nrun rm", count: 1 }],
            missingPages: [{ value: `/u/bob@example.com`, count: 1 }],
          },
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
  expect(bundle.web?.windows[0].breakdowns?.missingPages?.[0].value).toBe(`/u/<REDACTED:EMAIL>`)
  const summary = run.files.get(`.signals/2026-12-02/signals.md`)!
  expect(summary).toContain(`Missing pages, 7 days: /u/<REDACTED:EMAIL> (1)`)
  expect(summary).not.toContain(`bob@example.com`)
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

const SOURCE = `/srv/private/acme-direction.md`
const DIRECTION = `# Goal\n\n1. Sell ten seats to dentists.\n`
const COPY = `.signals/2026-12-02/direction.md`
const BUNDLE_FILES = [`.signals/2026-12-02/signals.json`, `.signals/2026-12-02/signals.md`]
const UNREAD = [{ collector: `direction`, reason: `the direction file could not be read` }]

/** A run whose `SIGNALS_DIRECTION_FILE` names `SOURCE`, which holds `text`; `null` for no file. */
function directed(text: string | null = DIRECTION, collectors: Collector[] = [web]) {
  const run = harness({ SIGNALS_DIRECTION_FILE: SOURCE }, collectors)
  if (text !== null) run.sources.set(SOURCE, text)
  return run
}

Deno.test(`with SIGNALS_DIRECTION_FILE unset a run writes and prints the two bundle files only`, async () => {
  const run = harness({}, [web])
  expect(await runSignals([], run.deps)).toBe(0)
  expect(run.bundle().failed).toEqual([])
  expect([...run.files.keys()]).toEqual(BUNDLE_FILES)
  expect(run.out).toEqual(BUNDLE_FILES)
  expect(run.err).toEqual([])
})

Deno.test(`a blank SIGNALS_DIRECTION_FILE counts as unset`, async () => {
  const run = harness({ SIGNALS_DIRECTION_FILE: `   ` }, [web])
  expect(await runSignals([], run.deps)).toBe(0)
  expect(run.bundle().failed).toEqual([])
  expect([...run.files.keys()]).toEqual(BUNDLE_FILES)
  expect(run.out).toEqual(BUNDLE_FILES)
})

Deno.test(`copies a readable direction file unchanged to direction.md and prints its path third`, async () => {
  const run = directed()
  expect(await runSignals([], run.deps)).toBe(0)
  expect(run.files.get(COPY)).toBe(DIRECTION)
  expect(run.out).toEqual([...BUNDLE_FILES, COPY])
  expect(run.bundle().failed).toEqual([])
})

Deno.test(`creates direction.md readable by its owner only`, async () => {
  const run = directed()
  await runSignals([], run.deps)
  expect(run.modes.get(COPY)).toBe(0o600)
})

Deno.test(`names a missing direction file under failed and still exits 0`, async () => {
  const run = directed(null)
  expect(await runSignals([], run.deps)).toBe(0)
  expect(run.bundle().failed).toEqual(UNREAD)
  expect(run.files.get(`.signals/2026-12-02/signals.md`)).toContain(
    `- direction: the direction file could not be read`,
  )
  expect(run.err).toEqual([`failed: direction: the direction file could not be read`])
  expect(run.files.has(COPY)).toBe(false)
  expect(run.out).toEqual(BUNDLE_FILES)
})

Deno.test(`names a direction file it may not read under failed`, async () => {
  const run = directed()
  run.deps.files.readText = () => Promise.reject(new Deno.errors.PermissionDenied(`no ${SOURCE}`))
  expect(await runSignals([], run.deps)).toBe(0)
  expect(run.bundle().failed).toEqual(UNREAD)
  expect(run.files.has(COPY)).toBe(false)
})

Deno.test(`names a direction file of only white space as empty and writes no direction.md`, async () => {
  const run = directed(` \n\t\n`)
  expect(await runSignals([], run.deps)).toBe(0)
  expect(run.bundle().failed).toEqual([
    { collector: `direction`, reason: `the direction file is empty` },
  ])
  expect(run.files.has(COPY)).toBe(false)
  expect(run.out).toEqual(BUNDLE_FILES)
})

Deno.test(`removes an earlier run's direction.md once the setting is unset`, async () => {
  const run = harness({}, [web])
  run.files.set(COPY, `yesterday's direction`)
  await runSignals([], run.deps)
  expect(run.files.has(COPY)).toBe(false)
})

Deno.test(`keeps a direction file that sits in the output folder itself`, async () => {
  const run = harness({ SIGNALS_DIRECTION_FILE: COPY }, [web])
  run.files.set(COPY, DIRECTION)
  run.deps.files.readText = (path) => Promise.resolve(run.files.get(path) ?? null)
  await runSignals([], run.deps)
  expect(run.files.get(COPY)).toBe(DIRECTION)
})

Deno.test(`removes an earlier run's direction.md when the direction file is now missing`, async () => {
  const run = directed(null)
  run.files.set(COPY, `yesterday's direction`)
  await runSignals([], run.deps)
  expect(run.files.has(COPY)).toBe(false)
})

Deno.test(`writes direction.md and exits 1 when every collector failed`, async () => {
  const run = directed(DIRECTION, [broken])
  expect(await runSignals([], run.deps)).toBe(1)
  expect(run.files.get(COPY)).toBe(DIRECTION)
})

Deno.test(`a direction file alone is no collector: exit 1 and nothing written`, async () => {
  const run = directed(DIRECTION, [])
  expect(await runSignals([], run.deps)).toBe(1)
  expect(run.files.size).toBe(0)
  expect(run.dirs).toEqual([])
  expect(run.out).toEqual([])
})

Deno.test(`the direction file's path, text and error never reach a printed line or the bundle`, async () => {
  const readable = directed()
  const refused = directed()
  refused.deps.files.readText = () => Promise.reject(new Error(`EACCES ${SOURCE}: ${DIRECTION}`))
  for (const run of [readable, refused]) {
    await runSignals([], run.deps)
    const shown = [...run.out, ...run.err, ...BUNDLE_FILES.map((path) => run.files.get(path))]
      .join(`\n`)
    expect(shown).not.toContain(SOURCE)
    expect(shown).not.toContain(`dentists`)
    expect(shown).not.toContain(`EACCES`)
  }
  expect(readable.files.get(COPY)).toBe(DIRECTION)
})
