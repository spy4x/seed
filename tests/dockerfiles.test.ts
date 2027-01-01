/// <reference lib="deno.ns" />
/**
 * Holds every Dockerfile of the repository to its rules.
 *
 * Every Deno image starts from the base image: an `ARG BASE_IMAGE` and a `FROM ${BASE_IMAGE}`. The
 * Node and Bun images and the few that start from another public image are listed by name, so a
 * new Dockerfile either uses the base image or joins a list on purpose.
 *
 * Every `FROM` names the registry its image comes from (`docker.io/denoland/deno:…`). A short name
 * such as `denoland/deno` is looked up in whatever registries the builder is set up to search, so
 * the same file can pull a different image on another machine. A `FROM ${BASE_IMAGE}` is judged by
 * the default of its build argument; a caller that passes another value answers for that value.
 * The base image is built on the machine itself. Its default name starts with `localhost/`: Podman
 * reads that as a locally built image, and Docker as a registry on this machine, so a build run by
 * hand with the default fails there instead of asking Docker Hub for a stranger's image. Compose,
 * the release pipeline and the e2e scripts all pass `BASE_IMAGE`.
 *
 * Every `deno install` and `deno cache` runs with `--frozen`, so an image build fails when
 * `deno.lock` does not match `deno.jsonc` instead of resolving versions CI never tested, and tries
 * three times, waiting 10 and then 30 seconds, so one dropped JSR or npm download does not fail
 * the build, with every attempt keeping `--frozen`.
 *
 * `deno bundle` downloads esbuild on first use, and `deno.lock` does not list it, so the install
 * cannot fetch it. Every image whose build bundles fetches it first, in a step of three attempts.
 *
 * Every `apk add` tries three times, waiting 10 and then 30 seconds, so one transient DNS or
 * Alpine mirror drop does not fail the build.
 *
 * Each of those attempts starts with `timeout 300`, so a download that hangs ends after five
 * minutes and the next attempt runs. The Woodpecker pipelines' `deno install` and `deno cache`
 * lines follow the same rule, and the Android step also fetches the Gradle distribution that way
 * before its build.
 *
 * An image from the base image copies from the build context with `--chown=1000:1000`, so uid 1000
 * can read the files whatever umask the checkout was made under.
 *
 * These tests read the Dockerfiles and the pipelines and pin those lines; they do not run them.
 */

import { namesRegistry } from "./image-registry.ts"
import { instructions } from "./dockerfile-instructions.ts"
import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"
import { isSkipped } from "../infra/scripts/skipped-paths.ts"
import { parse } from "@std/yaml"

const ROOT = fromFileUrl(new URL("../", import.meta.url))

/** A file name that is a Dockerfile: `Dockerfile`, `dockerfile.prod`, `Dockerfile.base`, `api.Dockerfile`. */
export function isDockerfile(name: string): boolean {
  return /^dockerfile(\..+)?$/i.test(name) || /\.dockerfile$/i.test(name)
}

/** Every Dockerfile under `directory`, as its path from the root. */
async function dockerfiles(directory = ""): Promise<string[]> {
  const found: string[] = []
  for await (const entry of Deno.readDir(`${ROOT}${directory}`)) {
    const path = `${directory}${entry.name}`
    if (entry.isDirectory) {
      if (isSkipped(path)) continue
      found.push(...await dockerfiles(`${path}/`))
    } else if (entry.isFile && isDockerfile(entry.name)) found.push(path)
  }
  return found.sort()
}

/** Puts the defaults of the `ARG` lines read so far into `${NAME}` and `$NAME`; an unknown name stays. */
function expand(text: string, defaults: Map<string, string>): string {
  return text.replace(
    /\$\{(\w+)\}|\$(\w+)/g,
    (whole, braced, bare) => defaults.get(braced ?? bare) ?? whole,
  )
}

/**
 * The image of every `FROM` that does not name a registry, as the Dockerfile wrote it. A registry
 * is a first path part that is a host: it holds a dot or a port, or is `localhost`. `scratch` and
 * an earlier stage of the same file are no images. A build argument counts with its default, and
 * one without a default names nothing.
 */
export function imagesWithoutRegistry(dockerfile: string): string[] {
  const defaults = new Map<string, string>()
  const stages = new Set<string>()
  const short: string[] = []
  for (const line of instructions(dockerfile)) {
    const arg = /^ARG\s+(\w+)(?:=(.*))?$/i.exec(line)
    if (arg) {
      if (arg[2] !== undefined) defaults.set(arg[1], expand(arg[2].replace(/^"|"$/g, ""), defaults))
      continue
    }
    const from = /^FROM\s+(?:--\S+\s+)*(\S+)(?:\s+AS\s+(\S+))?/i.exec(line)
    if (!from) continue
    const image = expand(from[1], defaults)
    if (!namesRegistry(image) && image !== "scratch" && !stages.has(image.toLowerCase())) {
      short.push(from[1])
    }
    if (from[2]) stages.add(from[2].toLowerCase())
  }
  return short
}

