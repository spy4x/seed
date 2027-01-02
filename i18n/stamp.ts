/**
 * Writes the lock of every translated catalog: for each namespace, one `<language>.lock` per
 * `<language>.ts`, as `stampLocks` from `@spy4x/platform/universal/i18n` makes it. Run it once
 * the translations match the English; `i18n.test.ts` then passes. `TRANSLATING.md` has the loop.
 *
 * ```bash
 * deno task i18n:stamp
 * ```
 *
 * @module
 */
import { type Catalog, stampLocks } from "@spy4x/platform/universal/i18n"

/** The namespaces: one folder each, `<namespace>/<language>.ts`. */
export const NAMESPACES = [`app`, `admin`, `site`, `mail`, `errors`] as const

/**
 * The catalog a module exports by default. A module that does not load, such as one with a missing
 * comma, or that exports no object, fails with the file's name and the fix, like the other catalog
 * checks, instead of a bare `SyntaxError`.
 */
export async function importCatalog(specifier: string, name: string): Promise<Catalog> {
  let catalog: unknown
  try {
    catalog = (await import(specifier)).default
  } catch (error) {
    throw new Error(
      `${name} does not load (${(error as Error).message}). Fix the file, usually a missing ` +
        `comma or quote, then run \`deno task test\` again.`,
    )
  }
  if (typeof catalog !== `object` || catalog === null || Array.isArray(catalog)) {
    throw new Error(
      `${name} exports no catalog. Start it with \`export default {\`, as \`en.ts\` does, then ` +
        `run \`deno task test\` again.`,
    )
  }
  return catalog as Catalog
}

/** Load one set of translations per feature, or the namespace itself when it is flat. */
export async function readCatalogs(dir: URL) {
  const namespace = dir.pathname.split(`/`).at(-2)
  const folders = []
  for await (const entry of Deno.readDir(dir)) {
    if (entry.isDirectory) folders.push(entry.name)
  }
  if (!folders.length) folders.push(``)
  return await Promise.all(folders.map(async (feature) => {
    const folder = feature ? new URL(`${feature}/`, dir) : dir
    return {
      dir: folder,
      feature,
      namespace: feature ? `${namespace}/${feature}` : namespace!,
      ...await readFolder(folder),
    }
  }))
}

/** The English catalog of the namespace folder at `dir`, and every translation in it. */
export async function readFolder(
  dir: URL,
): Promise<{ source: Catalog; languages: Record<string, Catalog> }> {
  const languages: Record<string, Catalog> = {}
  for await (const entry of Deno.readDir(dir)) {
    const language = entry.name.match(/^(.+)\.ts$/)?.[1]
    if (!entry.isFile || !language || language === `en`) continue
    languages[language] = await readCatalog(dir, entry.name)
  }
  const source = await readCatalog(dir, `en.ts`)
  return { source, languages }
}

/** One catalog module of the folder at `dir`, named `i18n/<namespace>/<file>` when it is broken. */
function readCatalog(dir: URL, file: string): Promise<Catalog> {
  return importCatalog(
    new URL(file, dir).href,
    `i18n/${dir.pathname.split(`/i18n/`).at(-1)}${file}`,
  )
}

/** One feature folder's loaded catalogs within a namespace. */
export interface NamespaceFolder {
  feature: string
  namespace: string
  source: Catalog
  languages: Record<string, Catalog>
}

/**
 * Verifies a joining barrel's imports, spread order and override keys against its feature
 * folders, returning the expected joined catalog for `language`.
 */
