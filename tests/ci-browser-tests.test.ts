/// <reference lib="deno.ns" />
/**
 * Holds which browser tests CI runs. CI is two workflows that run at the same time:
 * `.woodpecker/ci.yml` (`audit`, `check`, `secrets`, the stack's steps and the images) and
 * `.woodpecker/ci-browser.yml` (`browser`, `lighthouse`, `e2e-smoke`, `e2e-full`). A merge is
 * allowed on their pull-request checks alone, so ci-browser must run the smoke set (`SMOKE_SPECS` of `infra/scripts/e2e-local-plan.ts`), and the set
 * must keep the sign-in and the notes specs: without either, a pull request that breaks that
 * screen shows green again. The one exception is a pull request that changes only Markdown
 * outside the product (`markdown_only` in ci.yml): it skips the steps that start the stack. A
 * pull request that changes no file the browser steps read (`browser_paths`, `smoke_paths` in
 * ci-browser.yml) skips `browser` and `e2e-smoke`, `browser` runs for a published guide too, and
 * ci-browser still runs its `ready` step, so its required status arrives. A push to `main` runs only
 * `install`, `audit`, `check`, `secrets`, the images and the Android build, and creates no ci-browser
 * workflow. A pull request builds the Android app only when it changes `apps/android`, `deno.jsonc`
 * or ci.yml, and runs the video cut's ffmpeg flow (`video`) only when it changes
 * `infra/scripts/video-cut*`, `deno.jsonc` or ci.yml. The whole suite runs in the nightly cron
 * run on `main`, where a red run is seen but blocks nobody and no push cancels it.
 * `docs/browser-tests.md` and `docs/woodpecker-ci-setup.md` name the specs of the set. Lighthouse
 * measures in a stage of its own, with no other step of its workflow beside it. A pull request
 * runs it only when it changes a file the website is built from (#821); the nightly run and a tag
 * always run it, and the e2e steps run whether it ran or not. A pull request runs the smoke set
 * beside `browser`, on a Valkey service of its own, and Lighthouse after both. A pull request measures only the
 * quick pages (#876). A pull request builds the four images only when it changes what decides
 * whether an image builds: the four Dockerfiles, `.dockerignore`, `deno.jsonc`, `deno.lock` and
 * the workflow. A source change that breaks a bundle is caught by the push to `main`, which, like
 * a tag, always builds them (https://github.com/spy4x/ringmaster-prototype/issues/296). A pull
 * request titled `[WIP]` runs only `install`, `check` and `secrets` (`.woodpecker/wip.yml`, copies
 * of ci.yml's), and removing `[WIP]` from the title (`pull_request_metadata`) runs the same steps
 * as a pull request (#1058), in both workflows. A release waits for both
 * (`.woodpecker/release.yml`). In ci.yml, `install` writes node_modules first; `check` and the
 * stack's steps then run at once in one stage, so `integration` never waits for `check`, and no two
 * steps of a stage install into the shared checkout (#1179).
 */

import { expect } from "@std/expect"
import { fromFileUrl, globToRegExp } from "@std/path"
import { parse as parseJsonc } from "@std/jsonc"
import { parse } from "@std/yaml"
import { SMOKE_FLAG, SMOKE_SPECS } from "../infra/scripts/e2e-local-plan.ts"
import {
  stageInstallViolations,
  type TaskDefinition,
  tasksRunningDenoInstall,
} from "./ci-stage-install.ts"

const ROOT = new URL("../", import.meta.url)
const read = (path: string) => Deno.readTextFile(fromFileUrl(new URL(path, ROOT)))

const CI = ".woodpecker/ci.yml"
const BROWSER = ".woodpecker/ci-browser.yml"
// Both stop after a few failed tests: with sign-in broken every test fails slowly, and a red
// check must not take the step's whole limit.
const SUITE = "deno task e2e:local --max-failures=10"
const SMOKE = `deno task e2e:local ${SMOKE_FLAG} --max-failures=3`

/** A `path` condition: the list form holds include patterns only. */
type PathCondition = string | string[] | {
  include?: string | string[]
  exclude?: string | string[]
}

/** One condition of a Woodpecker `when`. */
interface Condition {
  event?: string | string[]
  cron?: string
  branch?: string | string[]
  path?: PathCondition
  evaluate?: string
}

/** A `depends_on` entry: a step's name, or an object that may mark the dependency optional. */
type Dependency = string | { name: string; optional?: boolean }

/** The parts of a Woodpecker step, or of the workflow itself, that these tests read. */
export interface Step {
  image?: string
  when?: Condition | Condition[]
  commands?: string[]
  failure?: string
  depends_on?: Dependency | Dependency[]
  environment?: Record<string, string>
}

const list = <T>(value: T | T[] | undefined): T[] =>
  value === undefined ? [] : Array.isArray(value) ? value : [value]

/**
 * Whether a `path` condition holds for the `changed` files, as Woodpecker 3's `Path.Match` decides:
 * no changed file (`on_empty` defaults to true) holds; it fails when every changed file matches an
 * exclude pattern, or when include patterns are given and no changed file matches one. `**`
 * crosses folders and `*` does not.
 */
