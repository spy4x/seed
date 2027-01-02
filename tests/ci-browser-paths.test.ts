/// <reference lib="deno.ns" />
/**
 * Holds the path lists that decide whether a pull request runs the browser steps (`&browser_paths`
 * and `&smoke_paths` in `.woodpecker/ci-browser.yml`): a file neither step reads leaves only
 * `ready` and `linked-libraries`, and a file both read runs both.
 */

import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"
import { parse } from "@std/yaml"
import { GITHUB_BROWSER_REPO, runsFor, stages, type Step } from "./woodpecker-when.ts"

const WORKFLOW = fromFileUrl(new URL("../.woodpecker/ci-browser.yml", import.meta.url))

const browserSteps = async () =>
  (parse(await Deno.readTextFile(WORKFLOW)) as { steps: Record<string, Step> }).steps

/** The steps that run for `event` on `main` when only `file` changed. */
const ranFor = (steps: Record<string, Step>, event: string, file: string) =>
  Object.keys(steps).filter((name) => runsFor(steps[name], event, `main`, [file]))

/** Files no step of ci-browser.yml reads: neither `browser` nor `e2e-smoke` runs for them. */
const NOT_BROWSER = [
  `infra/backup/run.sh`,
  `README.md`,
  `AGENTS.md`,
  `docs/decisions/a.md`,
  `.github/ISSUE_TEMPLATE/a.md`,
  `.claude/skills/a/SKILL.md`,
  `tests/x.test.ts`,
]

Deno.test("a pull request or title edit that changes only files the browser steps do not read skips browser and e2e-smoke but still runs ready", async () => {
  const steps = await browserSteps()
  for (const event of [`pull_request`, `pull_request_metadata`]) {
    for (const file of NOT_BROWSER) {
      const ran = ranFor(steps, event, file)
      expect({ event, file, ran }).toEqual({ event, file, ran: [`ready`, `linked-libraries`] })
    }
  }
})

Deno.test("in Seed's repository Woodpecker leaves a pull request's browser steps to GitHub, and in a product it runs them", async () => {
  const steps = await browserSteps()
  const file = `apps/mpa/a.ts`
  for (const event of [`pull_request`, `pull_request_metadata`]) {
    expect(stages({ steps }, event, `main`, [file], GITHUB_BROWSER_REPO).flat().sort())
      .toEqual([`linked-libraries`, `ready`])
    expect(stages({ steps }, event, `main`, [file]).flat().sort())
      .toEqual([`browser`, `e2e-smoke`, `lighthouse`, `linked-libraries`, `ready`])
  }
  for (const event of [`tag`, `cron`]) {
    const ran = (repo: string) => stages({ steps }, event, `main`, [], repo)
    expect(ran(GITHUB_BROWSER_REPO)).toEqual(ran(`owner/product`))
    expect(ran(GITHUB_BROWSER_REPO).flat()).toContain(event === `tag` ? `e2e-smoke` : `browser`)
  }
})

Deno.test("a pull request that changes only a script e2e:local sources runs e2e-smoke", async () => {
  const steps = await browserSteps()
  for (
    const file of [
      `infra/scripts/close-fds.sh`,
      `infra/scripts/e2e-local-reclaim.sh`,
      `infra/scripts/container-provider.sh`,
    ]
  ) {
    expect(
      ranFor(steps, `pull_request`, file),
      `.woodpecker/ci-browser.yml: e2e:local sources ${file}; list it under &smoke_paths.`,
    ).toContain(`e2e-smoke`)
  }
})

Deno.test("a pull request that changes only a script e2e/mpa and e2e/spa source runs browser", async () => {
  const steps = await browserSteps()
  for (
    const file of [
      `infra/scripts/close-fds.sh`,
      `infra/scripts/e2e-local-reclaim.sh`,
      `infra/scripts/container-provider.sh`,
    ]
  ) {
    expect(
      ranFor(steps, `pull_request`, file),
      `.woodpecker/ci-browser.yml: e2e/mpa/run.sh and e2e/spa/run.sh source ${file}; list it under &browser_paths.`,
    ).toContain(`browser`)
  }
})

Deno.test("a pull request or title edit that changes the apps, libs, i18n or e2e runs both browser steps, and a guide or the demo video runs browser only", async () => {
  const steps = await browserSteps()
  for (const event of [`pull_request`, `pull_request_metadata`]) {
    const both = [
      `apps/admin/src/a.ts`,
      `libs/ui/a.tsx`,
      `i18n/en.ts`,
      `e2e/admin.e2e.ts`,
      `tests/stack-database.ts`, // the browser scripts create and drop their databases with it
    ]
    for (const file of both) {
      const ran = ranFor(steps, event, file)
      expect({ event, file, both: [`browser`, `e2e-smoke`].filter((name) => ran.includes(name)) })
        .toEqual({ event, file, both: [`browser`, `e2e-smoke`] })
    }
    for (const file of [`docs/capacity.md`, `media/demo/demo.mp4`]) {
      const ran = ranFor(steps, event, file)
      expect({ event, file, browser: ran.includes(`browser`), smoke: ran.includes(`e2e-smoke`) })
        .toEqual({ event, file, browser: true, smoke: false })
    }
  }
})
