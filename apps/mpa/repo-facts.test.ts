import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import {
  BROWSER_SUITE_COUNT,
  countBrowserSuites,
  countTestFiles,
  skipPatterns,
  TEST_FILE_COUNT,
} from "./repo-facts.ts"

describe("the repository's test count", () => {
  it("counts the .test.ts and .test.tsx files of the apps and libraries", () => {
    expect(countTestFiles([
      `apps/api/routes/notes.test.ts`,
      `libs/ui/notes/notes.test.tsx`,
      `apps/mpa/site.test.ts`,
      `apps/api/routes/notes.ts`,
    ])).toBe(3)
  })

  it("leaves out tests outside the apps and libraries, which the image's build does not hold", () => {
    expect(countTestFiles([
      `tests/spacing.test.ts`,
      `e2e/fixtures/seed.test.ts`,
      `i18n/i18n.test.ts`,
      `infra/scripts/backup.test.ts`,
      `docs/apps/x.test.ts`,
    ])).toBe(0)
  })

  it("leaves out installed packages and build output", () => {
    expect(countTestFiles([
      `apps/mpa/node_modules/pkg/index.test.ts`,
      `apps/mpa/dist/server/site.test.ts`,
    ])).toBe(0)
  })

  it("is unknown outside a Vite build, so the page leaves the number out", () => {
    expect(TEST_FILE_COUNT).toBeUndefined()
  })
})

describe("the repository's browser test suites", () => {
  it("counts the .e2e.ts files directly in e2e/", () => {
    expect(countBrowserSuites([
      `e2e/account-delete.e2e.ts`,
      `e2e/plan-limits.e2e.ts`,
      `e2e/fixtures/seed.ts`,
      `e2e/mpa/newsletter.e2e.ts`,
      `apps/api/routes/notes.e2e.ts`,
      `e2e/playwright.config.ts`,
    ])).toBe(2)
  })

  it("is unknown outside a Vite build, so /features names no number", () => {
    expect(BROWSER_SUITE_COUNT).toBeUndefined()
  })
})

describe("the folders the walk skips", () => {
  const skipped = (root: string, path: string) =>
    skipPatterns(root).some((pattern) => pattern.test(path))

  it("keeps every file when the checkout's own path holds dist or node_modules", () => {
    for (const root of [`/home/u/dist-work/seed/`, `/home/u/node_modules/seed/`, `/dist/a.b/`]) {
      expect(skipped(root, `${root}apps/mpa/site.test.ts`)).toBe(false)
    }
  })

  it("skips a node_modules or dist folder below the root", () => {
    const root = `/home/u/dist-work/seed/`
    expect(skipped(root, `${root}apps/x/node_modules/y.test.ts`)).toBe(true)
    expect(skipped(root, `${root}apps/x/dist/y.ts`)).toBe(true)
    expect(skipped(root, `${root}apps/dist`)).toBe(true)
  })

  it("keeps a folder whose name only starts with dist", () => {
    const root = `/home/u/seed/`
    expect(skipped(root, `${root}apps/distance/y.test.ts`)).toBe(false)
    expect(skipped(root, `${root}apps/x/mydist/y.test.ts`)).toBe(false)
  })
})
