/**
 * `deno task signals [--days 1] [--out <dir>]`: runs every configured collector for the period
 * and the one before, scrubs the bundle and writes `signals.json` and `signals.md`
 * (docs/self-improving.md). A collector that throws is named in `failed` and the others still
 * run. Exit 0 when at least one collector read its section, 1 when none is configured or every
 * one failed, 2 for bad arguments. `SIGNALS_DIRECTION_FILE` names the owner's private
 * direction file, copied to `direction.md` beside the two.
 * Nothing it prints holds a setting's value.
 *
 * @module
 */
import { type } from "arktype"
import type postgres from "postgres"
import type { EnvReader } from "@spy4x/platform/server/process"
import {
  CollectorError,
  type CollectorFailure,
  type CollectorName,
  periodsEnding,
  type SignalsBundle,
  type SignalsPeriod,
  type SignalsSections,
} from "./bundle.ts"
import { scrub } from "./scrub.ts"
import { summarize } from "./summary.ts"
import { readWebSetup, readWebSignals } from "./web.ts"
import { MAIN_TABLE_SETTING, productConnection, readProductSignals } from "./product.ts"
import { opsCollector } from "./ops.ts"

/** The arguments of `deno task signals`. */
export interface SignalsArgs {
  days: number
  /** The folder to write to; `null` for `.signals/<YYYY-MM-DD>`. */
  out: string | null
}

/** The longest period, in days. */
export const MAX_DAYS = 366

const Days = type(`string.integer.parse`).to(`1 <= number <= ${MAX_DAYS}`)

/** `--days 1` and `--out <dir>` (or `--days=1`), or the reason they are refused. */
export function parseSignalsArgs(
  args: string[],
): { success: true; output: SignalsArgs } | { success: false; error: string } {
  const values: Record<string, string> = {}
  for (let i = 0; i < args.length; i++) {
    const [flag, inline] = args[i].split(/=(.*)/s, 2)
    if (flag !== `--days` && flag !== `--out`) {
      return { success: false, error: `unknown argument ${args[i]}` }
    }
    const value = inline ?? args[++i]
    if (value === undefined || value === ``) {
      return { success: false, error: `${flag} needs a value` }
    }
    values[flag] = value
  }
  const days = Days(values[`--days`] ?? `1`)
  if (days instanceof type.errors) {
    return { success: false, error: `--days must be a whole number from 1 to ${MAX_DAYS}` }
  }
  return { success: true, output: { days, out: values[`--out`] ?? null } }
}

/** One configured collector: reads its section, passing each partial failure to `fail`. */
export type Collector = {
  [Name in CollectorName]: {
    name: Name
    read(
      period: SignalsPeriod,
      previous: SignalsPeriod,
      fail: (reason: string) => void,
    ): Promise<SignalsSections[Name]>
  }
}[CollectorName]

/** The collectors whose settings `env` holds, in the order they run. */
export function configuredCollectors(env: EnvReader, now: Date): Collector[] {
  const collectors: Collector[] = []
  const web = readWebSetup(env)
  if (web) {
    collectors.push({
      name: `web`,
      async read(period, _, fail) {
        const signals = await readWebSignals(web, period.days, now, fail)
        if (signals.windows.every((window) => window.totals === null)) {
          throw new CollectorError(`Umami answered none of the totals`)
        }
        return signals
      },
    })
  }
  const connect = productConnection(env)
  if (connect) {
    collectors.push({
      name: `product`,
      async read(period, previous, fail) {
        let sql: postgres.Sql
        try {
          sql = connect()
        } catch {
          throw new CollectorError(`the database settings could not be parsed`)
        }
        try {
          const table = env.get(MAIN_TABLE_SETTING)?.trim() || null
          return await readProductSignals(sql, period, previous, table, fail)
        } catch {
          throw new CollectorError(`the database could not be reached or refused a query`)
        } finally {
          await sql.end({ timeout: 5 }).catch(() => {})
        }
      },
    })
  }
  const ops = opsCollector(env)
  if (ops) collectors.push(ops)
  return collectors
}

