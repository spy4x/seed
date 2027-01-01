/**
 * Says whether `.github/workflows/browser.yml` runs `lighthouse`, `browser`, `e2e-smoke`,
 * `integration`, `runtimes` and `file-store` for a pull request, from the files it changes and,
 * for all but `file-store`, the `path` lists of those steps in `.woodpecker/ci-browser.yml` and
 * `.woodpecker/ci.yml`, and names the changed specs `e2e-smoke` runs beside the smoke set.
 * Runs on the pull request's merge commit, whose first parent is the base.
 *
 * @module
 */
import { parse } from "@std/yaml"
import { specPaths } from "./e2e-local-plan.ts"
import { list, type PathCondition, pathHolds } from "./woodpecker-path.ts"

/** A change to one of these runs every job: they decide what runs. */
const OWN_FILES = [
  `.github/workflows/browser.yml`,
  `infra/scripts/browser-plan.ts`,
  `infra/scripts/woodpecker-path.ts`,
]

/**
 * A change to one of these runs `file-store`, the file store suite. No Woodpecker step holds this
 * list, because the steps there have no container tool.
 */
const FILE_STORE_PATHS = [
  `libs/server/files/**`,
  `tests/files/**`,
  `infra/configs/garage.toml`,
  // tests/files/run.sh reads the Garage and Traefik images and `RUST_LOG` from them, and sources
  // the two scripts.
  `infra/compose/compose.shared.yml`,
  `infra/compose/compose.proxy.yml`,
  `infra/scripts/close-fds.sh`,
  `infra/scripts/e2e-local-reclaim.sh`,
  // The signing is in `@spy4x/server`, and any change of its version changes the lockfile.
  `deno.lock`,
  `linked.txt`,
]

type Steps = Record<string, { when: { event: string; path?: PathCondition }[] }>

/** Which jobs must run when the `changed` files changed, given `ci-browser.yml` and `ci.yml`. */
export function plan(browserWorkflow: string, ciWorkflow: string, changed: string[]) {
  const stepsOf = (workflow: string) => (parse(workflow) as { steps: Steps }).steps
  const browser = stepsOf(browserWorkflow)
  const ci = stepsOf(ciWorkflow)
  const own = changed.some((file) => OWN_FILES.includes(file))
  const needed = (steps: Steps, name: string) => {
    const condition = list(steps[name].when).find(({ event }) => event === `pull_request`)
    if (!condition) throw new Error(`step ${name} has no pull_request condition`)
    return own || pathHolds(condition.path, changed)
  }
  return {
    lighthouse: needed(browser, `lighthouse`),
    pages: needed(browser, `browser`),
    smoke: needed(browser, `e2e-smoke`),
    integration: needed(ci, `integration`),
    runtimes: needed(ci, `runtimes`),
    files: own || pathHolds(FILE_STORE_PATHS, changed),
  }
}

/** The output line that tells the `e2e-smoke` job which specs the `changed` files hold. */
export function specsOutput(changed: string[]): string {
  return `specs=${JSON.stringify(specPaths(changed))}`
}

/** The files the merge commit checked out in `cwd` changes. A moved file counts in both places. */
export async function changedFiles(cwd = `.`): Promise<string[]> {
  const { success, stdout, stderr } = await new Deno.Command(`git`, {
    args: [`diff`, `--name-only`, `--no-renames`, `-z`, `HEAD^1`, `HEAD`],
    cwd,
  }).output()
  if (!success) throw new Error(`git diff failed: ${new TextDecoder().decode(stderr)}`)
  return new TextDecoder().decode(stdout).split(`\0`).filter(Boolean)
}

if (import.meta.main) {
  const output = Deno.env.get(`GITHUB_OUTPUT`)
  if (!output) throw new Error(`GITHUB_OUTPUT is not set`)
  const changed = await changedFiles()
  const jobs = plan(
    await Deno.readTextFile(`.woodpecker/ci-browser.yml`),
    await Deno.readTextFile(`.woodpecker/ci.yml`),
    changed,
  )
  const lines = [
    ...Object.entries(jobs).map(([name, needed]) => `${name}=${needed}`),
    specsOutput(changed),
  ].join(`\n`)
  console.log(`Changed: ${JSON.stringify(changed)}\n${lines}`)
  await Deno.writeTextFile(output, `${lines}\n`, { append: true })
}
