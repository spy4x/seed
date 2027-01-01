/// <reference lib="deno.ns" />
/**
 * Holds the `## Screens and specs` section of `docs/browser-tests.md` to the browser specs in
 * `e2e/`: every `e2e/*.e2e.ts` appears in a table row under that heading, and every spec named
 * there exists directly in `e2e/`. Agents read that table to pick which browser specs to run for
 * a screen change without guessing across the whole suite.
 */

import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"

const DOC_PATH = fromFileUrl(new URL(`../docs/browser-tests.md`, import.meta.url))
const E2E_DIR = fromFileUrl(new URL(`../e2e`, import.meta.url))
const SECTION_HEADING = `## Screens and specs`
const SPEC_TOKEN = /`(e2e\/[^`\s]+\.e2e\.ts)`/g
const SEPARATOR_ROW = /^\|[\s:|-]+\|$/

/** Result of checking `docs/browser-tests.md`'s screen map against the specs in `e2e/`. */
export interface ScreenMapCheck {
  sectionFound: boolean
  missing: string[]
  unknown: string[]
}

/**
 * Extracts the body of the `## Screens and specs` section from Markdown, stopping at the next
 * `## ` heading or end of file. Returns `null` when that heading is absent.
 */
export function extractScreenMapSection(markdown: string): string | null {
  const lines = markdown.split(/\r?\n/)
  const start = lines.findIndex((line) => line.trim() === SECTION_HEADING)
  if (start === -1) return null
  const end = lines.findIndex((line, index) => index > start && /^##\s/.test(line))
  return lines.slice(start + 1, end === -1 ? lines.length : end).join(`\n`)
}

/**
 * Extracts unique backticked `e2e/...e2e.ts` paths from Markdown table rows in a section,
 * ignoring separator rows and prose outside tables.
 */
export function extractScreenMapSpecs(section: string): string[] {
  const specs = new Set<string>()
  for (const rawLine of section.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line.startsWith(`|`) || SEPARATOR_ROW.test(line)) continue
    for (const match of line.matchAll(SPEC_TOKEN)) {
      specs.add(match[1])
    }
  }
  return [...specs].sort()
}

/** Compares the specs mapped under `## Screens and specs` with the direct specs in `e2e/`. */
export function screenMapViolations(markdown: string, specFiles: string[]): ScreenMapCheck {
  const section = extractScreenMapSection(markdown)
  const actual = new Set(specFiles)
  if (section === null) {
    return { sectionFound: false, missing: [...actual].sort(), unknown: [] }
  }
  const mapped = new Set(extractScreenMapSpecs(section))
  const missing = [...actual].filter((spec) => !mapped.has(spec)).sort()
  const unknown = [...mapped].filter((spec) => !actual.has(spec)).sort()
  return { sectionFound: true, missing, unknown }
}

/** Filters `e2e/` directory entries to direct `*.e2e.ts` files, ignoring subdirectories. */
export function filterDirectE2eEntries(
  entries: Pick<Deno.DirEntry, `isFile` | `name`>[],
): string[] {
  return entries
    .filter((entry) => entry.isFile && entry.name.endsWith(`.e2e.ts`))
    .map((entry) => `e2e/${entry.name}`)
    .sort()
}

/** Lists every `*.e2e.ts` file directly inside `dir` as `e2e/<name>`. */
async function directE2eSpecs(dir: string): Promise<string[]> {
  const entries: Deno.DirEntry[] = []
  for await (const entry of Deno.readDir(dir)) {
    entries.push(entry)
  }
  return filterDirectE2eEntries(entries)
}

Deno.test(`passes when every spec in e2e/ is mapped in ## Screens and specs`, () => {
  const doc = [
    `## Run them`,
    `Some intro.`,
    `## Screens and specs`,
    `| Screen | Specs |`,
    `| --- | --- |`,
    `| \`/notes\` | \`e2e/notes.e2e.ts\` |`,
    `| \`/tags\` | \`e2e/tags.e2e.ts\` |`,
    `## The two passes`,
  ].join(`\n`)
  expect(screenMapViolations(doc, [`e2e/notes.e2e.ts`, `e2e/tags.e2e.ts`])).toEqual({
    sectionFound: true,
    missing: [],
    unknown: [],
  })
})

Deno.test(`reports a spec in e2e/ that is missing from ## Screens and specs`, () => {
  const doc = [
    `## Screens and specs`,
    `| Screen | Specs |`,
    `| --- | --- |`,
    `| \`/notes\` | \`e2e/notes.e2e.ts\` |`,
  ].join(`\n`)
  expect(screenMapViolations(doc, [`e2e/notes.e2e.ts`, `e2e/missing.e2e.ts`])).toEqual({
    sectionFound: true,
    missing: [`e2e/missing.e2e.ts`],
    unknown: [],
  })
})

