/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import {
  ASK_TIMEOUT_MS,
  type ComposeHost,
  HEALTH_POLL_MS,
  HEALTH_WAIT_MS,
  runCompose,
} from "./compose.ts"
import type { PostgresDataFacts } from "./postgres-data.ts"

const ENV = { ENV: "prod", PROJECT: "app" }

/** What the fake engine answers, beside the Postgres facts. */
interface Answers {
  count?: string
  checkCode?: number
  /** `compose config --format json`; left out, Compose does not describe the project. */
  config?: string
  /** `compose --profile * ps -a --format json`, asked before the start. */
  ps?: string
  /** `compose --profile * ps -a --format json`, asked after the health check. */
  psAfter?: string | undefined
  /** Whether the post-start `compose --profile * ps -a --format json` fails. */
  psAfterFails?: boolean
  /**
   * What each `compose ps -a --format json` poll after the start prints, in order; the last
   * repeats, `undefined` fails. Left out, every service of the config is healthy.
   */
  polls?: (string | undefined)[]
  /** `compose --dry-run up -d`. */
  dryRun?: string
  /** `compose ps -a` exits 1. */
  psFails?: boolean
  /** `compose --dry-run up -d` misses its deadline: the host throws, as the real one does. */
  dryRunTimesOut?: boolean
  /** The TCP ports something listens on. */
  listening?: number[]
  /** Whether infra/configs/vapid.json exists; true when left out. */
  vapid?: boolean
  /** The exit code of a command, by what follows the env file; 0 when it gives none. */
  exit?: (line: string) => number | undefined
}

/** A project with the product, one optional service and one published port. */
const CONFIG = JSON.stringify({
  services: {
    db: {},
    migrate: {},
    api: {},
    spa: {},
    grafana: { ports: [{ host_ip: "127.0.0.1", target: 3000, published: "3000" }] },
  },
})
const RAW_CONFIG = JSON.stringify({
  services: { grafana: { ports: ["${GRAFANA_HOST_PORT:-127.0.0.1:3000}:3000"] } },
})
const row = (service: string, state: string, port = 0, health?: string) =>
  JSON.stringify({
    Service: service,
    State: state,
    Health: health,
    Publishers: [{ PublishedPort: port }],
  })
/** Every service of a config as `ps` prints it once the start is done. */
const allUp = (config: string) =>
  Object.keys(JSON.parse(config).services).map((name) =>
    name === "migrate" ? row(name, "exited") : row(name, "running", 0, "healthy")
  ).join("\n")

