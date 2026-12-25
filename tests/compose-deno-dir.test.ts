/// <reference lib="deno.ns" />
/**
 * Holds every service in `infra/compose/compose.shared.yml` to the Deno cache its image already
 * holds. `Dockerfile.base` runs `deno install --frozen` into the image's `DENO_DIR` (`/deno-dir`)
 * and hands it to user 1000, so a container that sets its own `DENO_DIR` starts on an empty cache
 * and downloads every JSR and npm package again on each start (spy4x/seed#947).
 *
 * It also holds every service there and in `compose.dev.yml` that mounts the checkout's
 * `deno.jsonc` to mount `deno.lock` too, at `/app/deno.lock`. The lock is frozen, so a container
 * that reads a new `deno.jsonc` beside its image's old lock exits instead of starting
 * (spy4x/seed#1735).
 */

import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"
import { parse } from "@std/yaml"

const COMPOSE_DIR = new URL("../infra/compose/", import.meta.url)
const COMPOSE = fromFileUrl(new URL("compose.shared.yml", COMPOSE_DIR))

type Environment = string[] | Record<string, unknown>

/** The names a service's `environment` sets, in either of compose's two forms. */
function names(environment: Environment | undefined): string[] {
  if (!environment) return []
  if (Array.isArray(environment)) return environment.map((entry) => entry.split(`=`)[0])
  return Object.keys(environment)
}

Deno.test("no compose service overrides the image's prefilled Deno cache", async () => {
  const compose = parse(await Deno.readTextFile(COMPOSE)) as {
    services?: Record<string, { environment?: Environment }>
  }
  const services = Object.entries(compose.services ?? {})
  // The services that run Deno from the base image; an empty or renamed list fails here instead of
  // passing with nothing checked.
  expect(services.map(([name]) => name)).toEqual(
    expect.arrayContaining([`migrate`, `api`, `worker`, `spa`]),
  )
  const overrides = services
    .filter(([, service]) => names(service.environment).includes(`DENO_DIR`))
    .map(([name]) => name)
  expect(
    overrides,
    `A service runs on the Deno cache its image already holds (tests/compose-deno-dir.test.ts); remove DENO_DIR from the environment of each service below in infra/compose/compose.shared.yml.`,
  ).toEqual([])
})

type Volume = string | { source?: string; target?: string }

Deno.test("every compose service that mounts deno.jsonc also mounts deno.lock", async () => {
  const found: string[] = []
  const unlocked: string[] = []
  for (const file of [`compose.shared.yml`, `compose.dev.yml`]) {
    const compose = parse(await Deno.readTextFile(new URL(file, COMPOSE_DIR))) as {
      services?: Record<string, { volumes?: Volume[] }>
    }
    for (const [name, service] of Object.entries(compose.services ?? {})) {
      const mounts = (service.volumes ?? []).map((volume) => {
        const [source, target] = typeof volume === `string`
          ? volume.split(`:`)
          : [volume.source, volume.target]
        return { source, target }
      })
      if (!mounts.some(({ source }) => source === `../../deno.jsonc`)) continue
      found.push(name)
      const locked = mounts.some(({ source, target }) =>
        source === `../../deno.lock` && target === `/app/deno.lock`
      )
      if (!locked) unlocked.push(`${file}: ${name}`)
    }
  }
  // An empty or renamed list fails here instead of passing with nothing checked.
  expect(found).toEqual(expect.arrayContaining([`migrate`, `api`, `worker`, `spa`, `admin`]))
  expect(
    unlocked,
    `deno.lock is frozen, so a service that reads the checkout's deno.jsonc needs the lock beside it (tests/compose-deno-dir.test.ts); add "- ../../deno.lock:/app/deno.lock:z" after the deno.jsonc mount of each service below in infra/compose.`,
  ).toEqual([])
})
