import { readdir, readFile } from "node:fs/promises"
import { describe, expect, it } from "vitest"
import { fromFileUrl } from "@std/path"
import { followImports, websiteImports } from "./library-imports.ts"

const ROOT = fromFileUrl(new URL(`../../`, import.meta.url))
const SHEET = `libs/ui/mpa-sources.css`

/** Follows the imports of `apps/mpa/entry.tsx` through files held in memory. */
function follow(files: Record<string, string>, entries = [`apps/mpa/entry.tsx`]) {
  return followImports(entries, (path) => {
    const source = files[path]
    return source === undefined
      ? Promise.reject(Object.assign(new Error(path), { code: `ENOENT` }))
      : Promise.resolve(source)
  })
}

describe(`followImports`, () => {
  it(`follows static, multi-line, re-exporting, side-effect and dynamic imports`, async () => {
    const reached = await follow({
      "apps/mpa/entry.tsx": [
        `import { a } from "./static.ts"`,
        `import {\n  b,\n} from "./lines.ts"`,
        `export { c } from "./named.ts"`,
        `export * from "./all.ts"`,
        `import "./effect.ts"`,
        `export const d = () => [import("./dynamic.tsx"), import(\`./template.ts\`), a, b]`,
      ].join(`\n`),
      "apps/mpa/static.ts": `export const a = 1`,
      "apps/mpa/lines.ts": `export const b = 1`,
      "apps/mpa/named.ts": `export const c = 1`,
      "apps/mpa/all.ts": ``,
      "apps/mpa/effect.ts": ``,
      "apps/mpa/dynamic.tsx": `export const e = <p>don't</p>`,
      "apps/mpa/template.ts": ``,
    })
    expect(reached.files).toEqual([
      `apps/mpa/all.ts`,
      `apps/mpa/dynamic.tsx`,
      `apps/mpa/effect.ts`,
      `apps/mpa/entry.tsx`,
      `apps/mpa/lines.ts`,
      `apps/mpa/named.ts`,
      `apps/mpa/static.ts`,
      `apps/mpa/template.ts`,
    ])
  })

  it(`skips imports and re-exports of types alone`, async () => {
    const reached = await follow({
      "apps/mpa/entry.tsx": [
        `import type { A } from "./a.ts"`,
        `import { type B } from "@spy4x/preact-ui/button"`,
        `export type { C } from "./c.ts"`,
        `export type * from "./d.ts"`,
        `export type E = import("./e.ts").E`,
        `import { type F, g } from "@spy4x/preact-ui/card"`,
      ].join(`\n`),
    })
    expect(reached.files).toEqual([`apps/mpa/entry.tsx`])
    expect(reached.libraryImports).toEqual([`@spy4x/preact-ui/card`])
  })

  it(`collects a library module behind an @ui/ import and a relative one`, async () => {
    const reached = await follow({
      "apps/mpa/entry.tsx": `import "@ui/shell/a.tsx"`,
      "libs/ui/shell/a.tsx": `import "../auth/b.tsx"`,
      "libs/ui/auth/b.tsx": `import { Card } from "@spy4x/preact-ui/card"`,
    })
    expect(reached.libraryImports).toEqual([`@spy4x/preact-ui/card`])
    expect(reached.files).toContain(`libs/ui/auth/b.tsx`)
  })

  it(`ends on two files that import each other`, async () => {
    const reached = await follow({
      "apps/mpa/entry.tsx": `import "./other.ts"`,
      "apps/mpa/other.ts": `import "./entry.tsx"`,
    })
    expect(reached.files).toEqual([`apps/mpa/entry.tsx`, `apps/mpa/other.ts`])
  })

  it(`ignores an import that is not a TypeScript file`, async () => {
    const reached = await follow({
      "apps/mpa/entry.tsx": [`./a.md`, `./a.css`, `./a.svg`, `./a.ts?raw`, `preact`]
        .map((specifier) => `import "${specifier}"`).join(`\n`),
    })
    expect(reached.files).toEqual([`apps/mpa/entry.tsx`])
  })

  it(`names both files when an imported file does not exist`, async () => {
    await expect(follow({ "apps/mpa/entry.tsx": `import "./gone.ts"` })).rejects.toThrow(
      `apps/mpa/entry.tsx imports apps/mpa/gone.ts, which cannot be read`,
    )
  })

  it(`reads no import from a comment or a string`, async () => {
    const reached = await follow({
      "apps/mpa/entry.tsx": [
        `// import "@spy4x/preact-ui/comment"`,
        `/* export * from "./comment.ts" */`,
        `export const code = \``,
        `import "@spy4x/preact-ui/string"`,
        `\``,
        `export const page = <code>import "./text.ts"</code>`,
      ].join(`\n`),
    })
    expect(reached).toEqual({ files: [`apps/mpa/entry.tsx`], libraryImports: [] })
  })
})

/** The reached `libs/ui` files of the real website, as paths from `libs/ui`. */
async function reachedScreens(): Promise<string[]> {
  const { files } = await websiteImports(ROOT, (path) => readFile(path, `utf8`))
  return files.filter((file) => file.startsWith(`libs/ui/`))
    .map((file) => file.slice(`libs/ui/`.length))
}

describe(`the website's imports`, () => {
  it(`start at the islands a glob loads, and at no test`, async () => {
    const { files } = await websiteImports(ROOT, (path) => readFile(path, `utf8`))
    for (const island of await readdir(`${ROOT}libs/ui/blog/islands`)) {
      expect(files).toContain(`libs/ui/blog/islands/${island}`)
    }
    expect(files.filter((file) => /\.test\.tsx?$|\/(lighthouse|screenshots)\//.test(file)))
      .toEqual([])
  })

  it(`are the files ${SHEET} scans, no more and no less`, async () => {
    const sheet = await readFile(`${ROOT}${SHEET}`, `utf8`)
    const listed = [...sheet.matchAll(/^@source "(.+)";$/gm)].map((match) => match[1])
    const reached = await reachedScreens()
    const problems = [
      ...reached.filter((file) => !listed.includes(file))
        .map((file) => `add @source "${file}"; to ${SHEET}: the website imports it`),
      ...listed.filter((file) => !reached.includes(file))
        .map((file) => `remove @source "${file}"; from ${SHEET}: the website does not import it`),
    ]
    expect(problems).toEqual([])
  })
})
