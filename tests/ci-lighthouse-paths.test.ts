/// <reference lib="deno.ns" />
/**
 * Holds the path list that decides whether a pull request runs the `lighthouse` step
 * (`&lighthouse_paths` in `.woodpecker/ci-browser.yml`). A file the built website or the Lighthouse
 * run reads that no entry matches lets a regression merge unmeasured; an entry no file needs, or
 * one that matches no tracked file, is a typo or a leftover.
 */

import { expect } from "@std/expect"
import { fromFileUrl, globToRegExp } from "@std/path"
import { parse } from "@std/yaml"
import type { Step } from "./woodpecker-when.ts"

const ROOT = fromFileUrl(new URL("../", import.meta.url))

/** Files outside the module graph that still decide what the build produces or whether it runs. */
const BUILD_FILES = [
  `deno.jsonc`,
  `deno.lock`,
  `linked.txt`,
  `package.json`,
  `.woodpecker/ci-browser.yml`,
]

/** What `git ls-files` lists, one path per line. */
async function tracked(): Promise<string[]> {
  const { stdout } = await new Deno.Command(`git`, { args: [`ls-files`], cwd: ROOT }).output()
  return new TextDecoder().decode(stdout).split(`\n`).filter(Boolean)
}

/** The entries of `&lighthouse_paths`, read from the `lighthouse` step's first condition. */
async function lighthousePaths(): Promise<string[]> {
  const workflow = parse(await Deno.readTextFile(`${ROOT}.woodpecker/ci-browser.yml`)) as {
    steps: Record<string, Step>
  }
  const [condition] = [workflow.steps.lighthouse.when].flat()
  return [condition!.path as string[]].flat()
}

/**
 * The repository files the served website and the Lighthouse run load. The roots are the site's
 * entries, every route and island (`main.ts` loads them with `import.meta.glob`, which
 * `deno info` cannot see) and the run's own scripts; `deno info` lists each root's local modules.
 * Not every `apps/mpa` module: the screenshot and video scripts import fixtures the build never
 * serves.
 */
async function websiteFiles(files: string[]): Promise<string[]> {
  const roots = files.filter((file) =>
    [`apps/mpa/main.ts`, `apps/mpa/client.ts`, `apps/mpa/start.ts`].includes(file) ||
    /^apps\/mpa\/lighthouse\/(blog-api|measure|quick|quiet)\.ts$/.test(file) ||
    /^apps\/mpa\/(routes|islands)\/.*\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file)
  )
  expect(roots.length).toBeGreaterThan(10)
  const graphs = await Promise.all(roots.map(async (root) => {
    const { code, stdout, stderr } = await new Deno.Command(`deno`, {
      args: [`info`, `--json`, root],
      cwd: ROOT,
    }).output()
    if (code !== 0) throw new Error(`deno info ${root}: ${new TextDecoder().decode(stderr)}`)
    const { modules } = JSON.parse(new TextDecoder().decode(stdout)) as {
      modules: { specifier: string }[]
    }
    return modules.map(({ specifier }) => specifier)
      .filter((specifier) => specifier.startsWith(`file://${ROOT}`))
      .map((specifier) => fromFileUrl(specifier).slice(ROOT.length))
      .filter((path) => !path.startsWith(`vendor/`))
  }))
  return [...new Set(graphs.flat())]
}

const matches = (entry: string, file: string) => globToRegExp(entry, { globstar: true }).test(file)

Deno.test("every file the website and the Lighthouse run load matches an entry of the Lighthouse path list", async () => {
  const entries = await lighthousePaths()
  const needed = [...await websiteFiles(await tracked()), ...BUILD_FILES]
  const unlisted = needed.filter((file) => !entries.some((entry) => matches(entry, file)))
  expect(
    unlisted,
    `Add these files to &lighthouse_paths in .woodpecker/ci-browser.yml, so a pull request that changes one runs Lighthouse`,
  ).toEqual([])
})

Deno.test("every entry of the Lighthouse path list is the only match of a file the website loads", async () => {
  const entries = await lighthousePaths()
  const needed = [...await websiteFiles(await tracked()), ...BUILD_FILES]
  const unneeded = entries.filter((entry, index) =>
    !needed.some((file) =>
      matches(entry, file) && !entries.some((other, i) => i !== index && matches(other, file))
    )
  )
  expect(
    unneeded,
    `Remove these entries from &lighthouse_paths in .woodpecker/ci-browser.yml: no file the website loads needs them, or another entry covers them`,
  ).toEqual([])
})

Deno.test("every entry of the Lighthouse path list matches a tracked file", async () => {
  const files = [...await tracked(), `linked.txt`] // Only present on a linked pull request.
  const entries = await lighthousePaths()
  const dead = entries.filter((entry) => !files.some((file) => matches(entry, file)))
  expect(
    dead,
    `Remove or fix these entries of &lighthouse_paths in .woodpecker/ci-browser.yml: they match no tracked file`,
  ).toEqual([])
})
