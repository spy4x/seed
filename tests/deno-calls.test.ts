/**
 * Ratchets `Deno.` calls under `infra/scripts/` and `tests/` toward zero as Seed moves off Deno.
 * `tests/deno-calls.txt` names each remaining file, one per line, sorted (`LC_ALL=C`). The test
 * fails when an unlisted file uses `Deno.` in code, or when a listed file no longer does, so the
 * change that converts a file removes its line.
 *
 * A product built on Seed records `.seed/commit`. On the first sync before its `.seed/skip`
 * lists `tests/deno-calls.txt`, the guard passes and prints the product's offending paths ready
 * to paste into `tests/deno-calls.txt`. Once `.seed/skip` lists it (or in Seed itself, where
 * `.seed/commit` is absent), the guard is strict.
 */

import { describe, expect, it, test } from "vitest"
import { execFile } from "node:child_process"
import { readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"

const ROOT = fileURLToPath(new URL(`..`, import.meta.url))
const LIST = `tests/deno-calls.txt`
const SEED_COMMIT = `.seed/commit`
const SEED_SKIP = `.seed/skip`

/** Tracked files whose subject is Deno itself, kept outside `tests/deno-calls.txt`. */
export const DENO_SUBJECT_EXCEPTIONS: Readonly<Record<string, string>> = {
  "tests/compose-deno-dir.test.ts": `tests Deno cache configuration in Compose`,
  "tests/deno-calls.test.ts": `holds Deno. fixture strings for this guard`,
  "tests/deno-version.test.ts": `checks the Deno version pinned across the repo`,
}

/** Whether the guard covers this path: TypeScript files under `infra/scripts/` or `tests/`. */
export function counted(path: string): boolean {
  return /^(infra\/scripts|tests)\/.*\.tsx?$/.test(path)
}

/** Replaces `//` and `/* ... *\/` comments outside strings with spaces, keeping line breaks. */
function stripComments(source: string): string {
  let out = ``
  let i = 0
  const len = source.length
  while (i < len) {
    const ch = source[i]
    const next = source[i + 1]
    if (ch === `/` && next === `/`) {
      i += 2
      while (i < len && source[i] !== `\n`) i++
      out += ` `
      continue
    }
    if (ch === `/` && next === `*`) {
      i += 2
      while (i < len && !(source[i] === `*` && source[i + 1] === `/`)) {
        if (source[i] === `\n`) out += `\n`
        i++
      }
      i += 2
      out += ` `
      continue
    }
    if (ch === `'` || ch === `"` || ch === "`") {
      const quote = ch
      out += ch
      i++
      while (i < len) {
        const inner = source[i]
        out += inner
        i++
        if (inner === `\\` && i < len) {
          out += source[i]
          i++
          continue
        }
        if (inner === quote) break
      }
      continue
    }
    out += ch
    i++
  }
  return out
}

/** Whether `source` contains a `\bDeno.` reference outside comments. */
export function hasDenoCall(source: string): boolean {
  return /\bDeno\./.test(stripComments(source))
}

/** Whether `.seed/skip` text contains `target` as a trimmed non-comment line. */
export function skipListsPath(skipText: string, target: string): boolean {
  for (const raw of skipText.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith(`#`)) continue
    if (line === target) return true
  }
  return false
}