/** A host that records what reaches the container engine; `asked` holds the read-only commands. */
function host(
  facts: Partial<PostgresDataFacts>,
  answers: Answers = {},
): ComposeHost & {
  ran: string[]
  asked: string[]
  /** The deadline each read-only command was given, by command. */
  deadlines: Record<string, number | undefined>
  probed: string[]
  errors: string[]
  logs: string[]
  /** The milliseconds of each sleep. */
  slept: number[]
} {
  const ran: string[] = []
  const deadlines: Record<string, number | undefined> = {}
  const asked: string[] = []
  const probed: string[] = []
  const errors: string[] = []
  const logs: string[] = []
  const slept: number[] = []
  let polled = 0
  const tail = (args: string[]) => args.slice(args.indexOf("./infra/envs/.env") + 1).join(" ")
  return {
    ran,
    asked,
    deadlines,
    probed,
    errors,
    logs,
    slept,
    sleep: (ms) => {
      slept.push(ms)
      return Promise.resolve()
    },
    now: () => slept.reduce((sum, ms) => sum + ms, 0),
    readEnv: () => Promise.resolve(ENV),
    readPublicEnvAllow: () => Promise.resolve(``),
    facts: () =>
      Promise.resolve({
        source: undefined,
        dataExists: false,
        markedFrom: undefined,
        markedSourceChanged: false,
        ...facts,
      }),
    exists: (path) =>
      Promise.resolve(path === "./infra/configs/vapid.json" ? answers.vapid ?? true : false),
    ensureProxyNetwork: () => {
      ran.push("proxy network")
      return Promise.resolve(false)
    },
    run: (_engine, args) => {
      ran.push(tail(args))
      return Promise.resolve(answers.exit?.(tail(args)) ?? 0)
    },
    ask: (_engine, args, timeoutMs) => {
      const line = tail(args)
      asked.push(line)
      deadlines[line] = timeoutMs
      if (line === check) {
        return Promise.resolve({
          code: answers.checkCode ?? 0,
          stdout: answers.count === undefined
            ? ""
            : `migration log\n${marker}${answers.count}\nfinished\n`,
          stderr: `runner diagnostic\n${marker}0`,
        })
      }
      const stdout = line === "config --format json"
        ? answers.config
        : line === "config --no-interpolate --format json"
        ? RAW_CONFIG
        : line === "ps -a --format json"
        ? (answers.polls ?? [allUp(answers.config ?? '{"services":{}}')])[
          Math.min(polled++, (answers.polls?.length ?? 1) - 1)
        ]
        : line === "--profile * ps -a --format json" && polled > 0
        ? answers.psAfterFails ? undefined : answers.psAfter ?? answers.ps ?? ""
        : line.includes("ps -a")
        ? answers.psFails ? undefined : answers.ps ?? ""
        : undefined
      const fail = { code: 1, stdout: "", stderr: "unknown command" }
      if (line === "--dry-run up -d") {
        if (answers.dryRunTimesOut) {
          return Promise.reject(new Error("compose did not answer within 60 seconds"))
        }
        return Promise.resolve(
          answers.dryRun === undefined ? fail : { code: 0, stdout: "", stderr: answers.dryRun },
        )
      }
      return Promise.resolve(stdout === undefined ? fail : { code: 0, stdout, stderr: "" })
    },
    portInUse: (hostIp, port) => {
      probed.push(`${hostIp}:${port}`)
      return Promise.resolve(answers.listening?.includes(port) ?? false)
    },
    log: (message) => logs.push(message),
    error: (message) => errors.push(message),
  }
}

Deno.test("a fresh deploy has no database or data to check", async () => {
  const h = host({}, { ps: "other-app-db\n" })
  expect(await runCompose(["check-migrations"], h)).toBe(0)
  expect(h.logs).toEqual([])
  expect(h.asked).toEqual(["ps -a --format {{.Names}}"])
  expect(h.ran).toEqual([])
})

const check = "run --no-deps --rm -e MIGRATION_CHECK_ONLY=1 migrate"
const existing = ["check-migrations", "--existing-data"]
const marker = "MIGRATION_PENDING_COUNT="

Deno.test("pending migrations wait for one live backup of the checked database", async () => {
  for (const provider of ["docker", "podman"]) {
    const h = host({}, { ps: "other-db\napp-db\n", count: "2" })
    h.readEnv = () =>
      Promise.resolve({
        ...ENV,
        CONTAINER_PROVIDER: provider,
        DB_NAME: "staged_db",
        COMPOSE_PROFILES: provider === "docker" ? "files, backup" : "*",
      })
    const ask = h.ask
    h.ask = (engine, args, timeout) => {
      expect(engine).toBe(provider)
      return ask(engine, args, timeout)
    }
    const backup = Promise.withResolvers<number>()
    const started = Promise.withResolvers<void>()
    const calls: string[][] = []
    h.run = (engine, args) => {
      calls.push([engine, ...args])
      started.resolve()
      return backup.promise
    }
    const result = runCompose(["check-migrations"], h)
    expect(await Promise.race([started.promise, result])).toBeUndefined()
    expect(h.asked).toEqual(["ps -a --format {{.Names}}", check])
    expect(await Promise.race([result, Promise.resolve("pending")])).toBe("pending")
    expect(h.logs.join("\n")).toBe("migration log\nfinished")
    backup.resolve(0)
    expect(await result).toBe(0)
    expect(h.logs.join("\n")).toBe(`migration log\nfinished\n${marker}2`)
    expect(calls).toEqual([[
      provider,
      "exec",
      "-e",
      "PGDATABASE=staged_db",
      "app-backup",
      "backup",
      "once",
    ]])
  }
})

