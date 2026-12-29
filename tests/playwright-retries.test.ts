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

/** The configuration e2e-local.sh writes, as an importable module. */
async function writtenConfig(): Promise<string> {
  const script = await Deno.readTextFile(`${ROOT}infra/scripts/e2e-local.sh`)
  const body = script.match(/<<CONFIG\n([\s\S]*?)\nCONFIG\n/)?.[1]
  expect(
    body,
    `infra/scripts/e2e-local.sh must write its Playwright configuration in a <<CONFIG heredoc; this test reads it.`,
  ).toBeDefined()
  // Resolve the local imports as if the script had copied e2e/fixtures beside the config.
  const code = body!.replace("$LAUNCH", "")
    .replace("./fixtures/", new URL("../e2e/fixtures/", import.meta.url).href)
  return `data:text/javascript,${encodeURIComponent(code)}`
}

Deno.test("the configuration e2e-local.sh writes disables retries and traces in CI and keeps a failed test's trace locally", async () => {
  const url = await writtenConfig()
  const ci = Deno.env.get("CI")
  try {
    Deno.env.set("CI", "true")
    const config = (await import(`${url}#ci`)).default
    expect(
      config.use.trace,
      `CI records no browser trace, which costs seconds per page load and is thrown away; set trace to "off" under CI inside the use option that infra/scripts/e2e-local.sh passes to playwrightBaseConfig.`,
    ).toBe("off")
    expect(
      config.retries,
      `CI never retries a failed browser test (docs/woodpecker-ci-setup.md); set retries to 0 in the configuration that infra/scripts/e2e-local.sh writes.`,
    ).toBe(0)
    Deno.env.delete("CI")
    expect(
      (await import(`${url}#local`)).default.use.trace,
      `A local run keeps the trace of a failed test; leave trace at "retain-on-failure" without CI in the configuration that infra/scripts/e2e-local.sh writes.`,
    ).toBe("retain-on-failure")
  } finally {
    if (ci === undefined) Deno.env.delete("CI")
    else Deno.env.set("CI", ci)
  }
})

Deno.test("browser workers can buffer a large trace entry during the archive merge (#3308)", async () => {
  const original = getDefaultHighWaterMark(false)
  const defaults = 64 * 1024
  const worker = Deno.env.get(`TEST_WORKER_INDEX`)
  try {
    const configs = new Map([["e2e-local.sh", await writtenConfig()]])
    for (const path of Object.keys(await loadConfigs())) configs.set(path, `../${path}`)
    for (const [path, url] of configs) {
      setDefaultHighWaterMark(false, defaults)
      Deno.env.delete(`TEST_WORKER_INDEX`)
      await import(`${url}#runner`)
      expect(getDefaultHighWaterMark(false), path).toBe(defaults)
      Deno.env.set(`TEST_WORKER_INDEX`, `0`)
      await import(`${url}#worker`)
      // The network entry of a recorded two-session test expands to 5,023,817 bytes.
      expect(getDefaultHighWaterMark(false), path).toBeGreaterThan(5_023_817)
    }
  } finally {
    setDefaultHighWaterMark(false, original)
    if (worker === undefined) Deno.env.delete(`TEST_WORKER_INDEX`)
    else Deno.env.set(`TEST_WORKER_INDEX`, worker)
  }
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