/** Every `deno install`, `deno i` and `deno cache` command that does not run with `--frozen`. */
export function unfrozenInstalls(dockerfile: string): string[] {
  return instructions(dockerfile)
    .filter((line) => /^RUN\s/i.test(line))
    .flatMap((line) => line.replace(/^RUN\s+/i, "").split(/&&|\|\||;|\|/))
    .map((command) => command.trim().replace(/\s+/g, " "))
    .filter((command) => /\bdeno\s+(install|i|cache)\b/.test(command))
    .filter((command) => !/\s--frozen(=true)?(\s|$)/.test(command))
}

/** Every `deno install`, `deno i` and `deno cache` command, frozen or not. */
function installs(dockerfile: string): string[] {
  return instructions(dockerfile).filter((line) =>
    /^RUN\s.*\bdeno\s+(install|i|cache)\b/i.test(line)
  )
}

/**
 * Every `RUN` instruction that contains `command` without running that single command and retrying
 * it twice (three attempts, waiting 10 and then 30 seconds, with the same command on each attempt).
 */
function unretriedCommands(dockerfile: string, command: RegExp, startsWith: RegExp): string[] {
  const bad: string[] = []
  for (const raw of instructions(dockerfile)) {
    if (!/^RUN\s/i.test(raw) || !command.test(raw)) continue
    const line = raw.replace(/^RUN\s+/i, ``).replace(/\s+/g, ` `)
    const match =
      /^(.+?)\s*\|\|\s*\{\s*sleep 10;\s*(.+?);\s*\}\s*\|\|\s*\{\s*sleep 30;\s*(.+?);\s*\}$/
        .exec(line)
    if (
      !match || !startsWith.test(match[1]) || /[;|&]/.test(match[1]) ||
      match[1] !== match[2] || match[1] !== match[3]
    ) {
      bad.push(line)
    }
  }
  return bad
}

/**
 * Every `RUN` instruction that calls `deno install`, `deno i` or `deno cache` without retrying it
 * twice (three attempts, waiting 10 and then 30 seconds, with the same command on each attempt,
 * each starting with `timeout 300`).
 */
export function unretriedInstalls(dockerfile: string): string[] {
  return unretriedCommands(
    dockerfile,
    /\bdeno\s+(install|i|cache)\b/,
    /^timeout 300 deno\s+(install|i|cache)\b/,
  )
}

/**
 * Every `RUN` instruction that calls `apk add` without retrying it twice (three attempts, waiting
 * 10 and then 30 seconds, with the same `apk add` command on each attempt, each starting with
 * `timeout 300`).
 */
export function unretriedApkAdds(dockerfile: string): string[] {
  return unretriedCommands(dockerfile, /\bapk\s+add\b/, /^timeout 300 apk\s+add\b/)
}

const read = (path: string) => Deno.readTextFile(`${ROOT}${path}`)

Deno.test("every Dockerfile of the repository is found, in any letter case", async () => {
  // A wrong root or a walk that skips too much must not pass by checking fewer files.
  expect(await dockerfiles()).toEqual(expect.arrayContaining([
    "Dockerfile.base",
    "apps/api/dockerfile",
    "apps/api/dockerfile.bun",
    "apps/api/dockerfile.node",
    "apps/mpa/dockerfile.bun",
    "apps/mpa/dockerfile.node",
    "apps/mpa/dockerfile.prod",
    "apps/spa/dockerfile.dev",
    "apps/spa/dockerfile.prod",
  ]))
  expect(
    ["Dockerfile", "dockerfile", "DOCKERFILE.base", "dockerfile.prod", "api.Dockerfile"].filter(
      (name) => !isDockerfile(name),
    ),
  ).toEqual([])
  expect(["dockerfiles.test.ts", "dockerfile-base.test.ts", ".dockerignore"].filter(isDockerfile))
    .toEqual([])
})

Deno.test("every FROM in every Dockerfile names its registry", async () => {
  const short: string[] = []
  for (const path of await dockerfiles()) {
    short.push(...imagesWithoutRegistry(await read(path)).map((image) => `${path}: FROM ${image}`))
  }
  expect(
    short,
    `Every FROM names its registry, so every machine pulls the same image (tests/dockerfiles.test.ts); prefix each image below with its registry, such as docker.io/.`,
  ).toEqual([])
})

Deno.test("every deno install and deno cache runs with --frozen, and each image's install tries three times", async () => {
  const unfrozen: string[] = []
  for (const path of await dockerfiles()) {
    unfrozen.push(...unfrozenInstalls(await read(path)).map((command) => `${path}: ${command}`))
  }
  expect(
    unfrozen,
    `Every deno install and deno cache in a Dockerfile runs with --frozen, so a build never rewrites deno.lock (tests/dockerfiles.test.ts); add --frozen to each command below.`,
  ).toEqual([])
  const retried =
    `An image installs its dependencies in three attempts, so one dropped download fails no build (tests/dockerfiles.test.ts); make its one install the command RETRIED_INSTALL in that file names.`
  // The base image installs the dependencies: with that line gone, nothing above would be checked.
  expect(installs(await read("Dockerfile.base")), retried).toEqual([RETRIED_INSTALL])
  for (const path of [...NODE_BUN_DOCKERFILES, ...WEBSITE_NODE_BUN_DOCKERFILES]) {
    expect({ path, installs: installs(await read(path)) }, retried).toEqual({
      path,
      installs: [RETRIED_INSTALL],
    })
  }
})