Deno.test("backup failure stops pending migrations even with both approvals", async () => {
  const h = host({}, { count: "1", exit: () => 7 })
  h.readEnv = () => Promise.resolve({ ...ENV, COMPOSE_PROFILES: "backup", DB_NAME: "app" })
  expect(await runCompose(["--allow-missing-migrations", ...existing, "--allow-no-backup"], h))
    .toBe(7)
  expect(h.logs.join("\n")).not.toContain(marker)
  expect(h.ran).toEqual(["exec -e PGDATABASE=app app-backup backup once"])
})

Deno.test("a missing staged database name cannot fall back to the live default", async () => {
  const h = host({}, { count: "1" })
  h.readEnv = () => Promise.resolve({ ...ENV, COMPOSE_PROFILES: "backup" })
  expect(await runCompose(existing, h)).toBe(1)
  expect(h.logs.join("\n")).not.toContain(marker)
  expect(h.ran).toEqual([])
})

Deno.test("a failed check stops the switch even after printing a count and diagnostics", async () => {
  for (const count of ["0", "1"]) {
    const h = host({}, { count, checkCode: 2 })
    expect(await runCompose([...existing, "--allow-no-backup"], h)).toBe(2)
    expect(h.asked).toEqual([check])
    expect(h.ran).toEqual([])
    expect(h.errors.join("\n")).toContain("runner diagnostic")
    expect(h.logs.join("\n")).toBe("migration log\nfinished")
  }
})

Deno.test("an unreachable migration runner stops the switch", async () => {
  const h = host({})
  h.ask = () => Promise.reject(new Error("runner timed out"))
  expect(await runCompose(existing, h)).toBe(1)
  expect(h.errors.join("\n")).toContain("runner timed out")
  expect(h.logs).toEqual([])
  expect(h.ran).toEqual([])
})

Deno.test("only a single valid safe count on stdout can authorize a migration", async () => {
  for (
    const count of [
      undefined,
      "",
      "-1",
      "1.5",
      "0junk",
      "9007199254740992",
      "0\n" + marker + "0",
      "0\n" + marker + "?",
    ]
  ) {
    const h = host({}, { count })
    expect(await runCompose([...existing, "--allow-no-backup"], h)).toBe(1)
    expect(h.logs.join("\n")).not.toContain(marker)
    expect(h.ran).toEqual([])
  }
})

Deno.test("an empty plan amid logs needs neither a backup nor approval", async () => {
  const h = host({}, { count: "0" })
  expect(await runCompose(existing, h)).toBe(0)
  expect(h.logs.join("\n")).toBe(`migration log\nfinished\n${marker}0`)
  expect(h.asked).toEqual([check])
  expect(h.ran).toEqual([])
})

Deno.test("only backup approval allows pending migrations without a copy, independently of rollback", async () => {
  for (const approval of [[], ["--allow-missing-migrations"]]) {
    for (const bypass of [false, true]) {
      const h = host({}, { count: "1" })
      h.readEnv = () => Promise.resolve({ ...ENV, COMPOSE_PROFILES: "backup-old" })
      const args = [...approval, ...existing, ...(bypass ? ["--allow-no-backup"] : [])]
      expect(await runCompose(args, h)).toBe(bypass ? 0 : 1)
      expect(h.errors.join("\n")).toContain("no new backup")
      expect(h.logs.join("\n")).toBe(`migration log\nfinished${bypass ? `\n${marker}1` : ""}`)
      // A deploy prints this too, so the refusal names both commands an operator can type.
      for (const command of ["`deno task deploy`", "`deno task compose check-migrations`"]) {
        expect(h.errors.join("\n").includes(command)).toBe(!bypass)
      }
      expect(h.asked).toEqual([check])
      expect(h.ran).toEqual([])
    }
  }
})

