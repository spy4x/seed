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

Deno.test("the MPA Playwright configuration raises timeouts, disables retries and traces in CI, keeps failed traces locally, and respects MPA_BASE_URL", async () => {
  const ci = Deno.env.get("CI")
  const mpaBaseUrl = Deno.env.get("MPA_BASE_URL")
  try {
    Deno.env.set("CI", "true")
    Deno.env.delete("MPA_BASE_URL")
    const ciConfig = (await import("../e2e/mpa/playwright.config.ts#mpa-ci")).default
    expect(
      ciConfig.timeout,
      `Loaded CI hosts fail healthy MPA specs at the 30 s base limit; set timeout to 120_000 in e2e/mpa/playwright.config.ts.`,
    ).toBe(120_000)
    expect(
      ciConfig.expect?.timeout,
      `Loaded CI hosts fail healthy MPA assertions at the 5 s base limit; set expect.timeout to 10_000 in e2e/mpa/playwright.config.ts.`,
    ).toBe(10_000)
    expect(
      ciConfig.use?.actionTimeout,
      `Loaded CI hosts fail healthy MPA actions at the 10 s base limit; set use.actionTimeout to 30_000 in e2e/mpa/playwright.config.ts.`,
    ).toBe(30_000)
    expect(
      ciConfig.use?.navigationTimeout,
      `Loaded CI hosts fail healthy MPA navigations at the 10 s base limit; set use.navigationTimeout to 90_000 in e2e/mpa/playwright.config.ts.`,
    ).toBe(90_000)
    expect(
      ciConfig.use?.trace,
      `CI records no browser trace, which costs seconds per page load and is thrown away; set trace to "off" under CI in e2e/mpa/playwright.config.ts.`,
    ).toBe("off")
    expect(
      ciConfig.retries,
      `CI never retries a failed browser test; set retries to 0 in e2e/mpa/playwright.config.ts.`,
    ).toBe(0)
    expect(
      ciConfig.use?.baseURL,
      `MPA specs default to http://app.localhost when MPA_BASE_URL is unset; keep the default baseURL in e2e/mpa/playwright.config.ts.`,
    ).toBe("http://app.localhost")

    Deno.env.delete("CI")
    Deno.env.set("MPA_BASE_URL", "http://mpa.example.test:4321")
    const localConfig = (await import("../e2e/mpa/playwright.config.ts#mpa-local")).default
    expect(
      localConfig.use?.trace,
      `A local run keeps the trace of a failed test; leave trace at "retain-on-failure" without CI in e2e/mpa/playwright.config.ts.`,
    ).toBe("retain-on-failure")
    expect(
      localConfig.retries,
      `A local MPA test run never retries a failed test; set retries to 0 in e2e/mpa/playwright.config.ts.`,
    ).toBe(0)
    expect(
      localConfig.use?.baseURL,
      `MPA_BASE_URL must override the default MPA origin; read Deno.env.get("MPA_BASE_URL") in e2e/mpa/playwright.config.ts.`,
    ).toBe("http://mpa.example.test:4321")
  } finally {
    if (ci === undefined) Deno.env.delete("CI")
    else Deno.env.set("CI", ci)
    if (mpaBaseUrl === undefined) Deno.env.delete("MPA_BASE_URL")
    else Deno.env.set("MPA_BASE_URL", mpaBaseUrl)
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
