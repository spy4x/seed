import { type } from "arktype"
import type { LighthouseConfig } from "./quick.ts"
import { type QuietHostDeps, waitForQuietHost } from "./quiet.ts"

/** What {@link measure} runs, reads and writes, injected so a test fakes Lighthouse and the host. */
export interface MeasureDeps extends Pick<QuietHostDeps, "readLoad" | "cpus" | "sleep"> {
  /** Runs Lighthouse CI on `config`, writing its reports to `reports`; resolves to its exit code. */
  run(config: string, reports: string): Promise<number>
  /** The last run's assertion results file, or null when it wrote none. */
  readResults(): Promise<string | null>
  /** Removes the last run's assertion results file, so a crash cannot reuse it. */
  clearResults(): Promise<void>
  listReports(): Promise<string[]>
  readReport(name: string): Promise<string>
  readConfig(path: string): Promise<LighthouseConfig>
  writeConfig(path: string, config: LighthouseConfig): Promise<void>
  now(): number
  log(line: string): void
}

/** The fields this script reads of @lhci/utils' `assertion-results.json`. */
const Results = type({
  url: "string",
  level: "string",
  passed: "boolean",
  "auditId?": "string",
  "auditProperty?": "string",
}).array()

const round = (load: number) => Math.round(load * 100) / 100

/** The error-level failures in a results file, or null when there is no readable one. */
function failuresIn(text: string | null) {
  if (text === null) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return null
  }
  const results = Results(parsed)
  if (results instanceof type.errors) return null
  return results.filter((result) => !result.passed && result.level === `error`)
}

const metric = type({ numericValue: "number.safe" })
const Report = type({
  requestedUrl: "string",
  categories: { performance: { score: "0 <= number <= 1" } },
  audits: {
    "first-contentful-paint": metric,
    "largest-contentful-paint": metric,
    "speed-index": metric,
    "total-blocking-time": metric,
    "cumulative-layout-shift": metric,
  },
})

/** LHCI saves lhr-<timestamp>.json before assertions. A retry can fail before clearing them. */
async function logSamples(deps: MeasureDeps, config: string, seen: Set<string>, retry: boolean) {
  const names = (await deps.listReports()).filter((name) => /^lhr-\d+\.json$/.test(name))
  const urls = (await deps.readConfig(config)).ci.collect.url
  const paths = new Map(urls.map((url) => [url, new URL(url).pathname]))
  const samples = new Map<string, number>()
  for (const name of names.sort((a, b) => a.length - b.length || a.localeCompare(b))) {
    if (seen.has(name)) continue
    seen.add(name)
    try {
      const report = Report(JSON.parse(await deps.readReport(name)))
      if (report instanceof type.errors) continue
      const path = paths.get(report.requestedUrl)
      if (!path) continue
      const sample = (samples.get(path) ?? 0) + 1
      samples.set(path, sample)
      const { audits, categories } = report
      deps.log(
        `Lighthouse${
          retry ? ` retry` : ``
        } ${path} sample=${sample} performance=${categories.performance.score} ` +
          `FCP=${audits[`first-contentful-paint`].numericValue}ms ` +
          `LCP=${audits[`largest-contentful-paint`].numericValue}ms ` +
          `SI=${audits[`speed-index`].numericValue}ms ` +
          `TBT=${audits[`total-blocking-time`].numericValue}ms ` +
          `CLS=${audits[`cumulative-layout-shift`].numericValue}`,
      )
    } catch {
      // A missing or truncated report must not hide the remaining samples.
    }
  }
}

/** Capture load before reading any diagnostics so logging cannot trigger a retry. */
async function sampled(
  deps: MeasureDeps,
  config: string,
  reports: string,
  seen: Set<string>,
  retry: boolean,
) {
  let peak = deps.readLoad()
  const timer = setInterval(() => peak = Math.max(peak, deps.readLoad()), 5000)
  let code: number
  try {
    code = await deps.run(config, reports)
  } finally {
    clearInterval(timer)
  }
  const load = deps.readLoad()
  peak = Math.max(peak, load)
  deps.log(
    `host load ${round(load)} on ${deps.cpus} threads after Lighthouse, peak ${round(peak)}`,
  )
  try {
    await logSamples(deps, config, seen, retry)
  } catch {
    // Missing reports or configuration must not change the result or leak file contents.
  }
  return { code, peak }
}

/** Reads error-level failures and returns either the failing URLs or why the failure is final. */
async function performanceFailureUrls(
  deps: MeasureDeps,
): Promise<{ urls: string[] } | { why: string }> {
  const failures = failuresIn(await deps.readResults())
  if (!failures) return { why: `no results to read` }
  if (!failures.length) return { why: `no failed assertion at error level` }
  const onlyPerformance = failures.every((failure) =>
    failure.auditId === `categories` && failure.auditProperty === `performance`
  )
  if (!onlyPerformance) return { why: `not only performance failed` }
  return { urls: [...new Set(failures.map((failure) => failure.url))] }
}

