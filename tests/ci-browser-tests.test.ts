/// <reference lib="deno.ns" />
/**
 * Holds which browser tests CI runs. A pull request's CI is two workflows that run at the same
 * time: `.woodpecker/ci.yml` (`audit`, `check`, `secrets`, the stack's steps and the images) and
 * `.woodpecker/ci-browser.yml` (`browser`, `lighthouse`, `e2e-smoke`). A scheduled run adds
 * `.woodpecker/e2e-shards.yml`, the whole suite in four parts, after ci-browser. A merge is
 * allowed on their pull-request checks alone, so ci-browser must run the smoke set (`SMOKE_SPECS` of `infra/scripts/e2e-local-plan.ts`), and the set
 * must keep the sign-in and the notes specs: without either, a pull request that breaks that
 * screen shows green again. The one exception is a pull request that changes only Markdown
 * outside the product (`markdown_only` in ci.yml): it skips the steps that start the stack. A
 * pull request that changes no file the browser steps read (`browser_paths`, `smoke_paths` in
 * ci-browser.yml, held by `ci-browser-paths.test.ts`) skips `browser` and `e2e-smoke`, and
 * ci-browser still runs its `ready` step, so its required status arrives. A push to `main` runs
 * only the steps its test below names, and no ci-browser. A pull request builds the Android app
 * only when it changes `apps/android`, `deno.jsonc` or ci.yml, and runs the video cut's ffmpeg
 * flow (`video`) only when it changes `infra/scripts/video-cut*`, `deno.jsonc` or ci.yml. The
 * whole suite runs in the nightly cron run on `main`, where a red run is seen but blocks nobody and no push cancels it.
 * `docs/browser-tests.md` and `docs/woodpecker-ci-setup.md` name the specs of the set. Lighthouse
 * measures in a stage of its own, with no other step of its workflow beside it. A pull request
 * runs it only when it changes a file the website is built from; the nightly run and a tag run it
 * unless `browser` failed. `nightly-workflows.test.ts` holds the other nightly workflows. A pull request runs the smoke set
 * beside `browser`, on a Valkey service of its own, and Lighthouse after both. A pull request measures only the
 * quick pages. A pull request builds the nine images only when it changes what decides
 * whether an image builds: their Dockerfiles, `.dockerignore`, `deno.jsonc`, `deno.lock` and the
 * workflow. A source change that breaks a bundle is caught by the nightly run, which builds
 * them and the Android app, as a tag does before release.yml publishes; a push to `main` and the
 * hourly run build none (https://github.com/spy4x/ringmaster-prototype/issues/296). A pull
 * request titled `[WIP]` runs only `install`, `check` and `secrets` (`.woodpecker/wip.yml`, copies
 * of ci.yml's), and removing `[WIP]` from the title (`pull_request_metadata`) runs the same steps
 * as a pull request, in both workflows. A release waits for both
 * (`.woodpecker/release.yml`). In ci.yml, `install` writes node_modules first; `check` and the
 * stack's steps then run at once in one stage, so `integration` never waits for `check`, and no two
 * steps of a stage install into the shared checkout.
 */

import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"
import { parse as parseJsonc } from "@std/jsonc"
import { parse } from "@std/yaml"
import { CHANGED_FLAG, SMOKE_FLAG, SMOKE_SPECS } from "../infra/scripts/e2e-local-plan.ts"
import {
  stageInstallViolations,
  type TaskDefinition,
  tasksRunningDenoInstall,
} from "./ci-stage-install.ts"
import {
  blockingSteps,
  GITHUB_BROWSER_REPO,
  list,
  runs,
  runsFor,
  stages,
  type Step,
} from "./woodpecker-when.ts"

const ROOT = new URL("../", import.meta.url)
const read = (path: string) => Deno.readTextFile(fromFileUrl(new URL(path, ROOT)))

const CI = ".woodpecker/ci.yml"
const BROWSER = ".woodpecker/ci-browser.yml"
const SHARDS = ".woodpecker/e2e-shards.yml"
// Both stop after a few failed tests: with sign-in broken every test fails slowly, and a red
// check must not take the step's whole limit.
const SUITE = "deno task e2e:local --max-failures=10 --shard=${SHARD}"
const SMOKE = `deno task e2e:local ${SMOKE_FLAG} ${CHANGED_FLAG} --workers=2 --max-failures=3`

/** A workflow: its own `when` and `depends_on`, its steps and its services. */
type Workflow = Step & { steps?: Record<string, Step>; services?: Record<string, unknown> }

const workflow = async (path = CI) => parse(await read(path)) as Workflow
const browserWorkflow = () => workflow(BROWSER)

/**
 * The steps the three test workflows here run for `event` on `main` when `changed` files changed,
 * as one list. A workflow whose own `when` does not hold for the event runs nothing.
 */
