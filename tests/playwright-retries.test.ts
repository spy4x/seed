/// <reference lib="deno.ns" />
/**
 * Holds that CI never retries a browser test. With a retry, a test that fails every second run
 * shows green, and the flake reaches `main` unseen (spy4x/template#394). Each Playwright
 * configuration is loaded the way CI loads it, with `CI` set. Also holds that the configuration
 * e2e-local.sh writes records no trace in CI.
 */

import { expect } from "@std/expect"
import { walk } from "@std/fs"
import { fromFileUrl, relative } from "@std/path"
import { getDefaultHighWaterMark, setDefaultHighWaterMark } from "node:stream"
import { playwrightBaseConfig } from "@jsr/spy4x__preact-system/playwright"
import { SKIPPED_PATHS } from "../infra/scripts/skipped-paths.ts"

const ROOT = fromFileUrl(new URL("../", import.meta.url))

/** Loads every configuration with `CI` set. A new one is added here; the second test holds that. */
async function loadConfigs(): Promise<Record<string, { default: { retries?: number } }>> {
  Deno.env.set("CI", "true")
  // e2e/spa refuses to load without the origin its run script names.
  Deno.env.set("SPA_BASE_URL", "http://app.localhost")
  return {
    "playwright.config.ts": await import("../playwright.config.ts"),
    "e2e/spa/playwright.config.ts": await import("../e2e/spa/playwright.config.ts"),
    "e2e/mpa/playwright.config.ts": await import("../e2e/mpa/playwright.config.ts"),
  }
}

Deno.test("no browser test configuration retries a failed test in CI", async () => {
  for (const [path, config] of Object.entries(await loadConfigs())) {
    expect(
      { path, retries: config.default.retries },
      `CI never retries a failed browser test (docs/woodpecker-ci-setup.md); set retries to 0 under CI in the configuration below.`,
    ).toEqual({ path, retries: 0 })
  }
})

/** The configuration e2e-local.sh writes, as the text of its heredoc. */
async function writtenConfig(): Promise<string> {
  const script = await Deno.readTextFile(`${ROOT}infra/scripts/e2e-local.sh`)
  const body = script.match(/<<CONFIG\n([\s\S]*?)\nCONFIG\n/)?.[1]
  expect(
    body,
    `infra/scripts/e2e-local.sh must write its Playwright configuration in a <<CONFIG heredoc; this test reads it.`,
  ).toBeDefined()
  return body!
}

/** Runs that configuration's code with `CI` as given, and returns the `trace` it sets. */
function writtenTrace(body: string, ci: string | undefined): unknown {
  const code = body.replace(/^import .*$/gm, "").replace("export default", "return")
    .replace("$LAUNCH", "")
  const load = new Function("defineConfig", "devices", "playwrightBaseConfig", "Deno", code)
  return load(
    (config: unknown) => config,
    { "Desktop Chrome": {} },
    playwrightBaseConfig,
    { env: { get: () => ci } },
  ).use.trace
}

Deno.test("the configuration e2e-local.sh writes records no trace in CI and keeps a failed test's trace locally", async () => {
  const body = await writtenConfig()
  expect(
    writtenTrace(body, "true"),
    `CI records no browser trace, which costs seconds per page load and is thrown away; set trace to "off" under CI inside the use option that infra/scripts/e2e-local.sh passes to playwrightBaseConfig.`,
  ).toBe("off")
  expect(
    writtenTrace(body, undefined),
    `A local run keeps the trace of a failed test; leave trace at "retain-on-failure" without CI in the configuration that infra/scripts/e2e-local.sh writes.`,
  ).toBe("retain-on-failure")
})

Deno.test("browser workers can buffer a large trace entry during the archive merge (#3308)", async () => {
  const defaults = getDefaultHighWaterMark(false)
  const worker = Deno.env.get(`TEST_WORKER_INDEX`)
  try {
    // e2e-local.sh copies e2e/fixtures next to its generated configuration.
    const configs = new Map([[`e2e/local`, await writtenConfig()]])
    for (const path of Object.keys(await loadConfigs())) {
      configs.set(path, await Deno.readTextFile(ROOT + path))
    }
    for (const [path, config] of configs) {
      const setup = config.match(/^import "([^"]*trace-streams\.ts)"/m)?.[1]
      expect(setup, `Load the trace stream settings in ${path}`).toBeDefined()
      const url = new URL(setup!, new URL(`../${path}`, import.meta.url))
      // Reload the shared setup as both the runner and a worker, as separate processes would.
      setDefaultHighWaterMark(false, defaults)
      Deno.env.delete(`TEST_WORKER_INDEX`)
      await import(`${url}?runner=${path}`)
      expect(getDefaultHighWaterMark(false), path).toBe(defaults)
      Deno.env.set(`TEST_WORKER_INDEX`, `0`)
      await import(`${url}?worker=${path}`)
      // The network entry of a recorded two-session test expands to 5,023,817 bytes.
      expect(getDefaultHighWaterMark(false), path).toBeGreaterThan(5_023_817)
    }
  } finally {
    setDefaultHighWaterMark(false, defaults)
    if (worker === undefined) Deno.env.delete(`TEST_WORKER_INDEX`)
    else Deno.env.set(`TEST_WORKER_INDEX`, worker)
  }
})

Deno.test("the configuration e2e-local.sh writes sets retries to 0", async () => {
  const body = await writtenConfig()
  expect(
    body,
    `CI never retries a failed browser test (docs/woodpecker-ci-setup.md); add retries: 0 to the configuration that infra/scripts/e2e-local.sh writes.`,
  ).toMatch(/^\s*retries:\s*0,?\s*$/m)
})

Deno.test("every Playwright configuration of the repository is checked", async () => {
  const found: string[] = []
  for await (
    const entry of walk(ROOT, {
      match: [/playwright\.config\.[cm]?[jt]s$/],
      // .volumes holds the development stack's data, which its containers own and often hide.
      // e2e/results holds e2e-local.sh's temporary copy of a configuration while a run lasts.
      skip: SKIPPED_PATHS,
    })
  ) found.push(relative(ROOT, entry.path))
  expect(
    found.sort(),
    `Every Playwright configuration is checked for retries (tests/playwright-retries.test.ts); list each one in loadConfigs in that file, and drop one that is gone.`,
  ).toEqual(Object.keys(await loadConfigs()).sort())
})