Deno.test(`every deno install and deno cache in every Dockerfile tries three times`, async () => {
  const unretried: string[] = []
  const seen = new Set<string>()
  for (const path of await dockerfiles()) {
    const text = await read(path)
    if (installs(text).length > 0) seen.add(path)
    unretried.push(...unretriedInstalls(text).map((command) => `${path}: ${command}`))
  }
  if (unretried.length > 0) {
    throw new Error(
      `Every deno install and deno cache in a Dockerfile must retry twice, each attempt limited to five minutes (\`timeout 300 <cmd> || { sleep 10; timeout 300 <cmd>; } || { sleep 30; timeout 300 <cmd>; }\`) so a dropped or hung JSR or npm download does not fail the build. Update these lines:\n${
        unretried.join(`\n`)
      }`,
    )
  }
  // Base, Node/Bun and MPA production images download Deno dependencies: with any missing, the
  // loop above would pass without checking it.
  for (
    const path of [
      `Dockerfile.base`,
      ...NODE_BUN_DOCKERFILES,
      ...WEBSITE_NODE_BUN_DOCKERFILES,
      `apps/mpa/dockerfile.prod`,
    ]
  ) {
    if (!seen.has(path)) {
      throw new Error(
        `Expected ${path} to run deno install or deno cache; update the list in tests/dockerfiles.test.ts if it no longer downloads Deno dependencies.`,
      )
    }
  }
})

Deno.test(`a deno install or deno cache is unretried without two identical fallback attempts`, () => {
  expect(unretriedInstalls(`
    RUN timeout 300 deno cache --frozen apps/healthcheck.ts
    RUN timeout 300 deno install --frozen
    RUN timeout 300 deno cache --frozen apps/healthcheck.ts || { sleep 10; timeout 300 deno cache --frozen apps/healthcheck.ts; }
    RUN timeout 300 deno cache --frozen a.ts || { sleep 10; timeout 300 deno cache a.ts; } || { sleep 30; timeout 300 deno cache --frozen a.ts; }
    RUN echo hi && timeout 300 deno cache --frozen a.ts || { sleep 10; timeout 300 deno cache --frozen a.ts; } || { sleep 30; timeout 300 deno cache --frozen a.ts; }
    RUN timeout 300 deno cache --frozen a.ts; true || { sleep 10; timeout 300 deno cache --frozen a.ts; true; } || { sleep 30; timeout 300 deno cache --frozen a.ts; true; }
    RUN deno i --frozen || { sleep 10; deno i --frozen; } || { sleep 30; deno i --frozen; }
    RUN timeout 300 deno i --frozen || { sleep 10; deno i --frozen; } || { sleep 30; timeout 300 deno i --frozen; }
    RUN timeout 600 deno i --frozen || { sleep 10; timeout 600 deno i --frozen; } || { sleep 30; timeout 600 deno i --frozen; }
    RUN timeout 300 deno install --frozen || { sleep 10; timeout 300 deno install --frozen; } || { sleep 30; timeout 300 deno install --frozen; }
    RUN timeout 300 deno cache --frozen apps/healthcheck.ts \\
      || { sleep 10; timeout 300 deno cache --frozen apps/healthcheck.ts; } \\
      || { sleep 30; timeout 300 deno cache --frozen apps/healthcheck.ts; }
    # RUN deno cache --frozen ignored.ts
  `)).toEqual([
    `timeout 300 deno cache --frozen apps/healthcheck.ts`,
    `timeout 300 deno install --frozen`,
    `timeout 300 deno cache --frozen apps/healthcheck.ts || { sleep 10; timeout 300 deno cache --frozen apps/healthcheck.ts; }`,
    `timeout 300 deno cache --frozen a.ts || { sleep 10; timeout 300 deno cache a.ts; } || { sleep 30; timeout 300 deno cache --frozen a.ts; }`,
    `echo hi && timeout 300 deno cache --frozen a.ts || { sleep 10; timeout 300 deno cache --frozen a.ts; } || { sleep 30; timeout 300 deno cache --frozen a.ts; }`,
    `timeout 300 deno cache --frozen a.ts; true || { sleep 10; timeout 300 deno cache --frozen a.ts; true; } || { sleep 30; timeout 300 deno cache --frozen a.ts; true; }`,
    `deno i --frozen || { sleep 10; deno i --frozen; } || { sleep 30; deno i --frozen; }`,
    `timeout 300 deno i --frozen || { sleep 10; deno i --frozen; } || { sleep 30; timeout 300 deno i --frozen; }`,
    `timeout 600 deno i --frozen || { sleep 10; timeout 600 deno i --frozen; } || { sleep 30; timeout 600 deno i --frozen; }`,
  ])
})

Deno.test("the Node and Bun images fetch esbuild in three attempts between the install and the build", async () => {
  for (const path of NODE_BUN_DOCKERFILES) {
    const lines = instructions(await read(path))
    const install = lines.indexOf(RETRIED_INSTALL)
    expect({ path, next: lines.slice(install + 1, install + 3) }).toEqual({
      path,
      next: [RETRIED_ESBUILD_FETCH, `RUN deno task server:build`],
    })
  }
  for (const path of WEBSITE_NODE_BUN_DOCKERFILES) {
    const lines = instructions(await read(path))
    const install = lines.indexOf(RETRIED_INSTALL)
    expect({ path, next: lines[install + 1] }).toEqual({ path, next: RETRIED_ESBUILD_FETCH })
    expect(lines[install + 2]).toMatch(/^RUN\s.*\bdeno task mpa:build\b/)
  }
})

