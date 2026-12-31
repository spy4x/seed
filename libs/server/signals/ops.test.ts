/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { stub } from "@std/testing/mock"
import type { SignalsBundle } from "./bundle.ts"
import { runSignals } from "./run.ts"

const now = new Date(`2026-12-03T09:30:00Z`)
const start = `2026-12-02T09:30:00.000Z`
const secret = `private-test-value`
const settings = {
  PROJECT: `demo`,
  SIGNALS_VLOGS_URL: `https://logs.example.com`,
  SIGNALS_VM_URL: `https://vm.example.com`,
  SIGNALS_VMALERT_URL: `https://alerts.example.com`,
  SIGNALS_GLITCHTIP_URL: `https://errors.example.com`,
  SIGNALS_GLITCHTIP_TOKEN: secret,
  SIGNALS_GLITCHTIP_ORG: `org`,
  SIGNALS_GLITCHTIP_PROJECT: `app`,
  SIGNALS_GATUS_URL: `https://uptime.example.com`,
  SIGNALS_WOODPECKER_URL: `https://ci.example.com`,
  SIGNALS_WOODPECKER_TOKEN: secret,
  SIGNALS_WOODPECKER_REPO_ID: `42`,
  SIGNALS_WOODPECKER_BRANCH: `stable`,
}
const empty: Record<string, unknown> = {
  logs: ``,
  vm: { status: `success`, data: { resultType: `vector`, result: [] } },
  alerts: { status: `success`, data: { alerts: [] } },
  errors: [],
  uptime: [],
  ci: [],
}

/** Exercise the real clients and both output files, with only HTTP and disk replaced. */
async function run(env: Record<string, string>, answer: (url: URL) => unknown) {
  const urls: URL[] = []
  using _fetch = stub(globalThis, `fetch`, (input) => {
    const url = new URL(String(input))
    urls.push(url)
    const data = answer(url)
    // VictoriaLogs answers JSON lines, so its fixtures are the body itself.
    if (typeof data === `string`) return Promise.resolve(new Response(data))
    return Promise.resolve(data instanceof Response ? data : Response.json(data))
  })
  const files = new Map<string, string>()
  const output: string[] = []
  const exit = await runSignals([], {
    env: { get: (name) => env[name] },
    now,
    files: {
      mkdirp: () => Promise.resolve(),
      writeText: (path, text) => Promise.resolve(void files.set(path, text)),
      readText: () => Promise.resolve(null),
      remove: (path) => Promise.resolve(void files.delete(path)),
    },
    error: (s) => output.push(s),
    log: (s) => output.push(s),
  })
  const json = files.get(`.signals/2026-12-03/signals.json`)
  const markdown = files.get(`.signals/2026-12-03/signals.md`)
  expect([...output, json, markdown].join(` `)).not.toContain(secret)
  return { exit, urls, markdown, bundle: json ? JSON.parse(json) as SignalsBundle : undefined }
}

/** One grouped row as VictoriaLogs answers it: an empty field is left out. */
const row = (msg: string, hits: unknown = 1, level?: string) =>
  JSON.stringify({ _time: start, msg, level, hits: hits === null ? undefined : String(hits) })

/** The bundle of a run whose only source is VictoriaLogs, answering `rows` for the newer window. */
async function logs(...rows: string[]) {
  const env = { PROJECT: `demo`, SIGNALS_VLOGS_URL: settings.SIGNALS_VLOGS_URL }
  const result = await run(
    { ...env, SIGNALS_VLOGS_TOKEN: secret },
    (url) => url.searchParams.get(`start`) === start ? rows.join(`\n`) : ``,
  )
  return result.bundle
}

const ESC = String.fromCodePoint(27)

Deno.test(`plain-text lines that start with a time and a level below error do not count`, async () => {
  const proxy = (level: string) =>
    `time=2026-12-25T12:02:23.137Z level=${level} msg="http: proxy error: context canceled"`
  const pgbouncer = (level: string) =>
    `2026-12-25 12:02:21.274 UTC [1] ${level} C-0x7f: closing because: server login has ` +
    `been failing, cached error: connect failed`
  const bundle = await logs(
    row(
      `${ESC}[2m2026-12-25T17:00:39.384907Z${ESC}[0m ${ESC}[32m INFO${ESC}[0m ` +
        `${ESC}[2mgarage::server${ESC}[0m${ESC}[2m:${ESC}[0m S3 API server exited without error.`,
    ),
    row(pgbouncer(`LOG`)),
    row(pgbouncer(`WARNING`)),
    row(proxy(`INFO`)),
    row(proxy(`ERROR`)),
  )
  expect(bundle?.ops?.errors?.current).toEqual({
    total: 1,
    top: [{ message: `level=ERROR msg="http: proxy error: context canceled"`, count: 1 }],
  })
})

