/// <reference lib="deno.ns" />
/**
 * Holds `.github/workflows/browser.yml`, which runs Seed's pull-request `check`, `lighthouse`,
 * `browser`, `e2e-smoke`, `integration` and `runtimes`, to the steps of those names in
 * `.woodpecker/`, those steps to skipping Seed's own pull requests only, its `file-store` job to
 * running the file store suite, and the `browser` job, the check branch protection requires, to
 * failing whenever a job that had to run did not pass. It also holds `main.yml`, which runs the
 * `check` of a push to `main`, except in a product that deploys every such push: there Woodpecker
 * runs it and `main.yml` is gone (docs/products.md, "GitHub too").
 */
import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"
import { parse } from "@std/yaml"
import { SLOW_OUTPUTS } from "../infra/scripts/browser-plan.ts"
import { GITHUB_BROWSER_REPO, runsFor, stages, type Step } from "./woodpecker-when.ts"

const read = (path: string) =>
  Deno.readTextFile(fromFileUrl(new URL(`../${path}`, import.meta.url)))

interface Job {
  needs?: string | string[]
  if?: string
  name?: string
  "runs-on": string
  "timeout-minutes": number
  outputs?: Record<string, string>
  container?: { image: string }
  env?: Record<string, string>
  services?: Record<string, { image: string; env?: Record<string, string>; options?: string }>
  steps: {
    uses?: string
    run?: string
    id?: string
    if?: string
    with?: Record<string, unknown>
    env?: Record<string, string>
  }[]
}

interface Workflow {
  steps: Record<string, Step>
  services: Record<string, { image: string; environment?: Record<string, string> }>
}

/**
 * A product that deploys every push to `main` deploys once `ci.yml` passes, so that workflow has to
 * run `check` there. Never Seed itself.
 */
const DEPLOYS = String(GITHUB_BROWSER_REPO) !== `spy4x/seed` &&
  await read(`.woodpecker/deploy.yml`).then(() => true, (error) => {
    if (error instanceof Deno.errors.NotFound) return false
    throw error
  })

const source = await read(`.github/workflows/browser.yml`)
const github = parse(source) as {
  on: unknown
  permissions: unknown
  concurrency: unknown
  jobs: Record<string, Job>
}
const browser = parse(await read(`.woodpecker/ci-browser.yml`)) as Workflow
const ci = parse(await read(`.woodpecker/ci.yml`)) as Workflow
const wip = parse(await read(`.woodpecker/wip.yml`)) as Workflow

/** `git` refuses the checkout in a job container, whose user does not own it. */
const SAFE_DIRECTORY = `git config --global --add safe.directory "$PWD"`

/** `test:runtime` and `test:integration` pick a pull request's test files from these two. */
const PULL_REQUEST = { CI_PIPELINE_EVENT: `pull_request`, CI_COMMIT_TARGET_BRANCH: `main` }

/** Workspace-local `DENO_DIR` restored from GitHub Actions cache on PRs and saved on `main`. */
const WORKSPACE_DENO_DIR = `\${{ github.workspace }}/.deno-cache`
const DENO_CACHE_PATH = `.deno-cache`
const CACHE_ACTION_RE = /^actions\/cache@[0-9a-f]{40}$/
const CACHE_RESTORE_ACTION_RE = /^actions\/cache\/restore@[0-9a-f]{40}$/
const CACHED_PR_JOBS = [`check`, `browser-pages`, `e2e-smoke`, `integration`, `file-store`]
const WOODPECKER_CACHE_SEED = `cp -a .deno-cache/. /tmp/deno-cache/`
const DENO_RUN_STEP_RE = /\bdeno (?:install|cache|task)\b/

const assertCacheBeforeDeno = (name: string, steps: Job[`steps`]) => {
  const cacheIndex = steps.findIndex((step) => step.uses?.startsWith(`actions/cache`))
  const firstDenoIndex = steps.findIndex((step) => step.run && DENO_RUN_STEP_RE.test(step.run))
  expect(cacheIndex, `${name}: cache step must be present`).toBeGreaterThan(-1)
  expect(firstDenoIndex, `${name}: deno run step must be present`).toBeGreaterThan(-1)
  expect(
    cacheIndex,
    `${name}: cache step must precede the first deno install/cache/task step`,
  ).toBeLessThan(firstDenoIndex)
}

