/// <reference lib="deno.ns" />
/**
 * Holds `.github/workflows/browser.yml`, which runs everything Seed's pull requests are checked
 * by, to the steps of `.woodpecker/` that a product's pull request runs, every Woodpecker workflow
 * to running nothing for Seed's own pull requests, its `file-store` job to running the file store
 * suite, and the `browser` job, the check branch protection requires, to
 * failing whenever a job that had to run did not pass. It also holds `main.yml`, which runs the
 * `check` of a push to `main`, except in a product that deploys every such push: there Woodpecker
 * runs it and `main.yml` is gone (docs/products.md, "GitHub too").
 */
import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"
import { parse } from "@std/yaml"
import { PATH_OUTPUTS, SLOW_OUTPUTS } from "../infra/scripts/browser-plan.ts"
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
  container?: { image: string; options?: string }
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
  /** The step's Valkey service. A job without one has no Valkey. */
  valkey?: string
  /** Set on a job whose one service is the step's Postgres. */
  postgres?: boolean
  /**
   * The job's container needs an init. A GitHub job container's first process reaps no orphan, so a
   * backup the restore test kills would leave its restic a zombie, which `restic unlock` takes for
   * alive, and the next backup would fail.
   */
  init?: boolean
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
    env: PULL_REQUEST,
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
    env: { CI_PIPELINE_EVENT: `pull_request` },
    first: [],
  },
  {
    job: `e2e-smoke`,
    workflow: browser,
    step: `e2e-smoke`,
    valkey: `valkey-smoke`,
    output: `smoke`,
    // Woodpecker sets the list of changed files itself.
    env: { CI_PIPELINE_FILES: `\${{ needs.changes.outputs.specs }}` },
    first: [],
    minutes: E2E_SMOKE_MINUTES,
  },
  {
    job: `integration`,
    workflow: ci,
    step: `integration`,
    valkey: `valkey`,
    output: `integration`,
    env: PULL_REQUEST,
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
  {
    job: `backup-restore`,
    workflow: ci,
    step: `backup-restore`,
    init: true,
    postgres: true,
    output: `restore`,
    env: {},
    first: [],
    minutes: 15,
  },
  {
    job: `alert-rules`,
    workflow: ci,
    step: `alert-rules`,
    output: `alerts`,
    env: {},
    first: [],
    minutes: 5,
  },
  { job: `android`, workflow: ci, step: `android`, output: `android`, env: {}, first: [] },
  {
    job: `video`,
    workflow: ci,
    step: `video`,
    output: `video`,
    env: {},
    first: ci.steps.install.commands!,
    minutes: 15,
  },
]

/** The jobs that build images, and the plan output of each. */
const IMAGE_JOBS = [
  { job: `images`, output: `images` },
  { job: `runtime-images`, output: `images` },
  { job: `data-images`, output: `data` },
]

/** The job that holds what every pull request runs besides `check`: it is never skipped. */
const SCAN = `scan`

/** Every job between `changes` and `browser`, in the workflow's order. */
const ORDER = [
  ...JOBS.slice(0, 6).map(({ job }) => job),
  SCAN,
  `backup-restore`,
  `alert-rules`,
  ...IMAGE_JOBS.map(({ job }) => job),
  `android`,
  `video`,
  SHELL_TESTS,
  FILE_STORE,
]

const PLANNED = [
  ...JOBS.flatMap(({ job, output }) => output ? [{ job, output }] : []),
  ...IMAGE_JOBS,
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
  const jobs = ORDER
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
  const planned = [...new Set(PLANNED.map(({ output }) => output))]
  expect(outputs).toEqual(Object.fromEntries(
    [...planned, `specs`].map((output) => [output, `\${{ steps.plan.outputs.${output} }}`]),
  ))
  // An output the plan does not write is empty, and `browser` then refuses the skipped job.
  expect(planned.sort()).toEqual([...SLOW_OUTPUTS, ...Object.keys(PATH_OUTPUTS)].sort())
  expect(steps[0].with?.[`fetch-depth`]).toBe(2)
  expect(steps.find(({ id }) => id === `plan`)?.run).toMatch(/ infra\/scripts\/browser-plan\.ts$/)
})

