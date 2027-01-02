/// <reference lib="deno.ns" />
/// <reference lib="deno.unstable" />
/**
 * Holds cross-feature imports inside `libs/ui` to each feature's public entry file, so moving a
 * private file inside one feature cannot break unrelated screens:
 *
 * - Every cross-feature import from a file in `libs/ui/<feature>/` into another feature
 *   `libs/ui/<other>/` must target `libs/ui/<other>/+lib.ts` (or `libs/ui/shell/+app.ts` for
 *   composite shell modules).
 * - Test files (`*.test.ts`, `*.test.tsx`) may also import `libs/ui/shell/i18n-testing.ts` and
 *   `libs/ui/shell/list-testing.ts`; production files may not.
 *
 * Both relative specifiers (`./`, `../`) and the `@ui/` alias from `deno.jsonc` are resolved.
 * Imports are parsed with `Deno.lint.runPlugin` so comments and strings cannot add false
 * positives while static, type, inline `TSImportType`, re-export, and literal dynamic imports are
 * all checked.
 */

import { dirname, fromFileUrl, join, relative } from "@std/path"
import { walk } from "@std/fs/walk"
import { parse } from "@std/jsonc"
import { expect } from "@std/expect"
import { SKIPPED_PATHS } from "../infra/scripts/skipped-paths.ts"

const ROOT = new URL(`../`, import.meta.url)

const DENO_IMPORTS = (
  parse(await Deno.readTextFile(new URL(`../deno.jsonc`, import.meta.url))) as {
    imports: Record<string, string>
  }
).imports

const UI_ALIAS = `@ui/`
const rawUiTarget = DENO_IMPORTS[UI_ALIAS]
if (!rawUiTarget?.startsWith(`./`)) {
  throw new Error(
    `Expected "${UI_ALIAS}" in deno.jsonc to map to a local folder starting with "./".`,
  )
}
const UI_PREFIX = rawUiTarget.slice(2)

/** Files that `uiSourceFiles` must find so an empty or narrowed walk fails loudly. */
const REQUIRED_FILES = [`libs/ui/profile/profile-screen.tsx`, `libs/ui/shell/+lib.ts`]

const TEST_FILE = /\.test\.tsx?$/

const SHELL_TEST_HELPERS = new Set([
  `libs/ui/shell/i18n-testing.ts`,
  `libs/ui/shell/list-testing.ts`,
])

interface Breach {
  /** Importing file path, relative to the repository root with POSIX separators. */
  file: string
  /** Module specifier as written in the source file. */
  specifier: string
  /** Resolved repository-relative target path. */
  target: string
  /** Target UI feature directory name. */
  targetFeature: string
}

const repoPath = (path: string) => path.replaceAll(`\\`, `/`)

const featureOf = (path: string) => /^libs\/ui\/([^/]+)\//.exec(path)?.[1]

/** Collect literal module paths from syntax nodes so comments and strings cannot add imports. */
function specifiersOf(file: string, source: string): string[] {
  const found: string[] = []
  const plugin: Deno.lint.Plugin = {
    name: `ui-feature-boundary`,
    rules: {
      imports: {
        create: () => ({
          ImportDeclaration({ source }) {
            found.push(source.value)
          },
          ExportAllDeclaration({ source }) {
            found.push(source.value)
          },
          ExportNamedDeclaration({ source }) {
            if (source) found.push(source.value)
          },
          ImportExpression({ source }) {
            if (source.type === `Literal` && typeof source.value === `string`) {
              found.push(source.value)
            }
            if (source.type === `TemplateLiteral` && !source.expressions.length) {
              found.push(source.quasis[0].cooked)
            }
          },
          TSImportType({ argument }) {
            if (
              argument.type === `TSLiteralType` && argument.literal.type === `Literal` &&
              typeof argument.literal.value === `string`
            ) found.push(argument.literal.value)
          },
        }),
      },
    },
  }
  Deno.lint.runPlugin(plugin, file, source)
  return found
}

/** Resolve a relative specifier or `@ui/` alias to a POSIX repository-relative path. */
function targetOf(file: string, specifier: string): string | undefined {
  if (specifier.startsWith(`.`)) return repoPath(join(dirname(file), specifier))
  if (specifier.startsWith(UI_ALIAS)) {
    return repoPath(join(UI_PREFIX, specifier.slice(UI_ALIAS.length)))
  }
  return undefined
}

