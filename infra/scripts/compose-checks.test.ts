/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import {
  networksToRecreate,
  parseContainers,
  parseProject,
  portRefusal,
  portsToProbe,
  PRODUCT_SERVICES,
  servicesNotUp,
  servicesOutsidePlan,
  servicesStarting,
  startsWholeProject,
} from "./compose-checks.ts"

/** What `compose config --format json` prints for a project with two published ports. */
const CONFIG = JSON.stringify({
  name: "shop",
  services: {
    db: {
      ports: [{ mode: "ingress", host_ip: "127.0.0.1", target: 5432, published: "5432" }],
    },
    api: { depends_on: { db: { condition: "service_healthy" } } },
    grafana: {
      profiles: ["monitoring"],
      ports: [
        { host_ip: "127.0.0.1", target: 3000, published: "3000", protocol: "tcp" },
        { target: 4000, published: "4000", protocol: "udp" },
        { target: 5000, published: "5000-5010", protocol: "tcp" },
      ],
    },
  },
})
const RAW_CONFIG = JSON.stringify({
  services: {
    db: { ports: ["${DB_HOST_PORT:-127.0.0.1:${DB_PORT}}:5432"] },
    api: {},
    grafana: { ports: ["${GRAFANA_HOST_PORT:-127.0.0.1:3000}:3000", "4000:4000/udp"] },
  },
})

Deno.test("only a background start of the whole project is checked and staged", () => {
  expect(startsWholeProject(["up", "-d", "--build"])).toBe(true)
  expect(startsWholeProject(["up", "--detach", "--remove-orphans"])).toBe(true)
  // In the foreground the first step would never return.
  expect(startsWholeProject(["up", "--build"])).toBe(false)
  // A named service, or a flag whose meaning two steps would change, runs as one command.
  expect(startsWholeProject(["up", "-d", "grafana"])).toBe(false)
  expect(startsWholeProject(["up", "-d", "--force-recreate"])).toBe(false)
  expect(startsWholeProject(["ps", "-d"])).toBe(false)
})

Deno.test("the published TCP ports come from the Compose files, each with the variable that sets it", () => {
  expect(parseProject(CONFIG, RAW_CONFIG)).toEqual({
    services: ["db", "api", "grafana"],
    ports: [
      { service: "db", hostIp: "127.0.0.1", port: 5432, variable: "DB_HOST_PORT" },
      { service: "grafana", hostIp: "127.0.0.1", port: 3000, variable: "GRAFANA_HOST_PORT" },
    ],
  })
})

Deno.test("a port is still checked when its variable cannot be read, and binds every address when the file names none", () => {
  const config = JSON.stringify({
    services: { web: { ports: [{ target: 80, published: "8080" }] } },
  })
  expect(parseProject(config, "not json")?.ports).toEqual([
    { service: "web", hostIp: "0.0.0.0", port: 8080 },
  ])
})

Deno.test("a project Compose did not describe is not read at all", () => {
  expect(parseProject(undefined)).toBeUndefined()
  expect(parseProject("usage: podman-compose config")).toBeUndefined()
  expect(parseProject("[]")).toBeUndefined()
  expect(parseProject("{}")).toBeUndefined()
})

const ROW = (service: string, state: string, port = 0, exitCode = 0, health?: string) =>
  JSON.stringify({
    Service: service,
    State: state,
    ExitCode: exitCode,
    ...(health === undefined ? {} : { Health: health }),
    Publishers: [{ URL: "127.0.0.1", TargetPort: 1, PublishedPort: port, Protocol: "tcp" }],
  })

Deno.test("the project's containers are read from one JSON object per line or from one array", () => {
  const expected = [
    { service: "db", state: "running", exitCode: 0, ports: [5432], health: "healthy" },
    { service: "migrate", state: "exited", exitCode: 0, ports: [], health: "" },
  ]
  const rows = [ROW("db", "running", 5432, 0, "healthy"), ROW("migrate", "exited")]
  expect(parseContainers(rows.join("\n") + "\n")).toEqual(expected)
  expect(parseContainers(`[${rows.join(",")}]`)).toEqual(expected)
  expect(parseContainers("")).toEqual([])
  expect(parseContainers(undefined)).toBeUndefined()
  expect(parseContainers("NAME  IMAGE  STATUS")).toBeUndefined()
  expect(parseContainers(`{"Name":"shop-db"}`)).toBeUndefined()
})

Deno.test("a port held by this project's own running container is not probed; a port of its stopped container is", () => {
  const ports = parseProject(CONFIG, RAW_CONFIG)!.ports
  const containers = parseContainers(
    [ROW("db", "running", 5432), ROW("grafana", "exited", 3000)].join("\n"),
  )!
  expect(portsToProbe(ports, containers).map((port) => port.port)).toEqual([3000])
  expect(portsToProbe(ports, []).map((port) => port.port)).toEqual([5432, 3000])
})

Deno.test("the refusal names each taken port, the variable to change, and says nothing was touched", () => {
  const message = portRefusal([
    { service: "grafana", hostIp: "127.0.0.1", port: 3000, variable: "GRAFANA_HOST_PORT" },
    { service: "web", hostIp: "0.0.0.0", port: 8080 },
  ], "./infra/envs/.env")
  expect(message).toContain("127.0.0.1:3000 (service grafana): set GRAFANA_HOST_PORT")
  expect(message).toContain("0.0.0.0:8080 (service web): free it")
  expect(message).toContain("No container was created, stopped or started")
})

