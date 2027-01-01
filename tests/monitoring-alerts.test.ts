/// <reference lib="deno.ns" />
// The website's middleware reads `import.meta.env`, which a check of this file alone cannot type.
/// <reference types="vite/client" />
/**
 * The ApiErrors alert has no metric of the API's own to read: Vector counts the API's answers from
 * its request log (infra/configs/vector.yml) and the rule asks for the failure statuses
 * (infra/configs/alerts.yml). A change of the log line, of the pattern or of the rule's label would
 * end the alert with nothing said, so this file runs the pattern over the lines the API's own
 * logger writes and holds the rule to a class the pattern produces (spy4x/template#159).
 */

import { expect } from "@std/expect"
import { parse } from "@std/yaml"
import { createApiApp } from "../apps/api/app.ts"
import { createBillingWebhookRoute } from "../apps/api/routes/billing-webhook.ts"
import { createFakeBilling, FAKE_PRO_PRICE_ID } from "@server/billing/setup.ts"
import { purchaseEvent, stripeSignature, subscriptionEvent } from "../e2e/fixtures/billing.ts"
import { log } from "../apps/api/services/log.ts"
import { drainMicrotasks, FakeSocket } from "@spy4x/realtime/testing"
import { GroupError } from "@domain/groups"
import { buildAuthData } from "../apps/api/_testing/fake-auth.ts"
import { Realtime } from "../apps/api/services/realtime.ts"
import { App } from "@spy4x/preact-server"
import { securityHeadersMiddleware } from "../apps/mpa/middleware.ts"
import type { State } from "../apps/mpa/utils.ts"

const CONFIGS = new URL("../infra/configs/", import.meta.url)

interface VectorConfig {
  sinks: { metrics: { inputs: string[] } }
  transforms: {
    api_requests: { source: string }
    api_request_metrics: { metrics: { name: string; tags: Record<string, string> }[] }
  }
}

interface AlertRules {
  groups: { rules: { alert: string; expr: string }[] }[]
}

/**
 * The `-->` lines the API prints for GETs and billing POSTs: the base middleware's
 * text through the API's own logger, so a change of either reaches Vector's pattern here. The API
 * logs in colour in production, so colour is forced on here whatever the runner's `NO_COLOR`.
 */
async function requestLogLines(): Promise<string[]> {
  const lines: string[] = []
  const app = await createApiApp({ write: log, isProxyPeer: () => Promise.resolve(false) })
  app.get("/ok", (c) => c.text(`ok`))
  app.post("/webhooks/billing", (c) => c.text("failed", c.req.query("bad") ? 400 : 500))
  app.get("/broken", () => {
    throw new Error(`broken on purpose`)
  })
  const noColor = Object.getOwnPropertyDescriptor(Deno, `noColor`)!
  Object.defineProperty(Deno, `noColor`, { value: false, configurable: true })
  const printed = [console.log, console.error]
  console.log = console.error = (line: string) => void lines.push(line)
  try {
    for (const path of [`/api/ok`, `/api/missing`, `/api/broken`]) await app.request(path)
    await app.request("/api/webhooks/billing", { method: "POST" })
    await app.request("/api/webhooks/billing?bad=1", { method: "POST" }, {
      remoteAddr: { transport: "tcp", hostname: "192.0.2.44", port: 40000 },
    })
  } finally {
    ;[console.log, console.error] = printed
    Object.defineProperty(Deno, `noColor`, noColor)
  }
  return lines.filter((line) => line.includes(`-->`))
}

/** What Vector's `api_requests` transform makes of one log line; `null` where it drops the line. */
async function statusClassOf(line: string): Promise<string | null> {
  const vector = parse(await Deno.readTextFile(new URL("vector.yml", CONFIGS))) as VectorConfig
  const { source } = vector.transforms.api_requests
  // Vector's pattern is a Rust regular expression; this one uses only what JavaScript reads alike.
  const pattern = source.match(/parse_regex\(msg, r'([^']+)'\)/)?.[1]
  const suffix = source.match(/string!\(parsed\.class\) \+ "([^"]+)"/)?.[1]
  if (!pattern || !suffix) throw new Error(`vector.yml: the api_requests pattern was not found`)
  const digit = line.match(new RegExp(pattern))?.groups?.class
  return digit ? digit + suffix : null
}