function compareAscii(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

/**
 * Everything wrong between the offending paths, `exceptions`, optional `trackedPaths`, and the
 * text of `tests/deno-calls.txt`, or `undefined` when they match exactly, sorted, one per line.
 */
export function listFailure(
  offenders: string[],
  list: string,
  exceptions: Readonly<Record<string, string>> = DENO_SUBJECT_EXCEPTIONS,
  trackedPaths?: ReadonlySet<string>,
): string | undefined {
  const offenderSet = new Set(offenders.filter((path) => !Object.hasOwn(exceptions, path)))
  const listed = new Set<string>()
  const padded: number[] = []
  const stale: string[] = []
  const inExceptions: string[] = []
  const unsorted: string[] = []
  const repeated: string[] = []
  let previous = ``
  const lines = list === `` ? [] : list.replace(/\n$/, ``).split(`\n`)
  lines.forEach((line, index) => {
    const path = line.trim()
    if (path !== line || !path) padded.push(index + 1)
    if (!path) return
    const at = `line ${index + 1}: ${path}`
    if (listed.has(path)) repeated.push(at)
    else if (Object.hasOwn(exceptions, path)) inExceptions.push(at)
    else if (!offenderSet.has(path)) stale.push(at)
    if (path < previous) unsorted.push(at)
    listed.add(path)
    previous = path
  })
  const unlisted = [...offenderSet].filter((path) => !listed.has(path)).sort(compareAscii)
  const missingExceptions = trackedPaths
    ? Object.keys(exceptions).filter((path) => !trackedPaths.has(path)).sort(compareAscii)
    : []
  const problems: string[] = []
  if (unlisted.length) {
    problems.push(
      `These files under infra/scripts/ or tests/ use Deno. in code and are not in ${LIST}. ` +
        `Move them off Deno. instead of adding new entries to the list:\n${unlisted.join(`\n`)}`,
    )
  }
  if (stale.length) {
    problems.push(
      `Remove these lines from ${LIST}: each names no file under infra/scripts/ or tests/ that ` +
        `still uses Deno. in code (converted, deleted, misspelled or not counted).\n` +
        stale.join(`\n`),
    )
  }
  if (inExceptions.length) {
    problems.push(
      `Remove these lines from ${LIST}: each is already named in DENO_SUBJECT_EXCEPTIONS.\n` +
        inExceptions.join(`\n`),
    )
  }
  if (missingExceptions.length) {
    problems.push(
      `Remove or update these DENO_SUBJECT_EXCEPTIONS entries: each is no longer a tracked file.\n` +
        missingExceptions.join(`\n`),
    )
  }
  if (padded.length) {
    problems.push(
      `${LIST} has blank or space-padded lines (a Windows line ending counts). ` +
        `Fix lines ${padded.join(`, `)}.`,
    )
  }
  if (unsorted.length) {
    problems.push(
      `Sort ${LIST} (LC_ALL=C sort): these lines sort before the line above them.\n` +
        unsorted.join(`\n`),
    )
  }
  if (repeated.length) {
    problems.push(`Remove the repeated lines of ${LIST}:\n${repeated.join(`\n`)}`)
  }
  if (problems.length) return problems.join(`\n\n`)
}

/** Result of evaluating the guard for either Seed or a product built on Seed. */
export interface GuardDecision {
  ok: boolean
  failure?: string
  notice?: string
}

/**
 * Evaluates the guard. A product (`.seed/commit` exists) whose `.seed/skip` does not yet list
 * `tests/deno-calls.txt` passes on its first sync and receives its sorted list ready to paste.
 */
export function guardDecision(input: {
  offenders: string[]
  list: string
  hasSeedCommit: boolean
  skipText: string
  exceptions?: Readonly<Record<string, string>>
  trackedPaths?: ReadonlySet<string>
}): GuardDecision {
  const exceptions = input.exceptions ?? DENO_SUBJECT_EXCEPTIONS
  if (input.hasSeedCommit && !skipListsPath(input.skipText, LIST)) {
    const sorted = [...new Set(input.offenders.filter((path) => !Object.hasOwn(exceptions, path)))]
      .sort(compareAscii)
    const notice = [
      `First sync for a product built on Seed: commit the lines below as ${LIST} and add ${LIST} to ${SEED_SKIP}.`,
      ...sorted,
    ].join(`\n`)
    return { ok: true, notice }
  }
  const failure = listFailure(input.offenders, input.list, exceptions, input.trackedPaths)
  return failure ? { ok: false, failure } : { ok: true }
}

function trackedFiles(): Promise<string[]> {
  return new Promise((resolve, reject) => {
    execFile(
      `git`,
      [`ls-files`, `-z`],
      { cwd: ROOT, env: {}, maxBuffer: 16 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          reject(new Error(`git ls-files failed: ${stderr || error.message}`))
          return
        }
        resolve(stdout.split(`\0`).filter(Boolean))
      },
    )
  })
}

async function readIfPresent(path: string): Promise<string | undefined> {
  try {
    return await readFile(`${ROOT}/${path}`, `utf8`)
  } catch (error) {
    if ((error as { code?: string }).code === `ENOENT`) return undefined
    throw error
  }
}

