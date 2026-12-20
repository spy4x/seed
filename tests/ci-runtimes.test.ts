/// <reference lib="deno.ns" />
/**
 * Holds when the `runtimes` step of `.woodpecker/ci.yml` runs. It starts the API, the worker and
 * the website on Deno, Node and Bun, so a pull request runs it only when it changes a file those
 * read; the nightly run and a tag always run it. A pull request that changes only the SPA or the
 * admin app must skip it.
 */

import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"
import { parse } from "@std/yaml"
import { runsFor, type Step } from "./woodpecker-when.ts"

const workflow = parse(
  await Deno.readTextFile(fromFileUrl(new URL("../.woodpecker/ci.yml", import.meta.url))),
) as { steps: Record<string, Step> }
const runtimes = workflow.steps.runtimes

for (const event of ["pull_request", "pull_request_metadata"]) {
  const skips: Record<string, string[]> = {
    "only the SPA": ["apps/spa/x.tsx"],
    "only the admin app": ["apps/admin/x.tsx"],
    "the SPA and the admin app": ["apps/spa/a.ts", "apps/admin/b.ts"],
    "only Markdown": ["docs/x.md"],
  }
  for (const [name, changed] of Object.entries(skips)) {
    Deno.test(`on ${event}, a change to ${name} does not run runtimes`, () => {
      expect(runsFor(runtimes, event, `feature`, changed)).toBe(false)
    })
  }

  const runs: Record<string, string[]> = {
    "the API": ["apps/api/x.ts"],
    "the website": ["apps/mpa/x.tsx"],
    "the worker": ["apps/worker/x.ts"],
    "a library": ["libs/server/x.ts"],
    "the lockfile": ["deno.lock"],
    "the smoke script": ["tests/runtimes/smoke.sh"],
    "the website's video": ["media/demo/demo.mp4"],
    "the SPA and the API": ["apps/spa/x.ts", "apps/api/y.ts"],
  }
  for (const [name, changed] of Object.entries(runs)) {
    Deno.test(`on ${event}, a change to ${name} runs runtimes`, () => {
      expect(runsFor(runtimes, event, `feature`, changed)).toBe(true)
    })
  }
}

Deno.test("the nightly run and a tag run runtimes, a push to main does not", () => {
  expect(runsFor(runtimes, `cron`, `main`)).toBe(true)
  expect(runsFor(runtimes, `tag`, `main`)).toBe(true)
  expect(runsFor(runtimes, `push`, `main`, [`apps/api/x.ts`])).toBe(false)
})

Deno.test("runtimes runs in the prebuilt image, pinned by digest, and installs nothing", () => {
  expect(runtimes.image).toMatch(/template-ci:runtimes-\d+@sha256:[0-9a-f]{64}$/)
  for (const command of runtimes.commands ?? []) {
    expect(command).not.toMatch(/apt-get|unzip|\.zip/)
  }
})

Deno.test("runtimes still waits for install", () => {
  expect(runtimes.depends_on).toEqual([`install`])
})
