import type { Plugin } from "vite"

/** A Deno plugin id for an npm package's file: `\0deno::JavaScript::<specifier>::<path>#deno`. */
const DENO_NPM_FILE_ID = /^\0deno::JavaScript::.*::(\/[^:]*\/node_modules\/[^:]*)#deno$/

/**
 * Names every npm file by its path, as Vite's own resolver does, so a page loads one copy of it.
 *
 * A linked library checkout (docs/development.md, "Trying a library change before its release")
 * lies outside Vite's root, and `@deno/vite-plugin` 2.0.4 then gives the npm imports of its files
 * a `\0deno::` id from one file and the plain path from another. preact and `@preact/signals`
 * loaded twice, and every page failed on the server with `Cycle detected`. Without a link no such
 * id arises, so the build is unchanged.
 */
export function npmFileIds(): Plugin {
  return {
    name: "npm-file-ids",
    enforce: "pre",
    async resolveId(source, importer, options) {
      if (source.startsWith(`\0`)) return
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true })
      const path = resolved?.id.match(DENO_NPM_FILE_ID)?.[1]
      return path ? { ...resolved, id: path } : resolved
    },
  }
}
