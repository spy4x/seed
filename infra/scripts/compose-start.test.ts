/// <reference lib="deno.ns" />
/** A product start that fails: the retries, and the website, SPA and admin app left down. */
import { expect } from "@std/expect"
import { type ComposeHost, runCompose } from "./compose.ts"

const PRODUCT = ["db", "migrate", "api", "spa", "mpa", "admin"]
/** What each service waits for, as compose.shared.yml says; `spa` and `admin` only for a start. */
const NEEDS: Record<string, string> = { api: "migrate", spa: "api", mpa: "api", admin: "api" }
const FALLBACK = "up -d --no-deps --no-build --no-recreate"

interface Container {
  state: string
  health?: string
  exitCode?: number
}
const UP: Container = { state: "running", health: "healthy" }
const DONE: Container = { state: "exited", exitCode: 0 }

interface Scenario {
  /** Grafana beside the product, so the product is started by a command of its own. */
  optional?: boolean
  env?: Record<string, string>
  /** The containers before the run. */
  before?: Record<string, Container>
  /** How many times the API stops before it stays healthy. */
  apiStops?: number
  /** The exit code of each migration run, by start; 0 when it gives none. */
  migrate?: (start: number) => number | undefined
  /** Images cannot be built: `build` and an `up` that has to build exit 7, nothing changes. */
  buildFails?: boolean
  /** How long each start takes, in milliseconds. */
  startTakes?: number
  /** `ps` fails once this many starts have run. */
  unreadableAfter?: number
  /** Every container is up after this start, though it failed. */
  upAfter?: number
  fallbackFails?: boolean
  dryRun?: string
}

/**
 * An engine that keeps its containers: `up` changes them by the `depends_on` rules, a sleep moves
 * the clock and lets a restarting API come back. The first failed start exits 7, later ones 1, so
 * the exit code shows which failure was reported.
 */
function engine(scenario: Scenario = {}) {
  const services = scenario.optional === false ? PRODUCT : [...PRODUCT, "grafana"]
  const containers = new Map(Object.entries(scenario.before ?? {}))
  const ran: string[] = []
  const errors: string[] = []
  const logs: string[] = []
  const slept: number[] = []
  let clock = 0
  let stops = scenario.apiStops ?? 0
  let starts = 0
  let failures = 0
  const fail = () => ++failures === 1 ? 7 : 1
  const set = (name: string, container: Container) => containers.set(name, { ...container })

  /** `off` is the services the command's Compose files set to no container. */
  const up = (words: string[], off: string[]): number => {
    const named = words.filter((word, i) => i > 0 && !word.startsWith("-"))
    const wanted = services.filter((name) =>
      (named.length === 0 || named.includes(name)) && !off.includes(name)
    )
    // Compose removes the container of a service at no container only when no service is named.
    for (const name of named.length === 0 ? off : []) containers.delete(name)
    if (words.includes("--no-deps")) {
      if (scenario.fallbackFails) return 1
      for (const name of wanted) set(name, UP)
      return 0
    }
    // The product's start: with optional services, the later start of everything is not counted.
    if (scenario.optional === false || !wanted.includes("grafana")) {
      starts++
      clock += scenario.startTakes ?? 0
    }
    if (
      scenario.buildFails && (words.includes("--build") || wanted.some((n) => !containers.has(n)))
    ) {
      return fail()
    }
    let code = 0
    for (const name of wanted) {
      const needs = NEEDS[name]
      // A dependency that failed stops the start: what was not running yet stays created.
      if (code !== 0 || (needs === "migrate" && containers.get(needs)?.exitCode !== 0)) {
        const kept = containers.get(name)?.state
        if (kept !== "running" && kept !== "exited") set(name, { state: "created" })
        code ||= fail()
      } else if (name === "migrate") {
        const exitCode = scenario.migrate?.(starts) ?? 0
        set(name, { state: "exited", exitCode })
        if (exitCode !== 0) code = fail()
      } else if (name === "api" && containers.get(name)?.health !== "healthy" && stops > 0) {
        stops--
        set(name, { state: "restarting", health: "starting" })
        code = fail()
      } else set(name, UP)
    }
    if (scenario.upAfter === starts) {
      for (const name of wanted) set(name, name === "migrate" ? DONE : UP)
    }
    return code
  }

  const tail = (args: string[]) => args.slice(args.indexOf("./infra/envs/.env") + 1)
  const host: ComposeHost = {
    readPublicEnvAllow: () => Promise.resolve(``),
    readEnv: () => Promise.resolve({ ENV: "prod", PROJECT: "app", ...scenario.env }),
    facts: () =>
      Promise.resolve({
        source: undefined,
        dataExists: false,
        markedFrom: undefined,
        markedSourceChanged: false,
      }),
    exists: () => Promise.resolve(true),
    ensureProxyNetwork: () => Promise.resolve(false),
    run: (_engine, args) => {
      const words = tail(args)
      const line = words.join(" ")
      ran.push(line)
      const off = args.includes("./infra/compose/compose.spa-off.yml") ? ["spa"] : []
      if (words[0] === "up") return Promise.resolve(up(words, off))
      if (words.includes("down")) containers.clear()
      const built = words[0] !== "build" || words[1] === "deno-base" || !scenario.buildFails
      return Promise.resolve(built ? 0 : 1)
    },
    ask: (_engine, args) => {
      const line = tail(args).join(" ")
      const reply = (stdout: string, stderr = "") => Promise.resolve({ code: 0, stdout, stderr })
      if (line.startsWith("config")) {
        return reply(
          JSON.stringify({ services: Object.fromEntries(services.map((name) => [name, {}])) }),
        )
      }
      if (line === "--dry-run up -d") return reply("", scenario.dryRun ?? "")
      if (starts >= (scenario.unreadableAfter ?? Infinity)) {
        return Promise.resolve({ code: 1, stdout: "", stderr: "" })
      }
      return reply(
        [...containers].map(([name, c]) =>
          JSON.stringify({ Service: name, State: c.state, Health: c.health, ExitCode: c.exitCode })
        ).join("\n"),
      )
    },
    portInUse: () => Promise.resolve(false),
    sleep: (ms) => {
      slept.push(ms)
      clock += ms
      const api = containers.get("api")
      if (api?.state === "restarting" && stops === 0) set("api", UP)
      return Promise.resolve()
    },
    now: () => clock,
    log: (message) => logs.push(message),
    error: (message) => errors.push(message),
  }
  return {
    host,
    ran,
    errors,
    logs,
    slept,
    starts: () => starts,
    fallbacks: () => ran.filter((line) => line.includes("--no-deps")),
    builds: () => ran.filter((line) => line.startsWith("build ") && line !== "build deno-base"),
    running: () =>
      [...containers].filter(([, c]) => c.state === "running").map(([name]) => name).sort(),
  }
}

