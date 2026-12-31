/// <reference lib="deno.ns" />
/**
 * Holds the number of large files to a ratchet (docs/ai-first.md, "Files small enough to read
 * whole"). An agent reads a file whole when it can, and a person scrolls less, so a file over
 * `LIMIT` lines is one to split by job. Source files and test files are counted apart, so a split
 * test file makes no room for a large source file. The test stores today's count of each and fails
 * when a count rises, so no change adds one. It also fails when a count falls, so the change that
 * split a file lowers `LARGE_SOURCE_FILES` or `LARGE_TEST_FILES` and the ratchet stays tight.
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

/** Source files over `LIMIT` lines today. Lower it when a change splits one; never raise it. */
export const LARGE_SOURCE_FILES = 0

/** Test files over `LIMIT` lines today. Lower it when a change splits one; never raise it. */
export const LARGE_TEST_FILES = 38

const ROOT = fromFileUrl(new URL(`..`, import.meta.url))

/** Whether the ratchet counts this path: TypeScript source outside the translation catalogs. */
export function counted(path: string): boolean {
  return /\.tsx?$/.test(path) && !/(^|\/)i18n\//.test(path)
}

/** Whether this path is a test by its suffix; a helper or fixture without one is source. */
export function isTest(path: string): boolean {
  return /\.test\.tsx?$|^e2e\/.*\.(e2e|mpa|spa)\.tsx?$/.test(path)
}

/**
 * Why the files of one kind break its ratchet, or `undefined` when exactly `allowed` of them are
 * over `LIMIT` lines.
 */
export function ratchetFailure(
  kind: `source` | `test`,
  files: { path: string; lines: number }[],
  allowed: number,
): string | undefined {
  const found = files
    .filter(({ path, lines }) => isTest(path) === (kind === `test`) && lines > LIMIT)
    .sort((a, b) => b.lines - a.lines)
  if (found.length > allowed) {
    return `${found.length} ${kind} files are over ${LIMIT} lines, and the ratchet allows ` +
      `${allowed}. Split the file this change grew or added, by job, until it is under ` +
      `${LIMIT} lines (docs/ai-first.md, "Files small enough to read whole"). ` +
      `Files over the limit:\n${found.map((f) => `${f.path} (${f.lines})`).join(`\n`)}`
  }
  if (found.length < allowed) {
    return `${found.length} ${kind} files are over ${LIMIT} lines, fewer than the ${allowed} the ` +
      `ratchet stores. Lower LARGE_${kind.toUpperCase()}_FILES in tests/file-size.test.ts to ` +
      `${found.length}, so no later change can add one back.`
  }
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

/** Every counted file with its number of lines. */
async function countedFiles(): Promise<{ path: string; lines: number }[]> {
  const found: { path: string; lines: number }[] = []
  for (const path of (await trackedFiles()).filter(counted)) {
    let text: string
    try {
      text = await Deno.readTextFile(`${ROOT}/${path}`)
    } catch (error) {
      // A tracked file deleted in the working tree is no longer a file to read.
      if (error instanceof Deno.errors.NotFound) continue
      throw error
    }
    found.push({ path, lines: lineCount(text) })
  }
  return found
}

Deno.test(`file size: no change adds a source file over the limit`, async () => {
  const failure = ratchetFailure(`source`, await countedFiles(), LARGE_SOURCE_FILES)
  if (failure) throw new Error(failure)
})

Deno.test(`file size: no change adds a test file over the limit`, async () => {
  const failure = ratchetFailure(`test`, await countedFiles(), LARGE_TEST_FILES)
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

Deno.test(`file size: tells test files from source by their suffix`, () => {
  expect(isTest(`tests/file-size.test.ts`)).toBe(true)
  expect(isTest(`libs/ui/notes/notes.test.tsx`)).toBe(true)
  expect(isTest(`e2e/notes.e2e.ts`)).toBe(true)
  expect(isTest(`e2e/mpa/mvp.mpa.ts`)).toBe(true)
  expect(isTest(`e2e/notes.spa.ts`)).toBe(true)
  expect(isTest(`libs/ui/test.ts`)).toBe(false)
  expect(isTest(`infra/scripts/test.ts`)).toBe(false)
  expect(isTest(`e2e/fixtures/app.ts`)).toBe(false)
  expect(isTest(`tests/server/helper.ts`)).toBe(false)
  expect(isTest(`apps/mpa/pages.mpa.ts`)).toBe(false)
})

Deno.test(`file size: a split test file does not make room for a large source file`, () => {
  // One of two large test files was split and a source file grew: the total is still two.
  const files = [{ path: `a.test.ts`, lines: 900 }, { path: `b.ts`, lines: 801 }]
  expect(ratchetFailure(`source`, files, 0)).toContain(
    `1 source files are over 800 lines, and the ratchet allows 0.`,
  )
  expect(ratchetFailure(`source`, files, 0)).toContain(`b.ts (801)`)
  expect(ratchetFailure(`source`, files, 0)).not.toContain(`a.test.ts`)
  expect(ratchetFailure(`test`, files, 2)).toContain(`Lower LARGE_TEST_FILES`)
})

Deno.test(`file size: the ratchet passes at its number and fails on either side`, () => {
  const files = [{ path: `a.test.ts`, lines: 801 }, { path: `b.test.tsx`, lines: 900 }]
  expect(ratchetFailure(`test`, files, 2)).toBeUndefined()
  expect(ratchetFailure(`test`, files, 1)).toContain(
    `2 test files are over 800 lines, and the ratchet allows 1.`,
  )
  expect(ratchetFailure(`test`, files, 1)).toContain(`b.test.tsx (900)\na.test.ts (801)`)
  expect(ratchetFailure(`test`, files, 3)).toContain(
    `Lower LARGE_TEST_FILES in tests/file-size.test.ts to 2,`,
  )
  expect(ratchetFailure(`source`, [{ path: `b.ts`, lines: 800 }], 1)).toContain(
    `Lower LARGE_SOURCE_FILES in tests/file-size.test.ts to 0,`,
  )
  expect(ratchetFailure(`source`, [{ path: `b.ts`, lines: 800 }], 0)).toBeUndefined()
})

Deno.test(`file size: counts lines as wc -l does`, () => {
  expect(lineCount(``)).toBe(0)
  expect(lineCount(`one\n`)).toBe(1)
  expect(lineCount(`one\ntwo\n`)).toBe(2)
  expect(lineCount(`one\ntwo`)).toBe(2)
})
