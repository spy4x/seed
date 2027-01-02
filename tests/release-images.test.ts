/// <reference lib="deno.ns" />
/**
 * Holds `.woodpecker/release.yml` to the images production runs: every image that
 * `infra/compose/compose.shared.yml` with `compose.prod.yml` over it builds for the must-haves, the
 * website and the admin app is also built and published by a release, so a server can pull them all
 * and build none (https://github.com/spy4x/seed/issues/705). The build steps run the Dockerfiles'
 * own commands, so none of them may hold a secret.
 */

import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"
import { join } from "@std/path/posix"
import { parse } from "@std/yaml"

const ROOT = new URL("../", import.meta.url)
const COMPOSE_DIR = `infra/compose`
const RELEASE = `.woodpecker/release.yml`

/** Services in a profile whose image a release publishes too. */
const PROFILED = [`admin`, `mpa`]
/** Runs a stage of the SPA's Dockerfile that a release skips on purpose (docs/stack.md, "Source maps"). */
const UNPUBLISHED = [`sourcemaps`]

interface Service {
  build?: { context: string; dockerfile?: string }
  profiles?: string[]
}

interface Step {
  depends_on?: string[]
  environment?: Record<string, unknown>
  commands?: string[]
}

async function readYaml<T>(path: string): Promise<T> {
  return parse(await Deno.readTextFile(fromFileUrl(new URL(path, ROOT)))) as T
}

/** The Dockerfile, as a repository path, of each service whose image a release must publish. */
async function composeDockerfiles(): Promise<Record<string, string>> {
  const merged: Record<string, Service> = {}
  for (const file of [`compose.shared.yml`, `compose.prod.yml`]) {
    const { services } = await readYaml<{ services: Record<string, Service> }>(
      `${COMPOSE_DIR}/${file}`,
    )
    for (const [name, service] of Object.entries(services)) {
      const build = service.build && { ...merged[name]?.build, ...service.build }
      merged[name] = { ...merged[name], ...service, ...(build && { build }) }
    }
  }
  const dockerfiles: Record<string, string> = {}
  for (const [name, { build, profiles }] of Object.entries(merged)) {
    if (!build || UNPUBLISHED.includes(name) || (profiles && !PROFILED.includes(name))) continue
    dockerfiles[name] = join(COMPOSE_DIR, build.context, build.dockerfile ?? `Dockerfile`)
  }
  return dockerfiles
}

/** The steps of the release pipeline whose name starts with `prefix`. */
async function releaseSteps(prefix: string): Promise<[string, Step][]> {
  const { steps } = await readYaml<{ steps: Record<string, Step> }>(RELEASE)
  return Object.entries(steps).filter(([name]) => name.startsWith(prefix))
}

/** The Dockerfile a build step gives kaniko, as a repository path. */
function stepDockerfile(step: Step): string | undefined {
  return /--dockerfile (\S+)/.exec(step.commands?.join(`\n`) ?? ``)?.[1]
}

Deno.test("a release builds and publishes the image of every service production builds", async () => {
  const dockerfiles = await composeDockerfiles()
  expect(
    Object.keys(dockerfiles).sort(),
    `A release publishes the image of every service below (tests/release-images.test.ts); for a new service with a build, publish its image in ${RELEASE} and add it to this list.`,
  ).toEqual([`admin`, `api`, `db`, `migrate`, `mpa`, `spa`, `worker`])

  const builds = await releaseSteps(`build-`)
  const publishes = await releaseSteps(`publish-`)
  for (const [service, dockerfile] of Object.entries(dockerfiles)) {
    const build = builds.find(([, step]) => stepDockerfile(step) === dockerfile)
    expect(
      { service, built: build !== undefined },
      `A release builds the image of every service production builds (tests/release-images.test.ts); add a build-* step for ${dockerfile} to ${RELEASE}.`,
    ).toEqual({ service, built: true })
    const [buildName, { environment }] = build!
    const published = publishes.some(([, step]) =>
      step.depends_on?.includes(buildName) && step.environment?.NAME === environment?.NAME &&
      step.commands?.some((command) => command.includes(`crane push`))
    )
    expect(
      { service, published },
      `A release publishes every image it builds (tests/release-images.test.ts); add a publish-* step to ${RELEASE} that depends on ${buildName}, has its NAME and runs crane push.`,
    ).toEqual({ service, published: true })
  }
})

Deno.test("a release refuses linked libraries before any other step, with no secret", async () => {
  const steps = Object.fromEntries(await releaseSteps(``))
  const { "released-libraries": check, ...rest } = steps
  expect(check?.commands, `Refuse linked libraries first in ${RELEASE}.`)
    .toEqual([`sh infra/scripts/linked.sh release`])
  expect(check.depends_on, `Let nothing delay released-libraries in ${RELEASE}.`).toEqual([])
  expect(JSON.stringify(check)).not.toContain(`from_secret`)
  const waits = (name: string): boolean =>
    name === `released-libraries` || (steps[name].depends_on ?? []).some(waits)
  for (const name of Object.keys(rest)) {
    expect(
      { name, waits: waits(name) },
      `A tag must not build or publish linked libraries: make ${name} in ${RELEASE} wait for released-libraries.`,
    ).toEqual({ name, waits: true })
  }
})

Deno.test("no build step of a release holds a secret", async () => {
  const builds = await releaseSteps(`build-`)
  expect(builds.length).toBeGreaterThan(0)
  for (const [name, step] of builds) {
    expect(
      { step: name, secret: JSON.stringify(step).includes(`from_secret`) },
      `A build step runs the Dockerfile's own commands, so it holds no secret (tests/release-images.test.ts); move the from_secret entry of ${name} in ${RELEASE} to its publish-* step.`,
    ).toEqual({ step: name, secret: false })
  }
})

Deno.test("the release guard configures hourly gate env and holds no secret", async () => {
  const steps = Object.fromEntries(await releaseSteps(``))
  const guard = steps.guard
  expect(guard, `Missing guard step in ${RELEASE}.`).toBeDefined()
  expect(JSON.stringify(guard)).not.toContain(`from_secret`)
  expect(guard.environment).toMatchObject({
    HOURLY_GITHUB_REPO: `spy4x/seed`,
    HOURLY_WOODPECKER_REPO_ID: `15`,
    HOURLY_WOODPECKER_URL: `https://ci.antonshubin.com`,
    HOURLY_WORKFLOW_SHARDS: `{}`,
  })
})