function pathHolds(path: PathCondition | undefined, changed: string[]): boolean {
  if (changed.length === 0) return true
  const form = typeof path === `object` && !Array.isArray(path) ? path : { include: path }
  const matcher = (patterns: string[]) => {
    const globs = patterns.map((pattern) => globToRegExp(pattern, { globstar: true }))
    return (file: string) => globs.some((glob) => glob.test(file))
  }
  const exclude = list(form.exclude)
  if (exclude.length > 0 && changed.every(matcher(exclude))) return false
  const include = list(form.include)
  return include.length === 0 || changed.some(matcher(include))
}

/**
 * Whether `step` runs for `event` on `branch` when the commit or pull request changes the files
 * `changed`. A step without `when` runs for every event, and a condition without `branch` holds on
 * every branch. Branch patterns are compared as plain names: this pipeline uses no glob. As in
 * Woodpecker, `path` counts on a pull request (with its title edits) and a push only, never on a
 * tag or a cron run. `evaluate` is not read: its tests compare the expressions themselves.
 */
export function runsFor(
  step: Step,
  event: string,
  branch: string,
  changed: string[] = [],
): boolean {
  const conditions = list(step.when)
  if (conditions.length === 0) return true
  return conditions.some((condition) => {
    const events = list(condition.event)
    const branches = list(condition.branch)
    const pathCounts = [`pull_request`, `pull_request_metadata`, `push`].includes(event)
    return (events.length === 0 || events.includes(event)) &&
      (branches.length === 0 || branches.includes(branch)) &&
      (!pathCounts || pathHolds(condition.path, changed))
  })
}

/** Whether one of the step's commands is exactly `command`. A command in a comment is none. */
export function runs(step: Step, command: string): boolean {
  return list(step.commands).some((line) => line.trim() === command)
}

/** The names of the steps that run `command` for `event` on `branch` and fail the pipeline. */
export function blockingSteps(
  workflow: Step & { steps?: Record<string, Step> },
  command: string,
  event: string,
  branch: string,
  changed: string[] = [],
): string[] {
  if (!runsFor(workflow, event, branch, changed)) return []
  return Object.entries(workflow.steps ?? {})
    .filter(([, step]) =>
      runs(step, command) && runsFor(step, event, branch, changed) && step.failure !== "ignore"
    )
    .map(([name]) => name)
}

/**
 * The stages Woodpecker runs for `event` on `branch` when `changed` files changed, as lists of step
 * names. A step's stage is one past the latest stage of the steps it depends on, and a stage starts
 * only when the one before it has ended (the top of `.woodpecker/ci.yml`). As in Woodpecker 3, a
 * dependency on a step that does not run is dropped when it is optional, and fails the whole
 * pipeline otherwise: this throws then.
 */
export function stages(
  workflow: Step & { steps?: Record<string, Step> },
  event: string,
  branch: string,
  changed: string[] = [],
): string[][] {
  const steps = Object.entries(workflow.steps ?? {}).filter(([, step]) =>
    runsFor(step, event, branch, changed)
  )
  const names = new Set(steps.map(([name]) => name))
  const levels = new Map<string, number>()
  const level = (name: string): number => {
    const known = levels.get(name)
    if (known !== undefined) return known
    const deps = list(workflow.steps?.[name]?.depends_on).flatMap((dep) => {
      const { name: on, optional = false } = typeof dep === `string` ? { name: dep } : dep
      if (names.has(on)) return [on]
      if (optional) return []
      throw new Error(`${name} depends on ${on}, which does not run`)
    })
    const value = deps.length === 0 ? 0 : 1 + Math.max(...deps.map(level))
    levels.set(name, value)
    return value
  }
  const result: string[][] = []
  for (const [name] of steps) (result[level(name)] ??= []).push(name)
  return result.filter(Boolean)
}

/** A workflow: its own `when` and `depends_on`, its steps and its services. */
type Workflow = Step & { steps?: Record<string, Step>; services?: Record<string, unknown> }

const workflow = async (path = CI) => parse(await read(path)) as Workflow
const browserWorkflow = () => workflow(BROWSER)

/**
 * The steps both CI workflows run for `event` on `main` when `changed` files changed, as one list.
 * A workflow whose own `when` does not hold for the event is not created and runs nothing.
 */
async function ranInCi(event: string, changed: string[] = []): Promise<string[]> {
  const ran: string[] = []
  for (const ci of [await workflow(), await browserWorkflow()]) {
    if (runsFor(ci, event, `main`, changed)) ran.push(...stages(ci, event, `main`, changed).flat())
  }
  return ran
}

Deno.test("a step runs for an event when it has no condition or one condition names the event and the branch", () => {
  expect(runsFor({}, "pull_request", "main")).toBe(true)
  expect(runsFor({ when: { event: "push", branch: "main" } }, "push", "main")).toBe(true)
  expect(runsFor({ when: { event: "push", branch: "main" } }, "push", "feature")).toBe(false)
  expect(runsFor({ when: { event: "push", branch: "main" } }, "pull_request", "main")).toBe(false)
  expect(runsFor({ when: [{ event: ["pull_request", "tag"] }] }, "tag", "main")).toBe(true)
  expect(runsFor({ when: [{ event: "tag" }, { event: "pull_request" }] }, "pull_request", "x"))
    .toBe(true)
  expect(runsFor({ when: [{ event: "tag" }] }, "pull_request", "main")).toBe(false)
})