Deno.test("only the staged check joins the live network, even on a reviewed rollback", async () => {
  for (const action of [["check-migrations", "--allow-no-backup"], ["up", "-d"], ["build"]]) {
    for (const approved of action[0] === "build" ? [false] : [true, false]) {
      const h = host({}, { ps: "app-db", count: "0" })
      const commands: string[][] = []
      h.run = (_engine, args) => {
        commands.push(args)
        return Promise.resolve(0)
      }
      const ask = h.ask
      h.ask = (engine, args, timeout) => {
        if (args.includes("migrate")) commands.push(args)
        return ask(engine, args, timeout)
      }
      const flag = "--allow-missing-migrations"
      expect(await runCompose(approved ? [flag, ...action] : action, h)).toBe(0)
      expect(commands.length).toBeGreaterThan(0)
      for (const args of commands) {
        expect(args.includes("./infra/compose/compose.check-migrations.yml")).toBe(
          action[0] === "check-migrations",
        )
        expect(args.includes("./infra/compose/compose.rollback.yml")).toBe(approved)
        expect(args).not.toContain(flag)
        expect(args).not.toContain("--allow-no-backup")
      }
    }
  }
})

Deno.test("a failed database lookup never counts as a fresh install", async () => {
  const h = host({}, { psFails: true })
  expect(await runCompose(["check-migrations"], h)).toBe(1)
  expect(h.logs).toEqual([])
  expect(h.ran).toEqual([])
})

Deno.test("deno task compose up beside unmoved Postgres 18 data exits 1 and runs nothing", async () => {
  const h = host({ source: 18 })
  expect(await runCompose(["up", "-d", "--build"], h)).toBe(1)
  expect(h.ran).toEqual([])
  expect(h.errors.join("\n")).toContain("deno task db:upgrade (")
})

Deno.test("deno task compose up on a machine with no older Postgres data builds the base image, then runs", async () => {
  const h = host({})
  expect(await runCompose(["up", "-d", "--build"], h)).toBe(0)
  expect(h.ran).toEqual(["proxy network", "build deno-base", "up -d --build"])
  expect(h.errors).toEqual([])
})

const OWN_VOLUMES = "run --rm --no-deps volumes-owner"

/** A host whose env file is a development one. */
function devHost(answers: Answers = {}) {
  const base = host({}, answers)
  return Object.assign(base, { readEnv: () => Promise.resolve({ ...ENV, ENV: "dev" }) })
}

Deno.test("in development, deno task compose down hands .volumes to the host user after the stack is down", async () => {
  // Without it, the containers' users own .volumes and `git worktree remove` fails on it.
  const h = devHost()
  expect(await runCompose(["down"], h)).toBe(0)
  expect(h.ran).toEqual(["down", OWN_VOLUMES])
  const prod = host({})
  expect(await runCompose(["down"], prod)).toBe(0)
  expect(prod.ran).toEqual(["down"])
})

Deno.test("in development, deno task compose up hands only Garage's folder to the host user after the base build, before the start", async () => {
  // The stack may already run: a running Postgres whose files change owner refuses connections.
  const h = devHost()
  expect(await runCompose(["up", "-d", "--build"], h)).toBe(0)
  expect(h.ran).toEqual([
    "proxy network",
    "build deno-base",
    `${OWN_VOLUMES} /volumes/garage`,
    "up -d --build",
  ])
})

Deno.test("a failed hand-over of .volumes is reported and fails nothing", async () => {
  const h = devHost({ exit: (line) => line === OWN_VOLUMES ? 1 : 0 })
  expect(await runCompose(["down"], h)).toBe(0)
  expect(h.errors.join("\n")).toContain("git worktree remove")
})

const PRODUCT = "up -d --build db migrate api spa"