function isAllowedCrossFeatureTarget(
  sourceFile: string,
  target: string,
  targetFeature: string,
): boolean {
  if (target === `libs/ui/${targetFeature}/+lib.ts`) return true
  if (targetFeature === `shell` && target === `libs/ui/shell/+app.ts`) return true
  if (TEST_FILE.test(sourceFile) && SHELL_TEST_HELPERS.has(target)) return true
  return false
}

/** Return every cross-feature import in `source` (at `file`) that bypasses a public entry. */
export function breachesIn(file: string, source: string): Breach[] {
  const normalizedFile = repoPath(file)
  const sourceFeature = featureOf(normalizedFile)
  if (sourceFeature === undefined) return []

  const breaches: Breach[] = []
  for (const specifier of specifiersOf(normalizedFile, source)) {
    const target = targetOf(normalizedFile, specifier)
    if (target === undefined) continue
    const targetFeature = featureOf(target)
    if (targetFeature === undefined || targetFeature === sourceFeature) continue
    if (!isAllowedCrossFeatureTarget(normalizedFile, target, targetFeature)) {
      breaches.push({ file: normalizedFile, specifier, target, targetFeature })
    }
  }
  return breaches
}

/** Format a single boundary violation with the allowed entry path to import instead. */
function formatBreach(breach: Breach): string {
  const entry = breach.targetFeature === `shell`
    ? `../shell/+lib.ts, @ui/shell/+lib.ts, or ../shell/+app.ts`
    : `../${breach.targetFeature}/+lib.ts or @ui/${breach.targetFeature}/+lib.ts`
  const helperNote = SHELL_TEST_HELPERS.has(breach.target)
    ? ` (shell/i18n-testing.ts and shell/list-testing.ts are test-only)`
    : ``
  return `${breach.file}: imports "${breach.specifier}" -> ${breach.target}; ` +
    `import from ${entry}${helperNote}.`
}

/** Walk `libs/ui` for `.ts` and `.tsx` files and require every listed path to be present. */
export async function uiSourceFiles(root: URL, ...requiredFiles: string[]): Promise<string[]> {
  const rootPath = fromFileUrl(root)
  const files: string[] = []
  const entries = walk(`${rootPath}libs/ui`, {
    exts: [`.ts`, `.tsx`],
    includeDirs: false,
    skip: SKIPPED_PATHS,
  })
  for await (const entry of entries) files.push(repoPath(relative(rootPath, entry.path)))
  for (const requiredFile of requiredFiles) {
    if (!files.includes(requiredFile)) {
      throw new Error(`The walk of libs/ui missed ${requiredFile}.`)
    }
  }
  return files
}

const breached = (file: string, source: string) => breachesIn(file, source).map((b) => b.specifier)

Deno.test(`relative and aliased private cross-feature imports are breaches`, () => {
  expect(breached(`libs/ui/profile/x.tsx`, `import "../groups/group-picker.tsx"`)).toEqual([
    `../groups/group-picker.tsx`,
  ])
  expect(breached(`libs/ui/profile/x.tsx`, `import "@ui/groups/group-picker.tsx"`)).toEqual([
    `@ui/groups/group-picker.tsx`,
  ])
  expect(breached(`libs/ui/profile/x.tsx`, `import "@ui/profile/../groups/group-picker.tsx"`))
    .toEqual([`@ui/profile/../groups/group-picker.tsx`])
})

Deno.test(`type-only and inline TSImportType cross-feature private imports are breaches`, () => {
  const source = [
    `import type { A } from "../groups/group-picker.tsx"`,
    `import type { B } from "@ui/groups/group-picker.tsx"`,
    `type C = import("../groups/group-picker.tsx").C`,
    `type D = import("@ui/groups/group-picker.tsx").D`,
  ].join(`\n`)
  expect(breached(`libs/ui/profile/x.tsx`, source)).toEqual([
    `../groups/group-picker.tsx`,
    `@ui/groups/group-picker.tsx`,
    `../groups/group-picker.tsx`,
    `@ui/groups/group-picker.tsx`,
  ])
})

Deno.test(`named, type, and wildcard re-exports of private cross-feature paths are breaches`, () => {
  const source = [
    `export { A } from "../groups/group-picker.tsx"`,
    `export type { B } from "@ui/groups/group-picker.tsx"`,
    `export * from "../groups/group-picker.tsx"`,
  ].join(`\n`)
  expect(breached(`libs/ui/profile/x.tsx`, source)).toEqual([
    `../groups/group-picker.tsx`,
    `@ui/groups/group-picker.tsx`,
    `../groups/group-picker.tsx`,
  ])
})

