/// <reference lib="deno.ns" />
/**
 * Holds that the scripts which start a stack to test against name a database per run, drop it in
 * their cleanup and stop on Ctrl-C and TERM, and that the runtime smoke test stops when its VAPID
 * key creation fails.
 */

import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"

const read = (path: string) =>
  Deno.readTextFile(fromFileUrl(new URL(`../${path}`, import.meta.url)))

const STACK_SCRIPTS = [
  `e2e/spa/run.sh`,
  `e2e/mpa/run.sh`,
  `infra/scripts/e2e-local.sh`,
  `tests/runtimes/smoke.sh`,
]

for (const path of STACK_SCRIPTS) {
  const rule = `(tests/e2e-run-scripts.test.ts)`

  Deno.test(`${path} runs in a database named per run, not a fixed one`, async () => {
    expect(
      await read(path),
      `${path} must not name its database: make it with "tests/stack-database.ts create <prefix>" ${rule}.`,
    ).not.toMatch(/^\s*(E2E_DB_NAME|RUNTIMES_DB_NAME)=template_/m)
  })

  Deno.test(`${path} drops its database in cleanup`, async () => {
    const cleanup = (await read(path)).match(/^\s*cleanup\(\) \{\n[\s\S]*?\n\s*\}\n/m)?.[0] ?? ``
    expect(
      cleanup,
      `${path}: "cleanup" must run "tests/stack-database.ts drop" so no database is left behind ${rule}.`,
    ).toMatch(/stack-database\.ts(\s|\\)+drop\b/)
  })

  Deno.test(`${path} stops on Ctrl-C and TERM instead of resuming after its trap`, async () => {
    const text = await read(path)
    expect(
      text,
      `${path}: trap cleanup on EXIT only, with INT exiting 130 and TERM exiting 143, as infra/scripts/e2e-local.sh does ${rule}.`,
    ).not.toMatch(/^\s*trap .*\bEXIT\b.*\b(INT|TERM)\b/m)
  })
}

Deno.test(`tests/runtimes/smoke.sh stops when the VAPID key creation fails`, async () => {
  const line = (await read(`tests/runtimes/smoke.sh`)).split(`\n`).find((l) =>
    l.includes(`vapid-key:create`)
  )
  expect(
    line,
    `tests/runtimes/smoke.sh: run "deno task vapid-key:create" as a statement of its own: "set -e" skips a failure inside an "&&" list (tests/e2e-run-scripts.test.ts).`,
  ).not.toMatch(/&&|\|\|/)
})