Deno.test("a command counts only as a whole line, and a step that ignores its failure blocks nothing", () => {
  expect(runs({ commands: [`  ${SMOKE}  `] }, SMOKE)).toBe(true)
  expect(runs({ commands: [`# ${SMOKE}`] }, SMOKE)).toBe(false)
  expect(runs({ commands: [`${SUITE} ${SMOKE_FLAG}`] }, SUITE)).toBe(false)
  expect(runs({ commands: [`${SMOKE} || true`] }, SMOKE)).toBe(false)
  const steps = { smoke: { commands: [SMOKE], failure: "ignore" } }
  expect(blockingSteps({ steps }, SMOKE, "pull_request", "main")).toEqual([])
  const off = { when: { event: "push" }, steps: { smoke: { commands: [SMOKE] } } }
  expect(blockingSteps(off, SMOKE, "pull_request", "main")).toEqual([])
})

Deno.test("a step's stage comes after the latest stage of its dependencies, and a step that does not run has none", () => {
  const steps = {
    a: {},
    b: { depends_on: [`a`] },
    c: { depends_on: [`a`] },
    d: { depends_on: [`b`, `c`] },
    off: { when: { event: `push` }, depends_on: [`a`] },
  }
  expect(stages({ steps }, `pull_request`, `main`)).toEqual([[`a`], [`b`, `c`], [`d`]])
})

Deno.test("a dependency on a step that does not run is dropped when optional and fails the pipeline otherwise", () => {
  const off = { when: { event: `push` } }
  const optional = {
    steps: { a: {}, off, e: { depends_on: [`a`, { name: `off`, optional: true }] } },
  }
  expect(stages(optional, `pull_request`, `main`)).toEqual([[`a`], [`e`]])
  const required = { steps: { a: {}, off, e: { depends_on: [`a`, `off`] } } }
  expect(() => stages(required, `pull_request`, `main`)).toThrow(`e depends on off`)
})

Deno.test("a path condition needs one changed file to match on a pull request or a push, and counts on no tag", () => {
  const step = { when: { path: [`apps/mpa/**`, `docs/*.md`, `deno.lock`] } }
  expect(runsFor(step, `pull_request`, `x`, [`apps/mpa/routes/deep/index.tsx`])).toBe(true)
  expect(runsFor(step, `pull_request`, `x`, [`apps/api/x.ts`, `docs/billing.md`])).toBe(true)
  expect(runsFor(step, `push`, `main`, [`deno.lock`])).toBe(true)
  expect(runsFor(step, `pull_request`, `x`, [`apps/api/x.ts`])).toBe(false)
  expect(runsFor(step, `pull_request`, `x`, [`docs/screenshots/a.png`])).toBe(false)
  expect(runsFor(step, `push`, `main`, [`apps/mpa-other/x.ts`])).toBe(false)
  // No changed file listed: Woodpecker's `on_empty` defaults to running the step.
  expect(runsFor(step, `pull_request`, `x`, [])).toBe(true)
  expect(runsFor(step, `tag`, `x`, [`apps/api/x.ts`])).toBe(true)
})

Deno.test("an exclude condition fails only when every changed file matches it", () => {
  const step = { when: { path: { exclude: [`*.md`, `docs/**/*.md`] } } }
  expect(runsFor(step, `pull_request`, `x`, [`README.md`, `docs/a/b.md`])).toBe(false)
  expect(runsFor(step, `pull_request`, `x`, [`README.md`, `apps/api/x.ts`])).toBe(true)
  expect(runsFor(step, `pull_request`, `x`, [`apps/README.md`])).toBe(true)
  expect(runsFor(step, `pull_request`, `x`, [])).toBe(true)
  expect(runsFor(step, `tag`, `x`, [`README.md`])).toBe(true)
})

/** The stage of `name` in `list`, or -1 when it does not run. */
const stageOf = (list: string[][], name: string) => list.findIndex((names) => names.includes(name))

Deno.test("Lighthouse measures in a stage of its own on every event that runs it, with or without browser", async () => {
  // Lab performance falls when another step shares the CPU, and the budget then fails on noise.
  // A change to i18n/*.md skips `browser` and still runs Lighthouse, which must not then share
  // the first stage with `ready`.
  const ci = await browserWorkflow()
  const cases: [string, string[]][] = [
    [`pull_request`, [`apps/mpa/routes/index.tsx`]],
    [`pull_request`, [`i18n/TRANSLATING.md`]],
    [`cron`, []],
    [`tag`, []],
  ]
  for (const [event, changed] of cases) {
    const [step] = blockingSteps(ci, `deno task lighthouse`, event, `main`, changed)
    const stage = stages(ci, event, `main`, changed).find((names) => names.includes(step))
    expect({ event, changed, stage }).toEqual({ event, changed, stage: [`lighthouse`] })
  }
})