Deno.test(`dynamic imports with literal, template, options, or trailing comma are breaches`, () => {
  const source = [
    `await import("../groups/x.tsx")`,
    `await import(\`@ui/groups/x.tsx\`)`,
    `await import("../groups/x.tsx", { with: { type: "json" } })`,
    `await import("@ui/groups/x.tsx",)`,
  ].join(`\n`)
  expect(breached(`libs/ui/profile/x.tsx`, source)).toEqual([
    `../groups/x.tsx`,
    `@ui/groups/x.tsx`,
    `../groups/x.tsx`,
    `@ui/groups/x.tsx`,
  ])
})

Deno.test(`a feature +lib.ts re-exporting a private cross-feature file is a breach`, () => {
  expect(
    breached(`libs/ui/admin/+lib.ts`, `export { GroupPicker } from "../groups/group-picker.tsx"`),
  ).toEqual([`../groups/group-picker.tsx`])
})

Deno.test(`nested subfolder imports check the enclosing feature boundary`, () => {
  expect(breached(`libs/ui/blog/islands/X.tsx`, `import "../../groups/group-picker.tsx"`))
    .toEqual([`../../groups/group-picker.tsx`])
  expect(breached(`libs/ui/blog/islands/X.tsx`, `import "../post-figure.tsx"`)).toEqual([])
})

Deno.test(`same-feature imports and public +lib.ts or shell +app.ts entries pass`, () => {
  expect(
    breached(
      `libs/ui/groups/x.tsx`,
      `import "./y.tsx"\nimport "@ui/groups/y.tsx"`,
    ),
  ).toEqual([])
  expect(
    breached(
      `libs/ui/profile/x.tsx`,
      [
        `import "../groups/+lib.ts"`,
        `import "@ui/groups/+lib.ts"`,
        `import "../shell/+app.ts"`,
        `import "@ui/shell/+app.ts"`,
      ].join(`\n`),
    ),
  ).toEqual([])
})

Deno.test(`importing +app.ts from a non-shell feature is a breach`, () => {
  expect(breached(`libs/ui/profile/x.tsx`, `import "../groups/+app.ts"`)).toEqual([
    `../groups/+app.ts`,
  ])
})

Deno.test(`shell test helpers are allowed in test files and forbidden in production files`, () => {
  const helpers = [
    `import "../shell/i18n-testing.ts"`,
    `import "@ui/shell/list-testing.ts"`,
  ].join(`\n`)
  expect(breached(`libs/ui/profile/x.test.tsx`, helpers)).toEqual([])
  expect(breached(`libs/ui/profile/x.tsx`, helpers)).toEqual([
    `../shell/i18n-testing.ts`,
    `@ui/shell/list-testing.ts`,
  ])
  expect(breached(`libs/ui/profile/x.test.tsx`, `import "../groups/group-picker.tsx"`)).toEqual([
    `../groups/group-picker.tsx`,
  ])
})

Deno.test(`outside libs/ui, package imports, comments, strings, and computed imports pass`, () => {
  const source = [
    `import "../../domain/billing/test-plans.ts"`,
    `import "@domain/notes"`,
    `import "preact"`,
    `/* import "../groups/x.ts" */`,
    `const s = 'import "../groups/x.ts"'`,
    `await import(name)`,
    `await import(\`@ui/groups/\${name}.ts\`)`,
  ].join(`\n`)
  expect(breached(`libs/ui/profile/x.tsx`, source)).toEqual([])
})

Deno.test(`a parse error throws instead of silently passing`, () => {
  expect(() => breachesIn(`libs/ui/profile/x.tsx`, `import {`)).toThrow()
})

Deno.test(`Windows path separators resolve to the same cross-feature breach`, () => {
  expect(breached(`libs\\ui\\profile\\x.tsx`, `import "../groups/group-picker.tsx"`)).toEqual([
    `../groups/group-picker.tsx`,
  ])
})

Deno.test(`a walk missing a required file throws loudly`, async () => {
  await expect(uiSourceFiles(ROOT, `libs/ui/no-such-file.tsx`)).rejects.toThrow(
    `missed libs/ui/no-such-file.tsx`,
  )
})

Deno.test(`all cross-feature imports in libs/ui use public feature entry files`, async () => {
  const found: Breach[] = []
  for (const file of await uiSourceFiles(ROOT, ...REQUIRED_FILES)) {
    found.push(...breachesIn(file, await Deno.readTextFile(new URL(file, ROOT))))
  }
  if (found.length > 0) {
    throw new Error(
      `Cross-feature imports inside libs/ui must use the target feature's public entry (tests/ui-feature-boundary.test.ts):\n${
        found.map(formatBreach).join(`\n`)
      }`,
    )
  }
})
