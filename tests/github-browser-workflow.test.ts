/// <reference lib="deno.ns" />
/**
 * Holds `.github/workflows/browser.yml`, which runs Seed's pull-request `browser`, `e2e-smoke`,
 * `integration` and `runtimes`, to the steps of those names in `.woodpecker/ci-browser.yml` and
 * `.woodpecker/ci.yml`, those steps to skipping Seed's own pull requests only, and the `browser`
 * job, the check branch protection requires, to failing whenever a job that had to run did not pass.
 */
import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"
import { parse } from "@std/yaml"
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

const source = await read(`.github/workflows/browser.yml`)
const github = parse(source) as {
  on: unknown
  permissions: unknown
  concurrency: unknown
  jobs: Record<string, Job>
}
const browser = parse(await read(`.woodpecker/ci-browser.yml`)) as Workflow
const ci = parse(await read(`.woodpecker/ci.yml`)) as Workflow

/** `git` refuses the checkout in a job container, whose user does not own it. */
const SAFE_DIRECTORY = `git config --global --add safe.directory "$PWD"`

/**
 * Each GitHub job, the Woodpecker workflow and step it runs, that step's Valkey and the plan output
 * for it. `env` is what Woodpecker sets itself that a command reads; `first` is what the step gets
 * from elsewhere in its pipeline: the `install` step's node_modules and a checkout it may read.
 */
const JOBS = [
  {
    job: `browser-pages`,
    workflow: browser,
    step: `browser`,
    valkey: `valkey`,
    output: `pages`,
    env: { CI_PIPELINE_EVENT: `pull_request` },
    first: [] as string[],
  },
  {
    job: `e2e-smoke`,
    workflow: browser,
    step: `e2e-smoke`,
    valkey: `valkey-smoke`,
    output: `smoke`,
    env: {},
    first: [],
  },
  {
    job: `integration`,
    workflow: ci,
    step: `integration`,
    valkey: `valkey`,
    output: `integration`,
    // `test:integration` picks a pull request's test files from these two.
    env: { CI_PIPELINE_EVENT: `pull_request`, CI_COMMIT_TARGET_BRANCH: `main` },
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

Deno.test(`only a push to a pull request starts the workflow, which can only read and holds no secret`, () => {
  // No `types`: an `edited` run would replace the finished one in the merge tools.
  expect(github.on).toEqual({ pull_request: { branches: [`main`] } })
  expect(github.permissions).toEqual({ contents: `read` })
  expect(github.concurrency).toEqual({
    group: "browser-${{ github.event.pull_request.number }}",
    "cancel-in-progress": true,
  })
  expect(source).not.toMatch(/secrets\b|github\.token|continue-on-error/)
  for (const [name, job] of Object.entries(github.jobs)) {
    for (const step of job.steps) {
      expect({ name, if: step.if }).toEqual({ name, if: undefined })
      if (!step.uses) continue
      expect(step.uses).toMatch(/@[0-9a-f]{40}$/)
      if (step.uses.startsWith(`actions/checkout@`)) {
        expect(step.with?.[`persist-credentials`]).toBe(false)
      }
    }
  }
})

Deno.test(`browser needs every other job, runs always, and only the planned jobs can be skipped`, () => {
  const names = Object.keys(github.jobs)
  expect(names).toEqual([`changes`, ...JOBS.map(({ job }) => job), `browser`])
  expect(github.jobs.browser.needs).toEqual(names.slice(0, -1))
  expect(names.map((name) => [name, github.jobs[name].if, github.jobs[name].name])).toEqual([
    [`changes`, undefined, undefined],
    ...JOBS.map((
      { job, output },
    ) => [job, `needs.changes.outputs.${output} == 'true'`, undefined]),
    [`browser`, `always()`, undefined],
  ])
  for (const { job } of JOBS) expect(github.jobs[job].needs).toBe(`changes`)
})

Deno.test(`the changes job plans from the merge commit and passes every answer on`, () => {
  const { outputs, steps } = github.jobs.changes
  expect(outputs).toEqual(Object.fromEntries(
    JOBS.map(({ output }) => [output, `\${{ steps.plan.outputs.${output} }}`]),
  ))
  expect(steps[0].with?.[`fetch-depth`]).toBe(2)
  expect(steps.find(({ id }) => id === `plan`)?.run).toMatch(/ infra\/scripts\/browser-plan\.ts$/)
})

Deno.test(`each GitHub job runs its Woodpecker step's commands in the same image, with the same env and services`, () => {
  for (const { job, workflow, step, valkey, env, first } of JOBS) {
    const ours = github.jobs[job]
    const theirs = workflow.steps[step]
    expect(ours[`runs-on`]).toBe(`ubuntu-latest`)
    expect(ours[`timeout-minutes`]).toBe(30)
    expect({ job, container: ours.container }).toEqual({ job, container: { image: theirs.image } })
    expect({ job, env: ours.env }).toEqual({ job, env: { ...theirs.environment, ...env } })
    // GitHub waits for the services' health checks, so the port wait is left out.
    const commands = [
      ...first,
      ...theirs.commands!.filter((line) => !line.includes(`Deno.connect`)),
    ].map((line) => line.replaceAll(`$$`, `$`).trim())
    expect({ job, run: ours.steps.flatMap(({ run }) => run ? [run.trim()] : []) })
      .toEqual({ job, run: commands })
    expect(ours.steps.some(({ env }) => env)).toBe(false)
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

Deno.test(`the integration job checks out the history its test selection diffs against`, () => {
  expect(github.jobs.integration.steps[0].with?.[`fetch-depth`]).toBe(0)
})

Deno.test(`Woodpecker leaves integration and runtimes of Seed's own pull requests to GitHub, and nothing else`, () => {
  const changed = [`apps/api/x.ts`]
  for (const name of [`integration`, `runtimes`]) {
    const step = ci.steps[name]
    for (const event of [`pull_request`, `pull_request_metadata`]) {
      const ran = (repo?: string) => runsFor(step, event, `main`, changed, repo)
      expect({ name, event, seed: ran(GITHUB_BROWSER_REPO), product: ran() })
        .toEqual({ name, event, seed: false, product: true })
      // A dependency on a step that no longer runs would reject the whole file.
      expect(() => stages(ci, event, `main`, changed, GITHUB_BROWSER_REPO)).not.toThrow()
    }
    for (const event of [`tag`, `cron`]) {
      expect({ name, event, seed: runsFor(step, event, `main`, changed, GITHUB_BROWSER_REPO) })
        .toEqual({ name, event, seed: true })
    }
  }
})

Deno.test(`browser fails unless the plan succeeded and each job passed or was not needed`, async () => {
  const [step] = github.jobs.browser.steps
  const results = [`success`, `failure`, `cancelled`, `skipped`]
  const needed = [`true`, `false`, ``]
  const all = <T>(value: T) => Object.fromEntries(JOBS.map(({ job }) => [job, value]))
  // One job at a time takes every result and plan answer while the others pass.
  const cases = [
    ...results.map((changes) => ({ changes, result: all(`success`), need: all(`true`) })),
    { changes: `success`, result: all(`skipped`), need: all(`false`) },
    ...JOBS.flatMap(({ job }) =>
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
    for (const { job, output } of JOBS) {
      values[`needs.${job}.result`] = given.result[job]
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
      JOBS.every(({ job }) =>
        given.result[job] === `success` ||
        (given.result[job] === `skipped` && given.need[job] === `false`)
      )
    expect({ ...given, success }).toEqual({ ...given, success: expected })
  }))
})