Deno.test("a deploy whose published port is taken by something else exits 1 before anything is built or started", async () => {
  const h = host({}, { config: CONFIG, listening: [3000] })
  expect(await runCompose(["up", "-d", "--build"], h)).toBe(1)
  expect(h.ran).toEqual([])
  expect(h.probed).toEqual(["127.0.0.1:3000"])
  expect(h.errors.join("\n")).toContain("127.0.0.1:3000 (service grafana): set GRAFANA_HOST_PORT")
  expect(h.errors.join("\n")).toContain("No container was created, stopped or started")
})

Deno.test("a port this project's own running container holds is not taken: the deploy goes on", async () => {
  const h = host({}, { config: CONFIG, ps: row("grafana", "running", 3000), listening: [3000] })
  expect(await runCompose(["up", "-d", "--build"], h)).toBe(0)
  expect(h.probed).toEqual([])
  expect(h.ran).toEqual(["proxy network", "build deno-base", PRODUCT, "up -d --build"])
})

Deno.test("the ports are not checked when the project's own containers cannot be listed", async () => {
  // Without that list a port the project itself holds would pass for a taken one.
  const h = host({}, { config: CONFIG, ps: "NAME  STATUS", listening: [3000] })
  expect(await runCompose(["up", "-d", "--build"], h)).toBe(0)
  expect(h.probed).toEqual([])
  expect(h.errors).toEqual([])
})

Deno.test("an optional service that fails to start fails the deploy after the product has started, and is named", async () => {
  const ps = [row("db", "running"), row("migrate", "exited"), row("api", "running")].join("\n") +
    "\n" + [row("spa", "running"), row("grafana", "created", 3000)].join("\n")
  const h = host({}, {
    config: CONFIG,
    polls: [ps],
    exit: (line) => line === "up -d --build" ? 17 : 0,
  })
  expect(await runCompose(["up", "-d", "--build"], h)).toBe(17)
  expect(h.ran).toEqual(["proxy network", "build deno-base", PRODUCT, "up -d --build"])
  expect(h.errors).toHaveLength(1)
  expect(h.errors[0]).toContain("Not up: grafana (created).")
  expect(h.errors[0]).toContain("The product (db, migrate, api, spa) was started before this step")
})

Deno.test("a product that fails to start fails the deploy and the optional services are not started", async () => {
  const h = host({}, { config: CONFIG, exit: (line) => line === PRODUCT ? 1 : 0 })
  expect(await runCompose(["up", "-d", "--build"], h)).toBe(1)
  expect(h.ran).toEqual(["proxy network", "build deno-base", PRODUCT])
  expect(h.errors).toEqual(["Error starting the product. The other services were not started."])
})

Deno.test("when Compose would recreate the network, the images are built, every container is removed, then the product starts first", async () => {
  const dryRun = " Network app_default Removing \n Network app_default Removed \n"
  const h = host({}, { config: CONFIG, dryRun, ps: row("api", "running") })
  expect(await runCompose(["up", "-d", "--build"], h)).toBe(0)
  expect(h.ran).toEqual([
    "proxy network",
    "build deno-base",
    "build",
    "--profile * down --remove-orphans",
    PRODUCT,
    "up -d --build",
  ])
})

Deno.test("when the images cannot be built for a network change, no container is removed", async () => {
  const dryRun = " Network app_default Removing \n"
  const h = host({}, {
    config: CONFIG,
    dryRun,
    ps: row("api", "running"),
    exit: (line) => line === "build" ? 2 : 0,
  })
  expect(await runCompose(["up", "-d", "--build"], h)).toBe(2)
  expect(h.ran).toEqual(["proxy network", "build deno-base", "build"])
  expect(h.errors.join("\n")).toContain("No container was stopped")
})

Deno.test("a network that only has to be created removes nothing", async () => {
  const h = host({}, {
    config: CONFIG,
    dryRun: " Network app_default Creating \n",
    ps: row("api", "running"),
  })
  expect(await runCompose(["up", "-d"], h)).toBe(0)
  expect(h.asked).toContain("--dry-run up -d")
  expect(h.ran).toEqual(["proxy network", "build deno-base", "up -d db migrate api spa", "up -d"])
})

