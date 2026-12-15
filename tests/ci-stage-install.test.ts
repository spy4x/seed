/// <reference lib="deno.ns" />
/**
 * Unit tests for the Woodpecker CI stage-install guard (`tests/ci-stage-install.ts`).
 */

import { expect } from "@std/expect"
import { stageInstallViolations, tasksRunningDenoInstall } from "./ci-stage-install.ts"

const INSTALLING = new Set([`android:build`])

Deno.test(`tasksRunningDenoInstall finds tasks whose command invokes deno install`, () => {
  const found = tasksRunningDenoInstall({
    audit: `deno audit`,
    check: { command: `deno fmt --check && deno lint` },
    "android:build": { command: `cd apps/android && deno install --frozen && gradlew` },
    "ios:build": `cd apps/ios && deno install --frozen`,
  })
  expect([...found].sort()).toEqual([`android:build`, `ios:build`])
})

Deno.test(`first-stage deno task audit collides with install (spy4x/seed#1621)`, () => {
  const steps = {
    install: { commands: [`deno install --frozen`] },
    audit: { commands: [`deno task audit`] },
    secrets: { commands: [`gitleaks git .`] },
  }
  const hits = stageInstallViolations([[`install`, `audit`, `secrets`]], steps, INSTALLING)
  expect(hits).toHaveLength(1)
  expect(hits[0].installers.map((i) => i.step)).toEqual([`install`, `audit`])
  expect(hits[0].message).toContain(`deno task audit`)
  expect(hits[0].message).toContain(`.woodpecker/ci.yml`)
})

Deno.test(`first-stage deno task still counts even with --node-modules-dir=none`, () => {
  // Inner deno commands inside a task still read deno.jsonc ("nodeModulesDir": "auto").
  const steps = {
    install: { commands: [`deno install --frozen`] },
    audit: { commands: [`deno task --node-modules-dir=none audit`] },
  }
  const hits = stageInstallViolations([[`install`, `audit`]], steps, INSTALLING)
  expect(hits).toHaveLength(1)
  expect(hits[0].installers.map((i) => i.step)).toEqual([`install`, `audit`])
})

Deno.test(`two deno task steps collide when no earlier stage ran root deno install`, () => {
  const steps = {
    sub: { commands: [`cd apps/android && deno install --frozen`] },
    a: { commands: [`deno task audit`] },
    b: { commands: [`DENO_JOBS=4 deno task test:integration --parallel`] },
  }
  // Subdirectory install does not populate root node_modules, so stage 2 still collides.
  const hits = stageInstallViolations([[`sub`], [`a`, `b`]], steps, INSTALLING)
  expect(hits).toHaveLength(1)
  expect(hits[0].installers.map((i) => i.step)).toEqual([`a`, `b`])
})

Deno.test(`direct commands, comments, and post-install plain deno tasks pass`, () => {
  const steps = {
    install: { commands: [`deno install --frozen || { sleep 10; deno install --frozen; }`] },
    audit: { commands: [`# deno task audit\ndeno audit || { sleep 10; deno audit; }`] },
    check: { commands: [`deno task check`] },
    integration: { commands: [`DENO_JOBS=4 deno task test:integration --parallel`] },
    video: { commands: [`deno task video:test`] },
  }
  expect(
    stageInstallViolations(
      [[`install`, `audit`], [`check`, `integration`, `video`]],
      steps,
      INSTALLING,
    ),
  ).toEqual([])
})

Deno.test(`a task whose command runs deno install still fails beside check after install`, () => {
  const steps = {
    install: { commands: [`deno install --frozen`] },
    check: { commands: [`deno task check`] },
    android: { commands: [`deno task --cwd . android:build`] },
  }
  const hits = stageInstallViolations([[`install`], [`check`, `android`]], steps, INSTALLING)
  expect(hits).toHaveLength(1)
  expect(hits[0].besideCheck).toBe(true)
  expect(hits[0].message).toContain(`android:build`)
  expect(hits[0].message).toContain(`deno install`)
})