const expectedCacheKey = async () => {
  const version = (await read(`infra/envs/.env.example`))
    .match(/^DENO_VERSION=(\d+\.\d+\.\d+)$/m)?.[1] ?? ``
  expect(version).toMatch(/^\d+\.\d+\.\d+$/)
  return `deno-\${{ runner.os }}-${version}-\${{ hashFiles('deno.lock') }}`
}

/** A pull request that changes many specs runs them all here, so this job gets longer. */
const E2E_SMOKE_MINUTES = 45

/** A job with no Woodpecker step: it runs the shell tests of Seed's scripts. */
const SHELL_TESTS = `shell-tests`

/** The other one: it runs the file store suite, and the planner skips it. */
const FILE_STORE = `file-store`

interface Mirror {
  job: string
  workflow: Workflow
  step: string
  /** The step's Valkey service. A job without one has no services. */
  valkey?: string
  /** The plan output that says whether the job runs. A job without one always runs. */
  output?: string
  env: Record<string, string>
  first: string[]
  /** How many of the step's last commands need one shell, so one GitHub step. */
  oneShell?: number
  /** The job's deadline in minutes, when it is not 30. */
  minutes?: number
}

/**
 * Each GitHub job, the Woodpecker workflow and step it runs, that step's Valkey and the plan output
 * for it. `env` is what Woodpecker sets itself that a command reads; `first` is what the step gets
 * from elsewhere in its pipeline: the `install` step's node_modules and a checkout it may read.
 */
const JOBS: Mirror[] = [
  {
    job: `check`,
    // wip.yml's `check` is ci.yml's without the reuse lookup, which asks Woodpecker.
    workflow: wip,
    step: `check`,
    minutes: 40,
    env: { ...PULL_REQUEST, DENO_DIR: WORKSPACE_DENO_DIR },
    first: [SAFE_DIRECTORY, ...ci.steps.install.commands!],
  },
  {
    job: `lighthouse`,
    workflow: browser,
    step: `lighthouse`,
    output: `lighthouse`,
    env: { CI_PIPELINE_EVENT: `pull_request` },
    first: [],
    // The first exports the variable the second reads.
    oneShell: 2,
  },
  {
    job: `browser-pages`,
    workflow: browser,
    step: `browser`,
    valkey: `valkey`,
    output: `pages`,
    env: { CI_PIPELINE_EVENT: `pull_request`, DENO_DIR: WORKSPACE_DENO_DIR },
    first: [],
  },
  {
    job: `e2e-smoke`,
    workflow: browser,
    step: `e2e-smoke`,
    valkey: `valkey-smoke`,
    output: `smoke`,
    // Woodpecker sets the list of changed files itself.
    env: {
      CI_PIPELINE_FILES: `\${{ needs.changes.outputs.specs }}`,
      DENO_DIR: WORKSPACE_DENO_DIR,
    },
    first: [],
    minutes: E2E_SMOKE_MINUTES,
  },
  {
    job: `integration`,
    workflow: ci,
    step: `integration`,
    valkey: `valkey`,
    output: `integration`,
    env: { ...PULL_REQUEST, DENO_DIR: WORKSPACE_DENO_DIR },
    first: [SAFE_DIRECTORY, ...ci.steps.install.commands!],
  },
  {
    job: `runtimes`,
    workflow: ci,
    step: `runtimes`,
    valkey: `valkey`,
    output: `runtimes`,
    env: {},
    first: [],
  },
]

const PLANNED = [
  ...JOBS.flatMap(({ job, output }) => output ? [{ job, output }] : []),
  { job: FILE_STORE, output: `files` },
]

