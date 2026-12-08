/// <reference lib="deno.ns" />
/**
 * Holds that the two browser-test scripts that start a production-like server, `e2e/spa/run.sh`
 * and `e2e/mpa/run.sh`, pass their arguments to Playwright. Without that, asking for one spec or
 * `--repeat-each` runs the whole suite once, and a flaky spec cannot be narrowed locally.
 */

import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"

const read = (path: string) =>
  Deno.readTextFile(fromFileUrl(new URL(`../${path}`, import.meta.url)))

/** The script's lines that start Playwright: the root `e2e` task or the website's. */
async function playwrightLines(path: string): Promise<string[]> {
  return (await read(path)).split(`\n`).filter((line) =>
    /^deno task (--cwd apps\/mpa )?e2e\b/.test(line)
  )
}

for (const path of [`e2e/spa/run.sh`, `e2e/mpa/run.sh`]) {
  Deno.test(`${path} passes its arguments to Playwright`, async () => {
    const lines = await playwrightLines(path)
    expect(
      lines.length,
      `${path} starts Playwright on exactly one "deno task e2e" line (tests/e2e-run-scripts.test.ts); keep one such line.`,
    ).toBe(1)
    expect(
      lines[0],
      `${path} passes its arguments to Playwright (tests/e2e-run-scripts.test.ts); end its "deno task e2e" line with "$@".`,
    ).toMatch(/ "\$@"$/)
  })
}