async function ranInCi(event: string, changed: string[] = []): Promise<string[]> {
  const ran: string[] = []
  for (const ci of [await workflow(), await browserWorkflow(), await workflow(SHARDS)]) {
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

Deno.test("a tag runs a step whatever the condition's branch, as in Woodpecker 3.20.1", () => {
  const step = { when: { event: "tag", branch: "main" } }
  expect(runsFor(step, "tag", "x")).toBe(true)
  expect(runsFor(step, "push", "x")).toBe(false)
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

Deno.test(`only pull requests and title edits run the website suite with two workers`, async () => {
  const ci = await browserWorkflow()
  const command = `case "$\${CI_PIPELINE_EVENT}" in
  pull_request | pull_request_metadata) e2e/mpa/run.sh --workers=2 ;;
  *) e2e/mpa/run.sh ;;
esac`
  for (const event of [`pull_request`, `pull_request_metadata`, `tag`, `cron`]) {
    const steps = blockingSteps(ci, command, event, `main`, [`apps/mpa/routes/index.tsx`])
    expect(steps, `Restore the website worker selection in ${BROWSER} for ${event}.`).toEqual([
      `browser`,
    ])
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

const IMAGES = [
  `image-node`,
  `image-bun`,
  `image-mpa-node`,
  `image-mpa-bun`,
  `image-base`,
  `image-api`,
  `image-spa`,
  `image-mpa`,
  `image-admin`,
]

/** The image steps that run for `event` on `main` when `changed` files changed. */
const imagesFor = async (event: string, changed: string[]) => {
  const steps = (await workflow()).steps ?? {}
  return IMAGES.filter((name) => steps[name] && runsFor(steps[name], event, `main`, changed))
}

Deno.test("a pull request that changes only source, a push to main and the hourly run build no image, and a tag and the nightly run build all nine", async () => {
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
  const fix = `Build the images on the nightly run and a tag: fix image_when in ${CI}.`
  for (const changed of [[`apps/api/+main.ts`], [`deno.lock`, CI]]) {
    expect(await imagesFor(`push`, changed), fix).toEqual([])
  }
  expect(await imagesFor(`cron:hourly`, []), fix).toEqual([])
  expect(await imagesFor(`cron:nightly`, []), fix).toEqual(IMAGES)
  // release.yml publishes the images one by one and waits for ci, so all nine must build first.
  expect(await imagesFor(`tag`, []), fix).toEqual(IMAGES)
})

Deno.test("the registry service runs exactly when the image steps do", async () => {
  const ci = await workflow()
  const registry = ci.services?.registry as Step
  expect(registry).toBeDefined()
  for (
    const event of [
      `pull_request`,
      `pull_request_metadata`,
      `push`,
      `tag`,
      `cron:nightly`,
      `cron:hourly`,
    ]
  ) {
    for (const changed of [[`apps/api/+main.ts`], [`apps/admin/dockerfile.prod`]]) {
      expect({ event, changed, runs: runsFor(registry, event, `main`, changed) }).toEqual({
        event,
        changed,
        runs: (await imagesFor(event, changed)).length > 0,
      })
    }
  }
})

Deno.test("a pull request that changes a Dockerfile, .dockerignore, the manifest, the lockfile or the workflow builds all nine images", async () => {
  const files = [
    `Dockerfile.base`,
    `apps/api/dockerfile`,
    `apps/api/dockerfile.node`,
    `apps/api/dockerfile.bun`,
    `apps/spa/dockerfile.prod`,
    `apps/mpa/dockerfile.prod`,
    `apps/mpa/dockerfile.node`,
    `apps/mpa/dockerfile.bun`,
    `apps/admin/dockerfile.prod`,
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

Deno.test("pull requests, title edits and tags run the smoke set on two workers", async () => {
  const ci = await browserWorkflow()
  for (const event of [`pull_request`, `pull_request_metadata`, `tag`]) {
    expect(
      blockingSteps(ci, SMOKE, event, `main`),
      `Run the smoke set on two workers on ${event}: make "${SMOKE}" a command of the e2e-smoke step in ${BROWSER}.`,
    ).toEqual([`e2e-smoke`])
  }
})

Deno.test("only scheduled runs run the whole suite, and they skip the smoke set", async () => {
  const ci = await browserWorkflow()
  const full = await workflow(SHARDS)
  expect(blockingSteps(full, SUITE, "cron", "main")).toEqual(["e2e-shards"])
  expect(blockingSteps(ci, SUITE, "cron", "main")).toEqual([])
  expect(blockingSteps(ci, SMOKE, "cron", "main")).toEqual([])
  // The workflow itself must not start, or a pull request would report its status. A push to main
  // would be cancelled by the next merge before the suite ends.
  for (const event of [`pull_request`, `pull_request_metadata`, `push`, `tag`]) {
    expect({ event, starts: runsFor(full, event, `main`) }).toEqual({ event, starts: false })
  }
  // A release waits for ci-browser, where the smoke set must run.
  expect(blockingSteps(ci, SMOKE, "tag", "main")).toEqual(["e2e-smoke"])
})

Deno.test("a push to main runs only fetch-linked, install, audit, check and secrets, whatever it changes", async () => {
  // Its pull request already ran the rest; the slow steps would be cancelled by the next merge.
  expect(runsFor(await workflow(), `push`, `main`)).toBe(true)
  for (const changed of [[], [`apps/api/x.ts`], [`apps/android/x.json`, `deno.lock`, CI]]) {
    const ran = (await ranInCi(`push`, changed)).sort()
    expect({ changed, ran }).toEqual({
      changed,
      ran: [`fetch-linked`, `install`, `audit`, `check`, `secrets`].sort(),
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
  // A release must not be the first to find that the app does not build.
  for (
    const [event, builds] of [
      [`cron:nightly`, true],
      [`tag`, true],
      [`cron:hourly`, false],
      [`push`, false],
    ] as const
  ) {
    expect({ event, runs: runsFor(android!, event, `main`, [`apps/android/package.json`]) })
      .toEqual({ event, runs: builds })
  }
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
  [`cron:nightly`, []],
  [`cron:hourly`, []],
]

Deno.test("integration runs in the same stage as check, not after it, on every event that runs it", async () => {
  // `check` takes minutes, and `integration` needs nothing it makes.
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
  // A pull request, its title edit, the Android pull request, a tag and the two scheduled runs.
  expect(compared).toBe(6)
})

Deno.test("Android blocks CI alongside check on a tag, the nightly run and both pull request events", async () => {
  const ci = await workflow()
  for (const event of [`tag`, `cron:nightly`, `pull_request`, `pull_request_metadata`]) {
    const order = stages(ci, event, `main`, [`apps/android/package.json`])
    expect(
      order[stageOf(order, `check`)],
      `In ${CI}, run android beside check on ${event} by depending on install.`,
    ).toContain(`android`)
  }
  expect(ci.steps?.android.failure, `In ${CI}, let a failed APK build block a release.`)
    .not.toBe(`ignore`)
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
  // Only the exact isolated command can install beside check. Keep its build in sync with
  // the local task without loading the root workspace and installing its packages again.
  // CI differs in its downloads only: the install and the Gradle distribution are retried.
  const task = manifest.tasks?.[`android:build`]
  const command = typeof task === `string` ? task : task?.command
  const retried = (run: string) =>
    `timeout 300 ${run} || { sleep 10; timeout 300 ${run}; } || { sleep 30; timeout 300 ${run}; }`
  const build = `./gradlew assembleDebug --no-daemon`
  const inCi = command?.replace(`deno install --frozen`, retried(`deno install --frozen`))
    .replace(build, `${retried(`./gradlew --version --no-daemon`)} && ${build}`)
  const isolated = `set -eu
build=$(mktemp -d /tmp/android.XXXXXXXX)
trap 'find "$build" -delete' EXIT
mkdir "$build/apps"
cp -R apps/android "$build/apps/"
cd "$build"
links=$(find apps -type l -print -quit)
test -z "$links"
${inCi?.replaceAll(` && `, `\n`)}`
  const steps = ci.steps!
  const commands = list(steps.android.commands)
  expect(
    commands.at(-1)?.trim(),
    `In ${CI}, build Android in a link-free temporary copy using the frozen android:build command.`,
  ).toBe(isolated)
  steps.android.commands = commands.slice(0, -1)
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

Deno.test("both CI workflows accept pull requests, edits and tags, and only ci accepts pushes to main", async () => {
  for (const path of [CI, BROWSER]) {
    const ci = await workflow(path)
    const events = list(ci.when).flatMap(({ event }) => list(event)).filter((e) => e !== `cron`)
    const expected = [`pull_request`, `pull_request_metadata`, `tag`]
    if (path === CI) expected.push(`push`)
    expect(events.sort(), `Restore the non-cron events in ${path}.`).toEqual(expected.sort())
    expect(runsFor(ci, `push`, `feature`), `Exclude feature pushes in ${path}.`).toBe(false)
  }
})

Deno.test("hourly and nightly run every check and test step but no smoke set, and nightly builds the images and the Android app too", async () => {
  const hourly = [
    `alert-rules`,
    `audit`,
    `backup-restore`,
    `browser`,
    `check`,
    `e2e-shards`,
    `fetch-linked`,
    `install`,
    `integration`,
    `lighthouse`,
    `ready`,
    `runtimes`,
    `secrets`,
  ]
  expect((await ranInCi(`cron:hourly`)).sort()).toEqual(hourly)
  expect((await ranInCi(`cron:nightly`)).sort()).toEqual([...hourly, ...IMAGES, `android`].sort())
})

Deno.test("every browser step of CI serves the specs the built SPA, so each run is one pass", async () => {
  for (
    const [path, name] of [
      [BROWSER, `e2e-smoke`],
      [SHARDS, `e2e-shards`],
      [`.woodpecker/e2e-switched.yml`, `e2e-switched`],
    ]
  ) {
    const { E2E_BUILT, E2E_SPA } = (await workflow(path)).steps?.[name].environment ?? {}
    expect(
      { E2E_BUILT, E2E_SPA },
      `The dev server sends about 620 modules per page: set E2E_BUILT: nginx and no E2E_SPA in step ${name} of ${path}.`,
    ).toEqual({ E2E_BUILT: `nginx`, E2E_SPA: undefined })
  }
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

Deno.test("a pull request that changes only Markdown no app loads runs check and none of the other stack steps", async () => {
  for (const file of MARKDOWN_ONLY) {
    const ran = await ranInCi(`pull_request`, [file])
    const stack = STACK.filter((name) => name !== `browser` && name !== `e2e-smoke`)
    expect({ file, ran: ran.filter((name) => stack.includes(name)) }).toEqual({ file, ran: [] })
    expect({ file, check: ran.includes(`check`) }).toEqual({ file, check: true })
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

Deno.test("app changes run the app checks, the nightly run and a tag run the whole stack", async () => {
  const cases: [string, string[]][] = [
    [`pull_request`, [`README.md`, `apps/api/x.ts`]],
    [`pull_request`, [`libs/server/blog/seed-posts/a.md`]],
    [`pull_request`, [`apps/mpa/lighthouse/posts/a.md`]],
    [`cron`, []],
    [`tag`, [`README.md`]],
  ]
  for (const [event, changed] of cases) {
    const ran = await ranInCi(event, changed)
    // The nightly run's e2e-shards runs every spec of the smoke set.
    const stack = event === `pull_request`
      ? [`integration`, `browser`, `runtimes`, `e2e-smoke`]
      : STACK.filter((name) => name !== `e2e-smoke` || event !== `cron`)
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
  // `check` has no reuse lookup: this workflow never runs on a title edit. `install` skips Seed's
  // repository with `check`, its one reader here.
  const [, body = ``] = /then\n(.*)\nfi/s.exec(ci.check.commands?.[0] ?? ``) ?? []
  const commands = body.split(`\n`).map((line) => line.trim())
  const when = [{ evaluate: `CI_REPO != "${GITHUB_BROWSER_REPO}"` }]
  const install = { ...ci.install, when, depends_on: [] }
  const expected: typeof ci = { ...ci, install, check: { ...ci.check, commands } }
  for (const name of [`install`, `check`, `secrets`]) {
    expect({ name, step: wip[name] }).toEqual({ name, step: expected[name] })
  }
})

Deno.test("check and integration download their modules with two retries before they test", async () => {
  // Their containers start with an empty Deno cache. Deno itself retries a failed download at most
  // once, and not when the connection drops.
  const retried =
    /^(timeout 300 deno cache --frozen .+?) \|\| \{ sleep 10; \1; \} \|\| \{ sleep 30; \1; \}$/
  for (
    const [path, name, tests] of [
      [CI, `check`, `deno task check`],
      [CI, `integration`, `DENO_JOBS=4 deno task test:integration --parallel`],
      [WIP, `check`, `deno task check`],
    ]
  ) {
    const lines = ((await workflow(path)).steps?.[name].commands ?? [])
      .flatMap((command) => command.split(`\n`)).map((line) => line.trim())
    expect(
      lines[lines.indexOf(tests) - 1],
      `Put \`<cmd> || { sleep 10; <cmd>; } || { sleep 30; <cmd>; }\` right before \`${tests}\` in step ${name} of ${path}, with a \`timeout 300 deno cache --frozen\` command, so one dropped download does not fail the run (tests/ci-browser-tests.test.ts).`,
    ).toMatch(retried)
  }
})

Deno.test("ci-browser.yml's services are copies of ci.yml's", async () => {
  // YAML anchors do not cross files: a drifted Postgres would test another version.
  // `valkey-smoke` copies `valkey`.
  const services = async (path: string) => (await workflow(path)).services ?? {}
  const { "valkey-smoke": smoke, ...browser } = await services(BROWSER)
  // `registry` serves ci.yml's image steps only.
  const { registry: _registry, ...ci } = await services(CI)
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
  // loser refuses every write until its next save: the warm-up's cleanup then answered 500.
  for (const path of [CI, BROWSER, SHARDS]) {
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