Deno.test("a pull request runs the smoke set in the first stage beside browser, and Lighthouse only after both", async () => {
  // A pull request waits for the longer of browser and e2e-smoke, not for both one after another.
  const ci = await browserWorkflow()
  for (const changed of [[`apps/api/x.ts`], [`apps/mpa/routes/index.tsx`]]) {
    expect(blockingSteps(ci, SMOKE, `pull_request`, `main`, changed)).toEqual([`e2e-smoke`])
    const order = stages(ci, `pull_request`, `main`, changed)
    expect({ changed, first: order[0].toSorted() })
      .toEqual({ changed, first: [`browser`, `e2e-smoke`, `ready`] })
  }
  const changed = [`apps/mpa/routes/index.tsx`]
  const order = stages(ci, `pull_request`, `main`, changed)
  expect(stageOf(order, `lighthouse`)).toBeGreaterThan(stageOf(order, `e2e-smoke`))
  // Named, not only implied by the stage after `ready`, so the order holds if `ready` moves.
  expect(list(ci.steps?.lighthouse?.depends_on)).toContainEqual({
    name: `e2e-smoke`,
    optional: true,
  })
  expect(blockingSteps(ci, `deno task lighthouse`, `pull_request`, `main`, [`apps/api/x.ts`]))
    .toEqual([])
})

Deno.test("the smoke set's stack uses a Valkey service of its own, since browser runs beside it", async () => {
  // Each stack starts a worker, and a worker takes any job queued on its Valkey.
  const ci = await browserWorkflow()
  const smoke = ci.steps?.[`e2e-smoke`]?.environment?.KV_HOSTNAME
  expect(smoke).not.toBe(ci.steps?.browser?.environment?.KV_HOSTNAME)
  expect(Object.keys(ci.services ?? {})).toContain(smoke)
})

Deno.test("a pull request that changes the website, a published guide, the lockfile or ci-browser.yml runs Lighthouse", async () => {
  const ci = await browserWorkflow()
  const files = [`apps/mpa/routes/index.tsx`, `docs/billing.md`, `deno.lock`, BROWSER]
  for (const file of files) {
    const steps = blockingSteps(ci, `deno task lighthouse`, `pull_request`, `main`, [file])
    expect({ file, steps }).toEqual({ file, steps: [`lighthouse`] })
  }
})

Deno.test("the nightly run and a tag run Lighthouse whatever they change, and a push to main never", async () => {
  const ci = await browserWorkflow()
  for (const event of [`cron`, `tag`]) {
    const steps = blockingSteps(ci, `deno task lighthouse`, event, `main`, [`apps/api/x.ts`])
    expect({ event, steps }).toEqual({ event, steps: [`lighthouse`] })
  }
  const website = [`apps/mpa/routes/index.tsx`]
  expect(blockingSteps(ci, `deno task lighthouse`, `push`, `main`, website)).toEqual([])
})

Deno.test("a pull request and its title edit measure the quick pages, and the nightly run and a tag every page", async () => {
  // run.sh measures every page unless LIGHTHOUSE_PAGES=quick; only a pull request and its title
  // edit may set it.
  const commands = list((await browserWorkflow()).steps?.lighthouse?.commands).map((line) =>
    line.trim()
  )
  const at = commands.indexOf(`deno task lighthouse`)
  expect(commands.slice(at - 1, at)).toEqual([
    `case "$\${CI_PIPELINE_EVENT}" in pull_request | pull_request_metadata) export LIGHTHOUSE_PAGES=quick ;; esac`,
  ])
  expect(commands.filter((line) => line.includes(`LIGHTHOUSE_PAGES`))).toHaveLength(1)
})

const IMAGES = [`image-node`, `image-bun`, `image-mpa-node`, `image-mpa-bun`]

/** The image steps that run for `event` on `main` when `changed` files changed. */
const imagesFor = async (event: string, changed: string[]) => {
  const steps = (await workflow()).steps ?? {}
  return IMAGES.filter((name) => steps[name] && runsFor(steps[name], event, `main`, changed))
}

Deno.test("a pull request that changes only source builds no image, a push to main and a tag build all four, and the nightly run none", async () => {
  const files = [
    `docs/screenshots/a.png`,
    `README.md`,
    `tests/x.test.ts`,
    `.claude/x.md`,
    `apps/mpa/routes/index.tsx`,
    `libs/server/db/x.ts`,
    `i18n/de.json`,
    `docs/billing.md`,
    `media/demo/demo.webm`,
    `apps/api/+main.ts`,
    `infra/compose/x.yml`,
  ]
  for (const file of files) {
    expect({ file, images: await imagesFor(`pull_request`, [file]) }).toEqual({ file, images: [] })
  }
  for (const event of [`push`, `tag`]) {
    expect({ event, images: await imagesFor(event, [`apps/api/+main.ts`]) }).toEqual({
      event,
      images: IMAGES,
    })
  }
  expect(await imagesFor(`cron`, [])).toEqual([])
})

Deno.test("a pull request that changes a Dockerfile, .dockerignore, the manifest, the lockfile or the workflow builds all four images", async () => {
  const files = [
    `apps/api/dockerfile.node`,
    `apps/api/dockerfile.bun`,
    `apps/mpa/dockerfile.node`,
    `apps/mpa/dockerfile.bun`,
    `.dockerignore`,
    `deno.jsonc`,
    `deno.lock`,
    `.woodpecker/ci.yml`,
  ]
  for (const file of files) {
    expect({ file, images: await imagesFor(`pull_request`, [file]) }).toEqual({
      file,
      images: IMAGES,
    })
  }
})

