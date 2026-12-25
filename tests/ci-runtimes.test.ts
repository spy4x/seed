/// <reference lib="deno.ns" />
/**
 * Holds when the runtime, backup and alert checks run. The runtime check starts the API, worker and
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

const backup = [
  `infra/backup/backup.sh`,
  `infra/backup/restore.test.sh`,
  `infra/backup/Dockerfile`,
  `infra/postgres/Dockerfile`,
  `libs/server/db/schema.sql`,
  `libs/server/db/migrations/old.sql`,
  `infra/scripts/db-migrate.ts`,
]
const alerts = [
  `infra/configs/alerts.yml`,
  `infra/configs/alerts.test.yml`,
  `infra/configs/vector.yml`,
  `infra/configs/vmagent.yml`,
]
const shared = [`.woodpecker/ci.yml`, `infra/compose/compose.shared.yml`, `infra/envs/.env.example`]
const spa = `apps/spa/x.tsx`

for (
  const [name, inputs, unrelated] of [
    [`backup-restore`, backup, alerts],
    [`alert-rules`, alerts, backup],
  ] as const
) {
  const step = workflow.steps[name]
  for (const event of [`pull_request`, `pull_request_metadata`]) {
    Deno.test(`${name} skips unrelated changes on ${event}`, () => {
      for (const file of [spa, ...unrelated]) {
        expect(runsFor(step, event, `main`, [file]), `Remove ${file} from ${name} in ci.yml.`)
          .toBe(false)
      }
    })
    Deno.test(`${name} runs for changed, deleted or renamed inputs and unknown paths on ${event}`, () => {
      expect(runsFor(step, event, `main`, [])).toBe(true)
      for (const file of [...inputs, ...shared]) {
        // GitHub supplies the deleted path, or both the new and previous paths for a rename.
        for (const paths of [[file], [spa, file], [file, spa]]) {
          expect(runsFor(step, event, `main`, paths), `Include ${file} for ${name} in ci.yml.`)
            .toBe(true)
        }
      }
    })
  }
}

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

Deno.test("runtimes runs in the prebuilt image, pinned by digest, and downloads no runtime", () => {
  expect(runtimes.image).toMatch(/template-ci:runtimes-\d+@sha256:[0-9a-f]{64}$/)
  for (const command of runtimes.commands ?? []) {
    expect(command).not.toMatch(/apt-get|curl|unzip|\.zip/)
  }
})

Deno.test("runtimes still waits for install", () => {
  expect(runtimes.depends_on).toEqual([`install`])
})

Deno.test(`each runtime clears the previous worker's startup marker before launch`, async () => {
  const script = await Deno.readTextFile(new URL(`./runtimes/smoke.sh`, import.meta.url))
  const loop = script.split(`for runtime in $RUNTIMES; do`)[1]?.split(`\ndone`)[0]
  const launch = loop?.split(`"\${worker[@]}"`)
  expect(launch?.[1], `Launch the worker inside the runtime loop in smoke.sh.`).toBeDefined()
  expect(launch?.[0], `Clear worker.log in smoke.sh before starting each worker.`)
    .toMatch(/^\s*: >"\$SCRATCH\/worker\.log"\s*$/m)
})
