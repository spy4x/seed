/// <reference lib="deno.ns" />
/**
 * No module imports a value back from its own package's `+lib.ts`. The Vite dev server loads a
 * package through its import-map alias (`@domain/groups`) under one module id and a relative
 * `./+lib.ts` under another (`/@fs/...`), so `+lib.ts` runs twice: each run makes its own classes,
 * and `instanceof` on an error class from the other copy fails. The SPA's group editor then threw
 * "Group emoji must be a single emoji" instead of showing it (https://github.com/spy4x/seed/issues/1754).
 *
 * A `+lib.ts` holds only re-exports; what it used to define lives in a module of its own that the
 * other modules import directly. `import type` is fine: it is erased and loads nothing.
 */

import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"

const ROOT = fromFileUrl(new URL("../", import.meta.url))

/** Every file git tracks, staged ones included, as its path from the repository root. */
async function trackedFiles(): Promise<string[]> {
  const { success, stdout, stderr } = await new Deno.Command("git", {
    args: ["ls-files", "-z"],
    cwd: ROOT,
    stdout: "piped",
    stderr: "piped",
  }).output()
  const decoder = new TextDecoder()
  if (!success) throw new Error(`git ls-files failed: ${decoder.decode(stderr)}`)
  return decoder.decode(stdout).split("\0").filter(Boolean)
}

/** An `import`/`export … from "./+lib.ts"`, a bare `import "./+lib.ts"` or an `import("./+lib.ts")`. */
const BACK_IMPORT =
  /^[ \t]*(?:import|export)\s+([^;"'`]*?)\s*from\s*["']\.\/\+lib\.ts["']|^[ \t]*import\s*["']\.\/\+lib\.ts["']|\bimport\s*\(\s*["']\.\/\+lib\.ts["']\s*\)/gm

/** `path:line` for every statement of `text` that loads `./+lib.ts` at run time. */
export function findBackImports(path: string, text: string): string[] {
  return [...text.matchAll(BACK_IMPORT)]
    .filter((match) => !/^type\s/.test(match[1] ?? ""))
    .map((match) => `${path}:${text.slice(0, match.index).split("\n").length}`)
}

/** Every non-test module that sits in the same folder as a `+lib.ts`, and the folder count. */
export function siblingsOfLibs(paths: string[]): { folders: number; modules: string[] } {
  const folders = new Set(
    paths.filter((path) => /^libs\/(?:.+\/)?\+lib\.ts$/.test(path)).map((path) =>
      path.slice(0, -"+lib.ts".length)
    ),
  )
  const modules = paths.filter((path) => {
    const folder = path.slice(0, path.lastIndexOf("/") + 1)
    const name = path.slice(folder.length)
    return folders.has(folder) && /\.tsx?$/.test(name) && name !== "+lib.ts" &&
      !/\.test\.tsx?$/.test(name)
  })
  return { folders: folders.size, modules }
}

Deno.test("no module of a library imports a value back from its own +lib.ts", async () => {
  const { folders, modules } = siblingsOfLibs(await trackedFiles())
  // A wrong root or filter must not pass by reading less: 15 domain packages have a +lib.ts today,
  // and groups alone has more than eight modules beside it.
  expect(folders).toBeGreaterThanOrEqual(15)
  expect(modules.length).toBeGreaterThan(20)
  const found: string[] = []
  for (const path of modules) {
    const text = await Deno.readTextFile(`${ROOT}${path}`).catch((error) => {
      // A tracked file deleted and not yet staged is gone from the tree.
      if (error instanceof Deno.errors.NotFound) return ""
      throw error
    })
    found.push(...findBackImports(path, text))
  }
  expect(
    found,
    `Each module below imports a value from its own package's +lib.ts. The Vite dev server then loads +lib.ts twice, so its classes exist twice and instanceof fails (tests/no-lib-back-imports.test.ts). Import the value from the module that defines it, and keep +lib.ts to re-exports; "import type" is fine.`,
  ).toEqual([])
})

Deno.test("the +lib.ts back-import guard tells value imports from type-only ones", () => {
  const values = [
    `import { GroupError } from "./+lib.ts"`,
    `import {\n  type GroupColor,\n  GroupError,\n} from "./+lib.ts"`,
    `import { type A, type B } from "./+lib.ts"`,
    `import * as lib from './+lib.ts'`,
    `export { GroupRole } from "./+lib.ts"`,
    `export * from "./+lib.ts"`,
    `import "./+lib.ts"`,
    `const lib = await import("./+lib.ts")`,
  ]
  for (const sample of values) {
    expect([sample, findBackImports("a.ts", sample)]).toEqual([sample, ["a.ts:1"]])
  }
  const allowed = [
    `import type { GroupRole } from "./+lib.ts"`,
    `import type {\n  GroupRole,\n} from "./+lib.ts"`,
    `export type { GroupRole } from "./+lib.ts"`,
    `import { GroupError } from "./model.ts"`,
    `import { GroupError } from "@domain/groups"`,
    `import { x } from "../other/+lib.ts"`,
    ` * This module imports nothing from \`+lib.ts\` at run time.`,
  ]
  for (const sample of allowed) {
    expect([sample, findBackImports("a.ts", sample)]).toEqual([sample, []])
  }
  expect(findBackImports("a.ts", `// one\nimport { b } from "x"\nimport { a } from "./+lib.ts"`))
    .toEqual(["a.ts:3"])
})

Deno.test("the +lib.ts back-import guard reads only the modules beside a library's +lib.ts", () => {
  expect(
    siblingsOfLibs([
      "libs/domain/groups/+lib.ts",
      "libs/domain/groups/parsers.ts",
      "libs/domain/groups/view.tsx",
      "libs/domain/groups/+lib.test.ts",
      "libs/domain/groups/parsers.test.ts",
      "libs/domain/groups/deno.json",
      "libs/domain/groups/nested/deep.ts",
      "libs/ui/notes.tsx",
      "apps/spa/+lib.ts",
      "apps/spa/main.ts",
    ]),
  ).toEqual({
    folders: 1,
    modules: ["libs/domain/groups/parsers.ts", "libs/domain/groups/view.tsx"],
  })
})