/** The API stays down for any number of starts. */
const DEAD = 1000
/** The old release, running. */
const OLD: Record<string, Container> = {
  db: UP,
  migrate: DONE,
  api: UP,
  spa: UP,
  mpa: UP,
  admin: UP,
}
const FRONT = ["admin", "db", "mpa", "spa"]
const deploy = (e: ReturnType<typeof engine>) => runCompose(["up", "-d", "--build"], e.host)

for (const optional of [true, false]) {
  const form = optional ? "with optional services" : "with no optional service"

  Deno.test(`an API that stops once ${form} is started again and the whole project runs`, async () => {
    const e = engine({ optional, apiStops: 1 })
    expect(await deploy(e)).toBe(0)
    expect(e.running()).toEqual([
      "admin",
      "api",
      "db",
      ...(optional ? ["grafana"] : []),
      "mpa",
      "spa",
    ])
    expect(e.starts()).toBe(2)
    expect(e.slept).toEqual([10_000])
    expect(e.fallbacks()).toEqual([])
    expect(e.errors).toEqual([])
    expect(e.logs).toContain(
      "Not up: api (restarting), spa (created), mpa (created), admin (created). Starting the product again in 10 s.",
    )
  })

  Deno.test(`an API that stays down ${form} leaves the website, SPA and admin app running and fails the deploy`, async () => {
    const e = engine({ optional, apiStops: DEAD })
    expect(await deploy(e)).toBe(7)
    expect(e.running()).toEqual(FRONT)
    // The first start, then one every 10 seconds for 2 minutes.
    expect(e.starts()).toBe(13)
    expect(e.builds()).toHaveLength(1)
    expect(e.fallbacks()).toEqual([`${FALLBACK} spa mpa admin`])
    expect(e.errors).toEqual([
      "Error starting the product. " +
      (optional ? "The other services were not started. " : "") +
      "Not up: api (restarting).",
    ])
  })
}

Deno.test("a failed start whose state cannot be read is neither repeated nor followed by the fallback", async () => {
  const e = engine({ apiStops: DEAD, unreadableAfter: 1 })
  expect(await deploy(e)).toBe(7)
  expect(e.starts()).toBe(1)
  expect(e.fallbacks()).toEqual([])
  expect(e.errors).toEqual(["Error starting the product. The other services were not started."])
})

Deno.test("a failed build that left the old version running is not repeated and keeps today's message", async () => {
  for (const optional of [true, false]) {
    const e = engine({ optional, before: OLD, buildFails: true })
    expect(await deploy(e)).toBe(7)
    expect(e.starts()).toBe(1)
    expect(e.builds()).toEqual([])
    expect(e.fallbacks()).toEqual([])
    expect(e.errors).toEqual([
      optional
        ? "Error starting the product. The other services were not started."
        : "Error executing compose command. deno task compose ps -a shows which service is not up.",
    ])
  }
})

Deno.test("a failed migration is not repeated; the website starts and the API stays stopped", async () => {
  const e = engine({ migrate: () => 3 })
  expect(await deploy(e)).toBe(7)
  expect(e.starts()).toBe(1)
  expect(e.slept).toEqual([])
  expect(e.running()).toEqual(FRONT)
  expect(e.fallbacks()).toEqual([`${FALLBACK} spa mpa admin`])
  expect(e.errors[0]).toContain(
    "The other services were not started. Not up: migrate (exited), api (created).",
  )
})

