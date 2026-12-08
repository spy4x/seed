/// <reference lib="deno.ns" />
/**
 * Holds `infra/deploy/include.txt` in step with `.dockerignore`. `deno task deploy` copies to the
 * server only what the include list names, and the server builds every image from what
 * `.dockerignore` lets in, so a file let into the build context but never copied breaks the build
 * on the server, and nowhere else.
 */

import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"
import { isIgnored } from "./dockerignore.test.ts"

const ROOT = fromFileUrl(new URL("../", import.meta.url))

/**
 * Whether the deploy's rsync filter chain (`--include-from=infra/deploy/include.txt` then
 * `--exclude=*`, in `infra/scripts/deploy.ts`) sends `path`, a file relative to the repository
 * root. The excludes before the list only keep env files and the private key back, so they are left
 * out. rsync never descends into a folder no rule includes, so each folder above the file
 * (`a/`, `a/b/`) must match a line too.
 *
 * A line follows rsync's matcher: a trailing `/` matches only a folder, `dir/***` matches `dir` and
 * everything below it, `*` stays inside one segment, `**` crosses segments, `?` is one character.
 * A line with no inner `/` and no `**` matches the last segment at any depth. Any other line
 * matches the whole path; a leading `/` anchors it at the root, and without one it may also match
 * any trailing part that starts after a `/`.
 */
export function rsyncSends(includeLines: string[], path: string): boolean {
  const rules = includeLines.map((line) => line.trim()).filter((line) =>
    line && !line.startsWith("#")
  ).map(rsyncRule)
  const parts = path.split("/")
  return parts.every((_, i) => {
    const candidate = parts.slice(0, i + 1).join("/")
    const isDir = i < parts.length - 1
    return rules.some((rule) => (isDir || !rule.dirOnly) && rule.test(candidate))
  })
}

const WILDCARDS: Record<string, string> = { "**": ".*", "*": "[^/]*", "?": "[^/]" }

function rsyncRule(line: string): { dirOnly: boolean; test: (path: string) => boolean } {
  const dirOnly = line.endsWith("/")
  const anchored = line.startsWith("/")
  let pattern = line.replace(/^\//, "").replace(/\/$/, "")
  const tree = pattern.endsWith("/***")
  if (tree) pattern = pattern.slice(0, -4)
  const wholePath = anchored || pattern.includes("/") || pattern.includes("**") || tree
  const body = pattern.replace(
    /\*\*|[*?]|[^*?]+/g,
    (token) => WILDCARDS[token] ?? token.replace(/[.+^${}()|[\]\\]/g, "\\$&"),
  )
  const regex = new RegExp(`^${anchored ? "" : "(?:.*/)?"}${body}${tree ? "(?:/.*)?" : ""}$`)
  return {
    dirOnly,
    test: (path) => regex.test(wholePath ? path : path.slice(path.lastIndexOf("/") + 1)),
  }
}

/**
 * Every file under `path` that `.dockerignore` lets into the build context. A folder counts as
 * ignored when a file directly inside it would be: the first rule ignores every folder's own path,
 * and Docker still reads the files an exception lets in below it; that skips `node_modules`, `build`, `infra/envs` and the like.
 */
async function contextFiles(rules: string, path: string): Promise<string[]> {
  if (!(await Deno.stat(`${ROOT}${path}`)).isDirectory) return isIgnored(rules, path) ? [] : [path]
  if (isIgnored(rules, `${path}/file`)) return []
  const files: string[] = []
  for await (const entry of Deno.readDir(`${ROOT}${path}`)) {
    files.push(...await contextFiles(rules, `${path}/${entry.name}`))
  }
  return files
}

Deno.test("reads an include line the way rsync does", () => {
  const cases: [lines: string[], path: string, sent: boolean][] = [
    [["docs/"], "docs/x.md", false],
    [["docs/x.md"], "docs/x.md", false],
    [["docs/", "docs/x.md"], "docs/x.md", true],
    [["docs/", "README.md"], "docs/README.md", true],
    [["docs/", "/README.md"], "docs/README.md", false],
    [["/README.md"], "README.md", true],
    [["README.md/"], "README.md", false],
    [["apps/***"], "apps/a/b.ts", true],
    [["apps/***"], "apps", true],
    [["libs/", "apps/***"], "libs/apps/b.ts", true],
    [["libs/", "/apps/***"], "libs/apps/b.ts", false],
    [["e2e/", "e2e/*.e2e.ts"], "e2e/a.e2e.ts", true],
    [["e2e/", "e2e/*.e2e.ts"], "e2e/a.ts", false],
    [["e2e/", "e2e/sub/", "e2e/*.e2e.ts"], "e2e/sub/a.e2e.ts", false],
    [["e2e/", "e2e/sub/", "e2e/**.ts"], "e2e/sub/a.ts", true],
    [["*/", "demo/x.webm"], "media/demo/x.webm", true],
    [["*/", "/demo/x.webm"], "media/demo/x.webm", false],
    [["docs/", "docs/?.md"], "docs/a.md", true],
    [["docs/", "docs/?.md"], "docs/ab.md", false],
    [["# docs/", "", "docs/***"], "docs/a.md", true],
  ]
  for (const [lines, path, sent] of cases) {
    expect({ lines, path, sent: rsyncSends(lines, path) }).toEqual({ lines, path, sent })
  }
})

Deno.test("deploys every file the build context lets in", async () => {
  const rules = await Deno.readTextFile(`${ROOT}.dockerignore`)
  const include = (await Deno.readTextFile(`${ROOT}infra/deploy/include.txt`)).split("\n")
  // Each exception is a path or a path/** (tests/dockerignore.test.ts holds it to that).
  const roots = rules.split("\n").map((line) => line.trim()).filter((line) => line.startsWith("!"))
    .map((line) => line.slice(1).trim().replace(/\/\*\*$/, ""))
  const files = (await Promise.all(roots.map((root) => contextFiles(rules, root)))).flat()
  expect(files.length).toBeGreaterThan(100)
  expect(files.filter((path) => !rsyncSends(include, path))).toEqual([])
})