Deno.test("the smoke set holds the sign-in and the notes specs", () => {
  expect(SMOKE_SPECS).toContain("auth-profile-ws-push.e2e.ts")
  expect(SMOKE_SPECS).toContain("sign-in-next.e2e.ts")
  expect(SMOKE_SPECS).toContain("notes.e2e.ts")
})

Deno.test("every spec of the smoke set is a file in e2e/", async () => {
  // A name with no file would go to Playwright as a filter that matches nothing, and the run
  // would still pass on the other specs.
  for (const name of SMOKE_SPECS) {
    const info = await Deno.stat(fromFileUrl(new URL(`e2e/${name}`, ROOT))).catch(() => null)
    expect(
      { name, isFile: info?.isFile ?? false },
      `Every spec of the smoke set is a file in e2e/, or Playwright silently runs nothing for it (docs/browser-tests.md); fix or remove the name below in SMOKE_SPECS in infra/scripts/e2e-local-plan.ts.`,
    ).toEqual({ name, isFile: true })
  }
})

Deno.test("a pull request runs the smoke set in a step that fails the pipeline", async () => {
  expect(blockingSteps(await browserWorkflow(), SMOKE, "pull_request", "main")).toEqual([
    "e2e-smoke",
  ])
  expect(blockingSteps(await workflow(), SMOKE, "pull_request", "main")).toEqual([])
})

Deno.test("only the nightly run runs the whole suite, and it skips the smoke set", async () => {
  const ci = await browserWorkflow()
  expect(blockingSteps(ci, SUITE, "cron", "main")).toEqual(["e2e-full"])
  expect(blockingSteps(ci, SMOKE, "cron", "main")).toEqual([])
  // A push to main would be cancelled by the next merge before the suite ends.
  expect(blockingSteps(ci, SUITE, "push", "main")).toEqual([])
  expect(blockingSteps(ci, SUITE, "pull_request", "main")).toEqual([])
  // A release waits for ci-browser: the whole suite must not stand between a tag and its images,
  // and the smoke set must.
  expect(blockingSteps(ci, SUITE, "tag", "main")).toEqual([])
  expect(blockingSteps(ci, SMOKE, "tag", "main")).toEqual(["e2e-smoke"])
})

Deno.test("a push to main runs only install, audit, check, secrets, the four images and the Android build, whatever it changes", async () => {
  // Its pull request already ran the rest; the slow steps would be cancelled by the next merge.
  expect(runsFor(await workflow(), `push`, `main`)).toBe(true)
  for (const changed of [[], [`apps/api/x.ts`], [`apps/mpa/routes/index.tsx`, `deno.lock`]]) {
    const ran = (await ranInCi(`push`, changed)).sort()
    expect({ changed, ran }).toEqual({
      changed,
      ran: [`install`, `audit`, `check`, `secrets`, ...IMAGES, `android`].sort(),
    })
  }
})

Deno.test("a pull request and its title edit build the Android app only when they change the app, the task or the workflow", async () => {
  const android = (await workflow()).steps?.android
  expect(android).toBeDefined()
  for (const event of [`pull_request`, `pull_request_metadata`]) {
    for (const file of [`apps/android/capacitor.config.json`, `deno.jsonc`, CI]) {
      expect({ event, file, runs: runsFor(android!, event, `main`, [file]) }).toEqual({
        event,
        file,
        runs: true,
      })
    }
    for (const file of [`apps/spa/src/main.tsx`, `deno.lock`, `docs/android.md`]) {
      expect({ event, file, runs: runsFor(android!, event, `main`, [file]) }).toEqual({
        event,
        file,
        runs: false,
      })
    }
  }
  expect(runsFor(android!, `cron`, `main`, [])).toBe(false)
})

Deno.test("a pull request and its title edit run the video cut's ffmpeg flow only when they change the tool, the task or the workflow", async () => {
  const video = (await workflow()).steps?.video
  expect(video).toBeDefined()
  expect(runs(video!, `deno task video:test`)).toBe(true)
  for (const event of [`pull_request`, `pull_request_metadata`]) {
    for (
      const file of [
        `infra/scripts/video-cut.ts`,
        `infra/scripts/video-cut-lib.test.ts`,
        `deno.jsonc`,
        CI,
      ]
    ) {
      expect({ event, file, runs: runsFor(video!, event, `main`, [file]) }).toEqual({
        event,
        file,
        runs: true,
      })
    }
    for (const file of [`infra/scripts/deploy.ts`, `docs/video.md`, `deno.lock`]) {
      expect({ event, file, runs: runsFor(video!, event, `main`, [file]) }).toEqual({
        event,
        file,
        runs: false,
      })
    }
  }
  expect(runsFor(video!, `push`, `main`, [`infra/scripts/video-cut.ts`])).toBe(false)
})

/** The runs of ci.yml these tests walk: each event, with files a run of it may change. */
const CI_RUNS: [string, string[]][] = [
  [`pull_request`, [`apps/api/x.ts`]],
  [`pull_request_metadata`, [`apps/api/x.ts`]],
  [`pull_request`, [`apps/android/capacitor.config.json`, `deno.lock`, CI]],
  [`pull_request`, [`README.md`]],
  [`push`, [`apps/api/x.ts`]],
  [`tag`, []],
  [`cron`, []],
]