Deno.test("Vector's pattern reads the status class from the API's own log lines", async () => {
  const lines = await requestLogLines()
  expect(lines.length).toBe(5)
  // In JSON the colour's escape character is written out as text.
  expect(lines[2]).toContain(String.raw`\u001b[31m500\u001b[0m`)

  const coloured = await Promise.all(lines.map(statusClassOf))
  expect(coloured).toEqual([`2xx`, `4xx`, `5xx`, `5xx`, `4xx`])
  // The same lines as a logger without colour writes them.
  const plain = lines.map((line) => line.replace(/\\u001b\[\d+m/g, ``))
  expect(await Promise.all(plain.map(statusClassOf))).toEqual(coloured)
  // And as a plain text log writes them, with the escape character itself.
  const raw = lines.map((line) => line.replaceAll(String.raw`\u001b`, `\x1b`))
  expect(await Promise.all(raw.map(statusClassOf))).toEqual(coloured)
})

Deno.test("Vector identifies billing failures in the API log even with a query string", async () => {
  const vector = parse(await Deno.readTextFile(new URL("vector.yml", CONFIGS))) as VectorConfig
  const pattern = vector.transforms.api_requests.source.match(
    /parse_regex\(msg, r'([^']+billing[^']+)'\)/,
  )?.[1]
  const entries = (await requestLogLines()).map((line) => JSON.parse(line))
  expect(entries.slice(3).map(({ level }) => level)).toEqual(["info", "info"])
  expect(entries[4].data).toBe("ip=192.0.2.44")
  expect(pattern).toBeDefined()
  expect(entries.map(({ msg }) => msg.match(new RegExp(pattern!))?.groups.code))
    .toEqual([undefined, undefined, undefined, "500", "400"])
  expect(vector.sinks.metrics.inputs).toContain("billing_metrics")
})

Deno.test("Vector exports the payment outcomes logged by the billing webhook", async () => {
  const vector = parse(await Deno.readTextFile(new URL("vector.yml", CONFIGS))) as VectorConfig
  const fixtures = parse(await Deno.readTextFile(new URL("vector.test.yml", CONFIGS))) as {
    tests: { inputs: { insert_at: string; log_fields: { message: string } }[] }[]
  }
  const payments = fixtures.tests.find((test) => test.inputs[0].insert_at === `billing_payments`)!
  const provider = createFakeBilling(FAKE_PRO_PRICE_ID)
  const outcomes = [`unknown_price`, `refused`, `bought_twice`] as const
  for (const [i, outcome] of outcomes.entries()) {
    const app = await createApiApp({ write: log, isProxyPeer: () => Promise.resolve(false) })
    app.route(
      "/webhooks/billing",
      createBillingWebhookRoute({
        provider,
        applyDispute: () => Promise.reject(new Error("Unexpected dispute")),
        applyDisputeCharge: () => Promise.reject(new Error("Unexpected dispute")),
        applyEvent: () => Promise.resolve(outcome),
        log,
      }),
    )
    const body = outcome === `bought_twice`
      ? purchaseEvent({ reference: "group-1", checkoutId: "example" })
      : subscriptionEvent({ reference: "group-1", subscriptionId: "example", priceId: "example" })
    const lines: string[] = []
    const printed = [console.log, console.error]
    console.log = console.error = (line: string) => void lines.push(line)
    try {
      const response = await app.request("/api/webhooks/billing", {
        method: "POST",
        body,
        headers: { "stripe-signature": await stripeSignature(body) },
      })
      expect(response.status).toBe(200)
    } finally {
      ;[console.log, console.error] = printed
    }
    const expected = JSON.parse(payments.inputs[i].log_fields.message)
    expected.data.eventId = JSON.parse(body).id
    const entries = lines.map((line) => JSON.parse(line))
    expect(entries).toContainEqual(expect.objectContaining(expected))
  }
  expect(vector.sinks.metrics.inputs).toContain(`billing_payment_metrics`)
})

Deno.test("only an unexpected socket failure writes a line Vector counts for ApiErrors", async () => {
  const auth = buildAuthData()
  const realtime = new Realtime({
    entitledSession: () => Promise.resolve(auth),
    memberUserIds: () => Promise.resolve([]),
    operations: {
      "group.create": {
        kind: "command",
        handle: ({ payload }) => {
          if (payload === "conflict") throw new GroupError("ID_ALREADY_EXISTS", "Already in use")
          if (payload === "broken") throw new Error("broken")
          return Promise.resolve({})
        },
      },
    },
    log,
  })
  const socket = new FakeSocket("wss://app.example.com/api/ws")
  const lines: string[] = []
  const printed = [console.log, console.error]
  console.log = console.error = (line: string) => void lines.push(line)
  try {
    socket.openFromPeer()
    expect(realtime.attach(socket, auth)).toBe(true)
    for (const id of ["ok", "conflict", "broken"]) {
      socket.receive(JSON.stringify({
        kind: "client.command",
        id,
        name: "group.create",
        payload: id,
        idempotencyKey: id,
      }))
      await drainMicrotasks()
    }
  } finally {
    ;[console.log, console.error] = printed
    realtime.shutdown()
  }
  expect(socket.frames()).toMatchObject([
    { requestId: "ok" },
    { requestId: "conflict", code: "conflict" },
    { requestId: "broken", code: "internal" },
  ])
  expect(lines).toHaveLength(1)
  const { level, msg } = JSON.parse(lines[0])
  expect(level).toBe("error")
  const vector = parse(await Deno.readTextFile(new URL("vector.yml", CONFIGS))) as VectorConfig
  const pattern = vector.transforms.api_requests.source.match(/match\(msg, r'([^']+)'\)/)?.[1]
  expect(pattern, msg).toBeDefined()
  expect(msg).toMatch(new RegExp(pattern!))
})

Deno.test("the ApiErrors rule asks for the metric and the statuses Vector makes of a 500 and a socket failure", async () => {
  const [, , serverError] = await requestLogLines()
  const vector = parse(await Deno.readTextFile(new URL("vector.yml", CONFIGS))) as VectorConfig
  const [metric] = vector.transforms.api_request_metrics.metrics
  expect(metric.tags).toEqual({ status: `{{status}}` })

  const rules = parse(await Deno.readTextFile(new URL("alerts.yml", CONFIGS))) as AlertRules
  const rule = rules.groups.flatMap((group) => group.rules).find((r) => r.alert === `ApiErrors`)
  const asked = rule?.expr.match(/([a-z_]+)\{[^}]*status=~"([^"]+)"\}/)
  expect(asked?.[1]).toBe(metric.name)
  const statuses = asked?.[2].split("|")
  expect(statuses).toContain(await statusClassOf(serverError))
  const socketStatus = vector.transforms.api_requests.source.match(
    /\bmatch\(msg, r'[^']+'\) \{\s*\. = \{ "status": "([^"]+)" \}/,
  )?.[1]
  expect(
    statuses,
    `The ApiErrors rule in alerts.yml must accept the socket status that vector.yml writes`,
  ).toContain(socketStatus)
})

