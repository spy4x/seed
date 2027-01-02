/**
 * When a Woodpecker step runs: a model of its `when` conditions (event, branch, changed paths and
 * repository), shared by the tests that hold when CI steps run.
 */
import { list, type PathCondition, pathHolds } from "../infra/scripts/woodpecker-path.ts"

export { list }

/**
 * The repository whose pull requests run `check`, `lighthouse`, `browser`, `e2e-smoke`,
 * `integration` and `runtimes` on GitHub (`.github/workflows/browser.yml`) instead of Woodpecker,
 * as does the `check` of its pushes to `main` (`.github/workflows/main.yml`).
 */
export const GITHUB_BROWSER_REPO = `spy4x/seed`
const PRODUCT_REPO = `owner/product`

/** The steps of ci.yml that build the nine images a deploy or a release uses. */
export const IMAGES = [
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

/**
 * Whether `step` runs for `event` on `branch` of the repository `repo` (by default a product built
 * on Seed) when the commit or pull request changes the files
 * `changed`. A step without `when` runs for every event, and a condition without `branch` holds on
 * every branch, and on a `tag` event whatever its `branch` (Woodpecker 3.20.1 skips the branch
 * check there). Branch patterns are compared as plain names: this pipeline uses no glob. As in
 * Woodpecker, `path` counts on a pull request (with its title edits) and a push only, never on a
 * tag or a cron run. `cron:<name>` is the run of one schedule; plain `cron` holds for a condition on
 * any schedule. Of `evaluate`, only a leading `CI_REPO != "<owner>/<name>"`, alone or before `&&`,
 * is read: tests compare other expressions as text.
 */
export function runsFor(
  step: Step,
  event: string,
  branch: string,
  changed: string[] = [],
  repo = PRODUCT_REPO,
): boolean {
  const conditions = list(step.when)
  if (conditions.length === 0) return true
  const [name, schedule] = event.split(`:`)
  return conditions.some((condition) => {
    const events = list(condition.event)
    const branches = list(condition.branch)
    const pathCounts = [`pull_request`, `pull_request_metadata`, `push`].includes(event)
    return (events.length === 0 || events.includes(name)) &&
      (!schedule || !condition.cron || condition.cron === schedule) &&
      (event === `tag` || branches.length === 0 || branches.includes(branch)) &&
      (!pathCounts || pathHolds(condition.path, changed)) &&
      condition.evaluate?.match(/^CI_REPO != "([^"]+)"(?: && |$)/)?.[1] !== repo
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
 * names: none when the workflow's own `when` does not hold. A step's stage is one past the latest stage of the steps it depends on, and a stage starts
 * only when the one before it has ended (the top of `.woodpecker/ci.yml`). As in Woodpecker 3, a
 * dependency on a step that does not run is dropped when it is optional, and fails the whole
 * pipeline otherwise: this throws then.
 */
export function stages(
  workflow: Step & { steps?: Record<string, Step> },
  event: string,
  branch: string,
  changed: string[] = [],
  repo = PRODUCT_REPO,
): string[][] {
  if (!runsFor(workflow, event, branch, changed, repo)) return []
  const steps = Object.entries(workflow.steps ?? {}).filter(([, step]) =>
    runsFor(step, event, branch, changed, repo)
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
