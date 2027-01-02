/// <reference lib="deno.ns" />
/**
 * Keeps `.github/workflows/seed-sync.yml` scoped to the `seed-sync` GitHub environment on `main`
 * so `SEED_SYNC_TOKEN` stays limited to that environment (docs/products.md, "Nightly sync").
 */
import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"
import { parse } from "@std/yaml"

const WORKFLOW_PATH = `.github/workflows/seed-sync.yml`
const SYNC_ENV = `seed-sync`
const TOKEN_NAME = `SEED_SYNC_TOKEN`
const MAIN_GUARD = /github\.ref\s*==\s*'refs\/heads\/main'/

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === `object` && value !== null && !Array.isArray(value)
}

function usesSeedSyncEnvironment(environment: unknown): boolean {
  if (typeof environment === `string`) return environment === SYNC_ENV
  if (isRecord(environment)) return environment.name === SYNC_ENV
  return false
}

function envReferencesToken(env: unknown): boolean {
  if (!isRecord(env)) return false
  return Object.entries(env).some(([key, value]) =>
    key.includes(TOKEN_NAME) || (typeof value === `string` && value.includes(TOKEN_NAME))
  )
}

function jobReferencesToken(job: Record<string, unknown>): boolean {
  if (envReferencesToken(job.env)) return true
  if (!Array.isArray(job.steps)) return false
  return job.steps.some((step) =>
    isRecord(step) &&
    (envReferencesToken(step.env) ||
      (typeof step.run === `string` && step.run.includes(TOKEN_NAME)))
  )
}

/**
 * Checks a parsed `seed-sync.yml` workflow and returns one actionable message per violation.
 */
export function syncWorkflowViolations(workflow: unknown): string[] {
  if (!isRecord(workflow) || !isRecord(workflow.jobs) || !isRecord(workflow.jobs.sync)) {
    return [
      `Add jobs.sync with environment: ${SYNC_ENV} and a refs/heads/main guard in ${WORKFLOW_PATH}.`,
    ]
  }
  const violations: string[] = []
  const sync = workflow.jobs.sync
  if (!usesSeedSyncEnvironment(sync.environment)) {
    violations.push(
      `Set jobs.sync.environment to ${SYNC_ENV} in ${WORKFLOW_PATH} so ${TOKEN_NAME} stays scoped to that environment (docs/products.md).`,
    )
  }
  if (typeof sync.if !== `string` || !MAIN_GUARD.test(sync.if)) {
    violations.push(
      `Keep github.ref == 'refs/heads/main' in jobs.sync.if in ${WORKFLOW_PATH} so the sync runs only on main.`,
    )
  }
  for (const [name, job] of Object.entries(workflow.jobs)) {
    if (name === `sync` || !isRecord(job)) continue
    if (jobReferencesToken(job) && !usesSeedSyncEnvironment(job.environment)) {
      violations.push(
        `Set jobs.${name}.environment to ${SYNC_ENV} in ${WORKFLOW_PATH} because jobs.${name} references ${TOKEN_NAME} (docs/products.md).`,
      )
    }
  }
  return violations
}

function validWorkflow(overrides: Record<string, unknown> = {}) {
  return {
    jobs: {
      sync: {
        environment: SYNC_ENV,
        if: `github.repository != 'spy4x/seed' && github.ref == 'refs/heads/main'`,
        steps: [{
          env: { GH_TOKEN: `\${{ secrets.${TOKEN_NAME} }}` },
          run: `deno task seed:sync`,
        }],
        ...overrides,
      },
    },
  }
}

Deno.test(`live seed-sync workflow scopes SEED_SYNC_TOKEN to the seed-sync environment on main`, async () => {
  const source = await Deno.readTextFile(
    fromFileUrl(new URL(`../${WORKFLOW_PATH}`, import.meta.url)),
  )
  expect(syncWorkflowViolations(parse(source))).toEqual([])
})

Deno.test(`accepts object environment form for jobs.sync`, () => {
  const workflow = validWorkflow({
    environment: { name: SYNC_ENV, url: `https://example.com` },
  })
  expect(syncWorkflowViolations(workflow)).toEqual([])
})

Deno.test(`rejects jobs.sync when environment is missing`, () => {
  const workflow = validWorkflow()
  delete (workflow.jobs.sync as Record<string, unknown>).environment
  const violations = syncWorkflowViolations(workflow)
  expect(violations).toHaveLength(1)
  expect(violations[0]).toContain(`jobs.sync`)
  expect(violations[0]).toContain(SYNC_ENV)
})

Deno.test(`rejects jobs.sync when environment is empty or wrong`, () => {
  for (const environment of [``, `other`, { name: `` }, { name: `other` }]) {
    const violations = syncWorkflowViolations(validWorkflow({ environment }))
    expect(violations).toHaveLength(1)
    expect(violations[0]).toContain(`jobs.sync`)
    expect(violations[0]).toContain(SYNC_ENV)
  }
})

Deno.test(`rejects another job that references SEED_SYNC_TOKEN without the seed-sync environment`, () => {
  const extraJobs: Record<string, Record<string, unknown>> = {
    jobEnv: { env: { GH_TOKEN: `\${{ secrets.${TOKEN_NAME} }}` } },
    stepEnv: { steps: [{ env: { GH_TOKEN: `\${{ secrets.${TOKEN_NAME} }}` } }] },
    stepRun: { steps: [{ run: `echo "\${{ secrets.${TOKEN_NAME} }}"` }] },
  }
  for (const [name, job] of Object.entries(extraJobs)) {
    const base = validWorkflow()
    const violations = syncWorkflowViolations({ jobs: { ...base.jobs, [name]: job } })
    expect(violations).toHaveLength(1)
    expect(violations[0]).toContain(`jobs.${name}`)
    expect(violations[0]).toContain(SYNC_ENV)
  }
})

Deno.test(`rejects jobs.sync when the refs/heads/main guard is missing`, () => {
  for (const condition of [undefined, `github.repository != 'spy4x/seed'`]) {
    const violations = syncWorkflowViolations(validWorkflow({ if: condition }))
    expect(violations).toHaveLength(1)
    expect(violations[0]).toContain(`refs/heads/main`)
  }
})

Deno.test(`rejects malformed workflows without jobs.sync`, () => {
  for (const workflow of [null, {}, { jobs: {} }, { jobs: { sync: `invalid` } }]) {
    const violations = syncWorkflowViolations(workflow)
    expect(violations).toHaveLength(1)
    expect(violations[0]).toContain(`jobs.sync`)
  }
})
