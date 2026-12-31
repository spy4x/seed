/// <reference lib="deno.ns" />
/**
 * Lists the large files by path (docs/ai-first.md, "Files small enough to read whole"). An agent
 * reads a file whole when it can, and a person scrolls less, so a file over `LIMIT` lines is one to
 * split by job. `tests/large-files.txt` names each file that is over it, one per line, sorted. The
 * test fails when a file over the limit is not listed, so no change adds or grows one, and when a
 * listed file no longer is over it, so the change that split a file removes its line. A list, not a
 * count: two changes that each split a file delete their own lines.
 *
 * Translation catalogs (any `i18n/` folder) are left out: each is one flat list of strings,
 * searched by key rather than read.
 *
 * It also keeps linked library code out of the tracked files (docs/development.md, "Trying a
 * library change before its release").
 */

import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"

/** Lines a source file may have before it counts as large. */
export const LIMIT = 800

const ROOT = fromFileUrl(new URL(`..`, import.meta.url))
const LIST = `tests/large-files.txt`

/** Whether the list covers this path: TypeScript source outside the translation catalogs. */
export function counted(path: string): boolean {
  return /\.tsx?$/.test(path) && !/(^|\/)i18n\//.test(path)
}

/**
 * Everything wrong between the counted `files` and the text of `tests/large-files.txt`, or
 * `undefined` when the list names exactly the files over `LIMIT` lines, sorted, one per line.
 */