export function joinNamespaceCatalogs(
  namespace: string,
  language: string,
  folders: readonly NamespaceFolder[],
  moduleText: string,
): Catalog {
  const imports = new Map<string, string>()
  for (
    const match of moduleText.matchAll(
      /^[ \t]*import\s+(\w+)\s+from\s+["'](.+)["']/gm,
    )
  ) {
    imports.set(match[2], match[1])
  }
  const body = moduleText.match(/export\s+default\s*\{([\s\S]*?)\}/)?.[1] ?? ``
  const spreads = Array.from(body.matchAll(/\.\.\.(\w+)/g), (match) => match[1])
  const file = `${language}.ts`
  const expected: Record<string, Catalog[string]> = {}
  const baseEnglishKeys = new Set<string>()
  const regular = folders.filter((folder) => folder.feature !== `overrides`)
  const overrides = folders.find((folder) => folder.feature === `overrides`)
  for (const folder of regular) {
    const path = `./${folder.feature}/${file}`
    const ident = imports.get(path)
    if (!ident || !spreads.includes(ident)) {
      throw new Error(`i18n/${namespace}/${file}: import and spread ${path}, even when empty.`)
    }
    for (const key of Object.keys(folder.source)) baseEnglishKeys.add(key)
    const catalog = language === `en` ? folder.source : folder.languages[language]!
    for (const [key, value] of Object.entries(catalog)) {
      if (Object.hasOwn(expected, key)) {
        throw new Error(`i18n/${folder.namespace}/${file}: keep ${key} in just one feature.`)
      }
      expected[key] = value
    }
  }
  if (overrides) {
    const path = `./overrides/${file}`
    const ident = imports.get(path)
    if (!ident || !spreads.includes(ident)) {
      throw new Error(`i18n/${namespace}/${file}: import and spread ${path}, even when empty.`)
    }
    if (regular.length > 0 && spreads.at(-1) !== ident) {
      throw new Error(`i18n/${namespace}/${file}: spread ${path} last so overrides win.`)
    }
    if (language === `en`) {
      for (const key of Object.keys(overrides.source)) {
        if (!baseEnglishKeys.has(key)) {
          throw new Error(
            `i18n/${overrides.namespace}/en.ts: unknown override key "${key}" ` +
              `(not found in any non-override English catalog in i18n/${namespace}/).`,
          )
        }
      }
    }
    const catalog = language === `en` ? overrides.source : overrides.languages[language]!
    for (const [key, value] of Object.entries(catalog)) {
      expected[key] = value
    }
  }
  return expected
}

/**
 * Selects which translated languages to stamp from CLI arguments. Empty args selects every
 * available translated language; flags, `en`, and unknown tags are rejected.
 */
export function selectStampLanguages(
  args: readonly string[],
  available: readonly string[],
): string[] {
  if (args.length === 0) return [...available]
  const valid = new Set(available)
  const selected: string[] = []
  const seen = new Set<string>()
  for (const arg of args) {
    if (arg.startsWith(`-`) || arg === `en` || !valid.has(arg)) {
      throw new Error(
        `Invalid language "${arg}". Pass one or more of: ${available.join(`, `)}.`,
      )
    }
    if (!seen.has(arg)) {
      seen.add(arg)
      selected.push(arg)
    }
  }
  return selected
}

if (import.meta.main) {
  const loaded = (await Promise.all(
    NAMESPACES.map((namespace) => readCatalogs(new URL(`${namespace}/`, import.meta.url))),
  )).flat()
  const available = [...new Set(loaded.flatMap(({ languages }) => Object.keys(languages)))].sort()
  let selected: string[]
  try {
    selected = selectStampLanguages(Deno.args, available)
  } catch (error) {
    console.error((error as Error).message)
    Deno.exit(2)
  }
  for (const { namespace, dir, source, languages } of loaded) {
    const subset = Object.fromEntries(
      selected.filter((language) => language in languages).map((language) => [
        language,
        languages[language],
      ]),
    )
    const locks = await stampLocks(source, subset)
    for (const [language, lock] of Object.entries(locks)) {
      await Deno.writeTextFile(new URL(`${language}.lock`, dir), lock)
      console.log(`i18n/${namespace}/${language}.lock`)
    }
  }
}