async function scanRepository() {
  const tracked = await trackedFiles()
  const trackedPaths = new Set(tracked)
  const offenders: string[] = []
  for (const path of tracked.filter(counted)) {
    if (Object.hasOwn(DENO_SUBJECT_EXCEPTIONS, path)) continue
    const text = await readIfPresent(path)
    if (text !== undefined && hasDenoCall(text)) offenders.push(path)
  }
  const list = await readIfPresent(LIST) ?? ``
  const hasSeedCommit = await readIfPresent(SEED_COMMIT) !== undefined
  const skipText = await readIfPresent(SEED_SKIP) ?? ``
  return { offenders, list, hasSeedCommit, skipText, trackedPaths }
}

describe(`deno-calls guard`, () => {
  test(`the remaining Deno. files under infra/scripts/ and tests/ match tests/deno-calls.txt`, async () => {
    const decision = guardDecision(await scanRepository())
    if (decision.notice) console.log(decision.notice)
    if (!decision.ok) throw new Error(decision.failure)
  })

  test(`counted matches only .ts/.tsx files under infra/scripts/ and tests/`, () => {
    expect(counted(`infra/scripts/test.ts`)).toBe(true)
    expect(counted(`infra/scripts/approval-css.tsx`)).toBe(true)
    expect(counted(`tests/file-size.test.ts`)).toBe(true)
    expect(counted(`tests/ui/sample.test.tsx`)).toBe(true)
    expect(counted(`apps/api/index.ts`)).toBe(false)
    expect(counted(`libs/ui/notes/notes-screen.tsx`)).toBe(false)
    expect(counted(`docs/products.md`)).toBe(false)
    expect(counted(`infra/scripts/heavy.sh`)).toBe(false)
  })

  test(`hasDenoCall detects Deno. in code and ignores comments`, () => {
    expect(hasDenoCall(`const x = await Deno.readTextFile("a")`)).toBe(true)
    expect(hasDenoCall(`Deno.test("a", () => {})`)).toBe(true)
    expect(hasDenoCall(`new Deno.Command("git")`)).toBe(true)
    expect(hasDenoCall(`// Deno.readTextFile("a")\nexport const x = 1`)).toBe(false)
    expect(hasDenoCall(`/* Deno.Command("git") */\nexport const x = 1`)).toBe(false)
    expect(hasDenoCall(`const url = "https://example.com" // comment\nDeno.exit(0)`)).toBe(true)
    expect(hasDenoCall(`const s = "/* not a comment */"; Deno.exit(0)`)).toBe(true)
    expect(hasDenoCall(`export const myDeno = { test: 1 }; myDeno.test`)).toBe(false)
  })

  test(`skipListsPath ignores blanks, comments, spaces, and CRLF`, () => {
    const skip = `# comment\r\n\r\n  tests/deno-calls.txt  \r\nREADME.md\r\n`
    expect(skipListsPath(skip, LIST)).toBe(true)
    expect(skipListsPath(`# tests/deno-calls.txt\nREADME.md\n`, LIST)).toBe(false)
    expect(skipListsPath(``, LIST)).toBe(false)
  })

  const sample = [`infra/scripts/a.ts`, `tests/b.test.ts`]

  test(`listFailure passes when sorted list matches offenders exactly or is empty`, () => {
    expect(listFailure(sample, `infra/scripts/a.ts\ntests/b.test.ts\n`, {})).toBeUndefined()
    expect(listFailure(sample, `infra/scripts/a.ts\ntests/b.test.ts`, {})).toBeUndefined()
    expect(listFailure([], ``, {})).toBeUndefined()
  })

  test(`listFailure fails on unlisted offending files`, () => {
    const failure = listFailure(sample, `tests/b.test.ts\n`, {})
    expect(failure).toContain(`infra/scripts/a.ts`)
    expect(failure).not.toContain(`tests/b.test.ts`)
  })

  test(`listFailure fails on stale entries`, () => {
    const failure = listFailure([`tests/b.test.ts`], `infra/scripts/a.ts\ntests/b.test.ts\n`, {})
    expect(failure).toContain(`Remove these lines from tests/deno-calls.txt`)
    expect(failure).toContain(`line 1: infra/scripts/a.ts`)
  })

  test(`listFailure fails on unsorted, duplicate, blank, padded, and CRLF lines`, () => {
    expect(listFailure(sample, `tests/b.test.ts\ninfra/scripts/a.ts\n`, {})).toContain(
      `Sort tests/deno-calls.txt`,
    )
    expect(
      listFailure(sample, `infra/scripts/a.ts\ninfra/scripts/a.ts\ntests/b.test.ts\n`, {}),
    ).toContain(`line 2: infra/scripts/a.ts`)
    expect(listFailure(sample, `infra/scripts/a.ts\n\ntests/b.test.ts\n`, {})).toContain(
      `Fix lines 2.`,
    )
    expect(listFailure(sample, ` infra/scripts/a.ts\ntests/b.test.ts \n`, {})).toContain(
      `Fix lines 1, 2.`,
    )
    expect(listFailure(sample, `infra/scripts/a.ts\r\ntests/b.test.ts\r\n`, {})).toContain(
      `Fix lines 1, 2.`,
    )
  })

  test(`listFailure fails when a named exception is also listed or no longer tracked`, () => {
    const exceptions = { "tests/deno-version.test.ts": `checks Deno version` }
    const overlap = listFailure(
      [],
      `tests/deno-version.test.ts\n`,
      exceptions,
      new Set([`tests/deno-version.test.ts`]),
    )
    expect(overlap).toContain(`DENO_SUBJECT_EXCEPTIONS`)
    expect(overlap).toContain(`line 1: tests/deno-version.test.ts`)

    const missing = listFailure([], ``, exceptions, new Set())
    expect(missing).toContain(`no longer a tracked file`)
    expect(missing).toContain(`tests/deno-version.test.ts`)
  })

  test(`guardDecision passes on product first sync and prints sorted paste-ready lines`, () => {
    const decision = guardDecision({
      offenders: [`tests/z.test.ts`, `infra/scripts/a.ts`, `tests/deno-version.test.ts`],
      list: `tests/stale.test.ts\n`,
      hasSeedCommit: true,
      skipText: `README.md\n`,
    })
    expect(decision.ok).toBe(true)
    expect(decision.failure).toBeUndefined()
    expect(decision.notice).toContain(`commit the lines below as tests/deno-calls.txt`)
    expect(decision.notice).toContain(`add tests/deno-calls.txt to .seed/skip`)
    expect(decision.notice).toContain(`infra/scripts/a.ts\ntests/z.test.ts`)
    expect(decision.notice).not.toContain(`tests/deno-version.test.ts`)
  })

  test(`guardDecision is strict for a product once .seed/skip lists tests/deno-calls.txt`, () => {
    const decision = guardDecision({
      offenders: [`tests/z.test.ts`],
      list: ``,
      hasSeedCommit: true,
      skipText: `tests/deno-calls.txt\n`,
    })
    expect(decision.ok).toBe(false)
    expect(decision.failure).toContain(`tests/z.test.ts`)
  })

  test(`guardDecision is strict in Seed when .seed/commit is absent`, () => {
    const decision = guardDecision({
      offenders: [`tests/z.test.ts`],
      list: ``,
      hasSeedCommit: false,
      skipText: ``,
    })
    expect(decision.ok).toBe(false)
    expect(decision.failure).toContain(`tests/z.test.ts`)
  })

  test(`readIfPresent returns undefined for a missing file`, async () => {
    expect(await readIfPresent(`tests/no-such-deno-calls-list.txt`)).toBeUndefined()
  })
})

describe(`vitest shim`, () => {
  test.skipIf(true)(`skipIf(true) skips this test`, () => {
    throw new Error(`should have been skipped`)
  })

  test.skip(`skip skips this test`, () => {
    throw new Error(`should have been skipped`)
  })

  it.skipIf(true)(`it.skipIf(true) skips this test`, () => {
    throw new Error(`should have been skipped`)
  })

  test.skipIf(false)(`skipIf(false) runs this test`, () => {
    expect(true).toBe(true)
  })

  describe.skipIf(true)(`describe.skipIf(true) skips this suite`, () => {
    test(`never runs`, () => {
      throw new Error(`should have been skipped`)
    })
  })

  describe.skipIf(false)(`describe.skipIf(false) runs this suite`, () => {
    test(`runs`, () => {
      expect(1 + 1).toBe(2)
    })
  })
})