/**
 * Runs `collectors` one after another and returns the scrubbed bundle. One that throws is named
 * in `failed`, and the rest still run. Its reason is a {@link CollectorError}'s message, or only
 * the error's name for any other error, since a driver's message can quote a secret setting.
 */
export async function gatherSignals(
  project: string,
  collectors: Collector[],
  now: Date,
  days: number,
): Promise<SignalsBundle> {
  const { period, previous } = periodsEnding(now, days)
  const failed: CollectorFailure[] = []
  const bundle: SignalsBundle = {
    project,
    period,
    previous,
    collectors: collectors.map((collector) => collector.name),
    failed,
  }
  for (const collector of collectors) {
    const fail = (reason: string) => failed.push({ collector: collector.name, reason })
    try {
      Object.assign(bundle, { [collector.name]: await collector.read(period, previous, fail) })
    } catch (error) {
      if (error instanceof CollectorError) fail(error.message)
      else fail(`stopped on an unexpected ${error instanceof Error ? error.name : `error`}`)
    }
  }
  return scrub(bundle)
}

/** What {@link runSignals} needs from the outside. */
export interface SignalsDependencies {
  env: EnvReader
  now: Date
  files: {
    mkdirp(path: string): Promise<void>
    writeText(path: string, content: string, options?: { mode?: number }): Promise<void>
    /** `null` when nothing is at `path`. */
    readText(path: string): Promise<string | null>
    /** A missing file is no error. */
    remove(path: string): Promise<void>
  }
  log(line: string): void
  error(line: string): void
  /** Replaces the collectors `env` configures; for tests. */
  collectors?: Collector[]
}

/** Runs `deno task signals` with `args` and returns its exit code. */
export async function runSignals(args: string[], deps: SignalsDependencies): Promise<number> {
  const parsed = parseSignalsArgs(args)
  if (!parsed.success) {
    deps.error(`signals: ${parsed.error}. Usage: deno task signals [--days 1] [--out <dir>]`)
    return 2
  }
  const collectors = deps.collectors ?? configuredCollectors(deps.env, deps.now)
  if (collectors.length === 0) {
    deps.error(
      `signals: no collector is configured. Set UMAMI_API_URL, UMAMI_API_TOKEN and ` +
        `MPA_UMAMI_WEBSITE_ID for the web, DB_HOST or SIGNALS_DATABASE_URL for the product, ` +
        `or a SIGNALS_* source for operations ` +
        `(docs/self-improving.md).`,
    )
    return 1
  }
  const project = deps.env.get(`PROJECT`)?.trim() || `product`
  const bundle = await gatherSignals(project, collectors, deps.now, parsed.output.days)
  const out = (parsed.output.out ?? `.signals/${bundle.period.to.slice(0, 10)}`).replace(/\/+$/, ``)
  await deps.files.mkdirp(out)
  const direction = `${out}/direction.md`
  const source = deps.env.get(`SIGNALS_DIRECTION_FILE`)?.trim()
  let directionText: string | null = null
  if (source) {
    // The error is dropped: it can quote the path.
    const text = await deps.files.readText(source).catch(() => null)
    if (text?.trim()) directionText = text
    else {
      const problem = text === null ? `could not be read` : `is empty`
      bundle.failed.push({ collector: `direction`, reason: `the direction file ${problem}` })
    }
  }
  // After the read: the owner's file may be this very path.
  await deps.files.remove(direction)
  const json = `${out}/signals.json`
  const markdown = `${out}/signals.md`
  await deps.files.writeText(json, `${JSON.stringify(bundle, null, 2)}\n`)
  await deps.files.writeText(markdown, summarize(bundle))
  if (directionText !== null) {
    await deps.files.writeText(direction, directionText, { mode: 0o600 })
  }
  for (const failure of bundle.failed) deps.error(`failed: ${failure.collector}: ${failure.reason}`)
  deps.log(json)
  deps.log(markdown)
  if (directionText !== null) deps.log(direction)
  const read = bundle.collectors.filter((name) => bundle[name] !== undefined)
  return read.length > 0 ? 0 : 1
}
