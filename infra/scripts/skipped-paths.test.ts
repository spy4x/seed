/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { isSkipped } from "./skipped-paths.ts"

Deno.test(`skips Gradle's build output and cache`, () => {
  expect(isSkipped(`apps/android/build`)).toBe(true)
  expect(isSkipped(`apps/android/build/tmp/broken.ts`)).toBe(true)
  expect(isSkipped(`/home/x/seed/apps/android/.gradle`)).toBe(true)
  expect(isSkipped(`apps\\android\\.gradle\\cache.ts`)).toBe(true)
})

Deno.test(`skips installed packages, bundles, local data and test output`, () => {
  for (
    const path of [
      `apps/mpa/node_modules/x/index.ts`,
      `apps/spa/dist`,
      `apps/spa/.vite/deps/a.js`,
      `.deno-cache`,
      `/home/x/seed/.deno-cache/deps/a.ts`,
      `.volumes/db`,
      `.git`,
      `e2e/results/playwright.config.ts`,
      `e2e/report`,
      `apps/mpa/playwright-report/index.html`,
    ]
  ) expect({ path, skipped: isSkipped(path) }).toEqual({ path, skipped: true })
})

Deno.test(`skips the folders another test run makes and removes under tests/`, () => {
  expect(isSkipped(`tests/.scratch-df89fa74f29075c7`)).toBe(true)
  expect(isSkipped(`/home/x/seed/tests/.scratch-init-1a2b/deno.json`)).toBe(true)
})

Deno.test(`keeps source folders whose names only contain a skipped one`, () => {
  for (
    const path of [
      `apps/spa/src/build-info.ts`,
      `libs/ui/distance.tsx`,
      `.github/workflows/ci.yml`,
      `libs/domain/reports/summary.ts`,
      `apps/api/routes/results.ts`,
    ]
  ) expect({ path, skipped: isSkipped(path) }).toEqual({ path, skipped: false })
})