Deno.test(`only a push to a pull request starts the workflow, which can only read and holds no secret`, () => {
  // No `types`: an `edited` run would replace the finished one in the merge tools.
  expect(github.on).toEqual({ pull_request: { branches: [`main`] } })
  expect(github.permissions).toEqual({ contents: `read` })
  expect(github.concurrency).toEqual({
    group: "browser-${{ github.event.pull_request.number }}",
    "cancel-in-progress": true,
  })
  expect(source).not.toMatch(/secrets\b|github\.token/)
  for (const [name, job] of Object.entries(github.jobs)) {
    expect(job).not.toHaveProperty(`continue-on-error`)
    for (const step of job.steps) {
      if (name !== SHELL_TESTS || step !== job.steps[0]) {
        expect(step).not.toHaveProperty(`continue-on-error`)
      }
      if (name !== SHELL_TESTS || step !== job.steps[1]) expect(step.if).toBeUndefined()
      if (!step.uses) continue
      expect(step.uses).toMatch(/@[0-9a-f]{40}$/)
      if (step.uses.startsWith(`actions/checkout@`)) {
        expect(step.with?.[`persist-credentials`]).toBe(false)
      }
    }
  }
})

Deno.test(`hourly dispatch runs both suites on the main event commit and propagates failures`, async () => {
  const path = `.github/workflows/hourly.yml`
  const hourly = parse(await read(path)) as typeof github
  expect(hourly.on, `${path}: allow only dispatch without inputs`).toEqual({
    workflow_dispatch: null,
  })
  expect(hourly.permissions, `${path}: grant only contents read`).toEqual({ contents: `read` })
  const suites = [FILE_STORE, SHELL_TESTS]
  expect(Object.keys(hourly.jobs).sort(), `${path}: run both suites`).toEqual(suites)
  for (const name of suites) {
    const job = hourly.jobs[name]
    const fix = `${path}: run ${name} unconditionally on main with browser.yml's steps`
    expect(job.if, fix).toBe(`github.ref == 'refs/heads/main'`)
    expect(job, fix).not.toHaveProperty(`needs`)
    expect(job, fix).not.toHaveProperty(`continue-on-error`)
    expect(job, fix).not.toHaveProperty(`permissions`)
    const [guard, ...steps] = job.steps
    expect(guard, `${path}: check main's exact case before checkout`).toEqual({
      run: `test "$GITHUB_REF" = refs/heads/main`,
    })
    expect(steps, fix).toEqual(github.jobs[name].steps)
    for (const step of steps) {
      if (step.uses?.startsWith(`actions/checkout@`)) {
        expect(step.with, `${path}: check out the event commit without credentials`).toEqual({
          "persist-credentials": false,
        })
      }
    }
  }
})

Deno.test(`browser needs every other job, runs always, and only the planned jobs can be skipped`, () => {
  const names = Object.keys(github.jobs)
  const jobs = [...JOBS.map(({ job }) => job), SHELL_TESTS, FILE_STORE]
  expect(names).toEqual([`changes`, ...jobs, `browser`])
  expect(github.jobs.browser.needs).toEqual(names.slice(0, -1))
  const output = (job: string) => PLANNED.find((entry) => entry.job === job)?.output
  expect(names.map((name) => [name, github.jobs[name].if, github.jobs[name].name])).toEqual([
    [`changes`, undefined, undefined],
    ...jobs.map((
      job,
    ) => [
      job,
      output(job) ? `needs.changes.outputs.${output(job)} == 'true'` : undefined,
      undefined,
    ]),
    [`browser`, `always()`, undefined],
  ])
  for (const job of jobs) {
    expect({ job, needs: github.jobs[job].needs })
      .toEqual({ job, needs: output(job) ? `changes` : undefined })
  }
})

Deno.test(`the file-store job runs deno task test:files outside a container`, () => {
  const { steps, container } = github.jobs[FILE_STORE]
  expect(container).toBeUndefined()
  expect(steps.flatMap(({ run }) => run ? [run] : []).at(-1)).toBe(`deno task test:files`)
})