Deno.test("the website's production image fetches esbuild in three attempts right before its build, and keeps no bundle", async () => {
  // One stage: a file the fetch leaves in /tmp would ship in the image.
  const lines = instructions(await read(`apps/mpa/dockerfile.prod`))
  const build = lines.findIndex((line) => /^RUN\s.*\bdeno task mpa:build\b/.test(line))
  expect(build).toBeGreaterThan(0)
  expect(lines[build - 1]).toBe(`${RETRIED_ESBUILD_FETCH} && rm /tmp/esbuild-fetch.js`)
})

/** The shell lines of every step of a pipeline, read as {@link instructions} does, by step name. */
async function stepLines(file: string): Promise<[step: string, lines: string[]][]> {
  const { steps } = parse(await read(`.woodpecker/${file}`)) as {
    steps: Record<string, { commands?: string[] }>
  }
  return Object.entries(steps).map(([step, { commands = [] }]) => [
    step,
    commands.flatMap(instructions),
  ])
}

Deno.test("every deno install and deno cache of the Woodpecker pipelines tries three times, like the images", async () => {
  const seen: string[] = []
  const bad: string[] = []
  for await (const entry of Deno.readDir(`${ROOT}.woodpecker`)) {
    if (!/\.yml(\.example)?$/.test(entry.name)) continue
    for (const [step, lines] of await stepLines(entry.name)) {
      for (const line of lines.filter((line) => /\bdeno\s+(install|i|cache)\b/.test(line))) {
        seen.push(`${entry.name}/${step}`)
        const run = `RUN ${line}`
        if (unretriedInstalls(run).length + unfrozenInstalls(run).length > 0) {
          bad.push(`${entry.name}/${step}: ${line}`)
        }
      }
    }
  }
  // ci.yml's install step and the Android step's block, at least, must be there to be checked.
  expect(seen).toEqual(expect.arrayContaining([`ci.yml/install`, `ci.yml/android`]))
  expect(
    bad,
    `Every deno install and deno cache of a Woodpecker pipeline runs with --frozen and tries three times, five minutes each, as the images do (docs/woodpecker-ci-setup.md); write each line below as \`timeout 300 <cmd> || { sleep 10; timeout 300 <cmd>; } || { sleep 30; timeout 300 <cmd>; }\`.`,
  ).toEqual([])
})

Deno.test("the Android step fetches the Gradle distribution in three limited attempts before its one build", async () => {
  const lines = (await stepLines(`ci.yml`)).find(([step]) => step === `android`)![1]
  const fetch = `./gradlew --version --no-daemon`
  const attempts =
    `timeout 300 ${fetch} || { sleep 10; timeout 300 ${fetch}; } || { sleep 30; timeout 300 ${fetch}; }`
  const builds = lines.filter((line) => line.includes(`assembleDebug`))
  expect(builds, `In .woodpecker/ci.yml, build the APK once: a failed build is not retried.`)
    .toEqual([`./gradlew assembleDebug --no-daemon`])
  expect(
    lines.slice(0, lines.indexOf(builds[0])),
    `In .woodpecker/ci.yml's android step, download Gradle before the build with: ${attempts}`,
  ).toContain(attempts)
})

Deno.test(`every apk add in every Dockerfile tries three times`, async () => {
  const unretried: string[] = []
  const seen = new Set<string>()
  for (const path of await dockerfiles()) {
    const text = await read(path)
    if (instructions(text).some((line) => /^RUN\s.*\bapk\s+add\b/i.test(line))) seen.add(path)
    unretried.push(...unretriedApkAdds(text).map((command) => `${path}: ${command}`))
  }
  if (unretried.length > 0) {
    throw new Error(
      `Every apk add in a Dockerfile must retry twice, each attempt limited to five minutes (\`timeout 300 <cmd> || { sleep 10; timeout 300 <cmd>; } || { sleep 30; timeout 300 <cmd>; }\`) so a transient or hung DNS or mirror does not fail the build. Update these lines:\n${
        unretried.join(`\n`)
      }`,
    )
  }
  // The base and API images install Alpine packages: with those lines gone, nothing above is checked.
  for (const path of [`Dockerfile.base`, ...NODE_BUN_DOCKERFILES]) {
    if (!seen.has(path)) {
      throw new Error(
        `Expected ${path} to run apk add (for vips); update the list in tests/dockerfiles.test.ts if it no longer installs Alpine packages.`,
      )
    }
  }
})

