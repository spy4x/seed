/// <reference lib="deno.ns" />
/**
 * Holds `infra/compose/compose.shared.yml` to the deploy's migration order: the one-shot `migrate`
 * service applies pending migrations, and every other service built from the API's Dockerfile
 * (the API, the worker) starts only after it exits with 0. Without that order a deploy with a new
 * migration serves traffic on the old schema (spy4x/template#113). It also holds every
 * long-running service to a restart policy, so a reboot brings it back, and to a start order that
 * works for a subset of services too: `docker compose up -d api` brings up what the API needs
 * first (spy4x/seed#338). Only this file is read: an override file that changes these services
 * with `!reset` or `!override` is not covered.
 */

import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"
import { parse } from "@std/yaml"
import { PRODUCT_SERVICES } from "../infra/scripts/compose-checks.ts"
import { VIDEO_SEND_BUDGET_MS } from "../libs/server/blog/blog-video-send-job.ts"

const COMPOSE = fromFileUrl(new URL("../infra/compose/compose.shared.yml", import.meta.url))
const APP_DOCKERFILE = "apps/api/dockerfile"

interface ComposeService {
  healthcheck?: { test?: string[] }
  build?: { dockerfile?: string }
  command?: string[]
  restart?: string
  profiles?: string[]
  depends_on?: Record<string, { condition?: string }>
  environment?: string[] | Record<string, string>
  stop_grace_period?: string
}

async function services(): Promise<Record<string, ComposeService>> {
  const compose = parse(await Deno.readTextFile(COMPOSE)) as {
    services?: Record<string, ComposeService>
  }
  if (!compose.services) throw new Error(`${COMPOSE} has no services`)
  return compose.services
}

Deno.test("the migrate service applies migrations once, after the database is healthy", async () => {
  const migrate = (await services()).migrate
  expect(migrate?.command).toEqual(["deno", "task", "db:migrate"])
  expect(migrate?.restart).toBe("no")
  expect(migrate?.depends_on?.db?.condition).toBe("service_healthy")
})

Deno.test("the staged check treats the existing project network as external", async () => {
  const path = new URL("../infra/compose/compose.check-migrations.yml", import.meta.url)
  expect(parse(await Deno.readTextFile(path))).toEqual({
    networks: { default: { external: true, name: "${PROJECT}_default" } },
  })
})

Deno.test("the reviewed rollback override sets approval on migrate alone", async () => {
  const override = await composeFile("compose.rollback.yml")
  expect(override).toEqual({ migrate: { environment: ["MIGRATION_ROLLBACK=reviewed"] } })
  expect(JSON.stringify((await services()).migrate.environment)).not.toContain("MIGRATION_ROLLBACK")
})

Deno.test("every app service starts only after the migrations succeed", async () => {
  const apps = Object.entries(await services()).filter(([name, service]) =>
    name !== "migrate" && service.build?.dockerfile === APP_DOCKERFILE
  )
  expect(apps.map(([name]) => name).sort()).toEqual(["api", "worker"])
  for (const [name, service] of apps) {
    expect(
      { name, condition: service.depends_on?.migrate?.condition },
      `An app service starts only after the migrations succeed (tests/compose-migrate.test.ts); give the service below depends_on: migrate: condition: service_completed_successfully in infra/compose/compose.shared.yml.`,
    ).toEqual({
      name,
      condition: "service_completed_successfully",
    })
  }
})

Deno.test("the database counts as healthy only once it accepts TCP connections", async () => {
  // Without -h, pg_isready asks initdb's temporary socket-only server, which says ready and then
  // shuts down, so a migrate that starts on that answer fails (docs/handoff.md trap 3).
  const test = (await services()).db?.healthcheck?.test
  expect(
    test?.slice(0, 4),
    `The database's healthcheck must ask over TCP (docs/handoff.md, trap 3); start the db service's healthcheck test with CMD pg_isready -h 127.0.0.1.`,
  ).toEqual(["CMD", "pg_isready", "-h", "127.0.0.1"])
})

Deno.test("every long-running service starts again after a reboot", async () => {
  // A service without a restart policy stays Exited after a host reboot or a Docker restart, as
  // the Postgres exporter did (spy4x/seed#560). The one-shots (migrate, and errors-db, which makes
  // GlitchTip's database) and the never-started base image are the only exceptions.
  const missing = Object.entries(await services())
    .filter(([name, service]) =>
      ![`migrate`, `errors-db`].includes(name) && !service.profiles?.includes(`donotstart`) &&
      service.restart !== `unless-stopped`
    )
    .map(([name]) => name)
  expect(
    missing,
    `Every long-running service starts again after a reboot (tests/compose-migrate.test.ts); give each service below restart: unless-stopped in infra/compose/compose.shared.yml.`,
  ).toEqual([])
})