Deno.test(`the changes job plans from the merge commit and passes every answer on`, () => {
  const { outputs, steps } = github.jobs.changes
  expect(outputs).toEqual(Object.fromEntries(
    [...PLANNED.map(({ output }) => output), `specs`]
      .map((output) => [output, `\${{ steps.plan.outputs.${output} }}`]),
  ))
  // An output the plan does not write is empty, and `browser` then refuses the skipped job.
  expect(PLANNED.map(({ output }) => output).sort()).toEqual([...SLOW_OUTPUTS].sort())
  expect(steps[0].with?.[`fetch-depth`]).toBe(2)
  expect(steps.find(({ id }) => id === `plan`)?.run).toMatch(/ infra\/scripts\/browser-plan\.ts$/)
})

Deno.test(`each GitHub job runs its Woodpecker step's commands in the same image, with the same env and services`, () => {
  for (const { job, workflow, step, valkey, env, first, oneShell, minutes = 30 } of JOBS) {
    const ours = github.jobs[job]
    const theirs = workflow.steps[step]
    expect(ours[`runs-on`]).toBe(`ubuntu-latest`)
    expect({ job, minutes: ours[`timeout-minutes`] }).toEqual({ job, minutes })
    expect({ job, container: ours.container }).toEqual({ job, container: { image: theirs.image } })
    expect({ job, env: ours.env }).toEqual({ job, env: { ...theirs.environment, ...env } })
    // GitHub waits for the services' health checks, so the port wait is left out.
    const commands = [
      ...first,
      ...theirs.commands!.filter((line) =>
        !line.includes(`Deno.connect`) && !line.includes(WOODPECKER_CACHE_SEED)
      ),
    ].map((line) => line.replaceAll(`$$`, `$`).trim())
    if (oneShell) commands.push(commands.splice(-oneShell).join(`\n`))
    expect({ job, run: ours.steps.flatMap(({ run }) => run ? [run.trim()] : []) })
      .toEqual({ job, run: commands })
    expect(ours.steps.some(({ env }) => env)).toBe(false)
    if (!valkey) {
      expect({ job, services: ours.services }).toEqual({ job, services: undefined })
      continue
    }
    expect(Object.keys(ours.services!)).toEqual([`postgres`, valkey])
    expect(ours.services!.postgres.image).toBe(workflow.services.postgres.image)
    expect(ours.services!.postgres.env).toEqual(workflow.services.postgres.environment)
    expect(ours.services![valkey].image).toBe(workflow.services[valkey].image)
    expect(ours.services![valkey].env).toEqual({
      VALKEY_EXTRA_FLAGS: `--requirepass ${theirs.environment!.KV_PASSWORD}`,
    })
    for (const service of Object.values(ours.services!)) {
      expect({ job, options: service.options }).toEqual({
        job,
        options: expect.stringContaining(`--health-cmd`),
      })
    }
  }
})

Deno.test(`check and integration check out the history their test selection diffs against`, () => {
  for (const job of [`check`, `integration`]) {
    expect({ job, depth: github.jobs[job].steps[0].with?.[`fetch-depth`] })
      .toEqual({ job, depth: 0 })
  }
})

Deno.test(`Woodpecker leaves the GitHub jobs' steps of Seed's own pull requests to GitHub`, () => {
  const changed = [`apps/mpa/x.ts`]
  const skipped = [
    [ci, `check`],
    [ci, `integration`],
    [ci, `runtimes`],
    [browser, `lighthouse`],
  ] as const
  for (const [workflow, name] of skipped) {
    const step = workflow.steps[name]
    for (const event of [`pull_request`, `pull_request_metadata`]) {
      const ran = (repo?: string) => runsFor(step, event, `main`, changed, repo)
      expect({ name, event, seed: ran(GITHUB_BROWSER_REPO), product: ran() })
        .toEqual({ name, event, seed: false, product: true })
      // A dependency on a step that no longer runs would reject the whole file.
      expect(() => stages(workflow, event, `main`, changed, GITHUB_BROWSER_REPO)).not.toThrow()
    }
    for (const event of [`tag`, `cron`]) {
      expect({ name, event, seed: runsFor(step, event, `main`, changed, GITHUB_BROWSER_REPO) })
        .toEqual({ name, event, seed: true })
    }
  }
})