Deno.test(`an apk add is unretried without two identical fallback attempts`, () => {
  expect(unretriedApkAdds(`
    RUN timeout 300 apk add --no-cache vips-tools
    RUN timeout 300 apk add --no-cache curl || { sleep 10; timeout 300 apk add --no-cache curl; }
    RUN timeout 300 apk add --no-cache a b || { sleep 10; timeout 300 apk add --no-cache a; } || { sleep 30; timeout 300 apk add --no-cache a b; }
    RUN echo hi && timeout 300 apk add --no-cache curl || { sleep 10; timeout 300 apk add --no-cache curl; } || { sleep 30; timeout 300 apk add --no-cache curl; }
    RUN apk add --no-cache git || { sleep 10; apk add --no-cache git; } || { sleep 30; apk add --no-cache git; }
    RUN timeout 300 apk add --no-cache git || { sleep 10; timeout 300 apk add --no-cache git; } || { sleep 30; apk add --no-cache git; }
    RUN timeout 600 apk add --no-cache git || { sleep 10; timeout 600 apk add --no-cache git; } || { sleep 30; timeout 600 apk add --no-cache git; }
    RUN timeout 300 apk add --no-cache vips-tools vips-heif \\
      || { sleep 10; timeout 300 apk add --no-cache vips-tools vips-heif; } \\
      || { sleep 30; timeout 300 apk add --no-cache vips-tools vips-heif; }
    RUN timeout 300 apk add --no-cache curl || { sleep 10; timeout 300 apk add --no-cache curl; } || { sleep 30; timeout 300 apk add --no-cache curl; }
    # RUN apk add --no-cache ignored
  `)).toEqual([
    `timeout 300 apk add --no-cache vips-tools`,
    `timeout 300 apk add --no-cache curl || { sleep 10; timeout 300 apk add --no-cache curl; }`,
    `timeout 300 apk add --no-cache a b || { sleep 10; timeout 300 apk add --no-cache a; } || { sleep 30; timeout 300 apk add --no-cache a b; }`,
    `echo hi && timeout 300 apk add --no-cache curl || { sleep 10; timeout 300 apk add --no-cache curl; } || { sleep 30; timeout 300 apk add --no-cache curl; }`,
    `apk add --no-cache git || { sleep 10; apk add --no-cache git; } || { sleep 30; apk add --no-cache git; }`,
    `timeout 300 apk add --no-cache git || { sleep 10; timeout 300 apk add --no-cache git; } || { sleep 30; apk add --no-cache git; }`,
    `timeout 600 apk add --no-cache git || { sleep 10; timeout 600 apk add --no-cache git; } || { sleep 30; timeout 600 apk add --no-cache git; }`,
  ])
})

/** The install of the base image and the Node and Bun images: a dropped download gets two more attempts. */
const RETRIED_INSTALL =
  `RUN timeout 300 deno install --frozen || { sleep 10; timeout 300 deno install --frozen; } || { sleep 30; timeout 300 deno install --frozen; }`

/** Bundles one small file to download esbuild before the build: three attempts, as the install. */
const ESBUILD_FETCH = `deno bundle --platform deno -o /tmp/esbuild-fetch.js apps/healthcheck.ts`
const RETRIED_ESBUILD_FETCH =
  `RUN timeout 300 ${ESBUILD_FETCH} || { sleep 10; timeout 300 ${ESBUILD_FETCH}; } || { sleep 30; timeout 300 ${ESBUILD_FETCH}; }`

/** The images of the API on Node and Bun. */
const NODE_BUN_DOCKERFILES = ["apps/api/dockerfile.node", "apps/api/dockerfile.bun"]

/** The images of the website on Node and Bun. */
const WEBSITE_NODE_BUN_DOCKERFILES = ["apps/mpa/dockerfile.node", "apps/mpa/dockerfile.bun"]

Deno.test(`Compose forwards the optional deploy refresh before apk upgrade (#3003)`, async () => {
  const path = `infra/compose/compose.shared.yml`
  const { services } = parse(await read(path)) as {
    services: Record<string, { build: { dockerfile: string; args: string[] } }>
  }
  const { dockerfile, args } = services[`deno-base`].build
  expect(args, `Pass the optional package refresh to deno-base in ${path}`).toContain(
    `SEED_PACKAGE_REFRESH=\${SEED_PACKAGE_REFRESH:-}`,
  )
  const lines = instructions(await read(dockerfile))
  const stage = lines.slice(lines.findLastIndex((line) => /^FROM\s/i.test(line)) + 1)
  const upgrade = stage.findIndex((line) => /^RUN\s.*\bapk\s+upgrade\b/i.test(line))
  const refresh = stage.indexOf(`ARG SEED_PACKAGE_REFRESH`)
  expect(
    refresh >= 0 && refresh < upgrade,
    `Declare ARG SEED_PACKAGE_REFRESH before apk upgrade in ${dockerfile}`,
  ).toBe(true)
})

for (const path of [`Dockerfile.base`, ...NODE_BUN_DOCKERFILES, ...WEBSITE_NODE_BUN_DOCKERFILES]) {
  Deno.test(`${path} stops apk upgrade on success and fails after three failures`, async () => {
    const lines = instructions(await read(path))
    const final = lines.findLastIndex((line) => /^FROM\s/i.test(line))
    const upgrades = lines.slice(final + 1).filter((line) =>
      /^RUN\s.*\bapk\s+upgrade\b/i.test(line)
    )
    const command = `timeout 300 apk upgrade --no-cache`
    const fix =
      `${path} must run one final-stage RUN ${command} || { sleep 10; ${command}; } || { sleep 30; ${command}; }`
    if (final < 0 || upgrades.length !== 1) throw new Error(fix)

    // Simulate the RUN's || chain offline. Only a failed command reaches the next group.
    const alternatives = upgrades[0].replace(/^RUN\s+/i, ``).replace(/\s+/g, ` `).split(/ *\|\| */)
    const outcomes = [
      [[true], [], true],
      [[false, true], [10], true],
      [[false, false, true], [10, 30], true],
      [[false, false, false], [10, 30], false],
    ] as const
    for (const [results, waits, success] of outcomes) {
      const sleeps: number[] = []
      const commands: string[] = []
      const succeeded = alternatives.some((alternative, index) => {
        if (index === 0) commands.push(alternative)
        else {
          const retry = /^\{ sleep ([1-9]\d*); (.+); \}$/.exec(alternative)
          if (!retry) throw new Error(fix)
          sleeps.push(Number(retry[1]))
          commands.push(retry[2])
        }
        return results[index]
      })
      expect({ commands, sleeps, succeeded }, fix).toEqual({
        commands: results.map(() => command),
        sleeps: waits,
        succeeded: success,
      })
    }
  })
}

