/// <reference lib="deno.ns" />
/**
 * Why a test group of `test.ts` was stopped: killed, hung or ended without `deno test`'s summary,
 * and the last test Deno named before that.
 */

/**
 * How long a group may run before it gets `SIGTERM`, and `SIGKILL` five seconds later if it is
 * still running. CI's whole `check` step takes about 10 minutes, and 16 on a machine that runs two
 * pipelines at once.
 */
export const DEADLINE_MS = 25 * 60_000

/** How one `deno` run ended. */
export interface Run {
  success: boolean
  /** Its stdout and then its stderr. */
  output: string
  code: number
  signal: Deno.Signal | null
  /** Whether it failed and was still running, or its output still held open, at its deadline. */
  timedOut: boolean
}

export const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, `g`)

/** The line `deno test` ends a run with. */
export const SUMMARY = /^(ok|FAILED) \| /

/** The line that opens the output a test printed. */
export const BLOCK_START = /^------- (post-test )?output -------$/

/** Deno's notice that a test is slow, which in a serial run follows the test's `name ...`. */
const SLOW = /(?<=^|\.\.\.)'(.+?)' has been running for over \([^)]*\)/g

/** A test's line: `name ...`, or `name ... ok (1ms)` once it has ended. */
const TEST_LINE = / \.\.\.(?: (?:ok|FAILED|ignored|cancelled) \(.*\))?$/

/** The line of a test that has ended. */
const RESULT = /^(.*) \.\.\. (?:ok|FAILED|ignored|cancelled) \([^)]*\)$/

/** Where an output block ends: under `--parallel` a test's line can come before the marker. */
export const OUTPUT_END = /----- (post-test )?output end -----$/

/**
 * The last top-level test line in `output` and the tests Deno called slow with no result after,
 * leaving out what tests printed.
 */
function lastTests(output: string): { last?: string; slow: string[] } {
  const slow = new Set<string>()
  let last: string | undefined
  let inBlock = false
  // A serial run's `name ...`, whose result comes on a later line when a notice broke in.
  let open = ``
  const read = (line: string) => {
    if (inBlock) {
      const end = line.search(OUTPUT_END)
      if (end < 0) return
      inBlock = false
      line = line.slice(0, end)
    } else if (BLOCK_START.test(line)) {
      inBlock = true
      return
    }
    const ended = line.match(RESULT)?.[1]
    for (const name of slow) {
      if (ended === name || ended?.endsWith(` => ${name}`)) slow.delete(name)
    }
    if (!line.startsWith(` `) && TEST_LINE.test(line)) last = line
  }
  for (const raw of output.replace(ANSI, ``).split(`\n`)) {
    let line = raw.replace(SLOW, (_, name) => {
      slow.add(name)
      return ``
    })
    if (line !== raw && (line === `` || line.endsWith(` ...`))) {
      open += line
      continue
    }
    if (line.startsWith(` `)) line = open + line
    else if (open) read(open)
    open = ``
    read(line)
  }
  if (open) read(open)
  return { last, slow: [...slow] }
}

/** Why a run was killed, or undefined when it ended by itself. */
export function killedBy(run: Run): string | undefined {
  if (run.timedOut) return `hit the ${DEADLINE_MS / 60_000} min deadline`
  if (run.signal) return `killed by ${run.signal}`
}

/** Whether `deno test` printed the line with the run's counts. */
function summed(run: Run): boolean {
  return run.output.replace(ANSI, ``).split(`\n`).some((line) => SUMMARY.test(line))
}

/** A successful related group may have had no tests to run. */
export function missingCounts(run: Run): boolean {
  if (summed(run)) return false
  if (!run.success) return true
  const { last, slow } = lastTests(run.output)
  return !!last || slow.length > 0
}

/**
 * The `Stopped:` lines for a group that was killed, hung or ended without a summary, or undefined
 * when it passed or failed as `deno test` does. `.githooks/pre-push` shows lines starting so.
 */
export function stoppedOf(run: Run, args: string[], paths: string[]): string | undefined {
  let cause = killedBy(run)
  if (!cause && !run.success && !summed(run)) cause = `exit code ${run.code} without a summary`
  if (!cause) return
  const { last, slow } = lastTests(run.output)
  const lines = [
    `${paths.join(` `)}: ${cause}`,
    ...(last ? [`the last test line Deno printed: ${last}`] : []),
    ...(last || slow.length ? [] : [`no test had started, from what Deno printed`]),
    ...slow.map((name) => `Deno called '${name}' slow and it had not finished`),
  ]
  if (args.includes(`--parallel`)) {
    lines.push(
      `with \`--parallel\` Deno may not name the test that was running; run the command below ` +
        `without it to see which one it was.`,
    )
  }
  return lines.map((line) => `Stopped: ${line}`).join(`\n`)
}