Deno.test(`a push to main of Seed leaves check to GitHub and keeps the secret scan and audit on Woodpecker`, () => {
  const ran = (repo?: string) => stages(ci, `push`, `main`, [], repo).flat().sort()
  const kept = [`audit`, `fetch-linked`, `install`, `secrets`]
  expect(
    ran(GITHUB_BROWSER_REPO),
    `A product that deploys on push keeps check there (docs/products.md, "GitHub too").`,
  ).toEqual(DEPLOYS ? [...kept, `check`].sort() : kept)
  expect(ran()).toEqual([...kept, `check`].sort())
  for (const event of [`tag`, `cron:hourly`, `cron:nightly`]) {
    const runs = runsFor(ci.steps.check, event, `main`, [], GITHUB_BROWSER_REPO)
    expect({ event, runs }).toEqual({ event, runs: true })
  }
})

Deno.test(`a push to main of Seed runs the full check on GitHub, and no later push cancels it`, async () => {
  const path = `.github/workflows/main.yml`
  if (DEPLOYS) {
    // Woodpecker runs that `check`, so this workflow would run it a second time.
    await expect(read(path), `Delete ${path}.`).rejects.toThrow(Deno.errors.NotFound)
    return
  }
  const text = await read(path)
  const main = parse(text) as typeof github
  expect(main.on).toEqual({ push: { branches: [`main`] } })
  expect(main.permissions).toEqual({ contents: `read` })
  expect(text).not.toMatch(/secrets\b|github\.token/)
  // Every main commit keeps its own result.
  expect(main.concurrency).toBeUndefined()
  expect(Object.keys(main.jobs)).toEqual([`check`])
  const job = main.jobs.check
  expect(job).not.toHaveProperty(`concurrency`)
  expect(job).not.toHaveProperty(`continue-on-error`)
  expect(job.needs).toBeUndefined()
  // A product that did not opt in runs `check` on Woodpecker, so it must not run twice.
  expect(job.if).toBe(`github.repository == '${GITHUB_BROWSER_REPO}'`)
  expect(job[`runs-on`]).toBe(`ubuntu-latest`)
  expect(job[`timeout-minutes`]).toBe(40)
  expect(job.container).toEqual({ image: ci.steps.check.image })
  // No target branch and no pull request event, so `deno task test` runs every test.
  expect(job.env).toEqual({ CI_PIPELINE_EVENT: `push`, DENO_DIR: WORKSPACE_DENO_DIR })
  expect(job.steps.flatMap(({ run }) => run ? [run.trim()] : [])).toEqual(
    [
      SAFE_DIRECTORY,
      ...ci.steps.install.commands!,
      ...wip.steps.check.commands!.filter((line) => !line.includes(WOODPECKER_CACHE_SEED)),
    ]
      .map((line) => line.replaceAll(`$$`, `$`).trim()),
  )
  expect(job.steps[0].with).toEqual({ "fetch-depth": 0, "persist-credentials": false })
  const key = await expectedCacheKey()
  const cacheSteps = job.steps.filter((step) => step.uses?.startsWith(`actions/cache`))
  expect(cacheSteps).toHaveLength(1)
  expect(cacheSteps[0].uses).toMatch(CACHE_ACTION_RE)
  expect(cacheSteps[0].with).toEqual({ path: DENO_CACHE_PATH, key })
  assertCacheBeforeDeno(`main.yml check`, job.steps)
  for (const step of job.steps) {
    expect(step.if).toBeUndefined()
    expect(step).not.toHaveProperty(`continue-on-error`)
    if (step.uses) expect(step.uses).toMatch(/@[0-9a-f]{40}$/)
  }
})