/** The image of every `FROM` that is not pinned by a digest; an earlier stage is no image. */
export function imagesWithoutDigest(dockerfile: string): string[] {
  const stages = new Set<string>()
  const loose: string[] = []
  for (const line of instructions(dockerfile)) {
    const from = /^FROM\s+(?:--\S+\s+)*(\S+)(?:\s+AS\s+(\S+))?/i.exec(line)
    if (!from) continue
    if (!stages.has(from[1].toLowerCase()) && !/@sha256:[0-9a-f]{64}$/.test(from[1])) {
      loose.push(from[1])
    }
    if (from[2]) stages.add(from[2].toLowerCase())
  }
  return loose
}

Deno.test("the Node and Bun images pin every image they start from by digest", async () => {
  for (const path of [...NODE_BUN_DOCKERFILES, ...WEBSITE_NODE_BUN_DOCKERFILES]) {
    const dockerfile = await read(path)
    expect(
      { path, loose: imagesWithoutDigest(dockerfile) },
      `The Node and Bun images pin every image they start from by digest (tests/dockerfiles.test.ts); add @sha256:<digest> to each image below.`,
    ).toEqual({ path, loose: [] })
    expect(instructions(dockerfile).filter((line) => /^FROM\s/i.test(line)).length).toBe(2)
  }
})

Deno.test("the CI images pin the image they start from by digest", async () => {
  for (const path of [`infra/ci/playwright.dockerfile`, `infra/ci/runtimes.dockerfile`]) {
    expect(
      { path, loose: imagesWithoutDigest(await read(path)) },
      `The CI images pin the image they start from by digest (tests/dockerfiles.test.ts); add @sha256:<digest> to each image below.`,
    ).toEqual({ path, loose: [] })
  }
})

Deno.test("the Node image runs the API on Node, and the Bun image on Bun", async () => {
  for (const runtime of ["node", "bun"]) {
    const final = instructions(await read(`apps/api/dockerfile.${runtime}`)).filter((line) =>
      /^CMD\s/i.test(line)
    )
    expect(final).toEqual([`CMD ["${runtime}", "dist/server/api.js"]`])
  }
})

// A shell left waiting on `deno task` does not pass SIGTERM on, so `docker stop` would kill the API
// after its grace period instead of letting it drain. `exec` holds on any shell.
Deno.test("the Deno API image hands SIGTERM to the API: its shell execs every deno task", async () => {
  const [cmd] = instructions(await read(`apps/api/dockerfile`)).filter((line) =>
    /^CMD\s/i.test(line)
  )
  const [shell, flag, script] = JSON.parse(cmd.replace(/^CMD\s+/i, ``)) as string[]
  expect([shell, flag]).toEqual([`sh`, `-c`])
  const runs = [...script.matchAll(/(\S+)\s+deno\s+task\s/g)].map((match) => match[1])
  expect(
    runs,
    `The Deno API image's shell hands SIGTERM to the API, so docker stop lets it drain (tests/dockerfiles.test.ts); start each deno task in its CMD with exec.`,
  ).toEqual([`exec`, `exec`])
})

Deno.test("the website's Node image runs it on Node, and its Bun image on Bun", async () => {
  for (const runtime of ["node", "bun"]) {
    const final = instructions(await read(`apps/mpa/dockerfile.${runtime}`)).filter((line) =>
      /^CMD\s/i.test(line)
    )
    expect(final).toEqual([`CMD ["${runtime}", "apps/mpa/dist/start.js"]`])
  }
})

Deno.test("an image is loose without a digest, by tag alone or with a short digest", () => {
  expect(imagesWithoutDigest(`
    FROM docker.io/denoland/deno:alpine-2.9.7@sha256:${"a".repeat(64)} AS build
    FROM docker.io/library/node:26.13.0-alpine
    FROM docker.io/oven/bun:1.4.4-alpine@sha256:abc
    FROM build
  `)).toEqual([
    "docker.io/library/node:26.13.0-alpine",
    "docker.io/oven/bun:1.4.4-alpine@sha256:abc",
  ])
})

Deno.test("a FROM is short when its image, or its build argument's default, has no registry", () => {
  expect(imagesWithoutRegistry(`
    ARG DENO_VERSION=2.9.7
    ARG BASE_IMAGE=app/deno-base:\${DENO_VERSION}
    ARG ELSEWHERE
    FROM denoland/deno:alpine-\${DENO_VERSION}
    FROM \${BASE_IMAGE} AS build
    FROM --platform=linux/amd64 nginx
    FROM $ELSEWHERE
    from library/alpine:3
  `)).toEqual([
    "denoland/deno:alpine-${DENO_VERSION}",
    "${BASE_IMAGE}",
    "nginx",
    "$ELSEWHERE",
    "library/alpine:3",
  ])
})

