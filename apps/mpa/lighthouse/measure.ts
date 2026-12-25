import { type } from "arktype"
import type { LighthouseConfig } from "./quick.ts"
import { type QuietHostDeps, waitForQuietHost } from "./quiet.ts"

/** What {@link measure} runs, reads and writes, injected so a test fakes Lighthouse and the host. */
export interface MeasureDeps extends Pick<QuietHostDeps, "readLoad" | "cpus" | "sleep"> {
  /** Runs Lighthouse CI on `config`, writing its reports to `reports`; resolves to its exit code. */
  run(config: string, reports: string): Promise<number>
  /** The last run's assertion results file, or null when it wrote none. */
  readResults(): Promise<string | null>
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

/** One Lighthouse run, with the host's highest 1-minute load while it ran. Logs both loads. */
async function sampled(deps: MeasureDeps, config: string, reports: string) {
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
  return { code, peak }
}

/**
 * Measures with `config` and returns Lighthouse CI's exit code. A busy CPU lowers lab
 * performance, so when only performance failed and the host was busy (load at or above its thread
 * count) at any time during the run, it waits for a quiet host again and measures the failed pages
 * once more, three runs each, with the same budgets; that second result decides. Every other
 * failure is final at once.
 */
export async function measure(
  config: string,
  againConfig: string,
  reportsDir: string,
  deps: MeasureDeps,
): Promise<number> {
  const first = await sampled(deps, config, `${reportsDir}/reports`)
  if (first.code === 0) return 0
  const final = (why: string, code: number) => {
    deps.log(`failure is final: ${why}`)
    return code
  }
  const failures = failuresIn(await deps.readResults())
  if (!failures) return final(`no results to read`, first.code)
  if (!failures.length) return final(`no failed assertion at error level`, first.code)
  const onlyPerformance = failures.every((failure) =>
    failure.auditId === `categories` && failure.auditProperty === `performance`
  )
  if (!onlyPerformance) return final(`not only performance failed`, first.code)
  const peak = `peak load ${round(first.peak)}`
  if (first.peak < deps.cpus) {
    return final(`the host stayed quiet, ${peak} is below ${deps.cpus} threads`, first.code)
  }
  const url = [...new Set(failures.map((failure) => failure.url))]
  deps.log(
    `measuring again: only performance failed and the host was busy (${peak} on ${deps.cpus} ` +
      `threads): ${url.join(`, `)}`,
  )
  const full = await deps.readConfig(config)
  await deps.writeConfig(againConfig, {
    ...full,
    ci: { ...full.ci, collect: { ...full.ci.collect, url, numberOfRuns: 3 } },
  })
  await waitForQuietHost({ ...deps, deadlineMs: 480_000, pollMs: 15_000 })
  const second = await sampled(deps, againConfig, `${reportsDir}/reports-again`)
  return second.code === 0 ? 0 : final(`it is the second measurement`, second.code)
}

// `deno run … measure.ts <config> <Lighthouse CI's folder> <reports folder> -- <command>`: run.sh
// gives the pinned `lhci autorun` command; this appends the config and the reports folder, and
// runs it in Lighthouse CI's folder.
if (import.meta.main) {
  const [config, directory, reportsDir, separator, program, ...args] = Deno.args
  if (separator !== `--` || !program) {
    throw new Error(`measure.ts needs <config> <folder> <reports> -- <command>`)
  }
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
    readResults: async () => {
      try {
        return await Deno.readTextFile(`${directory}/.lighthouseci/assertion-results.json`)
      } catch (error) {
        if (error instanceof Deno.errors.NotFound) return null
        throw error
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