Deno.test("Vector counts the lines of the container the API runs as", async () => {
  const vector = parse(await Deno.readTextFile(new URL("vector.yml", CONFIGS))) as VectorConfig
  const counted = vector.transforms.api_requests.source.match(
    /if \.container_name != "([^"]+)" \{ abort \}/,
  )?.[1]
  const compose = parse(
    await Deno.readTextFile(new URL("../compose/compose.shared.yml", CONFIGS)),
  ) as { services: { api: { container_name: string } } }
  expect(counted).toBe(compose.services.api.container_name)
})

/** The `website status=` lines the website's own middleware prints, one per response. */
async function websiteLogLines(): Promise<string[]> {
  const origin = `https://app.example.com`
  const headers = await securityHeadersMiddleware(
    { apiUrl: `http://api:8000`, webAppOrigin: origin, apiOrigin: origin },
  )
  const app = new App<State>()
    .use(headers)
    .get(`/page`, () => new Response(`page`))
    .get(`/redirect`, () => Response.redirect(origin))
    .get(`/unavailable`, () => new Response(`busy`, { status: 503 }))
    .get(`/broken`, () => {
      throw new Error(`broken on purpose`)
    })
    .handler()
  const info = {
    remoteAddr: { transport: `tcp`, hostname: `192.0.2.44`, port: 40000 },
    completed: Promise.resolve(),
  } as Parameters<typeof app>[1]
  const lines: string[] = []
  const printed = console.log
  console.log = (line: string) => void lines.push(line)
  try {
    for (const path of [`/page`, `/redirect`, `/missing`, `/unavailable`, `/broken`]) {
      await app(new Request(`${origin}${path}`), info)
    }
  } finally {
    console.log = printed
  }
  return lines
}

