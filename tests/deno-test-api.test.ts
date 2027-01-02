/// <reference lib="deno.ns" />
/// <reference lib="deno.unstable" />
/**
 * Keeps tests in `i18n/`, `libs/`, and `apps/` importing their test API from `"vitest"` instead of
 * `Deno.test`, `@std/testing/bdd`, or `Deno.*` calls (docs/runtime-policy.md).
 *
 * `tests/deno-test-api.txt` names the tracked test files that still use the old style, one path
 * per line, sorted (`LC_ALL=C`). A new test file may not use the old style, and a listed file that
 * has been converted must be removed from the list so it only shrinks.
 *
 * A product syncing this guard for the first time (`.seed/commit` exists and `.seed/skip` does not
 * list `tests/deno-test-api.txt`) passes and prints its old files ready to paste into its own list.
 * Once the product adds `tests/deno-test-api.txt` to `.seed/skip`, the guard is strict.
 */

import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"

const ROOT = fromFileUrl(new URL(`..`, import.meta.url))
const LIST = `tests/deno-test-api.txt`
const SEED_COMMIT = `.seed/commit`
const SEED_SKIP = `.seed/skip`

/** Whether the guard checks this path: a test file under `i18n/`, `libs/`, or `apps/`. */
export function checked(path: string): boolean {
  return /^(i18n|libs|apps)\/.+\.test\.tsx?$/.test(path)
}

/** Whether a module specifier imports `@std/testing/bdd`, with or without `jsr:` or a version. */
function isBddImport(specifier: string): boolean {
  return /^(?:jsr:)?@std\/testing(?:@[^/]+)?\/bdd$/.test(specifier)
}

/**
 * Every old-style test API or `Deno.*` reference in `source` (parsed as syntax nodes so comments
 * and string literals cannot trigger false positives).
 */
export function violationsIn(file: string, source: string): string[] {
  const found: string[] = []
  const plugin: Deno.lint.Plugin = {
    name: `deno-test-api`,
    rules: {
      legacy: {
        create: () => ({
          ImportDeclaration({ source }) {
            if (isBddImport(source.value)) found.push(`import "${source.value}"`)
          },
          ExportAllDeclaration({ source }) {
            if (isBddImport(source.value)) found.push(`export * from "${source.value}"`)
          },
          ExportNamedDeclaration({ source }) {
            if (source && isBddImport(source.value)) found.push(`export from "${source.value}"`)
          },
          ImportExpression({ source }) {
            if (
              source.type === `Literal` && typeof source.value === `string` &&
              isBddImport(source.value)
            ) found.push(`import("${source.value}")`)
          },
          MemberExpression({ object, property }) {
            if (object.type === `Identifier` && object.name === `Deno`) {
              const prop = property.type === `Identifier` ? property.name : `[...]`
              found.push(`Deno.${prop}`)
            }
          },
          TSQualifiedName({ left, right }) {
            if (left.type === `Identifier` && left.name === `Deno`) {
              found.push(`Deno.${right.name}`)
            }
          },
        }),
      },
    },
  }
  Deno.lint.runPlugin(plugin, file, source)
  return [...new Set(found)].sort()
}

/** Whether `.seed/skip` text names `LIST` as a non-comment entry. */
export function skipListsGuard(skipText: string): boolean {
  return skipText.split(`\n`).some((line) => line.trim() === LIST)
}

/**
 * Whether this checkout is in the product first-sync grace period: `.seed/commit` exists and
 * `.seed/skip` does not yet list `tests/deno-test-api.txt`.
 */
export function isFirstSyncGrace(
  seedCommit: string | undefined,
  seedSkip: string | undefined,
): boolean {
  return seedCommit !== undefined && !skipListsGuard(seedSkip ?? ``)
}

export interface CheckResult {
  failure?: string
  graceMessage?: string
}

/**
 * Compares the checked `files` (each with its detected `violations`) against `list`. In the
 * product first-sync grace period, returns `graceMessage` with the paths to paste into
 * `tests/deno-test-api.txt` instead of failing.
 */