Deno.test("when the containers cannot be listed the dry run is still asked, the start goes on, and one line says so", async () => {
  const h = host({}, { config: CONFIG, psFails: true, dryRun: "" })
  expect(await runCompose(["up", "-d"], h)).toBe(0)
  expect(h.asked).toContain("--dry-run up -d")
  expect(h.ran).toEqual(["proxy network", "build deno-base", "up -d db migrate api spa", "up -d"])
  const lines = h.logs.filter((line) => line.includes("going on without it"))
  expect(lines).toHaveLength(1)
  expect(lines[0]).toContain("ps -a")
  expect(lines[0]).toContain("exited 1")
})

Deno.test("a project with no container yet starts without the dry run, which never returns on a fresh machine", async () => {
  const h = host({}, { config: CONFIG, ps: "" })
  expect(await runCompose(["up", "-d"], h)).toBe(0)
  expect(h.asked).not.toContain("--dry-run up -d")
  expect(h.ran).toEqual(["proxy network", "build deno-base", "up -d db migrate api spa", "up -d"])
})

Deno.test("every read-only call has a deadline, and one that misses it still starts the project with one line logged", async () => {
  // The fake throws on a missed deadline, as the real host does.
  const h = host({}, { config: CONFIG, ps: row("api", "running"), dryRunTimesOut: true })
  expect(await runCompose(["up", "-d", "--build"], h)).toBe(0)
  expect(Object.keys(h.deadlines).length).toBeGreaterThan(3)
  for (const deadline of Object.values(h.deadlines)) expect(deadline).toBe(ASK_TIMEOUT_MS)
  expect(h.ran).toEqual(["proxy network", "build deno-base", PRODUCT, "up -d --build"])
  expect(h.errors).toEqual([])
  const lines = h.logs.filter((line) => line.includes("going on without it"))
  expect(lines).toHaveLength(1)
  expect(lines[0]).toContain("--dry-run up -d")
  expect(lines[0]).toContain("did not answer within 60 seconds")
})

Deno.test("a start that names a service, and any other command, asks the engine nothing first", async () => {
  for (const args of [["up", "-d", "grafana"], ["up", "-d", "--force-recreate"], ["ps"]]) {
    const h = host({}, { config: CONFIG, listening: [3000] })
    expect(await runCompose(args, h)).toBe(0)
    expect(h.asked).toEqual([])
    expect(h.probed).toEqual([])
    expect(h.ran.at(-1)).toBe(args.join(" "))
  }
})

Deno.test("a deploy with the files profile on starts Garage with the product; one without names no Garage", async () => {
  // The API's health check fails while Garage is down, so Garage cannot wait for the later stage.
  const services = { ...JSON.parse(CONFIG).services, garage: {} }
  const cases = [
    [JSON.stringify({ services }), "up -d --build db garage migrate api spa"],
    [CONFIG, "up -d --build db migrate api spa"],
  ]
  for (const [config, product] of cases) {
    const h = host({}, { config, ps: "" })
    expect(await runCompose(["up", "-d", "--build"], h)).toBe(0)
    expect(h.ran).toEqual(["proxy network", "build deno-base", product, "up -d --build"])
  }
})

Deno.test("with SPA=false a deploy starts the product without the SPA and keeps the SPA and its source map upload at no container", async () => {
  const base = host({}, { config: CONFIG, ps: "" })
  const h = { ...base, readEnv: () => Promise.resolve({ ...ENV, SPA: "false" }) }
  expect(await runCompose(["up", "-d", "--build"], h)).toBe(0)
  expect(base.ran).toEqual([
    "proxy network",
    "build deno-base",
    "up -d --build db migrate api",
    "up -d --build",
  ])
})

Deno.test("a start of the whole project without vapid.json exits 1 at once and names the task that makes it", async () => {
  const h = host({}, { config: CONFIG, ps: "", vapid: false })
  expect(await runCompose(["up", "-d"], h)).toBe(1)
  expect(h.asked).toEqual([])
  expect(h.ran).toEqual([])
  expect(h.errors.join("\n")).toContain("deno task vapid-key:create")
})