Deno.test(`each GitHub job runs its Woodpecker step's commands in the same image, with the same env and services`, () => {
  for (const mirror of JOBS) {
    const { job, workflow, step, valkey, postgres, env, first, oneShell, init, minutes = 30 } =
      mirror
    const ours = github.jobs[job]
    const theirs = workflow.steps[step]
    expect(ours[`runs-on`]).toBe(`ubuntu-latest`)
    expect({ job, minutes: ours[`timeout-minutes`] }).toEqual({ job, minutes })
    expect({ job, container: ours.container }).toEqual({
      job,
      container: { image: theirs.image, ...(init && { options: `--init` }) },
    })
    expect({ job, env: ours.env ?? {} }).toEqual({ job, env: { ...theirs.environment, ...env } })
    // GitHub waits for the services' health checks, so the port wait is left out.
    const commands = [
      ...first,
      ...theirs.commands!.filter((line) => !line.includes(`Deno.connect`)),
    ].map((line) => line.replaceAll(`$$`, `$`).trim())
    if (oneShell) commands.push(commands.splice(-oneShell).join(`\n`))
    expect({ job, run: ours.steps.flatMap(({ run }) => run ? [run.trim()] : []) })
      .toEqual({ job, run: commands })
    expect(ours.steps.some(({ env }) => env)).toBe(false)
    if (!valkey && !postgres) {
      expect({ job, services: ours.services }).toEqual({ job, services: undefined })
      continue
    }
    expect(Object.keys(ours.services!)).toEqual(valkey ? [`postgres`, valkey] : [`postgres`])
    expect(ours.services!.postgres.image).toBe(workflow.services.postgres.image)
    expect(ours.services!.postgres.env).toEqual(workflow.services.postgres.environment)
    if (valkey) {
      expect(ours.services![valkey].image).toBe(workflow.services[valkey].image)
      expect(ours.services![valkey].env).toEqual({
        VALKEY_EXTRA_FLAGS: `--requirepass ${theirs.environment!.KV_PASSWORD}`,
      })
    }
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
  expect(job.env).toEqual({ CI_PIPELINE_EVENT: `push` })
  expect(job.steps.flatMap(({ run }) => run ? [run.trim()] : [])).toEqual(
    [SAFE_DIRECTORY, ...ci.steps.install.commands!, ...wip.steps.check.commands!]
      .map((line) => line.replaceAll(`$$`, `$`).trim()),
  )
  expect(job.steps[0].with).toEqual({ "fetch-depth": 0, "persist-credentials": false })
  for (const step of job.steps) {
    expect(step.if).toBeUndefined()
    expect(step).not.toHaveProperty(`continue-on-error`)
    if (step.uses) expect(step.uses).toMatch(/@[0-9a-f]{40}$/)
  }
})

Deno.test(`no Woodpecker workflow runs for a pull request of Seed, whatever it changes or its title`, () => {
  const files = [`apps/api/x.ts`, `libs/server/db/migrations/a.sql`, `apps/android/a`, `README.md`]
  for (
    const [path, workflow] of [[`ci.yml`, ci], [`ci-browser.yml`, browser], [
      `wip.yml`,
      wip,
    ]] as const
  ) {
    const events = path === `wip.yml` ? [`pull_request`] : [`pull_request`, `pull_request_metadata`]
    for (const event of events) {
      for (const file of files) {
        const ran = (repo?: string) => stages(workflow, event, `main`, [file], repo).flat()
        expect({ path, event, file, seed: ran(GITHUB_BROWSER_REPO) })
          .toEqual({ path, event, file, seed: [] })
        expect({ path, event, file, product: ran().length > 0 })
          .toEqual({ path, event, file, product: true })
      }
    }
  }
})

/** Steps that only prepare the ones beside them. */
const SETUP = [`fetch-linked`, `install`, `ready`]

/** The GitHub job that does, for Seed, what a Woodpecker step does for a product's pull request. */
const COUNTERPARTS: Record<string, string> = {
  audit: SCAN,
  secrets: SCAN,
  "linked-libraries": SCAN,
  check: `check`,
  integration: `integration`,
  runtimes: `runtimes`,
  lighthouse: `lighthouse`,
  browser: `browser-pages`,
  "e2e-smoke": `e2e-smoke`,
  "backup-restore": `backup-restore`,
  "alert-rules": `alert-rules`,
  "image-node": `runtime-images`,
  "image-bun": `runtime-images`,
  "image-mpa-node": `runtime-images`,
  "image-mpa-bun": `runtime-images`,
  "image-base": `images`,
  "image-api": `images`,
  "image-spa": `images`,
  "image-mpa": `images`,
  "image-admin": `images`,
  "image-backup": `data-images`,
  "image-db": `data-images`,
  android: `android`,
  video: `video`,
}

const pullRequestSteps = (workflow: Workflow) =>
  Object.entries(workflow.steps).filter(([, step]) => {
    const conditions = [step.when ?? []].flat()
    return conditions.length === 0 ||
      conditions.some(({ event }) =>
        event === undefined || [event].flat().some((name) => name.startsWith(`pull_request`))
      )
  })

Deno.test(`every Woodpecker step a product's pull request runs has a GitHub job for Seed's`, () => {
  for (const workflow of [ci, browser, wip]) {
    for (const [name] of pullRequestSteps(workflow)) {
      if (SETUP.includes(name)) continue
      expect(
        github.jobs[COUNTERPARTS[name]],
        `Seed runs nothing on Woodpecker for a pull request: add what step ${name} checks to a job of .github/workflows/browser.yml and name it in COUNTERPARTS (tests/github-browser-workflow.test.ts).`,
      ).toBeDefined()
    }
  }
})

const runLines = (job: string) =>
  github.jobs[job].steps.flatMap(({ run }) => run ? [run.trim()] : [])

/** The `docker build` that builds what a kaniko step builds, without pushing it. */
function dockerBuild(name: string): string {
  const command = ci.steps[name].commands!.find((line) => line.startsWith(`executor`))!
  const [, context, dockerfile] = /--context (\S+) --dockerfile (\S+)/.exec(command)!
  const folder = context.startsWith(`tar://`) ? `.` : context.replaceAll(`"`, ``)
    .replace(`$$PWD/`, ``).replace(`$$PWD`, `.`)
  const tag = command.includes(`--destination`) ? ` -t seed-base:ci` : ``
  const base = command.includes(`--build-arg BASE_IMAGE=`)
    ? ` --build-arg BASE_IMAGE=seed-base:ci`
    : ``
  return `docker build -f ${dockerfile}${tag}${base} ${folder}`
}

Deno.test(`the GitHub image jobs build every image Woodpecker's image steps build, and push none`, () => {
  for (const { job } of IMAGE_JOBS) {
    const steps = Object.keys(ci.steps).filter((name) => COUNTERPARTS[name] === job)
    expect({ job, builds: runLines(job).filter((line) => line.startsWith(`docker `)) })
      .toEqual({ job, builds: steps.map(dockerBuild) })
  }
  expect(source).not.toMatch(/docker (push|login)|--push\b/)
})

Deno.test(`the steps behind one plan output share one path list`, () => {
  // The plan reads the first step of each output (infra/scripts/browser-plan.ts).
  for (const { job, output } of IMAGE_JOBS) {
    const first = PATH_OUTPUTS[output as keyof typeof PATH_OUTPUTS]
    for (const name of Object.keys(ci.steps).filter((step) => COUNTERPARTS[step] === job)) {
      expect({ name, when: ci.steps[name].when }).toEqual({ name, when: ci.steps[first].when })
    }
  }
})

Deno.test(`the scan job audits and checks the linked libraries as Woodpecker does`, () => {
  expect(github.jobs[SCAN].steps[0].with).toEqual({
    "fetch-depth": 0,
    "persist-credentials": false,
  })
  expect(runLines(SCAN).slice(1)).toEqual([
    ...ci.steps[`fetch-linked`].commands!,
    ...ci.steps.audit.commands!,
    ...browser.steps[`linked-libraries`].commands!,
  ].map((line) => line.replaceAll(`$$`, `$`).trim()))
})

/**
 * Runs the scan job's first command in the repository `dir` with a fake `docker` and `gitleaks`,
 * and returns the subjects of the commits `gitleaks` was told to scan.
 */
async function scanned(dir: string) {
  const [command] = runLines(SCAN)
  expect(command).toContain(ci.steps.secrets.image)
  const bin = `${dir}/.git/fake-bin`
  await Deno.mkdir(bin, { recursive: true })
  // `docker run … --entrypoint sh <image> -euc <script>` runs the script here instead.
  await Deno.writeTextFile(
    `${bin}/docker`,
    `#!/bin/bash\nwhile [ "$1" != -euc ]; do shift; done\nHOME="${bin}" exec sh -euc "$2"\n`,
  )
  await Deno.writeTextFile(
    `${bin}/gitleaks`,
    `#!/bin/bash\n[ "$1 $2 $3 $4" = "git --redact --verbose --no-banner" ] || exit 9\n` +
      `git log --format=%s "\${5#--log-opts=}" > "${bin}/commits"\n`,
  )
  for (const name of [`docker`, `gitleaks`]) await Deno.chmod(`${bin}/${name}`, 0o755)
  const { success } = await new Deno.Command(`bash`, {
    args: [`-e`, `-c`, `PATH="${bin}:$PATH"\n${command}`],
    cwd: dir,
    stdout: `null`,
    stderr: `null`,
  }).output()
  return success
    ? (await Deno.readTextFile(`${bin}/commits`)).split(`\n`).filter(Boolean).sort()
    : `failed`
}

async function repository(
  run: (dir: string, git: (...args: string[]) => Promise<void>) => unknown,
) {
  const dir = await Deno.makeTempDir()
  const git = async (...args: string[]) => {
    const { success, stderr } = await new Deno.Command(`git`, {
      args: [`-c`, `user.name=t`, `-c`, `user.email=t@example.com`, ...args],
      cwd: dir,
    }).output()
    if (!success) throw new Error(new TextDecoder().decode(stderr))
  }
  try {
    await git(`init`, `-q`, `-b`, `main`)
    await git(`commit`, `-q`, `--allow-empty`, `-m`, `base`)
    await run(dir, git)
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
}

Deno.test(`the secret scan covers every commit of the pull request and none of main's`, async () => {
  await repository(async (dir, git) => {
    const commit = (subject: string) => git(`commit`, `-q`, `--allow-empty`, `-m`, subject)
    await git(`checkout`, `-qb`, `topic`)
    await commit(`first`)
    await commit(`second`)
    await git(`checkout`, `-q`, `main`)
    await commit(`later on main`)
    // GitHub checks out a merge of the pull request's head into its base.
    await git(`merge`, `-q`, `--no-ff`, `-m`, `merge`, `topic`)
    expect(await scanned(dir)).toEqual([`first`, `second`])
  })
})

Deno.test(`the secret scan fails on a checkout that is no merge, rather than scan nothing`, async () => {
  // gitleaks passes a range git cannot read, so the script has to resolve it first.
  await repository(async (dir) => {
    expect(await scanned(dir)).toBe(`failed`)
  })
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
  const jobs = ORDER
  const all = <T>(value: T) => Object.fromEntries(jobs.map((job) => [job, value]))
  /** A job with no plan output, such as `check`, no answer lets be skipped. */
  const planned = (job: string) => PLANNED.some((entry) => entry.job === job)
  /** The jobs that read the same plan answer as `job`: one output may gate two. */
  const sharing = (job: string) => {
    const output = PLANNED.find((entry) => entry.job === job)?.output
    return [job, ...PLANNED.filter((entry) => entry.output === output).map((entry) => entry.job)]
  }
  // One job at a time takes every result and plan answer while the others pass.
  const cases = [
    ...results.map((changes) => ({ changes, result: all(`success`), need: all(`true`) })),
    { changes: `success`, result: all(`skipped`), need: all(`false`) },
    ...jobs.flatMap((job) =>
      results.flatMap((result) =>
        needed.map((need) => ({
          changes: `success`,
          result: { ...all(`success`), [job]: result },
          need: { ...all(`true`), ...Object.fromEntries(sharing(job).map((name) => [name, need])) },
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