export function evaluateGuard(
  files: { path: string; violations: string[] }[],
  list: string,
  grace: boolean,
): CheckResult {
  const legacy = new Map(
    files.filter((f) => f.violations.length > 0).map((f) => [f.path, f.violations]),
  )
  if (grace) {
    const paths = [...legacy.keys()].sort()
    const body = paths.length ? `${paths.join(`\n`)}\n` : `(none)\n`
    return {
      graceMessage:
        `First sync grace period: .seed/commit exists and .seed/skip does not list ${LIST}.\n` +
        `Paste the lines below into ${LIST}, commit it, and add ${LIST} to .seed/skip to turn ` +
        `this guard strict:\n${body}`,
    }
  }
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
    else if (!legacy.has(path)) stale.push(at)
    if (path < previous) unsorted.push(at)
    listed.add(path)
    previous = path
  })
  const unlisted = [...legacy.keys()].filter((path) => !listed.has(path)).sort()
  const problems: string[] = []
  if (unlisted.length) {
    problems.push(
      `These test files still use Deno.test, @std/testing/bdd or Deno.* and are not in ${LIST}. ` +
        `Import the test API from "vitest" and replace Deno.* calls (docs/runtime-policy.md):\n` +
        unlisted.map((path) => `${path} (${legacy.get(path)!.join(`, `)})`).join(`\n`),
    )
  }
  if (stale.length) {
    problems.push(
      `Remove these lines from ${LIST}: each names no tracked test file using Deno.test, ` +
        `@std/testing/bdd or Deno.* (converted, deleted or misspelled).\n${stale.join(`\n`)}`,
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
  if (problems.length) return { failure: problems.join(`\n\n`) }
  return {}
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

Deno.test(`deno test API: checked test files match ${LIST}`, async () => {
  const files: { path: string; violations: string[] }[] = []
  for (const path of (await trackedFiles()).filter(checked)) {
    const text = await readIfPresent(path)
    if (text !== undefined) files.push({ path, violations: violationsIn(path, text) })
  }
  const grace = isFirstSyncGrace(
    await readIfPresent(SEED_COMMIT),
    await readIfPresent(SEED_SKIP),
  )
  const { failure, graceMessage } = evaluateGuard(files, await readIfPresent(LIST) ?? ``, grace)
  if (graceMessage) console.log(graceMessage)
  if (failure) throw new Error(failure)
})

Deno.test(`deno test API: detects legacy test API and Deno.* calls, ignoring comments and strings`, () => {
  expect(violationsIn(`a.test.ts`, `Deno.test("x", () => {})`)).toEqual([`Deno.test`])
  expect(violationsIn(`a.test.ts`, `import { describe, it } from "@std/testing/bdd"`)).toEqual([
    `import "@std/testing/bdd"`,
  ])
  expect(violationsIn(`a.test.ts`, `const x = await Deno.readTextFile("f")`)).toEqual([
    `Deno.readTextFile`,
  ])
  expect(violationsIn(`a.test.ts`, `const i = {} as Deno.ServeHandlerInfo<Deno.NetAddr>`)).toEqual([
    `Deno.NetAddr`,
    `Deno.ServeHandlerInfo`,
  ])
  expect(
    violationsIn(
      `a.test.ts`,
      `// Deno.test("comment", () => {})\n/* import "@std/testing/bdd" */\nconst s = "Deno.readTextFile"\nimport { expect, test } from "vitest"\ntest("ok", () => expect(1).toBe(1))`,
    ),
  ).toEqual([])
})

Deno.test(`deno test API: checks only test files under i18n, libs and apps`, () => {
  expect(checked(`i18n/i18n.test.ts`)).toBe(true)
  expect(checked(`libs/ui/notes/notes.test.tsx`)).toBe(true)
  expect(checked(`apps/mpa/app.test.ts`)).toBe(true)
  expect(checked(`tests/file-size.test.ts`)).toBe(false)
  expect(checked(`infra/scripts/test.test.ts`)).toBe(false)
  expect(checked(`apps/mpa/app.ts`)).toBe(false)
})

const legacy = [
  { path: `apps/a.test.ts`, violations: [`Deno.test`] },
  { path: `libs/b.test.tsx`, violations: [`import "@std/testing/bdd"`] },
]

Deno.test(`deno test API: Seed strict mode fails on unlisted files and passes when matched`, () => {
  expect(isFirstSyncGrace(undefined, undefined)).toBe(false)
  expect(evaluateGuard(legacy, `apps/a.test.ts\nlibs/b.test.tsx\n`, false).failure).toBeUndefined()
  expect(evaluateGuard([], ``, false).failure).toBeUndefined()
  const { failure } = evaluateGuard(legacy, `libs/b.test.tsx\n`, false)
  expect(failure).toContain(`apps/a.test.ts (Deno.test)`)
  expect(failure).not.toContain(`libs/b.test.tsx`)
})

Deno.test(`deno test API: product before its list passes and prints paths ready to paste`, () => {
  expect(isFirstSyncGrace(`abc123\n`, undefined)).toBe(true)
  expect(isFirstSyncGrace(`abc123\n`, `tests/large-files.txt\n`)).toBe(true)
  const result = evaluateGuard(legacy, ``, true)
  expect(result.failure).toBeUndefined()
  expect(result.graceMessage).toContain(`apps/a.test.ts\nlibs/b.test.tsx\n`)
  expect(result.graceMessage).toContain(`.seed/skip`)
  expect(result.graceMessage).toContain(LIST)
})

Deno.test(`deno test API: product with tests/deno-test-api.txt in .seed/skip is strict`, () => {
  expect(isFirstSyncGrace(`abc123\n`, `tests/large-files.txt\ntests/deno-test-api.txt\n`)).toBe(
    false,
  )
  expect(evaluateGuard(legacy, `apps/a.test.ts\nlibs/b.test.tsx\n`, false).failure).toBeUndefined()
  expect(evaluateGuard(legacy, `apps/a.test.ts\n`, false).failure).toContain(`libs/b.test.tsx`)
})

Deno.test(`deno test API: rejects stale, unsorted, repeated, blank and padded lines`, () => {
  const files = [{ path: `apps/a.test.ts`, violations: [`Deno.test`] }]
  const list = `libs/gone.test.ts\napps/a.test.ts\napps/a.test.ts\n\n apps/c.test.ts \n`
  const { failure } = evaluateGuard(files, list, false)
  expect(failure).toContain(`line 1: libs/gone.test.ts`)
  expect(failure).toContain(`Sort ${LIST}`)
  expect(failure).toContain(`line 2: apps/a.test.ts`)
  expect(failure).toContain(`Remove the repeated lines of ${LIST}:\nline 3: apps/a.test.ts`)
  expect(failure).toContain(`Fix lines 4, 5.`)
})
