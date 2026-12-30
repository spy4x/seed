/// <reference lib="deno.ns" />
/** What failed in one group of `test.ts`: its trimmed output, and the list that ends a red run. */

import { toFileUrl } from "@std/path"
import { ANSI, BLOCK_START, killedBy, OUTPUT_END, type Run, SUMMARY } from "./test-stopped.ts"

/** An entry of Deno's ` FAILURES ` section, `name => ./file:line:column` or `./file (…)`. */
function entry(line: string): string {
  // The first group is greedy: a test's name may hold ` => ` itself.
  const at = line.match(/^(.*) => (?:\.\/)?(.*):(\d+):\d+$/)
  return at ? `${at[2]}:${at[3]} ${at[1]}` : line.replace(/^\.\//, ``)
}

/** The entries of the last ` FAILURES ` section that Deno's closing line follows. */
function section(lines: string[]): string[] | undefined {
  for (let start = lines.length - 1; start >= 0; start--) {
    if (lines[start] !== ` FAILURES `) continue
    let end = start + 2
    while (lines[end]) end++
    const closing = lines[end + 1] ?? ``
    if (SUMMARY.test(closing)) return lines.slice(start + 2, end).map(entry)
  }
}

/** The line of an error that stops a group before any test runs. */
const LOAD_ERROR =
  /^error: (Type checking failed\.|Module not found |JSR package not found: |SyntaxError: |Import ")/

/** The files under `cwd` that Deno named when it could not load or type check the group. */
function unloaded(lines: string[], cwd: string): string[] {
  if (!lines.some((line) => LOAD_ERROR.test(line))) return []
  const root = `${toFileUrl(cwd).href}/`
  const files = lines.flatMap((line) => {
    const file = line.match(/^\s+at (file:.*):\d+:\d+$/)?.[1]
    return file?.startsWith(root) ? [decodeURIComponent(file.slice(root.length))] : []
  })
  return [...new Set(files)]
}

/** The tests with a `FAILED` result line, outside what tests printed. */
function failedResults(lines: string[]): string[] {
  let inBlock = false
  return lines.flatMap((line) => {
    if (inBlock) inBlock = !OUTPUT_END.test(line)
    else if (BLOCK_START.test(line)) inBlock = true
    else {
      const [, file, name] = line.match(/^(?:\.\/(\S+) => )?(?! )(.*) \.\.\. FAILED \(/) ?? []
      if (name) return [file ? `${file} ${name}` : name]
    }
    return []
  })
}

/**
 * One line for each thing that failed in the run of the group testing `paths`: at least one for a
 * failed run, none for a passed one. No line has a form `.githooks/pre-push` looks for.
 */
export function failuresIn(run: Run, paths: string[], cwd = Deno.cwd()): string[] {
  if (run.success) return []
  const lines = run.output.replace(ANSI, ``).split(`\n`)
  const group = paths.join(` `)
  const cause = killedBy(run)
  if (cause) return [`${group}: ${cause}`, ...failedResults(lines)]
  const found = section(lines) ?? unloaded(lines, cwd)
  return found.length ? found : [`${group}: exit code ${run.code}`]
}

const PASSED = / \.\.\. ok \(/
const BLOCK_END = /^----- (post-test )?output end -----$/

/**
 * The output of a failed group without what passed: the result lines of passing tests and steps,
 * the output those tests printed, the "running N tests" headers and the "Check" lines. Failed tests,
 * their output,
 * the ERRORS section and anything else stay.
 */
export function failuresOf(output: string): string {
  // Lines, with each output block gathered into one entry; a block belongs to the result line
  // that follows it.
  const entries: string[][] = []
  let block: string[] | undefined
  for (const line of output.split(`\n`)) {
    const plain = line.replace(ANSI, ``)
    if (block) {
      block.push(line)
      if (BLOCK_END.test(plain)) block = undefined
    } else if (BLOCK_START.test(plain)) entries.push(block = [line])
    else entries.push([line])
  }
  const kept = entries.filter((entry, index) => {
    const plain = entry[0].replace(ANSI, ``)
    if (entry.length > 1 || BLOCK_START.test(plain)) {
      const result = entries.slice(index + 1).find((next) => next.length === 1)?.[0] ?? ``
      return !PASSED.test(result.replace(ANSI, ``))
    }
    return !PASSED.test(plain) && !/ \.\.\.$/.test(plain) && !/^Check /.test(plain) &&
      !/^running \d+ tests? from /.test(plain)
  })
  return kept.flat().join(`\n`).replace(/\n{3,}/g, `\n\n`).trim()
}
