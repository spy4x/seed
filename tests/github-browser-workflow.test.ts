/// <reference lib="deno.ns" />
/**
 * Holds `.github/workflows/browser.yml`, which runs Seed's pull-request `browser` and `e2e-smoke`,
 * to the steps of those names in `.woodpecker/ci-browser.yml`, and its `browser` job, the check
 * branch protection requires, to failing whenever a job that had to run did not pass.
 */
import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"
import { parse } from "@std/yaml"
import type { Step } from "./woodpecker-when.ts"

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
  services?: Record<string, { image: string; env?: Record<string, string> }>
  steps: {
    uses?: string
    run?: string
    id?: string
    if?: string
    with?: Record<string, unknown>
    env?: Record<string, string>
  }[]
}

const source = await read(`.github/workflows/browser.yml`)
const github = parse(source) as {
  on: unknown
  permissions: unknown
  concurrency: unknown
  jobs: Record<string, Job>
}
const woodpecker = parse(await read(`.woodpecker/ci-browser.yml`)) as {
  steps: Record<string, Step>
  services: Record<string, { image: string; environment?: Record<string, string> }>
}

/** Each GitHub job, the Woodpecker step it runs, that step's Valkey and the plan output for it. */
const JOBS = [
  { job: `browser-pages`, step: `browser`, valkey: `valkey`, output: `pages` },
  { job: `e2e-smoke`, step: `e2e-smoke`, valkey: `valkey-smoke`, output: `smoke` },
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

Deno.test(`browser needs every other job, runs always, and only the two browser jobs can be skipped`, () => {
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

Deno.test(`the changes job plans from the merge commit and passes both answers on`, () => {
  const { outputs, steps } = github.jobs.changes
  expect(outputs).toEqual(Object.fromEntries(
    JOBS.map(({ output }) => [output, `\${{ steps.plan.outputs.${output} }}`]),
  ))
  expect(steps[0].with?.[`fetch-depth`]).toBe(2)
  expect(steps.find(({ id }) => id === `plan`)?.run).toMatch(/ infra\/scripts\/browser-plan\.ts$/)
})

Deno.test(`each GitHub browser job runs its Woodpecker step's commands in the same image, with the same env and services`, () => {
  for (const { job, step, valkey } of JOBS) {
    const ours = github.jobs[job]
    const theirs = woodpecker.steps[step]
    expect(ours[`runs-on`]).toBe(`ubuntu-latest`)
    expect(ours[`timeout-minutes`]).toBe(30)
    expect(ours.container).toEqual({ image: theirs.image })
    // The one thing Woodpecker sets itself that a command reads.
    const event = step === `browser` ? { CI_PIPELINE_EVENT: `pull_request` } : {}
    expect(ours.env).toEqual({ ...theirs.environment, ...event })
    // GitHub waits for the services' health checks, so the port wait is left out.
    const commands = theirs.commands!.filter((line) => !line.includes(`Deno.connect`))
      .map((line) => line.replaceAll(`$$`, `$`).trim())
    expect(ours.steps.flatMap(({ run }) => run ? [run.trim()] : [])).toEqual(commands)
    expect(ours.steps.some(({ env }) => env)).toBe(false)
    expect(Object.keys(ours.services!)).toEqual([`postgres`, valkey])
    expect(ours.services!.postgres.image).toBe(woodpecker.services.postgres.image)
    expect(ours.services!.postgres.env).toEqual(woodpecker.services.postgres.environment)
    expect(ours.services![valkey].image).toBe(woodpecker.services[valkey].image)
    expect(ours.services![valkey].env).toEqual({
      VALKEY_EXTRA_FLAGS: `--requirepass ${theirs.environment!.KV_PASSWORD}`,
    })
  }
})

Deno.test(`browser fails unless the plan succeeded and each browser job passed or was not needed`, async () => {
  const [step] = github.jobs.browser.steps
  const results = [`success`, `failure`, `cancelled`, `skipped`]
  const needed = [`true`, `false`, ``]
  const passes = (result: string, need: string) =>
    result === `success` || (result === `skipped` && need === `false`)
  const runs = results.flatMap((changes) =>
    results.flatMap((pages) =>
      results.flatMap((smoke) =>
        needed.flatMap((needPages) =>
          needed.map(async (needSmoke) => {
            const values: Record<string, string> = {
              "needs.changes.result": changes,
              "needs.browser-pages.result": pages,
              "needs.e2e-smoke.result": smoke,
              "needs.changes.outputs.pages": needPages,
              "needs.changes.outputs.smoke": needSmoke,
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
            const expected = changes === `success` && passes(pages, needPages) &&
              passes(smoke, needSmoke)
            const given = { changes, pages, smoke, needPages, needSmoke }
            expect({ ...given, success }).toEqual({ ...given, success: expected })
          })
        )
      )
    )
  )
  await Promise.all(runs)
})