Deno.test(`reports a spec named in ## Screens and specs that does not exist in e2e/`, () => {
  const doc = [
    `## Screens and specs`,
    `| Screen | Specs |`,
    `| --- | --- |`,
    `| \`/notes\` | \`e2e/notes.e2e.ts\`, \`e2e/ghost.e2e.ts\` |`,
  ].join(`\n`)
  expect(screenMapViolations(doc, [`e2e/notes.e2e.ts`])).toEqual({
    sectionFound: true,
    missing: [],
    unknown: [`e2e/ghost.e2e.ts`],
  })
})

Deno.test(`reports a subfolder spec path in the table as unknown`, () => {
  const doc = [
    `## Screens and specs`,
    `| Screen | Specs |`,
    `| --- | --- |`,
    `| \`/notes\` | \`e2e/sub/x.e2e.ts\` |`,
  ].join(`\n`)
  expect(screenMapViolations(doc, [])).toEqual({
    sectionFound: true,
    missing: [],
    unknown: [`e2e/sub/x.e2e.ts`],
  })
})

Deno.test(`ignores specs mentioned only in other sections or prose outside tables`, () => {
  const doc = [
    `## Screens and specs`,
    `For example, \`e2e/prose.e2e.ts\` is mentioned outside a table.`,
    `| Screen | Specs |`,
    `| --- | --- |`,
    `| \`/notes\` | \`e2e/notes.e2e.ts\` |`,
    `## What CI runs`,
    `| Spec | What it covers |`,
    `| --- | --- |`,
    `| \`e2e/other-section.e2e.ts\` | Something else |`,
  ].join(`\n`)
  expect(
    screenMapViolations(doc, [
      `e2e/notes.e2e.ts`,
      `e2e/prose.e2e.ts`,
      `e2e/other-section.e2e.ts`,
    ]),
  ).toEqual({
    sectionFound: true,
    missing: [`e2e/other-section.e2e.ts`, `e2e/prose.e2e.ts`],
    unknown: [],
  })
})

Deno.test(`extracts multiple specs from a single table cell`, () => {
  const section = `| \`/notes\` | \`e2e/a.e2e.ts\`, \`e2e/b.e2e.ts\` |`
  expect(extractScreenMapSpecs(section)).toEqual([`e2e/a.e2e.ts`, `e2e/b.e2e.ts`])
})

Deno.test(`deduplicates a spec listed on multiple rows whether valid or unknown`, () => {
  const doc = [
    `## Screens and specs`,
    `| Screen | Specs |`,
    `| --- | --- |`,
    `| \`/notes\` | \`e2e/notes.e2e.ts\`, \`e2e/ghost.e2e.ts\` |`,
    `| \`/tags\` | \`e2e/notes.e2e.ts\`, \`e2e/ghost.e2e.ts\` |`,
  ].join(`\n`)
  expect(screenMapViolations(doc, [`e2e/notes.e2e.ts`])).toEqual({
    sectionFound: true,
    missing: [],
    unknown: [`e2e/ghost.e2e.ts`],
  })
})

Deno.test(`fails loudly when the ## Screens and specs heading is missing`, () => {
  const doc = [
    `## Run them`,
    `| Spec | What it covers |`,
    `| --- | --- |`,
    `| \`e2e/notes.e2e.ts\` | Notes |`,
  ].join(`\n`)
  expect(screenMapViolations(doc, [`e2e/notes.e2e.ts`])).toEqual({
    sectionFound: false,
    missing: [`e2e/notes.e2e.ts`],
    unknown: [],
  })
})

Deno.test(`ignores non-.e2e.ts files and subdirectories when listing e2e/`, () => {
  expect(
    filterDirectE2eEntries([
      { isFile: true, name: `notes.e2e.ts` },
      { isFile: true, name: `README.md` },
      { isFile: false, name: `results` },
      { isFile: false, name: `mpa` },
      { isFile: false, name: `spa` },
      { isFile: false, name: `fixtures` },
      { isFile: false, name: `dir.e2e.ts` },
    ]),
  ).toEqual([`e2e/notes.e2e.ts`])
})

Deno.test(`docs/browser-tests.md maps every e2e/*.e2e.ts and names no unknown spec`, async () => {
  const [markdown, specFiles] = await Promise.all([
    Deno.readTextFile(DOC_PATH),
    directE2eSpecs(E2E_DIR),
  ])
  expect(specFiles.length).toBeGreaterThan(0)
  const result = screenMapViolations(markdown, specFiles)
  expect(
    result.sectionFound,
    `docs/browser-tests.md must contain a "${SECTION_HEADING}" section with tables mapping each screen to its e2e/*.e2e.ts specs.`,
  ).toBe(true)
  expect(
    result.missing,
    `Every e2e/*.e2e.ts spec must appear in a table row under "${SECTION_HEADING}" in docs/browser-tests.md; add the missing specs below.`,
  ).toEqual([])
  expect(
    result.unknown,
    `Every spec named in a table row under "${SECTION_HEADING}" in docs/browser-tests.md must exist directly in e2e/; fix or remove the unknown specs below.`,
  ).toEqual([])
})
