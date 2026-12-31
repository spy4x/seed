/**
 * Which test files read a blog post or a CI file, and what the pre-push hook does with a push's
 * changed paths. `infra/scripts/test.ts --runs-all` answers the hook with it.
 *
 * @module
 */

/**
 * Paths that run every test in CI but that only a few test files read. For a push that changes
 * them, the pre-push hook runs those files instead of the full check. CI does not use this table.
 * tests/push-readers.test.ts fails when a test that names these paths, or lists the files git tracks,
 * is missing here.
 */
export const READERS: { pattern: RegExp; tests: string[] }[] = [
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
  },
  {
    pattern: /^\.woodpecker\/[^/]+$/,
    tests: [
      `apps/mpa/lighthouse/run.test.ts`,
      `infra/scripts/browser-plan.test.ts`,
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

/**
 * What the pre-push hook does for the changed `paths`, a line each. `full <path>` alone names the
 * first path that `runsAll` accepts and has no `READERS` entry. Otherwise every path gets
 * `read <path>` when it has an entry or `rest <path>` when it has none, followed by `test <file>`
 * for each reader file, once.
 */
export function pushPlan(paths: string[], runsAll: (path: string) => boolean): string[] {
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