Deno.test("a FROM is not short for a registry host, localhost, scratch or an earlier stage", () => {
  expect(imagesWithoutRegistry(`
    ARG DENO_VERSION=2.9.7
    ARG BASE_IMAGE="localhost/app/deno-base:\${DENO_VERSION}"
    FROM docker.io/denoland/deno:alpine-\${DENO_VERSION} AS Deps
    FROM \${BASE_IMAGE} AS build
    FROM --platform=linux/amd64 registry.example.com:5000/team/app:1
    FROM localhost:5000/app
    FROM deps
    FROM build AS final
    FROM scratch
  `)).toEqual([])
})

Deno.test("an install is unfrozen without --frozen, with --frozen=false, or beside a frozen one", () => {
  expect(unfrozenInstalls(`
    RUN deno install
    RUN deno install --frozen=false
    RUN deno install --frozen && deno cache apps/healthcheck.ts
    RUN apk add curl; deno i \\
      --allow-scripts
    # RUN deno install
    RUN deno install --frozen
    RUN deno cache --frozen=true apps/healthcheck.ts
    RUN deno task mpa:build
  `)).toEqual([
    "deno install",
    "deno install --frozen=false",
    "deno cache apps/healthcheck.ts",
    "deno i --allow-scripts",
  ])
})

/** The images built on the base image, which holds Deno and the installed dependencies. */
const BASE_IMAGE_DOCKERFILES = [
  `apps/admin/dockerfile.dev`,
  `apps/admin/dockerfile.prod`,
  `apps/api/dockerfile`,
  `apps/mpa/dockerfile.prod`,
  `apps/spa/dockerfile.dev`,
  `apps/spa/dockerfile.prod`,
]

/** The images that start from a public image instead: the base image itself, Postgres, CI's. */
const PUBLIC_BASE_DOCKERFILES = [
  `Dockerfile.base`,
  `infra/backup/Dockerfile`,
  `infra/ci/playwright.dockerfile`,
  `infra/ci/runtimes.dockerfile`,
  `infra/postgres/Dockerfile`,
]

/**
 * Whether a Dockerfile starts from the base image: an `ARG BASE_IMAGE` with a default, then a
 * `FROM ${BASE_IMAGE}`, with or without a stage name. An `ARG` after the `FROM` would not reach it.
 */
export function usesBaseImage(dockerfile: string): boolean {
  const lines = instructions(dockerfile)
  const arg = lines.findIndex((line) => /^ARG\s+BASE_IMAGE=\S+$/i.test(line))
  const from = lines.findIndex((line) =>
    /^FROM\s+(?:--\S+\s+)*\$\{BASE_IMAGE\}(?:\s+AS\s+\S+)?$/i.test(line)
  )
  return arg !== -1 && arg < from
}

Deno.test("every Deno image starts from the base image, and every other Dockerfile is listed", async () => {
  // A new Dockerfile must either use the base image or join a list on purpose.
  expect(
    await dockerfiles(),
    `Every Dockerfile is listed in tests/dockerfiles.test.ts; add a new one to the list it belongs to there (BASE_IMAGE_DOCKERFILES when it starts from the base image), and drop one that is gone.`,
  ).toEqual([
    ...BASE_IMAGE_DOCKERFILES,
    ...NODE_BUN_DOCKERFILES,
    ...WEBSITE_NODE_BUN_DOCKERFILES,
    ...PUBLIC_BASE_DOCKERFILES,
  ].sort())
  const without: string[] = []
  for (const path of BASE_IMAGE_DOCKERFILES) {
    if (!usesBaseImage(await read(path))) without.push(path)
  }
  expect(
    without,
    `Every Deno image starts from the base image (tests/dockerfiles.test.ts); give each Dockerfile below an ARG BASE_IMAGE=<default> line before its FROM \${BASE_IMAGE}.`,
  ).toEqual([])
})

Deno.test("a Dockerfile uses the base image only with its ARG before a FROM ${BASE_IMAGE}", () => {
  const arg = `ARG BASE_IMAGE=localhost/app/deno-base:2`
  expect([
    `${arg}\nFROM \${BASE_IMAGE}`,
    `${arg}\nFROM \${BASE_IMAGE} AS build\nFROM docker.io/nginxinc/nginx-unprivileged`,
    `FROM \${BASE_IMAGE}`,
    `${arg}\nFROM docker.io/denoland/deno:2`,
    `FROM \${BASE_IMAGE}\n${arg}`,
    `ARG BASE_IMAGE\nFROM \${BASE_IMAGE}`,
  ].map(usesBaseImage)).toEqual([true, true, false, false, false, false])
})

/** The images whose nginx serves files of the build stage. */
const NGINX_DOCKERFILES = [`apps/spa/dockerfile.prod`, `apps/admin/dockerfile.prod`]