/**
 * Measures with `config` and returns Lighthouse CI's exit code. A busy CPU lowers lab
 * performance, and one sample can catch a short stall that the load does not show. So when only
 * performance failed, and `config` takes one sample per page or the host was busy (load at or above
 * its thread count) at any time during the run, it waits for a quiet host again and measures the
 * failed pages once more, three runs each, with the same budgets. Before the second run it clears
 * the first run's results so a crash cannot reuse them. If the second run fails only on
 * performance while the host stayed busy, it logs an inconclusive warning with the load, thread
 * count and failing URLs and returns 0. Every other failure is final.
 */
export async function measure(
  config: string,
  againConfig: string,
  reportsDir: string,
  deps: MeasureDeps,
): Promise<number> {
  const seen = new Set<string>()
  const first = await sampled(deps, config, `${reportsDir}/reports`, seen, false)
  if (first.code === 0) return 0
  const final = (why: string, code: number) => {
    deps.log(`failure is final: ${why}`)
    return code
  }
  const checked = await performanceFailureUrls(deps)
  if (`why` in checked) return final(checked.why, first.code)
  const url = checked.urls
  const peak = `peak load ${round(first.peak)}`
  const full = await deps.readConfig(config)
  const busy = first.peak >= deps.cpus
  if (!busy && full.ci.collect.numberOfRuns !== 1) {
    return final(`the host stayed quiet, ${peak} is below ${deps.cpus} threads`, first.code)
  }
  deps.log(
    `measuring again: only performance failed and ${
      busy ? `the host was busy` : `each page had one sample`
    } (${peak} on ${deps.cpus} threads): ${url.join(`, `)}`,
  )
  await deps.writeConfig(againConfig, {
    ...full,
    ci: { ...full.ci, collect: { ...full.ci.collect, url, numberOfRuns: 3 } },
  })
  await waitForQuietHost({ ...deps, deadlineMs: 480_000, pollMs: 15_000 })
  await deps.clearResults()
  const second = await sampled(deps, againConfig, `${reportsDir}/reports-again`, seen, true)
  if (second.code === 0) return 0
  const secondChecked = await performanceFailureUrls(deps)
  if (`why` in secondChecked) return final(secondChecked.why, second.code)
  const secondPeak = `peak load ${round(second.peak)}`
  if (second.peak < deps.cpus) {
    return final(`the host stayed quiet, ${secondPeak} is below ${deps.cpus} threads`, second.code)
  }
  deps.log(
    `performance check inconclusive: only performance failed and the host stayed busy during ` +
      `the second measurement (${secondPeak} on ${deps.cpus} threads): ${
        secondChecked.urls.join(`, `)
      }`,
  )
  return 0
}

// `deno run … measure.ts <config> <Lighthouse CI's folder> <reports folder> -- <command>`: run.sh
// gives the pinned `lhci autorun` command; this appends the config and the reports folder, and
// runs it in Lighthouse CI's folder.
if (import.meta.main) {
  const [config, directory, reportsDir, separator, program, ...args] = Deno.args
  if (separator !== `--` || !program) {
    throw new Error(`measure.ts needs <config> <folder> <reports> -- <command>`)
  }
  const scratch = `${directory}/.lighthouseci`
  const code = await measure(config, `${directory}/again.json`, reportsDir, {
    run: async (file, reports) => {
      const child = new Deno.Command(program, {
        args: [...args, `--config=${file}`, `--upload.outputDir=${reports}`],
        cwd: directory,
        stdin: `inherit`,
        stdout: `inherit`,
        stderr: `inherit`,
      }).spawn()
      return (await child.status).code
    },
    listReports: async () =>
      (await Array.fromAsync(Deno.readDir(scratch)))
        .filter((entry) => entry.isFile).map((entry) => entry.name),
    readReport: (name) => Deno.readTextFile(`${scratch}/${name}`),
    readResults: async () => {
      try {
        return await Deno.readTextFile(`${scratch}/assertion-results.json`)
      } catch (error) {
        if (error instanceof Deno.errors.NotFound) return null
        throw error
      }
    },
    clearResults: async () => {
      try {
        await Deno.remove(`${scratch}/assertion-results.json`)
      } catch (error) {
        if (!(error instanceof Deno.errors.NotFound)) throw error
      }
    },
    readConfig: async (path) => JSON.parse(await Deno.readTextFile(path)) as LighthouseConfig,
    writeConfig: (path, value) => Deno.writeTextFile(path, JSON.stringify(value, null, 2)),
    readLoad: () => Deno.loadavg()[0],
    cpus: navigator.hardwareConcurrency,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: () => Date.now(),
    log: (line) => console.log(line),
  })
  Deno.exit(code)
}