Deno.test("the WebsiteErrors rule counts what Vector makes of the website's own log lines", async () => {
  const vector = parse(await Deno.readTextFile(new URL("vector.yml", CONFIGS))) as {
    transforms: {
      website_requests: { source: string }
      website_request_metrics: { metrics: { name: string; tags: Record<string, string> }[] }
    }
    sinks: { metrics: { inputs: string[] } }
  }
  const { source } = vector.transforms.website_requests
  const pattern = source.match(/parse_regex\(string!\(\.message\), r'([^']+)'\)/)?.[1]
  const suffix = source.match(/string!\(parsed\.class\) \+ "([^"]+)"/)?.[1]
  if (!pattern || !suffix) throw new Error(`vector.yml: the website_requests pattern was not found`)
  const classes = (await websiteLogLines()).map((line) => {
    const digit = line.match(new RegExp(pattern))?.groups?.class
    return digit ? digit + suffix : null
  })
  expect(classes).toEqual([`2xx`, `3xx`, `4xx`, `5xx`, `5xx`])

  const [metric] = vector.transforms.website_request_metrics.metrics
  expect(metric.tags).toEqual({ status: `{{status}}` })
  expect(vector.sinks.metrics.inputs).toContain(`website_request_metrics`)

  const rules = parse(await Deno.readTextFile(new URL("alerts.yml", CONFIGS))) as AlertRules
  const rule = rules.groups.flatMap((group) => group.rules).find((r) => r.alert === `WebsiteErrors`)
  const asked = rule?.expr.match(/([a-z_]+)\{[^}]*status="([^"]+)"\}/)
  expect(asked?.[1]).toBe(metric.name)
  expect(classes).toContain(asked?.[2])
})

Deno.test("Vector turns the backup's own last line into the gauge BackupMissing reads", async () => {
  const vector = parse(await Deno.readTextFile(new URL("vector.yml", CONFIGS))) as {
    transforms: {
      backup_runs: { source: string }
      backup_metrics: { metrics: { type: string; field: string; name: string }[] }
    }
  }
  const { source } = vector.transforms.backup_runs
  const container = source.match(/if \.container_name != "([^"]+)" \{ abort \}/)?.[1]
  const pattern = source.match(/match\(string!\(\.message\), r'([^']+)'\)/)?.[1]
  if (!container || !pattern) throw new Error(`vector.yml: the backup_runs pattern was not found`)

  // The line backup.sh writes after a complete run, as its `log` function prints it.
  const script = await Deno.readTextFile(new URL("../backup/backup.sh", CONFIGS))
  const done = script.match(/^\s*log "(Backup done\.)"$/m)?.[1]
  expect(done).toBe(`Backup done.`)
  expect(`2026-10-17T03:00:00Z ${done}`).toMatch(new RegExp(pattern))
  // A failed run's line, and the "done" words inside another line, count for nothing.
  expect(`2026-10-17T03:00:00Z BACKUP FAILED. The next try is in 24 hours.`).not.toMatch(
    new RegExp(pattern),
  )
  expect(`2026-10-17T03:00:00Z Backup done. Then something else`).not.toMatch(new RegExp(pattern))

  const compose = parse(
    await Deno.readTextFile(new URL("../compose/compose.shared.yml", CONFIGS)),
  ) as { services: { backup: { container_name: string } } }
  expect(container).toBe(compose.services.backup.container_name)

  const [metric] = vector.transforms.backup_metrics.metrics
  expect(metric).toEqual({
    type: `gauge`,
    field: `finished`,
    name: `backup_last_success_timestamp_seconds`,
  })
  const rules = parse(await Deno.readTextFile(new URL("alerts.yml", CONFIGS))) as AlertRules
  const rule = rules.groups.flatMap((group) => group.rules).find((r) => r.alert === `BackupMissing`)
  expect(rule?.expr).toContain(`max_over_time(${metric.name}[14d])`)
})