Deno.test(`PR jobs restore DENO_DIR read-only with an exact lockfile key, and lighthouse keeps /opt/deno`, async () => {
  const key = await expectedCacheKey()
  for (const name of CACHED_PR_JOBS) {
    const job = github.jobs[name]
    expect({ job: name, denoDir: job.env?.DENO_DIR }).toEqual({
      job: name,
      denoDir: WORKSPACE_DENO_DIR,
    })
    const cacheSteps = job.steps.filter((step) => step.uses?.startsWith(`actions/cache`))
    expect({ job: name, count: cacheSteps.length }).toEqual({ job: name, count: 1 })
    expect(cacheSteps[0].uses, `${name}: use read-only actions/cache/restore`).toMatch(
      CACHE_RESTORE_ACTION_RE,
    )
    expect(cacheSteps[0].with).toEqual({ path: DENO_CACHE_PATH, key })
    assertCacheBeforeDeno(`browser.yml ${name}`, job.steps)
  }
  expect(github.jobs.lighthouse.env?.DENO_DIR).toBeUndefined()
  for (const name of [`changes`, `lighthouse`, `runtimes`, `shell-tests`, `browser`]) {
    expect(
      github.jobs[name].steps.filter((step) => step.uses?.startsWith(`actions/cache`)),
      `${name}: must not restore or save .deno-cache`,
    ).toEqual([])
  }
  const hourly = parse(await read(`.github/workflows/hourly.yml`)) as typeof github
  expect(hourly.jobs[FILE_STORE].env?.DENO_DIR).toBe(WORKSPACE_DENO_DIR)
  assertCacheBeforeDeno(`hourly.yml ${FILE_STORE}`, hourly.jobs[FILE_STORE].steps)
})

Deno.test(`Woodpecker runs only its quick steps on an ordinary pull request of Seed, and the restore test on a migration`, () => {
  const ran = (workflow: Workflow, file: string) =>
    stages(workflow, `pull_request`, `main`, [file], GITHUB_BROWSER_REPO).flat().sort()
  const quick = [`audit`, `fetch-linked`, `install`, `secrets`]
  for (const file of [`apps/api/features/notes/list.ts`, `libs/ui/notes/a.tsx`, `e2e/a.e2e.ts`]) {
    expect({ file, ci: ran(ci, file), browser: ran(browser, file) })
      .toEqual({ file, ci: quick, browser: [`linked-libraries`, `ready`] })
  }
  expect(ran(ci, `libs/server/db/migrations/a.sql`)).toEqual([...quick, `backup-restore`].sort())
})

Deno.test(`a [WIP] pull request of Seed keeps only the secret scan on Woodpecker`, () => {
  const ran = (repo?: string) => stages(wip, `pull_request`, `main`, [`apps/api/x.ts`], repo).flat()
  expect(ran(GITHUB_BROWSER_REPO)).toEqual([`secrets`])
  expect(ran()).toEqual([`install`, `secrets`, `check`])
})

const shell = github.jobs[SHELL_TESTS]
const [checkout, retry, setup] = shell.steps

Deno.test(`shell-tests leaves three minutes for setup and tests after two checkout timeouts`, () => {
  expect(shell[`timeout-minutes`]).toBe(5)
  expect(checkout).toHaveProperty(`timeout-minutes`, 1)
  expect(retry).toHaveProperty(`timeout-minutes`, 1)
})

Deno.test(`shell-tests proceeds to Deno setup after checkout succeeds`, () => {
  expect(checkout.uses).toMatch(/^actions\/checkout@/)
  expect(setup.uses).toMatch(/^denoland\/setup-deno@/)
})

Deno.test(`shell-tests retries only a failure, never a success or cancellation`, () => {
  expect(checkout.id).toBeTruthy()
  expect(retry.if).toBe(`steps.${checkout.id}.outcome == 'failure'`)
})

Deno.test(`shell-tests retries the same checkout once after failure`, () => {
  expect(checkout).toHaveProperty(`continue-on-error`, true)
  expect(retry.uses).toBe(checkout.uses)
  expect(retry.with).toEqual(checkout.with)
  expect(shell.steps.filter((step) => step.uses?.startsWith(`actions/checkout@`))).toHaveLength(2)
})