Deno.test(`lines that differ only by time and process number count as one message`, async () => {
  const bundle = await logs(
    row(`2026-12-25 12:02:14.368 UTC [14055] FATAL:  the database system is shutting down`, 2),
    row(`2026-12-25 12:02:15.001 UTC [14101] FATAL:  the database system is shutting down`, 3),
    row(
      `2026-12-25 12:02:14.306 UTC [8264] FATAL:  terminating connection due to administrator command`,
    ),
    row(
      `2026-12-25 12:02:16.900 UTC [51] FATAL:  terminating connection due to administrator command`,
    ),
  )
  expect(bundle?.ops?.errors?.current).toEqual({
    total: 7,
    top: [
      { message: `FATAL: the database system is shutting down`, count: 5 },
      { message: `FATAL: terminating connection due to administrator command`, count: 2 },
    ],
  })
})

Deno.test(`colour codes are removed, and JSON lines and lines without a time still count`, async () => {
  const bundle = await logs(
    row(
      `${ESC}[0m${ESC}[1m${ESC}[31merror${ESC}[0m: Uncaught (in promise) PostgresError: boom`,
    ),
    row(`INFO worker stopped with an error`),
    row(`2026-12-25T12:00:00Z Log in failed: error`),
    row(`2026-12-25T12:00:00Z INFORMATION error`),
    row(`2026-12-25T12:00:00Z INFO reported as fatal`, 1, `error`),
  )
  expect(bundle?.ops?.errors?.current).toEqual({
    total: 5,
    top: [
      `error: Uncaught (in promise) PostgresError: boom`,
      `INFO worker stopped with an error`,
      `Log in failed: error`,
      `INFORMATION error`,
      `2026-12-25T12:00:00Z INFO reported as fatal`,
    ].map((message) => ({ message, count: 1 })),
  })
})

Deno.test(`a source token split by a colour code is still omitted`, async () => {
  const bundle = await logs(row(`error private-${ESC}[0mtest-value`))
  expect(bundle?.ops?.errors?.current.top).toEqual([{ message: `[omitted]`, count: 1 }])
})

Deno.test(`a row without a whole number of hits fails the log source`, async () => {
  for (const hits of [`-1`, `1.5`, `many`, ``, null]) {
    const bundle = await logs(row(`error`, hits))
    expect(bundle?.failed.map((f) => f.reason)).toEqual([`VictoriaLogs read failed`])
  }
})

Deno.test(`blank operations settings make no reads or files, partial settings fail without a request`, async () => {
  const absent = await run({ SIGNALS_VM_URL: ` ` }, () => null)
  expect(absent.urls).toEqual([])
  expect(absent.bundle).toBeUndefined()
  expect(absent.exit).toBe(1)
  const partial = await run({
    SIGNALS_GLITCHTIP_ORG: secret,
    SIGNALS_GATUS_TOKEN: secret,
    SIGNALS_WOODPECKER_BRANCH: secret,
    SIGNALS_VM_URL: settings.SIGNALS_VM_URL,
    SIGNALS_VMALERT_URL: settings.SIGNALS_VMALERT_URL,
    SIGNALS_VLOGS_URL: settings.SIGNALS_VLOGS_URL,
  }, () => null)
  expect(partial.urls).toEqual([])
  expect(partial.exit).toBe(1)
  expect(partial.bundle?.ops).toBeUndefined()
  expect(partial.bundle?.failed).toHaveLength(6)
})

Deno.test(`six empty answers count as successful zeroes`, async () => {
  const result = await run(settings, (url) => empty[url.hostname.split(`.`)[0]])
  expect(result.exit).toBe(0)
  expect(result.bundle?.failed).toEqual([])
  expect(result.bundle?.ops).toEqual({
    errors: { current: { total: 0, top: [] }, previous: { total: 0, top: [] } },
    slowRequests: { current: 0, previous: 0 },
    failedPipelines: { current: 0, previous: 0 },
    firingAlertsNow: 0,
    unresolvedNow: 0,
    failingChecksNow: 0,
  })
})

Deno.test(`a refused comparison and invalid replies leave the independent uptime snapshot`, async () => {
  const result = await run(settings, (url) => {
    if (url.hostname.startsWith(`uptime.`)) return []
    if (url.searchParams.get(`start`) === start) return empty.logs
    if (url.hostname.startsWith(`vm.`)) {
      return {
        status: `success`,
        data: { resultType: `vector`, result: [{ metric: {}, value: [1, `NaN`] }] },
      }
    }
    return new Response(secret, { status: 403 })
  })
  expect(result.exit).toBe(0)
  expect(result.bundle?.ops).toEqual({ failingChecksNow: 0 })
  expect(result.bundle?.failed.map((f) => f.reason).sort()).toEqual(
    [`GlitchTip`, `VictoriaLogs`, `VictoriaMetrics`, `Woodpecker`, `vmalert`].map((name) =>
      name + ` read failed`
    ),
  )
  expect(result.markdown).toContain(`VictoriaLogs read failed`)
})