export function listFailure(
  files: { path: string; lines: number }[],
  list: string,
): string | undefined {
  const large = new Map(files.filter((f) => f.lines > LIMIT).map((f) => [f.path, f.lines]))
  const listed = new Set<string>()
  const padded: number[] = []
  const stale: string[] = []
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
    else if (!large.has(path)) stale.push(at)
    if (path < previous) unsorted.push(at)
    listed.add(path)
    previous = path
  })
  const unlisted = [...large.keys()].filter((path) => !listed.has(path)).sort()
  const problems: string[] = []
  if (unlisted.length) {
    const first = list === ``
      ? ` A product's first list holds every path below, without the line counts, one per line, ` +
        `sorted, and its .seed/skip names ${LIST}.`
      : ``
    problems.push(
      `These files are over ${LIMIT} lines and not in ${LIST}. Split each by job until it is ` +
        `under ${LIMIT} lines (docs/ai-first.md, "Files small enough to read whole"): the list ` +
        `is not for new files.${first}\n` +
        unlisted.map((path) => `${path} (${large.get(path)} lines)`).join(`\n`),
    )
  }
  if (stale.length) {
    problems.push(
      `Remove these lines from ${LIST}: each names no TypeScript file over ${LIMIT} lines ` +
        `(split, deleted, misspelled or not counted).\n${stale.join(`\n`)}`,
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

/** The number of lines in `text`, as `wc -l` counts them for a file that ends in a newline. */
export function lineCount(text: string): number {
  if (text === ``) return 0
  const breaks = text.split(`\n`).length - 1
  return text.endsWith(`\n`) ? breaks : breaks + 1
}

/** Every file git tracks, staged ones included, as its path from the repository root. */
async function trackedFiles(): Promise<string[]> {
  const { success, stdout, stderr } = await new Deno.Command(`git`, {
    args: [`ls-files`, `-z`],
    cwd: ROOT,
    stdout: `piped`,
    stderr: `piped`,
  }).output()
  const decoder = new TextDecoder()
  if (!success) throw new Error(`git ls-files failed: ${decoder.decode(stderr)}`)
  return decoder.decode(stdout).split(`\0`).filter(Boolean)
}

/** The text of the file at `path` from the repository root, or `undefined` when there is none. */
async function readIfPresent(path: string): Promise<string | undefined> {
  try {
    return await Deno.readTextFile(`${ROOT}/${path}`)
  } catch (error) {
    if (error instanceof Deno.errors.NotFound) return undefined
    throw error
  }
}

/** Every counted file with its number of lines. */
async function countedFiles(): Promise<{ path: string; lines: number }[]> {
  const found: { path: string; lines: number }[] = []
  for (const path of (await trackedFiles()).filter(counted)) {
    // A tracked file deleted in the working tree is no longer a file to read.
    const text = await readIfPresent(path)
    if (text !== undefined) found.push({ path, lines: lineCount(text) })
  }
  return found
}

Deno.test(`file size: the files over the limit are exactly the listed ones`, async () => {
  const failure = listFailure(await countedFiles(), await readIfPresent(LIST) ?? ``)
  if (failure) throw new Error(failure)
})

Deno.test(`vendor: no change commits a linked library's code`, async () => {
  const extra = (await trackedFiles())
    .filter((path) => path.startsWith(`vendor/`) && path !== `vendor/.gitkeep`)
  if (extra.length) {
    throw new Error(
      `vendor/ holds linked library code that CI fetches from the commits in linked.txt, so git ` +
        `tracks only vendor/.gitkeep there. Run git rm -r --cached on:\n${extra.join(`\n`)}`,
    )
  }
})

Deno.test(`file size: counts TypeScript outside the translation catalogs`, () => {
  expect(counted(`libs/ui/notes/notes-screen.tsx`)).toBe(true)
  expect(counted(`apps/api/index.ts`)).toBe(true)
  expect(counted(`i18n/app/en.ts`)).toBe(false)
  expect(counted(`apps/spa/src/i18n/en.ts`)).toBe(false)
  expect(counted(`docs/handoff.md`)).toBe(false)
  expect(counted(`deno.lock`)).toBe(false)
})

const large = [{ path: `a.test.ts`, lines: 801 }, { path: `b.test.tsx`, lines: 900 }]

Deno.test(`file size: a sorted list of every large file passes, with or without a last newline`, () => {
  expect(listFailure(large, `a.test.ts\nb.test.tsx\n`)).toBeUndefined()
  expect(listFailure(large, `a.test.ts\nb.test.tsx`)).toBeUndefined()
})

Deno.test(`file size: a file of exactly the limit needs no line and may not have one`, () => {
  const files = [{ path: `a.ts`, lines: 800 }]
  expect(listFailure(files, ``)).toBeUndefined()
  expect(listFailure(files, `a.ts\n`)).toContain(`line 1: a.ts`)
})

Deno.test(`file size: an unlisted large file fails with its path and line count`, () => {
  const failure = listFailure(large, `b.test.tsx\n`)
  expect(failure).toContain(`Split each by job until it is under 800 lines`)
  expect(failure).toContain(`a.test.ts (801 lines)`)
  expect(failure).not.toContain(`b.test.tsx (900 lines)`)
  expect(failure).not.toContain(`first list`)
})

Deno.test(`file size: an unlisted source file fails the same way as a test`, () => {
  expect(listFailure([{ path: `b.ts`, lines: 801 }], ``)).toContain(`b.ts (801 lines)`)
})

Deno.test(`file size: without a list, the failure says how to write the first one`, () => {
  const failure = listFailure([...large].reverse(), ``)
  expect(failure).toContain(`first list holds every path below, without the line counts`)
  expect(failure).toContain(`.seed/skip`)
  expect(failure).toContain(`a.test.ts (801 lines)\nb.test.tsx (900 lines)`)
})

Deno.test(`file size: splitting one listed file and growing another fails naming both`, () => {
  const files = [{ path: `a.test.ts`, lines: 300 }, { path: `c.test.ts`, lines: 900 }]
  const failure = listFailure(files, `a.test.ts\n`)
  expect(failure).toContain(`line 1: a.test.ts`)
  expect(failure).toContain(`c.test.ts (900 lines)`)
})

Deno.test(`file size: a listed path that is no counted file fails`, () => {
  // Deleted or misspelled, a translation catalog, a document: none is among the counted files.
  const failure = listFailure([], `apps/spa/src/i18n/en.ts\ndocs/handoff.md\ngone.test.ts\n`)
  expect(failure).toContain(`Remove these lines`)
  expect(failure).toContain(`line 1: apps/spa/src/i18n/en.ts`)
  expect(failure).toContain(`line 2: docs/handoff.md`)
  expect(failure).toContain(`line 3: gone.test.ts`)
})

Deno.test(`file size: an unsorted list fails naming the line`, () => {
  const failure = listFailure(large, `b.test.tsx\na.test.ts\n`)
  expect(failure).toContain(`Sort tests/large-files.txt`)
  expect(failure).toContain(`line 2: a.test.ts`)
})

Deno.test(`file size: a repeated line fails naming it, next to its twin or not`, () => {
  expect(listFailure(large, `a.test.ts\na.test.ts\nb.test.tsx\n`)).toContain(
    `Remove the repeated lines of tests/large-files.txt:\nline 2: a.test.ts`,
  )
  expect(listFailure(large, `a.test.ts\nb.test.tsx\na.test.ts\n`)).toContain(
    `Remove the repeated lines of tests/large-files.txt:\nline 3: a.test.ts`,
  )
})

Deno.test(`file size: a blank, padded or Windows-ended line fails naming it`, () => {
  const rule = `blank or space-padded lines (a Windows line ending counts). Fix lines `
  expect(listFailure(large, `a.test.ts\n\nb.test.tsx\n`)).toContain(`${rule}2.`)
  expect(listFailure(large, `a.test.ts\nb.test.tsx\n\n`)).toContain(`${rule}3.`)
  expect(listFailure(large, ` a.test.ts\nb.test.tsx \n`)).toContain(`${rule}1, 2.`)
  expect(listFailure(large, `a.test.ts\r\nb.test.tsx\r\n`)).toContain(`${rule}1, 2.`)
  expect(listFailure([], `\n`)).toContain(`${rule}1.`)
})

Deno.test(`file size: reports every kind of problem at once`, () => {
  const files = [...large, { path: `c.ts`, lines: 900 }]
  const failure = listFailure(files, `gone.ts\nb.test.tsx\nb.test.tsx\n\na.test.ts\n`)
  expect(failure).toContain(`c.ts (900 lines)`)
  expect(failure).toContain(`line 1: gone.ts`)
  expect(failure).toContain(`Sort tests/large-files.txt`)
  expect(failure).toContain(`line 3: b.test.tsx`)
  expect(failure).toContain(`Fix lines 4.`)
})

Deno.test(`file size: reads a missing file as none, so a missing list counts as empty`, async () => {
  expect(await readIfPresent(`tests/no-such-list.txt`)).toBeUndefined()
})

Deno.test(`file size: counts lines as wc -l does`, () => {
  expect(lineCount(``)).toBe(0)
  expect(lineCount(`one\n`)).toBe(1)
  expect(lineCount(`one\ntwo\n`)).toBe(2)
  expect(lineCount(`one\ntwo`)).toBe(2)
})