Deno.test("integration runs in the same stage as check, not after it, on every event that runs it", async () => {
  // `check` takes minutes, and `integration` needs nothing it makes (#1179).
  const ci = await workflow()
  let compared = 0
  for (const [event, changed] of CI_RUNS) {
    const order = stages(ci, event, `main`, changed)
    if (stageOf(order, `integration`) === -1) continue
    compared++
    expect({ event, changed, integration: stageOf(order, `integration`) }).toEqual({
      event,
      changed,
      integration: stageOf(order, `check`),
    })
  }
  // A pull request, its title edit, the Android pull request, a tag and the nightly run.
  expect(compared).toBe(5)
})

Deno.test("no two steps of one stage install packages into the shared checkout, and none installs beside check", async () => {
  // Steps of one stage run at once in one checkout: two installs write the same files, and
  // `check`'s walkers fail on a file that appears mid-read. Before `install` has populated
  // `node_modules`, every `deno task` writes `node_modules` under `"nodeModulesDir": "auto"`.
  const ci = await workflow()
  const manifest = parseJsonc(await read(`deno.jsonc`)) as {
    nodeModulesDir?: string
    tasks?: Record<string, TaskDefinition>
  }
  expect(manifest.nodeModulesDir).toBe(`auto`)
  const installing = tasksRunningDenoInstall(manifest.tasks ?? {})
  expect(installing.has(`android:build`)).toBe(true)
  for (const [event, changed] of CI_RUNS) {
    const violations = stageInstallViolations(
      stages(ci, event, `main`, changed),
      ci.steps ?? {},
      installing,
      CI,
    )
    if (violations.length > 0) {
      throw new Error(
        `Steps of one stage share the checkout, so at most one installs packages and none beside check (tests/ci-browser-tests.test.ts). (${event}, changed: [${
          changed.join(`, `)
        }]) ${violations.map((v) => v.message).join(`\n`)}`,
      )
    }
  }
})

Deno.test("ci-browser runs on a pull request, its title edit, a tag and the nightly run, and never on a push", async () => {
  // A push to main runs no browser step, and deploy.yml.example waits for ci alone.
  const events = list((await browserWorkflow()).when).flatMap(({ event }) => list(event)).sort()
  expect(events).toEqual([`cron`, `pull_request`, `pull_request_metadata`, `tag`])
})

Deno.test("the nightly run on main runs every check and test step but no image and no smoke set", async () => {
  for (const path of [CI, BROWSER]) {
    const ci = await workflow(path)
    expect(runsFor(ci, `cron`, `main`)).toBe(true)
    const schedules = list(ci.when).filter(({ event }) => !event || list(event).includes(`cron`))
    if (schedules.length !== 1 || schedules[0].cron !== `nightly`) {
      throw new Error(`In ${path}, set cron: nightly under event: cron to skip nightly-deploy.`)
    }
  }
  expect((await ranInCi(`cron`)).sort()).toEqual([
    `alert-rules`,
    `audit`,
    `backup-restore`,
    `browser`,
    `check`,
    `e2e-full`,
    `install`,
    `integration`,
    `lighthouse`,
    `ready`,
    `runtimes`,
    `secrets`,
  ])
})

Deno.test("the browser-test guide and the CI guide name every spec of the smoke set", async () => {
  for (const path of ["docs/browser-tests.md", "docs/woodpecker-ci-setup.md"]) {
    const text = await read(path)
    const missing = SMOKE_SPECS.filter((name) => !text.includes(name))
    expect(
      { path, missing },
      `The browser-test guide and the CI guide name every spec of the smoke set (tests/ci-browser-tests.test.ts); name each spec below in the doc below.`,
    ).toEqual({ path, missing: [] })
  }
})

/** Markdown files that no app, image or test reads, apart from `check`. */
const MARKDOWN_ONLY = [
  `README.md`,
  `AGENTS.md`,
  `i18n/TRANSLATING.md`,
  `docs/decisions/a.md`,
  `libs/domain/README.md`,
  `.github/ISSUE_TEMPLATE/a.md`,
]
const STACK = [`integration`, `backup-restore`, `alert-rules`, `browser`, `runtimes`, `e2e-smoke`]

/** Files no step of ci-browser.yml reads: neither `browser` nor `e2e-smoke` runs for them. */
const NOT_BROWSER = [
  `infra/backup/run.sh`,
  `README.md`,
  `AGENTS.md`,
  `docs/decisions/a.md`,
  `.github/ISSUE_TEMPLATE/a.md`,
  `.claude/skills/a/SKILL.md`,
  `tests/x.test.ts`,
]

Deno.test("a pull request that changes only Markdown no app loads runs check and none of the other stack steps", async () => {
  for (const file of MARKDOWN_ONLY) {
    const ran = await ranInCi(`pull_request`, [file])
    const stack = STACK.filter((name) => name !== `browser` && name !== `e2e-smoke`)
    expect({ file, ran: ran.filter((name) => stack.includes(name)) }).toEqual({ file, ran: [] })
    expect({ file, check: ran.includes(`check`) }).toEqual({ file, check: true })
  }
})

