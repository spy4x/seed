/**
 * Says whether `.github/workflows/browser.yml` runs `browser` and `e2e-smoke` for a pull request,
 * from the files it changes and the `path` lists of those steps in `.woodpecker/ci-browser.yml`.
 * Runs on the pull request's merge commit, whose first parent is the base.
 *
 * @module
 */
import { parse } from "@std/yaml"
import { list, type PathCondition, pathHolds } from "./woodpecker-path.ts"

/** A change to one of these runs both jobs: they decide what runs. */
const OWN_FILES = [
  `.github/workflows/browser.yml`,
  `infra/scripts/browser-plan.ts`,
  `infra/scripts/woodpecker-path.ts`,
]

/** Which of the two jobs must run when the `changed` files changed, given `ci-browser.yml`. */
export function plan(workflow: string, changed: string[]): { pages: boolean; smoke: boolean } {
  const { steps } = parse(workflow) as {
    steps: Record<string, { when: { event: string; path?: PathCondition }[] }>
  }
  const own = changed.some((file) => OWN_FILES.includes(file))
  const needed = (name: string) => {
    const condition = list(steps[name].when).find(({ event }) => event === `pull_request`)
    if (!condition) throw new Error(`step ${name} has no pull_request condition`)
    return own || pathHolds(condition.path, changed)
  }
  return { pages: needed(`browser`), smoke: needed(`e2e-smoke`) }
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
  const { pages, smoke } = plan(await Deno.readTextFile(`.woodpecker/ci-browser.yml`), changed)
  console.log(`Changed: ${JSON.stringify(changed)}\npages=${pages}\nsmoke=${smoke}`)
  await Deno.writeTextFile(output, `pages=${pages}\nsmoke=${smoke}\n`, { append: true })
}
