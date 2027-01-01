/**
 * Which files and `@spy4x/preact-*` modules the website reaches by its imports. `vite.config.ts`
 * gives the modules to `preactThemeCss`, so the stylesheet carries only their classes, and
 * `library-imports.test.ts` holds `libs/ui/mpa-sources.css` to the reached `libs/ui` files.
 */

import { parse } from "@babel/parser"
import { walk } from "@std/fs/walk"
import { dirname, join, relative, SEPARATOR } from "@std/path/posix"

/** Reads one file; the walk takes it as a port, so a test can hand it files from memory. */
type ReadTextFile = (path: string) => Promise<string>

/** What a walk reached. */
export interface ReachedImports {
  /** Every TypeScript file reached, entries included, sorted. */
  files: string[]
  /** Every `@spy4x/preact-*` specifier those files import, sorted. */
  libraryImports: string[]
}

/** A node of the parsed syntax tree, as far as the walk reads it. */
interface Node {
  type?: string
  importKind?: string
  exportKind?: string
  source?: { type: string; value?: string; quasis?: { value: { cooked?: string } }[] } | null
  specifiers?: Node[]
}

/** Whether an import or a re-export brings only types, so the build drops it. */
function onlyTypes(node: Node): boolean {
  if (node.importKind === `type` || node.exportKind === `type`) return true
  const specifiers = node.specifiers ?? []
  return specifiers.length > 0 &&
    specifiers.every((each) => each.importKind === `type` || each.exportKind === `type`)
}

/**
 * The specifiers a module imports at run time: static, side-effect, re-exporting and `import()`
 * with a fixed string. Reads the syntax tree, so a comment or a string cannot add one.
 */
function specifiersOf(path: string, source: string): string[] {
  const found: string[] = []
  const tree = parse(source, {
    sourceType: `module`,
    plugins: path.endsWith(`.tsx`) ? [`typescript`, `jsx`] : [`typescript`],
    createImportExpressions: true,
  })
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) return value.forEach(visit)
    if (typeof value !== `object` || value === null) return
    const node = value as Node
    const from = node.source
    if (from && /^(Import|Export\w*)(Declaration|Expression)$/.test(node.type ?? ``)) {
      const specifier = from.type === `StringLiteral`
        ? from.value
        : from.type === `TemplateLiteral` && from.quasis?.length === 1
        ? from.quasis[0].value.cooked
        : undefined
      if (specifier && !onlyTypes(node)) found.push(specifier)
    }
    Object.values(value).forEach(visit)
  }
  visit(tree.program)
  return found
}

/**
 * Walks the imports of `entries`, which are paths from the repository root, following relative and
 * `@ui/` specifiers to other TypeScript files. Throws when a followed file cannot be read.
 */
export async function followImports(
  entries: readonly string[],
  readTextFile: ReadTextFile,
): Promise<ReachedImports> {
  const files = new Map<string, string>(entries.map((entry) => [entry, `the entry list`]))
  const libraryImports = new Set<string>()
  // A Map visits what is added while it is walked, and holds each file once, so a cycle ends.
  for (const [path, importer] of files) {
    let source: string
    try {
      source = await readTextFile(path)
    } catch (error) {
      throw new Error(`${importer} imports ${path}, which cannot be read`, { cause: error })
    }
    for (const specifier of specifiersOf(path, source)) {
      if (specifier.startsWith(`@spy4x/preact-`)) libraryImports.add(specifier)
      const target = specifier.startsWith(`.`)
        ? join(dirname(path), specifier)
        : specifier.startsWith(`@ui/`)
        ? `libs/ui/${specifier.slice(`@ui/`.length)}`
        : undefined
      if (target && /\.tsx?$/.test(target) && !files.has(target)) files.set(target, path)
    }
  }
  return { files: [...files.keys()].sort(), libraryImports: [...libraryImports].sort() }
}

/**
 * What the website reaches. Its entries are its own source files, tests and tools left out, and
 * the islands of `libs/ui`, which `client.ts` and `server-entry.ts` load by a glob that no import
 * names. `root` is the repository root, ending in a slash.
 */
export async function websiteImports(
  root: string,
  readTextFile: ReadTextFile,
): Promise<ReachedImports> {
  const entries: string[] = []
  for (const folder of [`apps/mpa`, `libs/ui/blog/islands`]) {
    const found = walk(`${root}${folder}`, {
      includeDirs: false,
      match: [/\.tsx?$/],
      skip: [
        /\.test\.tsx?$/,
        /[\\/]apps[\\/]mpa[\\/](dist|lighthouse|node_modules|screenshots|testdata)[\\/]/,
      ],
    })
    for await (const entry of found) {
      entries.push(relative(root, entry.path.replaceAll(SEPARATOR, `/`)))
    }
  }
  return await followImports(entries.sort(), (path) => readTextFile(`${root}${path}`))
}