Deno.test("commands that start no whole project run without vapid.json", async () => {
  for (const args of [["down"], ["ps"], ["logs", "api"], ["up", "-d", "grafana"]]) {
    const h = host({}, { config: CONFIG, vapid: false })
    expect(await runCompose(args, h)).toBe(0)
    expect(h.errors).toEqual([])
    expect(h.ran.at(-1)).toBe(args.join(" "))
  }
})

Deno.test(`a staged deploy starts PgBouncer in the product step, not as an optional service`, async () => {
  const config = JSON.stringify({
    services: { db: {}, pgbouncer: {}, migrate: {}, api: {}, grafana: {} },
  })
  const h = host({}, { config, ps: `` })
  expect(await runCompose([`up`, `-d`, `--build`], h)).toBe(0)
  expect(h.ran).toEqual([
    `proxy network`,
    `build deno-base`,
    `up -d --build db pgbouncer migrate api`,
    `up -d --build`,
  ])
})

/** What `ps` prints once the start is done, with the API's state and health as given. */
const afterStart = (apiHealth?: string, optionalHealth = "healthy") =>
  [
    row("db", "running", 0, "healthy"),
    row("migrate", "exited"),
    row("api", "running", 0, apiHealth),
    row("spa", "running"),
    row("grafana", "running", 0, optionalHealth),
  ].join("\n")
const UP = ["up", "-d", "--build"]

Deno.test("a start whose API runs with no health check, or a healthy one, exits 0 without waiting", async () => {
  for (const health of [undefined, "", "healthy"]) {
    const h = host({}, { config: CONFIG, polls: [afterStart(health)] })
    expect(await runCompose(UP, h)).toBe(0)
    expect(h.slept).toEqual([])
    expect(h.errors).toEqual([])
  }
})

Deno.test("an API that is starting and then healthy exits 0 after one sleep", async () => {
  const h = host({}, { config: CONFIG, polls: [afterStart("starting"), afterStart("healthy")] })
  expect(await runCompose(UP, h)).toBe(0)
  expect(h.slept).toEqual([HEALTH_POLL_MS])
  expect(h.errors).toEqual([])
})

Deno.test("an API that is starting and then unhealthy exits 1 and names api (unhealthy)", async () => {
  const h = host({}, { config: CONFIG, polls: [afterStart("starting"), afterStart("unhealthy")] })
  expect(await runCompose(UP, h)).toBe(1)
  expect(h.slept).toEqual([HEALTH_POLL_MS])
  expect(h.errors.join("\n")).toContain("Not up: api (unhealthy).")
  expect(h.errors.join("\n")).toContain("deno task compose logs")
})

Deno.test("an API that is unhealthy at the first poll exits 1 at once", async () => {
  const h = host({}, { config: CONFIG, polls: [afterStart("unhealthy")] })
  expect(await runCompose(UP, h)).toBe(1)
  expect(h.slept).toEqual([])
  expect(h.errors.join("\n")).toContain("api (unhealthy)")
})

Deno.test("an API that is starting at every poll exits 1 after the most polls and names api (starting)", async () => {
  const h = host({}, { config: CONFIG, polls: [afterStart("starting")] })
  expect(await runCompose(UP, h)).toBe(1)
  expect(h.slept).toHaveLength(Math.ceil(HEALTH_WAIT_MS / HEALTH_POLL_MS) - 1)
  expect(h.errors.join("\n")).toContain("Not up: api (starting).")
})

Deno.test("a migrate that exited 0 beside a healthy API is up", async () => {
  const h = host({}, { config: CONFIG, polls: [afterStart("healthy")] })
  expect(await runCompose(UP, h)).toBe(0)
})