Deno.test(`operations compare adjacent windows, rank scrubbed messages and count current failures only`, async () => {
  const alert = {
    name: secret,
    state: `firing`,
    labels: { project: `demo` },
    activeAt: start,
    value: `1`,
  }
  const issue = { id: 1, title: secret, firstSeen: start, lastSeen: start, count: 50 }
  const failed = { success: false, timestamp: start, duration: 1 }
  const pipeline = {
    number: 1,
    branch: `stable`,
    event: `push`,
    status: `failure`,
    commit: secret,
    created: Date.parse(start) / 1000,
  }
  const result = await run(settings, (url) => {
    const query = url.searchParams.get(`query`)
    switch (url.hostname.split(`.`)[0]) {
      case `logs`:
        return url.searchParams.get(`start`) === start
          ? [
            ...Array.from({ length: 11 }, (_, i) => row(`error ` + i)),
            row(`failure person@example.com`, 9),
            row(`failure other@example.com`, 3),
            row(`credential ` + secret, 6),
            row(`x`.repeat(5000), 5),
            row(`timeout`, 10),
          ].join(`\n`)
          : empty.logs
      case `vm`:
        return {
          status: `success`,
          data: {
            resultType: `vector`,
            result: [{
              metric: {},
              value: [1, query?.includes(`@ ` + now.getTime() / 1000) ? `7` : `2`],
            }],
          },
        }
      case `alerts`:
        return {
          status: `success`,
          data: {
            alerts: [alert, { ...alert, state: `pending` }, {
              ...alert,
              labels: { project: `other` },
            }],
          },
        }
      case `errors`:
        return [issue, issue]
      case `uptime`:
        return [{ key: secret, results: [failed] }, { key: secret, results: [failed] }, {
          key: `ok`,
          results: [{ ...failed, timestamp: now.toISOString(), success: true }, failed],
        }, { key: `unknown`, results: null }]
      case `ci`:
        return [
          pipeline,
          pipeline,
          { ...pipeline, number: 2, created: pipeline.created - 1, status: `error` },
          { ...pipeline, number: 3, event: `pull_request` },
          { ...pipeline, number: 4, branch: `other` },
          { ...pipeline, number: 5, status: `success` },
          { ...pipeline, number: 6, created: now.getTime() / 1000 },
        ]
    }
  })
  expect(result.exit).toBe(0)
  expect(result.bundle?.failed).toEqual([])
  const ops = result.bundle?.ops
  expect(ops?.errors?.current.total).toBe(44)
  expect(ops?.errors?.current.top).toHaveLength(10)
  expect(ops?.errors?.current.top[0]).toEqual({
    message: `failure <REDACTED:EMAIL>`,
    count: 12,
  })
  expect(ops?.errors?.current.top[1]).toEqual({ message: `[omitted]`, count: 11 })
  expect(ops?.errors?.previous.total).toBe(0)
  expect(ops?.slowRequests).toEqual({ current: 7, previous: 2 })
  expect(ops?.failedPipelines).toEqual({ current: 1, previous: 1 })
  expect(ops?.firingAlertsNow).toBe(1)
  expect(ops?.unresolvedNow).toBe(1)
  expect(ops?.failingChecksNow).toBe(1)
  // Only the exact text guards that copies count once and that `level` and `msg` are read whether
  // they are fields or packed JSON: the query ran on a live server, which a fake cannot replace.
  // VictoriaLogs v1.51.0 answers `i:error` with no hits and no error.
  const reads = result.urls.filter((url) => url.hostname === `logs.example.com`)
  expect(reads.map((url) => [url.searchParams.get(`query`), url.searchParams.get(`limit`)]))
    .toEqual(
      [`[${start}, 2026-12-03T09:30:00.000Z)`, `[2026-12-01T09:30:00.000Z, ${start})`].map((
        time,
      ) => [
        [
          `_time:${time} project:="demo" AND ` +
          `(i(error) OR i(fatal) OR level:i(error) OR level:i(fatal))`,
          `uniq by (_time, _stream, _msg, level, msg, requestId)`,
          `unpack_json from _msg fields (msg, level) keep_original_fields`,
          `filter level:"" OR level:i(error) OR level:i(fatal)`,
          `format if (msg:"") "<_msg>" as msg`,
          `stats by (msg, level) count() as hits, max(_time) as _time`,
          `sort by (hits desc)`,
        ].join(` | `),
        `10000`,
      ]),
    )
  expect(result.markdown).toContain(`| Error logs | 44 | 0 |`)
  expect(result.markdown).toContain(`Failing checks now: 1`)
  expect(result.urls.filter((url) => url.searchParams.get(`query`)?.includes(`demo`))).toHaveLength(
    4,
  )
})