Deno.test("a pull request or title edit that changes only files the browser steps do not read skips browser and e2e-smoke but still runs ready", async () => {
  const ci = await browserWorkflow()
  for (const event of [`pull_request`, `pull_request_metadata`]) {
    for (const file of NOT_BROWSER) {
      const ran = stages(ci, event, `main`, [file]).flat()
      expect({ event, file, ran }).toEqual({ event, file, ran: [`ready`] })
    }
  }
})

Deno.test("a pull request or title edit that changes the apps, libs, i18n or e2e runs both browser steps, and a guide or the demo video runs browser only", async () => {
  const ci = await browserWorkflow()
  for (const event of [`pull_request`, `pull_request_metadata`]) {
    for (const file of [`apps/admin/src/a.ts`, `libs/ui/a.tsx`, `i18n/en.ts`, `e2e/admin.e2e.ts`]) {
      const ran = stages(ci, event, `main`, [file]).flat()
      expect({ event, file, both: [`browser`, `e2e-smoke`].filter((name) => ran.includes(name)) })
        .toEqual({ event, file, both: [`browser`, `e2e-smoke`] })
    }
    for (const file of [`docs/capacity.md`, `media/demo/demo.mp4`]) {
      const ran = stages(ci, event, `main`, [file]).flat()
      expect({ event, file, browser: ran.includes(`browser`), smoke: ran.includes(`e2e-smoke`) })
        .toEqual({ event, file, browser: true, smoke: false })
    }
  }
})

Deno.test("ci-browser runs its ready step on every event it runs on, whatever changed, so its status always arrives", async () => {
  // A workflow left with no step posts no status, and branch protection requires
  // ci/woodpecker/pr/ci-browser: a pull request that changes only Markdown could never merge.
  const ci = await browserWorkflow()
  expect(ci.steps?.ready?.when).toBeUndefined()
  for (const event of [`pull_request`, `pull_request_metadata`, `tag`, `cron`]) {
    for (const changed of [[], [`README.md`], MARKDOWN_ONLY, [`apps/api/x.ts`]]) {
      const ran = stages(ci, event, `main`, changed).flat()
      expect({ event, changed, ready: ran.includes(`ready`) }).toEqual({
        event,
        changed,
        ready: true,
      })
    }
  }
})

Deno.test("a pull request that changes Markdown and any other file, the nightly run and a tag run the stack", async () => {
  const cases: [string, string[]][] = [
    [`pull_request`, [`README.md`, `apps/api/x.ts`]],
    [`pull_request`, [`libs/server/blog/seed-posts/a.md`]],
    [`pull_request`, [`apps/mpa/lighthouse/posts/a.md`]],
    [`cron`, []],
    [`tag`, [`README.md`]],
  ]
  for (const [event, changed] of cases) {
    const ran = await ranInCi(event, changed)
    // The nightly run's e2e-full runs every spec of the smoke set.
    const stack = STACK.filter((name) => name !== `e2e-smoke` || event !== `cron`)
    expect({ event, changed, missing: stack.filter((name) => !ran.includes(name)) })
      .toEqual({ event, changed, missing: [] })
  }
})

Deno.test("a pull request that changes only a published guide runs the browser tests and Lighthouse", async () => {
  const changed = [`docs/capacity.md`]
  const order = stages(await browserWorkflow(), `pull_request`, `main`, changed)
  expect(stageOf(order, `lighthouse`)).toBeGreaterThan(stageOf(order, `browser`))
  const ran = await ranInCi(`pull_request`, changed)
  expect(ran.filter((name) => STACK.includes(name))).toEqual([`browser`])
})

const WIP = `.woodpecker/wip.yml`
const WIP_TITLE = `CI_COMMIT_MESSAGE startsWith "[WIP]"`

Deno.test("a title edit that drops [WIP] runs the same steps as a pull request in both workflows, whatever it changes", async () => {
  // A step without the `pull_request_metadata` twin would be skipped, and the short run would
  // still report the required `ci/woodpecker/pr/ci` or `ci/woodpecker/pr/ci-browser` check green.
  const cases = [
    [],
    [`apps/api/x.ts`],
    [`apps/mpa/routes/index.tsx`],
    [`docs/capacity.md`],
    [`README.md`],
    [`apps/api/dockerfile.node`],
    [`tests/x.test.ts`],
  ]
  for (const path of [CI, BROWSER]) {
    const ci = await workflow(path)
    for (const changed of cases) {
      const edit = stages(ci, `pull_request_metadata`, `main`, changed)
      expect({ path, changed, edit }).toEqual({
        path,
        changed,
        edit: stages(ci, `pull_request`, `main`, changed),
      })
    }
  }
})