Deno.test("an optional service that is still starting is not waited for", async () => {
  const h = host({}, { config: CONFIG, polls: [afterStart("healthy", "starting")] })
  expect(await runCompose(UP, h)).toBe(0)
  expect(h.slept).toEqual([])
})

Deno.test("a ps that fails or prints junk at every poll exits 1 and says the health could not be read", async () => {
  for (const polls of [[undefined], ["NAME  STATUS"]]) {
    const h = host({}, { config: CONFIG, polls })
    expect(await runCompose(UP, h)).toBe(1)
    expect(h.slept).toHaveLength(Math.ceil(HEALTH_WAIT_MS / HEALTH_POLL_MS) - 1)
    expect(h.errors.join("\n")).toContain("could not be read")
  }
})

Deno.test("a ps that fails once and then shows a healthy API exits 0", async () => {
  const h = host({}, { config: CONFIG, polls: [undefined, afterStart("healthy")] })
  expect(await runCompose(UP, h)).toBe(0)
  expect(h.slept).toEqual([HEALTH_POLL_MS])
})

Deno.test("a start stops and removes running containers whose profile was removed", async () => {
  const stale = [
    row("db", "running", 0, "healthy"),
    row("mpa", "running", 0, "healthy"),
    row("admin", "restarting"),
    row("garage", "paused"),
    row("mpa", "running", 0, "healthy"),
    row("volumes-owner", "exited"),
    row("old-app", "dead"),
    row("errors-db", "created"),
  ].join("\n")
  const h = host({}, { config: CONFIG, ps: "", psAfter: stale })
  expect(await runCompose(UP, h)).toBe(0)
  expect(h.ran).toEqual([
    "proxy network",
    "build deno-base",
    PRODUCT,
    "up -d --build",
    "--profile * rm --stop --force mpa admin garage",
  ])
  expect(h.logs).toContain(
    "Stopped and removed services no longer in the plan: mpa, admin, garage.",
  )
})

Deno.test("a start with no running containers outside the plan runs no rm", async () => {
  const psAfter = [
    afterStart("healthy"),
    row("volumes-owner", "exited"),
    row("errors-db", "created"),
  ].join("\n")
  const h = host({}, { config: CONFIG, ps: "", psAfter })
  expect(await runCompose(UP, h)).toBe(0)
  expect(h.ran.some((line) => line.includes(" rm "))).toBe(false)
})

Deno.test("a failed rm of removed-profile containers logs the manual command and returns its exit code", async () => {
  const h = host({}, {
    config: CONFIG,
    ps: "",
    psAfter: row("mpa", "running", 0, "healthy"),
    exit: (line) => line === "--profile * rm --stop --force mpa" ? 9 : 0,
  })
  expect(await runCompose(UP, h)).toBe(9)
  expect(h.errors.join("\n")).toContain(
    "Could not stop services no longer in the plan (mpa). " +
      "Stop them by hand: deno task compose --profile '*' rm --stop --force mpa",
  )
})

Deno.test("a post-start container lookup failure skips cleanup and exits 0", async () => {
  for (const answers of [{ psAfterFails: true }, { psAfter: "NAME  STATUS" }]) {
    const h = host({}, { config: CONFIG, ps: "", ...answers })
    expect(await runCompose(UP, h)).toBe(0)
    expect(h.ran.some((line) => line.includes(" rm "))).toBe(false)
  }
})

Deno.test("a failed product start or health check runs no rm", async () => {
  const failedProduct = host({}, {
    config: CONFIG,
    ps: row("mpa", "running"),
    exit: (line) => line === PRODUCT ? 1 : 0,
  })
  expect(await runCompose(UP, failedProduct)).toBe(1)
  expect(failedProduct.ran.some((line) => line.includes(" rm "))).toBe(false)

  const unhealthy = host({}, {
    config: CONFIG,
    ps: row("mpa", "running"),
    polls: [afterStart("unhealthy")],
  })
  expect(await runCompose(UP, unhealthy)).toBe(1)
  expect(unhealthy.ran.some((line) => line.includes(" rm "))).toBe(false)
})