Deno.test("unrelated apps do not invalidate the nginx bundles", async () => {
  for (const path of NGINX_DOCKERFILES) {
    const app = path.split(`/`)[1]
    const inputs = [`libs`, `i18n`, `apps/${app}`]
    const lines = instructions(await read(path))
    const build = lines.findIndex((line) => line.startsWith(`RUN deno task ${app}:build`))
    const copies = lines.slice(0, build).filter((line) => /^(COPY|ADD)\s/i.test(line))
    expect(
      copies.sort(),
      `In ${path}, copy only the bundle inputs below to their original paths before building, so unrelated changes stay cached.`,
    ).toEqual(inputs.map((input) => `COPY --chown=1000:1000 ${input} ${input}`).sort())
  }
})

/**
 * The sources the last stage copies from an earlier one that nginx may be unable to read: each
 * `COPY --from` without `--chmod` whose source no `chmod -R a+rX` of a `RUN` names. nginx runs as
 * another user than the owner, so a file the checkout made under umask 077 stays unreadable to it
 * unless the build opens it up. A source is named as the build stage sees it, under `/app`.
 */
export function unreadableCopies(dockerfile: string): string[] {
  const lines = instructions(dockerfile)
  const opened = lines.filter((line) => /^RUN\s/i.test(line))
    .flatMap((line) => line.replace(/^RUN\s+/i, ``).split(/&&|\|\||;/))
    .map((command) => command.trim().split(/\s+/))
    .filter(([chmod, recursive, mode]) =>
      chmod === `chmod` && recursive === `-R` && mode === `a+rX`
    )
    .flatMap((words) => words.slice(3).map((path) => `/app/${path}`))
  const last = lines.findLastIndex((line) => /^FROM\s/i.test(line))
  return lines.slice(last).flatMap((line) => {
    const copy = /^COPY\s+((?:--\S+\s+)*)(\S+)\s+\S+$/i.exec(line)
    if (!copy || !/--from=/i.test(copy[1]) || /--chmod=/i.test(copy[1])) return []
    return opened.includes(copy[2]) ? [] : [copy[2]]
  })
}

Deno.test("the nginx images make every file they serve readable under any umask", async () => {
  for (const path of NGINX_DOCKERFILES) {
    const dockerfile = await read(path)
    expect(
      { path, unreadable: unreadableCopies(dockerfile) },
      `nginx can read every file it serves under any umask (tests/dockerfiles.test.ts); run chmod -R a+rX on each source below in the build stage, or copy it with --chmod.`,
    ).toEqual({ path, unreadable: [] })
    // An image that copied nothing from its build would pass without checking anything.
    expect(instructions(dockerfile).some((line) => /^COPY\s+--from=/i.test(line))).toBe(true)
  }
})

Deno.test("a copy is unreadable unless a recursive a+rX chmod names it or the copy sets a mode", () => {
  expect(unreadableCopies(`
    FROM base AS build
    RUN deno task build && chmod -R a+rX app/dist \\
      app/nginx.conf
    RUN chmod a+r app/other.conf && chmod -R 0600 app/secret
    FROM nginx
    COPY --from=build /app/app/dist /usr/share/nginx/html
    COPY --from=build /app/app/nginx.conf /etc/nginx/conf.d/default.conf
    COPY --from=build /app/app/other.conf /etc/other.conf
    COPY --from=build /app/app/secret /etc/secret
    COPY --from=build --chmod=755 /app/app/start.sh /docker-entrypoint.d/start.sh
  `)).toEqual([`/app/app/other.conf`, `/app/app/secret`])
})

/**
 * The `COPY` and `ADD` instructions that take files from the build context without
 * `--chown=1000:1000`; one with `--from` takes them from another stage or image.
 */
export function copiesWithoutOwner(dockerfile: string): string[] {
  return instructions(dockerfile).filter((line) => {
    const flags = /^(?:COPY|ADD)\s+((?:--\S+\s+)*)/i.exec(line)?.[1].split(/\s+/)
    return flags !== undefined && !flags.some((flag) => flag.startsWith(`--from=`)) &&
      !flags.includes(`--chown=1000:1000`)
  })
}

Deno.test("every image from the base image gives its user the files it copies from the checkout", async () => {
  const checked: string[] = []
  const unowned: string[] = []
  for (const path of await dockerfiles()) {
    const text = await read(path)
    if (!usesBaseImage(text)) continue
    checked.push(path)
    unowned.push(...copiesWithoutOwner(text).map((line) => `${path}: ${line}`))
  }
  // With no image found, nothing above would be checked.
  expect(checked).toEqual(BASE_IMAGE_DOCKERFILES)
  expect(
    unowned,
    `A container running as uid 1000 can read its source even from a checkout made under umask 077 (tests/dockerfiles.test.ts); add --chown=1000:1000 to each instruction below.`,
  ).toEqual([])
})

Deno.test("a copy from the checkout is unowned without --chown=1000:1000, and one from a stage is not", () => {
  expect(copiesWithoutOwner(`
    COPY . .
    COPY --chown=1000:1000 . .
    COPY --from=build /app/dist /srv
    COPY --link --from=build --chmod=755 /app/start.sh /start.sh
    COPY --chown=0:0 libs libs
    ADD archive.tar /app
    COPY --link --chown=1000:1000 apps apps
    copy i18n i18n
    # COPY ignored ignored
  `)).toEqual([
    `COPY . .`,
    `COPY --chown=0:0 libs libs`,
    `ADD archive.tar /app`,
    `copy i18n i18n`,
  ])
})
