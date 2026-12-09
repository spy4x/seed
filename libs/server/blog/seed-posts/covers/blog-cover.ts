/**
 * Makes the cover of one of Seed's blog posts: `deno task blog:cover <slug> <scene>`. It asks the
 * Antigravity CLI (`agy`) for one picture in the house style below plus the scene, and writes
 * `<slug>.webp` (1600×900), `<slug>-960.webp` (960×540, for phones) and `<slug>-640.webp`
 * (640×360, for the post list) beside this file.
 * `agy` must be installed and signed in. How to use it and the alt text of every cover: README.md.
 */
import { fromFileUrl } from "@std/path"
import type { FileSystemPort, RunCommandResult } from "@spy4x/platform/server"
import { processArgs, runCommand, runtimeFileSystem } from "@spy4x/platform/server"

/** What every cover looks like, so the set reads as one. The scene is added after it. */
export const HOUSE_STYLE = [
  `An editorial illustration for the blog of Seed, a free software starter kit.`,
  `Style: flat vector shapes in a gentle isometric perspective, clean geometric forms, soft`,
  `paper grain, subtle soft shadows, generous empty space, calm and modern, like the cover art`,
  `of a premium technology magazine. One clear subject, slightly right of centre, in a wide`,
  `16:9 framing, with nothing important near the top or bottom edge.`,
  `Palette: one accent hue, deep violet (#59168B), with its lighter lavender tints, on a calm`,
  `muted lavender-grey background, plus warm neutral greys and charcoal. No other saturated`,
  `colour.`,
  `Never: text, letters, numbers, words, labels, signs, logos, brand marks, code, screenshots,`,
  `user-interface mockups, people, faces, hands, cartoon characters, memes, photorealism.`,
].join(` `)

/** The full prompt for one cover: the house style, then the post's scene. */
export function coverPrompt(scene: string): string {
  return `${HOUSE_STYLE}\n\nScene: ${scene.trim()}`
}

/** What `agy` is told: generate the prompt with its image tool and save the file unchanged at `path`. */
export function agyRequest(scene: string, path: string): string {
  return [
    `Generate one image with your image generation tool, aspect ratio 16:9, using exactly the`,
    `prompt between the lines and nothing added.\n\n---\n${coverPrompt(scene)}\n---\n\n`,
    `Save the generated file, unconverted and unscaled, at exactly this path: ${path}`,
    `Do nothing else.`,
  ].join(` `)
}

/** What a run needs from the outside world, so a test can stand in for each part. */
export interface CoverDeps {
  fs: FileSystemPort
  run: (command: readonly string[]) => Promise<RunCommandResult>
  /** The folder the covers are written to. */
  dir: string
}

/** Thrown for a run that cannot make a cover: bad input, or a failed `agy` or `magick` run. */
export class CoverError extends Error {}

/**
 * Generates the cover of `slug` from `scene` and writes the three WebP files into `deps.dir`.
 * Answers their paths. `agy` saves its picture to a temporary file in the same folder, removed at
 * the end.
 */
export async function makeCover(slug: string, scene: string, deps: CoverDeps): Promise<string[]> {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
    throw new CoverError(`The slug must be lowercase words joined by hyphens: ${slug}`)
  }
  if (!scene.trim()) throw new CoverError(`Describe the scene after the slug.`)

  const source = `${deps.dir}/.${slug}.source.jpg`
  const outputs = [
    [`${slug}.webp`, `1600x900`],
    [`${slug}-960.webp`, `960x540`],
    [`${slug}-640.webp`, `640x360`],
  ]
  try {
    // Antigravity's image tool answers 1344x756 at 16:9 and takes no size, so magick enlarges it.
    const agy = await deps.run([
      `agy`,
      `-p`,
      agyRequest(scene, source),
      `--dangerously-skip-permissions`,
    ])
    if (!agy.success) throw new CoverError(`agy failed: ${agy.stderr || agy.stdout}`)
    if (!await deps.fs.exists(source)) throw new CoverError(`agy saved no image: ${agy.stdout}`)
    for (const [name, size] of outputs) {
      // Fill the size, crop the overflow from the middle, drop all metadata.
      const result = await deps.run([
        `magick`,
        source,
        `-resize`,
        `${size}^`,
        `-gravity`,
        `center`,
        `-extent`,
        size,
        `-strip`,
        `-quality`,
        `80`,
        `${deps.dir}/${name}`,
      ])
      if (!result.success) throw new CoverError(`magick failed for ${name}: ${result.stderr}`)
    }
  } finally {
    await deps.fs.remove(source)
  }
  return outputs.map(([name]) => `${deps.dir}/${name}`)
}

// `import.meta.main` is set on Deno, Bun and Node 24; this library's types leave it out.
if ((import.meta as ImportMeta & { main?: boolean }).main) {
  const [slug = ``, ...scene] = processArgs()
  const written = await makeCover(slug, scene.join(` `), {
    fs: runtimeFileSystem,
    // An agy run takes a minute or two.
    run: (command) => runCommand(command, { signal: AbortSignal.timeout(300_000) }),
    dir: fromFileUrl(new URL(`.`, import.meta.url)).replace(/\/$/, ``),
  })
  console.log(written.join(`\n`))
}
