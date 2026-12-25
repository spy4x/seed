/// <reference lib="deno.ns" />
/**
 * No screen in `libs/ui` draws a plain arrow character in code: a text arrow keeps pointing the
 * same way when the page is mirrored for Arabic, an icon from `@spy4x/preact-icons` flips. Comments
 * may name arrows. Translation catalogs (`i18n/`) are not walked.
 */

import { relative } from "@std/path"
import { walk } from "@std/fs/walk"
import { SKIPPED_PATHS } from "../infra/scripts/skipped-paths.ts"

const root = new URL("../", import.meta.url)
const ARROWS = /[→←⟶⟵⇒⇐]/

/** `line` without a `//` comment at its end; a `//` inside a string stays, as in `https://`. */
function code(line: string): string {
  return line.replace(/(^|[^:"'`\\])\/\/.*$/, `$1`)
}

Deno.test("no libs/ui code draws a plain arrow character", async () => {
  const found: string[] = []
  let files = 0
  let sawAuthScreen = false
  for await (
    const entry of walk(new URL("libs/ui/", root).pathname, {
      exts: [".ts", ".tsx"],
      includeDirs: false,
      skip: [...SKIPPED_PATHS, /\.test\.tsx?$/],
    })
  ) {
    files++
    const path = relative(root.pathname, entry.path)
    if (path === `libs/ui/auth/auth-screen.tsx`) sawAuthScreen = true
    let inBlock = false
    const lines = (await Deno.readTextFile(entry.path)).split(`\n`)
    lines.forEach((raw, index) => {
      let line = raw
      if (inBlock) {
        const end = line.indexOf(`*/`)
        if (end < 0) return
        inBlock = false
        line = line.slice(end + 2)
      }
      for (let start = line.indexOf(`/*`); start >= 0; start = line.indexOf(`/*`)) {
        const end = line.indexOf(`*/`, start + 2)
        if (end < 0) {
          inBlock = true
          line = line.slice(0, start)
          break
        }
        line = line.slice(0, start) + line.slice(end + 2)
      }
      if (ARROWS.test(code(line))) found.push(`${path}:${index + 1}: ${raw.trim()}`)
    })
  }
  if (files === 0 || !sawAuthScreen) {
    throw new Error(`The walk of libs/ui found no files or lost auth-screen.tsx.`)
  }
  if (found.length > 0) {
    throw new Error(
      `A plain arrow character in libs/ui code points the same way in a mirrored (Arabic) ` +
        `page. Use an icon from @spy4x/preact-icons (such as IconArrowRight, as ` +
        `admin/job-detail.tsx does), which the right-to-left layout mirrors; a text arrow, if ` +
        `one is wanted, belongs in the translation catalog. Found:\n${found.join(`\n`)}`,
    )
  }
})