Deno.test("a network Compose would remove is found in a dry run; one it only creates is not", () => {
  // Compose 5.5.1, with the changed definition.
  const recreate = [
    " Container shop-api Stopping ",
    " Network shop_default Removing ",
    " Network shop_default Removed ",
    " Network shop_default Creating ",
    " Network shop_default Created ",
    " Container shop-api Recreate ",
  ].join("\n")
  expect(networksToRecreate(recreate)).toEqual(["shop_default"])
  // Older Compose versions prefix every line of a dry run (their documented format, not run here).
  expect(networksToRecreate("DRY-RUN MODE -  Network shop_default  Removed\n")).toEqual([
    "shop_default",
  ])
  // A fresh machine, and a machine where nothing changed.
  expect(networksToRecreate(" Network shop_default Creating \n Network shop_default Created \n"))
    .toEqual([])
  expect(networksToRecreate(" Container shop-api Running \n Container shop-db Removed \n"))
    .toEqual([])
})

Deno.test("a service is not up when it has no container or one that is not running; a one-shot that finished well is up", () => {
  const containers = parseContainers(
    [
      ROW("api", "running"),
      ROW("migrate", "exited"),
      ROW("grafana", "created"),
      ROW("kv", "exited", 0, 127),
    ].join("\n"),
  )!
  expect(servicesNotUp(["api", "migrate", "grafana", "kv", "vector"], containers)).toEqual([
    "grafana (created)",
    "kv (exited)",
    "vector (no container)",
  ])
})

Deno.test("a stopped product service is not up after exit code 0; migrate and an optional one-shot are", () => {
  const containers = parseContainers(
    [ROW("mpa", "exited"), ROW("migrate", "exited"), ROW("sourcemaps", "exited")].join("\n"),
  )!
  expect(servicesNotUp(["mpa", "migrate", "sourcemaps"], containers)).toEqual(["mpa (exited)"])
})

Deno.test("a running service with a failing or unfinished health check is not up, and its health is named", () => {
  const containers = parseContainers(
    [
      ROW("api", "running", 0, 0, "unhealthy"),
      ROW("worker", "running", 0, 0, "starting"),
      ROW("spa", "running", 0, 0, "healthy"),
      ROW("kv", "running"),
    ].join("\n"),
  )!
  expect(servicesNotUp(["api", "worker", "spa", "kv"], containers)).toEqual([
    "api (unhealthy)",
    "worker (starting)",
  ])
})

Deno.test("a container whose output has no Health reads as having no health check", () => {
  expect(parseContainers(ROW("api", "running"))![0].health).toBe("")
})

Deno.test("only the asked services with a running container still starting are waited for", () => {
  const containers = parseContainers(
    [
      ROW("api", "running", 0, 0, "starting"),
      ROW("backup", "running", 0, 0, "starting"),
      ROW("spa", "running", 0, 0, "healthy"),
      ROW("worker", "created", 0, 0, "starting"),
    ].join("\n"),
  )!
  expect(servicesStarting(["api", "spa", "worker"], containers)).toEqual(["api"])
})

Deno.test("every product service is a service of the shared Compose file", async () => {
  // A renamed service would silently become optional and start after the monitoring.
  const file = await Deno.readTextFile(
    new URL("../compose/compose.shared.yml", import.meta.url),
  )
  const services = [...file.matchAll(/^ {2}([a-z0-9-]+):$/gm)].map((match) => match[1])
  expect(services.length).toBeGreaterThan(PRODUCT_SERVICES.length)
  for (const service of PRODUCT_SERVICES) expect(services).toContain(service)
})

Deno.test("Garage is a product service, so a first deploy with files on starts it before the API must be healthy", () => {
  expect(PRODUCT_SERVICES).toContain("garage")
})

Deno.test(`PgBouncer is a product service, started after db and before api and worker`, () => {
  const db = PRODUCT_SERVICES.indexOf(`db`)
  const pgbouncer = PRODUCT_SERVICES.indexOf(`pgbouncer`)
  const api = PRODUCT_SERVICES.indexOf(`api`)
  const worker = PRODUCT_SERVICES.indexOf(`worker`)
  const message =
    `infra/scripts/compose-checks.ts: list "pgbouncer" in PRODUCT_SERVICES after "db" and before "api" and "worker"`
  expect(pgbouncer, message).toBeGreaterThan(db)
  expect(pgbouncer, message).toBeLessThan(api)
  expect(pgbouncer, message).toBeLessThan(worker)
})

Deno.test("servicesOutsidePlan returns active containers outside planned in first-seen order", () => {
  const containers = parseContainers(
    [
      ROW("db", "running"),
      ROW("mpa", "running"),
      ROW("admin", "restarting"),
      ROW("garage", "paused"),
      ROW("mpa", "running"),
      ROW("volumes-owner", "exited"),
      ROW("old", "dead"),
      ROW("errors-db", "created"),
    ].join("\n"),
  )!
  expect(servicesOutsidePlan(["db", "api"], containers)).toEqual(["mpa", "admin", "garage"])
  expect(servicesOutsidePlan(["db", "api"], [])).toEqual([])
  expect(servicesOutsidePlan([], containers)).toEqual(["db", "mpa", "admin", "garage"])
})