Deno.test("ci.yml and ci-browser.yml run on a pull request or a title edit only without [WIP], and wip.yml only with it", async () => {
  const conditions = (workflow: Step) =>
    list(workflow.when).map(({ event, evaluate }) => ({ event, evaluate }))
  const pullRequest = (workflow: Step) =>
    conditions(workflow).filter(({ event }) => `${event}`.startsWith(`pull_request`))
  for (const path of [CI, BROWSER]) {
    expect({ path, conditions: pullRequest(await workflow(path)) }).toEqual({
      path,
      conditions: [
        { event: `pull_request`, evaluate: `not (${WIP_TITLE})` },
        {
          event: `pull_request_metadata`,
          evaluate: [
            `CI_PIPELINE_EVENT_REASON contains "edited" && not (CI_COMMIT_MESSAGE startsWith "[WIP]") &&`,
            `not (CI_PREV_COMMIT_SHA == CI_COMMIT_SHA && CI_PREV_COMMIT_REF == CI_COMMIT_REF &&`,
            `CI_PREV_COMMIT_REFSPEC == CI_COMMIT_REFSPEC &&`,
            `CI_PREV_PIPELINE_EVENT in ["pull_request", "pull_request_metadata"] &&`,
            `CI_PREV_PIPELINE_STATUS in ["pending", "running", "success"] &&`,
            `not (CI_PREV_COMMIT_MESSAGE startsWith "[WIP]"))`,
          ].join(` `),
        },
      ],
    })
  }
  expect(conditions(parse(await read(WIP)) as Step)).toEqual([
    { event: `pull_request`, evaluate: WIP_TITLE },
  ])
})

Deno.test("wip.yml skips a pull request that changes no file yet", async () => {
  const paths = list((parse(await read(WIP)) as Step).when).map(({ path }) => path)
  expect(paths).toEqual([{ include: [`**`], on_empty: false }])
})

Deno.test("wip.yml runs exactly ci.yml's install, check and secrets steps", async () => {
  // YAML anchors do not cross files, so wip.yml holds copies; a fix in ci.yml must reach both.
  const ci = (await workflow()).steps ?? {}
  const wip = (parse(await read(WIP)) as { steps?: Record<string, Step> }).steps ?? {}
  expect(Object.keys(wip)).toEqual([`install`, `check`, `secrets`])
  // `check` has no reuse lookup: this workflow never runs on a title edit.
  const expected: typeof ci = { ...ci, check: { ...ci.check, commands: [`deno task check`] } }
  for (const name of [`install`, `check`, `secrets`]) {
    expect({ name, step: wip[name] }).toEqual({ name, step: expected[name] })
  }
})

Deno.test("ci-browser.yml's services are copies of ci.yml's", async () => {
  // YAML anchors do not cross files: a drifted Postgres would test another version.
  // `valkey-smoke` copies `valkey`.
  const services = async (path: string) => (await workflow(path)).services ?? {}
  const { "valkey-smoke": smoke, ...browser } = await services(BROWSER)
  const ci = await services(CI)
  const fix =
    `YAML anchors do not cross files, so ${BROWSER} copies the services of ${CI} (tests/ci-browser-tests.test.ts); copy the part below from ${CI} into ${BROWSER}.`
  expect(browser, fix).toEqual(ci)
  expect(smoke, fix).toEqual(ci.valkey)
})

Deno.test("a release waits for both CI workflows, and a deploy on a push for ci alone", async () => {
  // A tag runs both; a push to main runs no ci-browser, which a deploy must not wait for.
  const dependsOn = async (path: string) => list((await workflow(path)).depends_on)
  expect(await dependsOn(`.woodpecker/release.yml`)).toEqual([`ci`, `ci-browser`])
  expect(await dependsOn(`.woodpecker/deploy.yml.example`)).toEqual([`ci`])
})

Deno.test("no CI Valkey saves a snapshot, since the services share the checkout folder", async () => {
  // Two Valkeys saving at once in one folder collide on the same temporary file name, and the
  // loser refuses every write until its next save: the warm-up's cleanup then answered 500 (#1270).
  for (const path of [CI, BROWSER]) {
    const services = (await workflow(path)).services ?? {}
    const valkeys = Object.entries(services).filter(([name]) => name.startsWith(`valkey`))
    expect(valkeys.length).toBeGreaterThan(0)
    for (const [, service] of valkeys) {
      expect(
        JSON.stringify(list((service as { entrypoint?: unknown }).entrypoint)),
        `No CI Valkey saves a snapshot, since the services share one checkout folder (tests/ci-browser-tests.test.ts); add --save "" to the entrypoint of each Valkey service in ${path}.`,
      ).toContain(`"--save",""`)
    }
  }
})

Deno.test(`#1732 Git comes from the pinned image for all four callers`, async () => {
  const image = (await browserWorkflow()).steps!.browser.image
  for (
    const [path, name] of [[CI, `check`], [CI, `integration`], [WIP, `check`], [
      `.woodpecker/release.yml`,
      `changelog`,
    ]]
  ) {
    const step = (await workflow(path)).steps![name]
    expect(step.image, `Use the Git-equipped browser image for ${path} ${name}.`).toBe(image)
    expect(step.commands!.join(`\n`)).not.toContain(`apt-get`)
  }
})

Deno.test(`#1732 browser scripts build both apps once and Lighthouse can run alone`, async () => {
  const { browser, lighthouse } = (await browserWorkflow()).steps!
  expect(browser.commands!.join(`\n`)).not.toMatch(/deno task (?:spa:|mpa:)?build/)
  expect(lighthouse.commands).toContain(`test -f apps/mpa/dist/server.js || deno task mpa:build`)
})