Deno.test(`every service that talks to Valkey waits until it is healthy`, async () => {
  const all = await services()
  expect(all.kv?.healthcheck?.test).toBeDefined()
  // A client names the container `${PROJECT}-kv` as a host (`KV_HOSTNAME`, GlitchTip's
  // `VALKEY_HOST`). An environment may be a list or a map.
  const clients = Object.entries(all).filter(([name, service]) => {
    const env = service.environment
    const lines = Array.isArray(env)
      ? env
      : Object.entries(env ?? {}).map(([key, value]) => `${key}=${value}`)
    return name !== `kv` && lines.some((line) => /=\$\{PROJECT\}-kv$/.test(line))
  })
  expect(clients.map(([name]) => name).sort()).toEqual([`api`, `errors`])
  for (const [name, service] of clients) {
    expect({ name, condition: service.depends_on?.kv?.condition }).toEqual({
      name,
      condition: `service_healthy`,
    })
  }
})

Deno.test(`every service a product service depends on is a product service too`, async () => {
  // The staged start brings the product up first; a dependency left out of the list would be
  // started by Compose anyway, but a reader of the list would not know the product needs it.
  const all = await services()
  const missing = PRODUCT_SERVICES.flatMap((name) =>
    Object.keys(all[name]?.depends_on ?? {}).filter((dep) => !PRODUCT_SERVICES.includes(dep))
      .map((dep) => `${name} → ${dep}`)
  )
  expect(missing).toEqual([])
})

Deno.test(`the database gets longer than the default 10 seconds to shut down`, async () => {
  // Compose kills a container 10 s after asking it to stop. A deploy that recreates the database
  // with a large shared_buffers can need longer for its shutdown checkpoint.
  const grace = (await services()).db?.stop_grace_period
  expect(grace).toMatch(/^\d+s$/)
  expect(Number(grace?.slice(0, -1))).toBeGreaterThanOrEqual(60)
})

Deno.test(`the worker's stop grace is longer than a whole video send, in both compose files`, async () => {
  for (const name of [`compose.shared.yml`, `compose.images.yml`]) {
    const grace = (await composeFile(name)).worker?.stop_grace_period
    expect(grace, name).toMatch(/^\d+s$/)
    expect(
      Number(grace?.slice(0, -1)),
      `raise the worker's stop_grace_period in ${name} above VIDEO_SEND_BUDGET_MS`,
    ).toBeGreaterThan(VIDEO_SEND_BUDGET_MS / 1000)
  }
})

const SOURCE_SERVICES = [`migrate`, `api`, `worker`, `spa`]
const SOURCE_TARGETS = [`/app/apps`, `/app/libs`, `/app/i18n`, `/app/deno.jsonc`, `/app/deno.lock`]

/** The container paths a service's `volumes` mount, in compose's short and long forms. */
function targets(service: { volumes?: (string | { target: string })[] } | undefined): string[] {
  return (service?.volumes ?? []).map((v) => typeof v === `string` ? v.split(`:`)[1] : v.target)
}

async function composeFile(name: string) {
  const path = fromFileUrl(new URL(`../infra/compose/${name}`, import.meta.url))
  return (parse(await Deno.readTextFile(path)) as {
    services: Record<
      string,
      { volumes?: (string | { target: string })[]; stop_grace_period?: string }
    >
  }).services
}

Deno.test(`production runs the code in the image, not mounted host source`, async () => {
  // A deploy copies new files to the server before it migrates, so a mounted checkout would run
  // new code on the old schema after a stopped deploy (spy4x/seed#2159).
  const shared = await composeFile(`compose.shared.yml`)
  for (const name of SOURCE_SERVICES) {
    expect(shared[name], name).toBeDefined()
    expect(
      targets(shared[name]).filter((target) => SOURCE_TARGETS.includes(target)),
      `${name} mounts source in compose.shared.yml; mount it in compose.dev.yml only`,
    ).toEqual([])
  }
})

Deno.test(`development mounts the source into every service that runs it`, async () => {
  const dev = await composeFile(`compose.dev.yml`)
  for (const name of SOURCE_SERVICES) {
    const wanted = SOURCE_TARGETS.filter((target) => name === `spa` || target !== `/app/i18n`)
    expect(targets(dev[name]).sort(), name).toEqual(wanted.sort())
  }
})

Deno.test(`the worker sets NOTES once`, async () => {
  const environment = (await services()).worker?.environment
  const names = (Array.isArray(environment) ? environment : []).map((line) => line.split(`=`)[0])
  expect(names.filter((name) => name === `NOTES`)).toEqual([`NOTES`])
})