Deno.test("a migration that fails on a retry ends the retries and starts the website", async () => {
  const e = engine({ apiStops: DEAD, migrate: (start) => start === 2 ? 3 : 0 })
  expect(await deploy(e)).toBe(7)
  expect(e.starts()).toBe(2)
  expect(e.fallbacks()).toHaveLength(1)
})

Deno.test("a build that fails beside an unhealthy old API is not repeated and starts nothing", async () => {
  const before = { ...OLD, api: { state: "running", health: "unhealthy" } }
  const e = engine({ before, buildFails: true })
  expect(await deploy(e)).toBe(7)
  expect(e.builds()).toEqual(["build db migrate api spa mpa admin"])
  expect(e.starts()).toBe(1)
  expect(e.fallbacks()).toEqual([])
})

Deno.test("without --build, a build that fails for a service with no container is not repeated", async () => {
  const { mpa: _, ...before } = OLD
  const e = engine({ before, buildFails: true })
  expect(await runCompose(["up", "-d"], e.host)).toBe(7)
  expect(e.starts()).toBe(1)
  expect(e.fallbacks()).toEqual([])
})

Deno.test("without --build, a start whose containers all exist is repeated without a build", async () => {
  const before = { ...OLD, api: { state: "exited", exitCode: 1 } }
  const e = engine({ before, apiStops: 1, buildFails: false })
  expect(await runCompose(["up", "-d"], e.host)).toBe(0)
  expect(e.starts()).toBe(2)
  expect(e.builds()).toEqual([])
})

Deno.test("a retry that leaves the state unreadable ends the retries without the fallback", async () => {
  const e = engine({ apiStops: DEAD, unreadableAfter: 2 })
  expect(await deploy(e)).toBe(7)
  expect(e.starts()).toBe(2)
  expect(e.fallbacks()).toEqual([])
})

Deno.test("a retry that fails with every product service up ends the retries with the first exit code", async () => {
  const e = engine({ apiStops: DEAD, upAfter: 2 })
  expect(await deploy(e)).toBe(7)
  expect(e.starts()).toBe(2)
  expect(e.fallbacks()).toEqual([])
  expect(e.errors).toEqual(["Error starting the product. The other services were not started."])
})

Deno.test("a start that takes over 2 minutes to fail is not repeated after the deadline", async () => {
  const e = engine({ apiStops: DEAD, startTakes: 130_000 })
  expect(await deploy(e)).toBe(7)
  expect(e.starts()).toBe(2)
  expect(e.fallbacks()).toHaveLength(1)
})

Deno.test("with SPA=false the fallback keeps the SPA off", async () => {
  const e = engine({ apiStops: DEAD, env: { SPA: "false" } })
  expect(await deploy(e)).toBe(7)
  expect(e.running()).toEqual(["admin", "db", "mpa"])
  expect(e.fallbacks()).toEqual([`${FALLBACK} mpa admin`])
})

Deno.test("an API that stays down beside a running website, SPA and admin app starts no fallback", async () => {
  const before = { ...OLD, api: { state: "exited", exitCode: 1 } }
  const e = engine({ before, apiStops: DEAD })
  expect(await deploy(e)).toBe(7)
  expect(e.fallbacks()).toEqual([])
  expect(e.errors[0]).toContain("Not up: api (restarting).")
})

Deno.test("a website stopped with exit code 0 is started by the fallback when the API stays down", async () => {
  const before = {
    ...OLD,
    api: { state: "exited", exitCode: 1 },
    mpa: { state: "exited", exitCode: 0 },
  }
  const e = engine({ before, apiStops: DEAD })
  expect(await deploy(e)).toBe(7)
  expect(e.fallbacks()).toEqual([`${FALLBACK} mpa`])
  expect(e.running()).toEqual(FRONT)
})

Deno.test("a fallback that fails is reported and leaves the exit code of the first failure", async () => {
  const e = engine({ apiStops: DEAD, fallbackFails: true })
  expect(await deploy(e)).toBe(7)
  expect(e.errors[0]).toContain("Could not start spa, mpa, admin")
  expect(e.errors[1]).toContain("Not up: api (restarting), spa (created)")
})

Deno.test("a project with no product service runs its one start once and keeps today's message", async () => {
  const e = engine()
  const asked = e.host.ask
  const host: ComposeHost = {
    ...e.host,
    ask: (engine, args, timeoutMs) =>
      args.includes("config")
        ? Promise.resolve({ code: 0, stdout: `{"services":{"grafana":{}}}`, stderr: "" })
        : asked(engine, args, timeoutMs),
    run: (_engine, args) => Promise.resolve(args.includes("up") ? 5 : 0),
  }
  expect(await runCompose(["up", "-d"], host)).toBe(5)
  expect(e.slept).toEqual([])
  expect(e.errors).toEqual(["Error executing compose command. Not up: grafana (no container)."])
})

Deno.test("after a network recreation,an API that stops once is still started again", async () => {
  const e = engine({ before: OLD, apiStops: 1, dryRun: " Network app_default Removing \n" })
  expect(await deploy(e)).toBe(0)
  expect(e.starts()).toBe(2)
})
