/// <reference lib="deno.ns" />
/**
 * Holds the number of large source files to a ratchet (docs/ai-first.md, "Files small enough to
 * read whole"). An agent reads a file whole when it can, and a person scrolls less, so a file over
 * `LIMIT` lines is one to split by job. The test stores today's count of such files and fails when
 * the count rises, so no change adds one. It also fails when the count falls, so the change that
 * split a file lowers `LARGE_FILES` and the ratchet stays tight.
 *
 * Translation catalogs (any `i18n/` folder) are left out: each is one flat list of strings,
 * searched by key rather than read.
 */

import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"

/** Lines a source file may have before it counts as large. */
export const LIMIT = 800

/** Source files over `LIMIT` lines today. Lower it when a change splits one; never raise it. */
export const LARGE_FILES = 66

const ROOT = fromFileUrl(new URL(`..`, import.meta.url))

/** Whether the ratchet counts this path: TypeScript source outside the translation catalogs. */
export function counted(path: string): boolean {
  return /\.tsx?$/.test(path) && !/(^|\/)i18n\//.test(path)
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

/** `path (lines)` for every counted file over `LIMIT` lines, largest first. */
async function largeFiles(): Promise<string[]> {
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
    const lines = lineCount(text)
    if (lines > LIMIT) found.push({ path, lines })
  }
  return found.sort((a, b) => b.lines - a.lines).map(({ path, lines }) => `${path} (${lines})`)
}

Deno.test(`file size: no change adds a source file over the limit`, async () => {
  const found = await largeFiles()
  if (found.length > LARGE_FILES) {
    throw new Error(
      `${found.length} source files are over ${LIMIT} lines, and the ratchet allows ` +
        `${LARGE_FILES}. Split the file this change grew or added, by job, until it is under ` +
        `${LIMIT} lines (docs/ai-first.md, "Files small enough to read whole"). ` +
        `Files over the limit:\n${found.join(`\n`)}`,
    )
  }
  if (found.length < LARGE_FILES) {
    throw new Error(
      `${found.length} source files are over ${LIMIT} lines, fewer than the ${LARGE_FILES} the ` +
        `ratchet stores. Lower LARGE_FILES in tests/file-size.test.ts to ${found.length}, so no ` +
        `later change can add one back.`,
    )
  }
})

Deno.test(`file size: counts TypeScript outside the translation catalogs`, () => {
  expect(counted(`libs/ui/notes-screen.tsx`)).toBe(true)
  expect(counted(`apps/api/index.ts`)).toBe(true)
  expect(counted(`i18n/app/en.ts`)).toBe(false)
  expect(counted(`apps/spa/src/i18n/en.ts`)).toBe(false)
  expect(counted(`docs/handoff.md`)).toBe(false)
  expect(counted(`deno.lock`)).toBe(false)
})

Deno.test(`file size: counts lines as wc -l does`, () => {
  expect(lineCount(``)).toBe(0)
  expect(lineCount(`one\n`)).toBe(1)
  expect(lineCount(`one\ntwo\n`)).toBe(2)
  expect(lineCount(`one\ntwo`)).toBe(2)
})
