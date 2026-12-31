/// <reference lib="deno.ns" />
/**
 * A product may delete the website's videos and the pictures of Seed's posts
 * (docs/start-a-product.md), and a `COPY` of a missing folder fails an image build. So the Node and
 * Bun images of the website collect the folders that exist under `served/` in one `RUN` of the
 * build stage, and the final stage copies that folder.
 *
 * These tests run that `RUN` with `sh` in a scratch folder that stands for `/app`, then do the
 * final stage's copies from the build.
 */

import { expect } from "@std/expect"
import { walk } from "@std/fs/walk"
import { fromFileUrl, relative } from "@std/path"
import { instructions } from "./dockerfile-instructions.ts"

const DOCKERFILES = ["apps/mpa/dockerfile.node", "apps/mpa/dockerfile.bun"]

/** One file of each folder a product may delete, nested in one of them. */
const OPTIONAL = {
  "apps/mpa/media/video": "admin/clip.webm",
  "media/demo": "demo.webm",
  "libs/server/blog/seed-posts/covers": "post.svg",
  "libs/server/blog/seed-posts/og": "post.jpg",
}
const FOLDERS = Object.keys(OPTIONAL) as (keyof typeof OPTIONAL)[]
const BUILD = "apps/mpa/dist/start.js"

const read = (path: string) =>
  Deno.readTextFile(fromFileUrl(new URL(`../${path}`, import.meta.url)))

const sh = (cwd: string, script: string, ...args: string[]) =>
  new Deno.Command("sh", { cwd, args: ["-c", script, "sh", ...args] }).output()

/** The script of the `RUN` that collects the folders, or a failure that says what to write. */
function collectingRun(path: string, dockerfile: string): string {
  const run = instructions(dockerfile)
    .find((line) => /^RUN\s/.test(line) && FOLDERS.every((folder) => line.includes(folder)))
  if (!run) {
    throw new Error(
      `A website image builds without any folder a product may delete, and ${path} has no RUN ` +
        `that names all of ${FOLDERS.join(", ")}: add one to the build stage that copies those ` +
        `that exist under served/, and copy /app/served in the final stage.`,
    )
  }
  return run.slice("RUN ".length)
}

/** Calls `body` with a scratch `/app` under `tests/` that holds the build and `present`. */
async function withApp(present: string[], body: (app: string) => Promise<void>): Promise<void> {
  const app = await Deno.makeTempDir({
    dir: fromFileUrl(new URL(".", import.meta.url)),
    prefix: ".scratch-",
  })
  try {
    const files = present.map((folder) => `${folder}/${OPTIONAL[folder as keyof typeof OPTIONAL]}`)
    for (const file of [BUILD, ...files]) {
      await Deno.mkdir(`${app}/${file.slice(0, file.lastIndexOf("/"))}`, { recursive: true })
      await Deno.writeTextFile(`${app}/${file}`, file)
    }
    await body(app)
  } finally {
    await Deno.remove(app, { recursive: true })
  }
}

/** The final image's files and folders after the build holds `present`. */
async function image(path: string, present: string[]): Promise<string[]> {
  const dockerfile = await read(path)
  const found: string[] = []
  await withApp(present, async (app) => {
    const collected = await sh(app, collectingRun(path, dockerfile))
    expect(new TextDecoder().decode(collected.stderr)).toBe("")
    expect(collected.code).toBe(0)
    await Deno.mkdir(`${app}/.image`)
    for (const line of instructions(dockerfile)) {
      const copy = /^COPY\s+--from=build\s+(?:--\S+\s+)*\/app\/(\S+)\s+(\S+)$/.exec(line)
      if (!copy) continue
      const [, source, target] = copy
      const copied = await sh(
        app,
        `mkdir -p ".image/$2" && cp -R "$1/." ".image/$2"`,
        source,
        target,
      )
      expect(copied.code, `${path} copies ${source}, which this build does not hold`).toBe(0)
    }
    for await (const entry of walk(`${app}/.image`)) {
      found.push(relative(`${app}/.image`, entry.path))
    }
  })
  return found.sort()
}

/** A file or folder path and every folder above it. */
const withParents = (path: string) =>
  path.split("/").map((_, index, parts) => parts.slice(0, index + 1).join("/"))

/** What an image holds when the build holds `present`: each file at its place in the repository. */
function expected(present: string[]): string[] {
  const files = present.map((folder) => `${folder}/${OPTIONAL[folder as keyof typeof OPTIONAL]}`)
  return [...new Set(["", ...[BUILD, ...files].flatMap(withParents)])].sort()
}

for (const path of DOCKERFILES) {
  Deno.test(`${path} builds without the folders a product may delete`, async () => {
    expect(await image(path, [])).toEqual(expected([]))
  })

  Deno.test(`${path} copies the other folders whole when one is missing, and not that one`, async () => {
    for (const missing of FOLDERS) {
      const present = FOLDERS.filter((folder) => folder !== missing)
      expect(await image(path, present), `without ${missing}`).toEqual(expected(present))
    }
  })

  Deno.test(`${path} copies all four folders, nested files included`, async () => {
    expect(await image(path, FOLDERS)).toEqual(expected(FOLDERS))
  })

  Deno.test(`${path} fails its build when a folder cannot be copied`, async () => {
    const run = collectingRun(path, await read(path))
    await withApp(FOLDERS, async (app) => {
      const covers = "libs/server/blog/seed-posts/covers"
      await Deno.chmod(`${app}/${covers}`, 0o000)
      try {
        expect((await sh(app, run)).code).not.toBe(0)
      } finally {
        await Deno.chmod(`${app}/${covers}`, 0o755)
        // `cp -a` gave its copy the same mode, which would stop the scratch folder's removal.
        await Deno.chmod(`${app}/served/${covers}`, 0o755).catch((error) => {
          if (!(error instanceof Deno.errors.NotFound)) throw error
        })
      }
    })
  })
}
