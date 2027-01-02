/**
 * Which changed paths run every test and which run only the tests that read them, on a pull request
 * and in the pre-push hook, which asks `infra/scripts/test.ts --runs-all`.
 *
 * @module
 */

/**
 * Paths the import graph cannot trace but that only a few test files read. For a push that changes
 * them, the pre-push hook runs `tests` instead of the full check. On a pull request, CI runs `tests`
 * and `integration` besides the test groups that always run whole; only `.woodpecker/ci.yml` still
 * runs every test there. tests/push-readers.test.ts fails when a unit test that names these paths,
 * or lists the files git tracks, is missing here, or an integration test that names them.
 */
export const READERS: { pattern: RegExp; tests: string[]; integration?: string[] }[] = [
  // A post itself: not the covers, sharing pictures or videos beside it.
  {
    pattern: /^libs\/server\/blog\/seed-posts\/[^/]+\.md$/,
    tests: [
      `apps/mpa/blog.test.ts`,
      `apps/mpa/compare-posts.test.ts`,
      `apps/mpa/feature-posts.test.ts`,
      `apps/mpa/og-cards.test.ts`,
      `apps/mpa/post-figures.test.tsx`,
      `apps/mpa/post-links.test.ts`,
      `infra/scripts/blog-social.test.ts`,
      `libs/server/blog/seed-posts.test.ts`,
      `tests/no-uuid-v4.test.ts`,
    ],
    integration: [
      `tests/integration/blog.integration.test.ts`,
      `tests/integration/demo-reset.integration.test.ts`,
      `tests/integration/demo-seed.integration.test.ts`,
      `tests/integration/demo-videos.integration.test.ts`,
    ],
  },
  {
    pattern: /^\.woodpecker\/[^/]+$/,
    tests: [
      `apps/mpa/lighthouse/run.test.ts`,
      `infra/scripts/browser-plan.test.ts`,
      `infra/scripts/container-provider.test.ts`,
      `tests/backup-and-e2e-scripts.test.ts`,
      `tests/ci-browser-paths.test.ts`,
      `tests/ci-browser-tests.test.ts`,
      `tests/ci-images.test.ts`,
      `tests/ci-lane.test.ts`,
      `tests/ci-lighthouse-paths.test.ts`,
      `tests/ci-runtimes.test.ts`,
      `tests/compose-postgres.test.ts`,
      `tests/deno-version.test.ts`,
      `tests/dockerfiles.test.ts`,
      `tests/e2e-local-install.test.ts`,
      `tests/github-browser-workflow.test.ts`,
      `tests/nightly-workflows.test.ts`,
      `tests/no-uuid-v4.test.ts`,
      `tests/reclaim-run-scripts.test.ts`,
      `tests/release-assets.test.ts`,
      `tests/release-images.test.ts`,
      `tests/spa-sourcemaps.test.ts`,
    ],
  },
]

/** Whether `path` is `root` or under it. */
export function covers(root: string, path: string): boolean {
  return path === root || path.startsWith(`${root}/`)
}

/**
 * Changes the import graph cannot see, besides any `deno.json` or `deno.jsonc`: files tests read
 * from disk, and what sets up the run. A pull request that changes one runs every test, except an
 * edit that `scoped` allows. A push that changes one gets the full check, unless `READERS` has it
 * or it goes to spy4x/seed, where `.githooks/pre-push` leaves the tests to GitHub.
 */
const RUN_ALL = [
  `deno.lock`,
  `package.json`,
  `linked.txt`, // Pins the library commits that `deno.jsonc` links to.
  `.woodpecker`,
  `libs/server/db/schema.sql`,
  `libs/server/blog/seed-posts`,
  `e2e/fixtures`,
  `apps/mpa/testdata`,
  `infra/scripts/db-migrate.ts`, // The migration test launches this in a subprocess.
  `infra/scripts/test.ts`,
  `infra/scripts/test-capture.ts`,
  `infra/scripts/test-integration.ts`,
  `infra/scripts/test-locks.ts`,
  `infra/scripts/test-readers.ts`,
]

/**
 * Paths in `RUN_ALL` that only tests in groups that always run whole read from disk, so on a pull
 * request the import graph is enough. A group that reads one is never `selectable`. The integration
 * tests read the database's two and name them in `RUNS_ALL` (`test-integration.ts`).
 */
const READ_BY_WHOLE_GROUPS = [
  `libs/server/db/schema.sql`,
  `e2e/fixtures`,
  `apps/mpa/testdata`,
]

/** Sets the images and services the tests run on, so a pull request that changes it runs them all. */
const CI_SETUP = `.woodpecker/ci.yml`

/** The `READERS` entry a pull request uses for `path`. */
export function readersOf(path: string) {
  return path === CI_SETUP ? undefined : READERS.find(({ pattern }) => pattern.test(path))
}

/** Whether `path` is under a path that only groups that always run whole read. */
export function readByWholeGroups(path: string): boolean {
  return READ_BY_WHOLE_GROUPS.some((root) => covers(root, path))
}

/** Whether a pull request that edits `path`, which `runsAll`, can still run only some tests. */
function scoped(path: string): boolean {
  return readByWholeGroups(path) || readersOf(path) !== undefined
}

/** Whether a change to `path` runs every test, unless `scoped` or the push hook's plan narrows it. */
export function runsAll(path: string): boolean {
  return /(^|\/)deno\.jsonc?$/.test(path) || RUN_ALL.some((root) => covers(root, path))
}

/** A changed file and whether it was deleted. */
export interface Change {
  path: string
  deleted: boolean
}

/**
 * Why every test runs for `changes`, or undefined when only the files they reach need to. A change
 * under a path in `full` always runs every test.
 */
export function runAllReason(changes: Change[], full: string[] = []): string | undefined {
  for (
    const { path, deleted } of changes.filter((change) =>
      runsAll(change.path) || full.some((root) => covers(root, change.path))
    )
  ) {
    // Other tests check links and lists of files, and no list of readers covers those.
    if (deleted) return `${path} was deleted or renamed`
    if (!scoped(path) || full.some((root) => covers(root, path))) {
      return `${path} changed, which the import graph cannot see`
    }
  }
  if (!changes.some((change) => !change.deleted)) return `no changed file is left to trace`
}

/**
 * What the pre-push hook does for the changed `paths`, a line each. `full <path>` alone names the
 * first path that `runsAll` accepts and has no `READERS` entry. Otherwise every path gets
 * `read <path>` when it has an entry or `rest <path>` when it has none, followed by `test <file>`
 * for each reader file, once.
 */
export function pushPlan(paths: string[]): string[] {
  const lines: string[] = []
  const tests = new Set<string>()
  for (const path of paths) {
    const readers = READERS.find(({ pattern }) => pattern.test(path))
    if (!readers && runsAll(path)) return [`full ${path}`]
    lines.push(`${readers ? `read` : `rest`} ${path}`)
    for (const test of readers?.tests ?? []) tests.add(test)
  }
  return [...lines, ...Array.from(tests, (test) => `test ${test}`)]
}