Deno.test("Vector turns the backup's failure lines into the gauge BackupNeverSucceeded reads", async () => {
  const vector = parse(await Deno.readTextFile(new URL("vector.yml", CONFIGS))) as {
    transforms: {
      backup_failures: { source: string }
      backup_failure_metrics: { metrics: { type: string; field: string; name: string }[] }
    }
    sinks: { metrics: { inputs: string[] } }
  }
  const { source } = vector.transforms.backup_failures
  const container = source.match(/if \.container_name != "([^"]+)" \{ abort \}/)?.[1]
  const pattern = source.match(/match\(string!\(\.message\), r'([^']+)'\)/)?.[1]
  if (!container || !pattern) {
    throw new Error(`vector.yml: the backup_failures pattern was not found`)
  }

  // The failure lines backup.sh writes through its `log` function.
  const script = await Deno.readTextFile(new URL("../backup/backup.sh", CONFIGS))
  const failures = [...script.matchAll(/^\s*log "(BACKUP FAILED\.[^"]*|Not set: )/gm)].map((m) =>
    m[1]
  )
  expect(failures.length).toBe(3)
  for (const line of failures) {
    expect(`2026-10-17T03:00:00Z ${line}`).toMatch(new RegExp(pattern))
  }
  expect(`2026-10-17T03:00:00Z Backup done.`).not.toMatch(new RegExp(pattern))
  expect(`2026-10-17T03:00:00Z Dumping db.`).not.toMatch(new RegExp(pattern))
  // The first wait for Garage on a new install is not a failure.
  const waiting = script.match(/^\s*log "(Waiting for [^"]+)"$/m)?.[1]
  expect(waiting).toBeDefined()
  expect(`2026-10-17T03:00:00Z ${waiting}`).not.toMatch(new RegExp(pattern))

  const compose = parse(
    await Deno.readTextFile(new URL("../compose/compose.shared.yml", CONFIGS)),
  ) as { services: { backup: { container_name: string } } }
  expect(container).toBe(compose.services.backup.container_name)

  const [metric] = vector.transforms.backup_failure_metrics.metrics
  expect(metric).toEqual({
    type: `gauge`,
    field: `failed`,
    name: `backup_last_failure_timestamp_seconds`,
  })
  expect(vector.sinks.metrics.inputs).toContain(`backup_failure_metrics`)
  const rules = parse(await Deno.readTextFile(new URL("alerts.yml", CONFIGS))) as AlertRules
  const rule = rules.groups.flatMap((group) => group.rules).find((r) =>
    r.alert === `BackupNeverSucceeded`
  )
  expect(rule?.expr).toContain(`max_over_time(${metric.name}[14d])`)
  expect(rule?.expr).toContain(`max_over_time(backup_last_success_timestamp_seconds[14d])`)
})

Deno.test(`Vector reports only weekly readback results to BackupCheckFailed`, async () => {
  const vector = parse(await Deno.readTextFile(new URL(`vector.yml`, CONFIGS))) as VectorConfig & {
    transforms: {
      backup_checks: { source: string }
      backup_check_metrics: { metrics: { type: string; field: string; name: string }[] }
    }
  }
  expect(vector.sinks.metrics.inputs).toContain(`backup_check_metrics`)
  const { source } = vector.transforms.backup_checks
  expect(source).toContain(`if .container_name != "\${PROJECT}-backup" { abort }`)
  const pattern = source.match(/match\(string!\(\.message\), r'([^']+)'\)/)?.[1]
  if (!pattern) throw new Error(`Missing backup check pattern`)
  for (const result of [`passed`, `failed`]) {
    expect(`2026-10-17T03:00:00Z Backup check ${result}.`).toMatch(new RegExp(pattern))
  }
  expect(`2026-10-17T03:00:00Z Backup done.`).not.toMatch(new RegExp(pattern))
  const [metric] = vector.transforms.backup_check_metrics.metrics
  expect(metric).toEqual({ type: `gauge`, field: `failed`, name: `backup_check_failed` })
  const rules = parse(await Deno.readTextFile(new URL(`alerts.yml`, CONFIGS))) as AlertRules
  const rule = rules.groups.flatMap((group) => group.rules).find((r) =>
    r.alert === `BackupCheckFailed`
  )
  expect(rule?.expr).toContain(`last_over_time(${metric.name}[14d])`)
})

Deno.test("The backup rules look back no further than the bundled VictoriaMetrics keeps data", async () => {
  // A longer window would promise an alert that the store has already dropped the data for.
  const compose = parse(
    await Deno.readTextFile(new URL("../compose/compose.shared.yml", CONFIGS)),
  ) as { services: { victoriametrics: { command: string[] } } }
  const retention = compose.services.victoriametrics.command
    .map((flag) => flag.match(/^-retentionPeriod=(\d+)d$/)?.[1])
    .find(Boolean)
  const rules = parse(await Deno.readTextFile(new URL("alerts.yml", CONFIGS))) as AlertRules
  const exprs = rules.groups.flatMap((group) => group.rules)
    .filter((r) => r.alert === `BackupMissing` || r.alert === `BackupNeverSucceeded`)
    .map((r) => r.expr)
  const windows = exprs.flatMap((expr) => [...expr.matchAll(/\[(\d+)d\]/g)].map((m) => m[1]))
  if (!retention || exprs.length !== 2 || windows.length < 3) {
    throw new Error(`the retention or the rules' windows were not found`)
  }
  for (const window of windows) expect(Number(window)).toBeLessThanOrEqual(Number(retention))
})