const SHELL_RUNS: [name: string, files: Record<string, string>, passes: boolean][] = [
  [`every one passes`, { "a.test.sh": `true`, "b.test.sh": `true` }, true],
  [`one fails before another passes`, { "a.test.sh": `false`, "b.test.sh": `true` }, false],
  [`there is none`, {}, false],
]

for (const [name, files, passes] of SHELL_RUNS) {
  Deno.test(`the shell-tests job runs every infra/scripts/*.test.sh, and ${name}`, async () => {
    const { steps, container } = github.jobs[SHELL_TESTS]
    expect(container).toBeUndefined()
    const runs = steps.flatMap(({ run }) => run ? [run] : [])
    expect(runs).toEqual([
      `if [ -f linked.txt ]; then sh infra/scripts/linked.sh fetch; fi`,
      `bash infra/scripts/shell-tests.sh`,
    ])
    const dir = await Deno.makeTempDir()
    try {
      await Deno.mkdir(`${dir}/infra/scripts`, { recursive: true })
      await Deno.writeTextFile(
        `${dir}/infra/scripts/shell-tests.sh`,
        await read(`infra/scripts/shell-tests.sh`),
      )
      for (const [file, body] of Object.entries(files)) {
        await Deno.writeTextFile(`${dir}/infra/scripts/${file}`, `echo ran ${file}\n${body}\n`)
      }
      const { success, stdout } = await new Deno.Command(`bash`, {
        args: [`-e`, `-c`, runs.join(`\n`)],
        cwd: dir,
      }).output()
      const output = new TextDecoder().decode(stdout)
      expect({ success, ran: [...output.matchAll(/^ran (.+)$/gm)].map((match) => match[1]) })
        .toEqual({ success: passes, ran: Object.keys(files) })
    } finally {
      await Deno.remove(dir, { recursive: true })
    }
  })
}

Deno.test(`browser fails unless the plan succeeded and each job passed or was not needed`, async () => {
  const [step] = github.jobs.browser.steps
  const results = [`success`, `failure`, `cancelled`, `skipped`]
  const needed = [`true`, `false`, ``]
  const jobs = [...JOBS.map(({ job }) => job), SHELL_TESTS, FILE_STORE]
  const all = <T>(value: T) => Object.fromEntries(jobs.map((job) => [job, value]))
  /** `check` and `shell-tests` have no plan output, so no answer lets them be skipped. */
  const planned = (job: string) => PLANNED.some((entry) => entry.job === job)
  // One job at a time takes every result and plan answer while the others pass.
  const cases = [
    ...results.map((changes) => ({ changes, result: all(`success`), need: all(`true`) })),
    { changes: `success`, result: all(`skipped`), need: all(`false`) },
    ...jobs.flatMap((job) =>
      results.flatMap((result) =>
        needed.map((need) => ({
          changes: `success`,
          result: { ...all(`success`), [job]: result },
          need: { ...all(`true`), [job]: need },
        }))
      )
    ),
  ]
  await Promise.all(cases.map(async (given) => {
    const values: Record<string, string> = { "needs.changes.result": given.changes }
    for (const job of jobs) values[`needs.${job}.result`] = given.result[job]
    for (const { job, output } of PLANNED) {
      values[`needs.changes.outputs.${output}`] = given.need[job]
    }
    const env = Object.fromEntries(
      Object.entries(step.env!).map(([name, expression]) => {
        const value = values[expression.slice(4, -3)]
        if (value === undefined) throw new Error(`unknown expression: ${expression}`)
        return [name, value]
      }),
    )
    const { success } = await new Deno.Command(`bash`, {
      args: [`-e`, `-c`, step.run!],
      env,
      stdout: `null`,
    }).output()
    const expected = given.changes === `success` &&
      jobs.every((job) =>
        given.result[job] === `success` ||
        (planned(job) && given.result[job] === `skipped` && given.need[job] === `false`)
      )
    expect({ ...given, success }).toEqual({ ...given, success: expected })
  }))
})
