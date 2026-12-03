/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { parseNotifyArgs, runNotify } from "./notify.ts"

const URL_SETTING = `https://ntfy.example.com`
const TOKEN = `tk_notifytoken123`

/** One request the fake ntfy saw. */
interface Seen {
  url: string
  method: string
  headers: Headers
  body: string
}

/** A run with a fake `fetch` that answers `status`, and what it printed. */
function harness(env: Record<string, string>, status = 200) {
  const seen: Seen[] = []
  const out: string[] = []
  const err: string[] = []
  const fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    seen.push({
      url: String(input),
      method: init?.method ?? `GET`,
      headers: new Headers(init?.headers),
      body: typeof init?.body === `string`
        ? init.body
        : new TextDecoder().decode(init?.body as Uint8Array),
    })
    return await Promise.resolve(new Response(`{}`, { status }))
  }
  const deps = {
    env: { get: (name: string) => env[name] },
    fetch: fetch as typeof globalThis.fetch,
    log: (line: string) => out.push(line),
    error: (line: string) => err.push(line),
  }
  return { deps, seen, out, err, printed: () => [...out, ...err].join(`\n`) }
}

const NTFY = {
  SIGNALS_NOTIFY: `ntfy`,
  ALERT_NTFY_URL: URL_SETTING,
  ALERT_NTFY_TOPIC: `decisions`,
  ALERT_NTFY_TOKEN: TOKEN,
}

const ARGS = [`--title`, `Decided: Faster sign-up`, `--body`, `Picked the short form. Café ☕`]

Deno.test(`sends the title and body to the ntfy topic with the token`, async () => {
  const run = harness(NTFY)
  expect(await runNotify(ARGS, run.deps)).toBe(0)
  expect(run.seen.length).toBe(1)
  const [request] = run.seen
  expect(request.url).toBe(`${URL_SETTING}/decisions`)
  expect(request.method).toBe(`POST`)
  expect(request.headers.get(`Title`)).toBe(`Decided: Faster sign-up`)
  expect(request.headers.get(`Authorization`)).toBe(`Bearer ${TOKEN}`)
  expect(request.body).toBe(`Picked the short form. Café ☕`)
  expect(run.out).toEqual([`signals:notify: sent through ntfy`])
  expect(run.printed()).not.toContain(TOKEN)
})

Deno.test(`exits 1 naming SIGNALS_NOTIFY when it names no channel, and sends nothing`, async () => {
  for (const channel of [``, `slack`, `constructor`]) {
    const run = harness({ ...NTFY, SIGNALS_NOTIFY: channel })
    expect(await runNotify(ARGS, run.deps), channel).toBe(1)
    expect(run.seen).toEqual([])
    expect(run.err[0]).toContain(`SIGNALS_NOTIFY must name a channel: ntfy`)
  }
})

Deno.test(`exits 1 naming each missing ntfy setting, never a value, and sends nothing`, async () => {
  const run = harness({ ...NTFY, ALERT_NTFY_URL: ``, ALERT_NTFY_TOPIC: `` })
  expect(await runNotify(ARGS, run.deps)).toBe(1)
  expect(run.seen).toEqual([])
  expect(run.err).toEqual([`signals:notify: ntfy needs ALERT_NTFY_URL and ALERT_NTFY_TOPIC.`])
  expect(run.printed()).not.toContain(TOKEN)
})

Deno.test(`exits 1 without echoing a setting the client refuses`, async () => {
  const run = harness({ ...NTFY, ALERT_NTFY_TOKEN: `has a space ${TOKEN}` })
  expect(await runNotify(ARGS, run.deps)).toBe(1)
  expect(run.seen).toEqual([])
  expect(run.printed()).not.toContain(TOKEN)
})

Deno.test(`exits 1 when ntfy refuses the notice`, async () => {
  const run = harness(NTFY, 403)
  expect(await runNotify(ARGS, run.deps)).toBe(1)
  expect(run.err[0]).toMatch(/^signals:notify: not delivered: http_error/)
  expect(run.printed()).not.toContain(TOKEN)
})

Deno.test(`bad arguments exit 2 and send nothing`, async () => {
  const run = harness(NTFY)
  expect(await runNotify([`--title`, `only`], run.deps)).toBe(2)
  expect(run.seen).toEqual([])
  expect(parseNotifyArgs([`--title=a`, `--body=b=c`])).toEqual({
    success: true,
    output: { title: `a`, body: `b=c` },
  })
  expect(parseNotifyArgs([`--to`, `x`]).success).toBe(false)
  expect(parseNotifyArgs([`--title`, ` `, `--body`, `b`]).success).toBe(false)
})
