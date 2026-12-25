/// <reference lib="deno.ns" />
/**
 * Holds that every browser spec (`*.e2e.ts`) sits directly in `e2e/`. The local and CI runs copy
 * only `e2e/*.e2e.ts` (`infra/scripts/e2e-local.sh`), so a spec in a subfolder runs nowhere and a
 * feature looks tested when it is not.
 */

import { expect } from "@std/expect"
import { walk } from "@std/fs/walk"
import { fromFileUrl, relative, SEPARATOR } from "@std/path"
import { isSkipped, SKIPPED_PATHS } from "../infra/scripts/skipped-paths.ts"

/**
 * The `*.e2e.ts` paths, relative to the repository root with `/` separators, that are not
 * directly in `e2e/`. Files with other suffixes (`*.mpa.ts`, `*.spa.ts`, fixtures) are ignored.
 * So are paths in skipped folders, such as a local run's copies under `e2e/results`.
 */
export function misplacedSpecs(paths: string[]): string[] {
  return paths.filter((path) =>
    path.endsWith(`.e2e.ts`) && !/^e2e\/[^/]+$/.test(path) && !isSkipped(path)
  )
}

Deno.test(`accepts a spec directly in e2e/`, () => {
  expect(misplacedSpecs([`e2e/notes.e2e.ts`])).toEqual([])
})

Deno.test(`reports a spec in a subfolder of e2e/`, () => {
  expect(misplacedSpecs([`e2e/notes.e2e.ts`, `e2e/sub/x.e2e.ts`])).toEqual([`e2e/sub/x.e2e.ts`])
})

Deno.test(`ignores the copies of specs that a local run writes under e2e/results`, () => {
  expect(misplacedSpecs([
    `e2e/notes.e2e.ts`,
    `e2e/results/.local-1/notes.e2e.ts`,
    `e2e/sub/x.e2e.ts`,
  ])).toEqual([`e2e/sub/x.e2e.ts`])
})

Deno.test(`ignores files with other suffixes in subfolders of e2e/`, () => {
  expect(misplacedSpecs([
    `e2e/mpa/docs.mpa.ts`,
    `e2e/spa/preferences.spa.ts`,
    `e2e/fixtures/app.test.ts`,
  ])).toEqual([])
})

Deno.test(`every browser spec sits directly in e2e/, where the runs find it`, async () => {
  const root = fromFileUrl(new URL(`..`, import.meta.url))
  const paths: string[] = []
  for await (
    const entry of walk(`${root}e2e`, { includeDirs: false, exts: [`.ts`], skip: SKIPPED_PATHS })
  ) {
    paths.push(relative(root, entry.path).split(SEPARATOR).join(`/`))
  }
  expect(paths.length).toBeGreaterThan(0)
  const misplaced = misplacedSpecs(paths)
  if (misplaced.length > 0) {
    throw new Error(
      `Only e2e/*.e2e.ts runs; these specs run nowhere. Move them directly into e2e/: ${
        misplaced.join(`, `)
      }`,
    )
  }
})
