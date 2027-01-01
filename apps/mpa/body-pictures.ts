import { imageSize } from "@spy4x/platform/universal/image-size"
import { runtimeFileSystem } from "@spy4x/platform/server/runtime-fs"
import { fromFileUrl } from "@std/path"

/**
 * The size of the pictures a post's body names under `/shots/`, so the browser reserves their
 * room before they load and the text under one does not jump.
 *
 * @module
 */

/** A picture's size in pixels. */
export interface PictureSize {
  width: number
  height: number
}

/** A file name this module sizes: a slug and an extension, so it never holds a path. */
const FILE_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*\.(?:webp|png|svg)$/

/** One `<img …>` tag: no `<` or `>` inside, so a tag that never closes does not match. */
const IMG = /<img\b[^<>]*>/g

/** The file name of an `<img>` whose `src` is exactly `/shots/<name>`. */
const SHOT_SRC = /\ssrc="\/shots\/([^"/]+)"/

/** An `<img>` that has its own size, which stays. */
const OWN_SIZE = /\s(?:width|height)=/

/**
 * `html` with `width` and `height` added to each `<img src="/shots/<name>">` that `sizeOf` knows
 * and that has neither. An external address, another path, an unknown file and a tag that never
 * closes stay as they are. The patterns have no nested repetition, so the work is linear in the
 * length of `html`.
 */
export function sizePictures(
  html: string,
  sizeOf: (name: string) => PictureSize | undefined,
): string {
  return html.replace(IMG, (tag) => {
    const name = SHOT_SRC.exec(tag)?.[1]
    const size = name && FILE_NAME.test(name) ? sizeOf(name) : undefined
    if (!size || OWN_SIZE.test(tag)) return tag
    return tag.replace(/\/?>$/, ` width="${size.width}" height="${size.height}"$&`)
  })
}

/** The most bytes of a picture's head that {@link imageSize} needs (an SVG's, the longest). */
const HEAD_BYTES = 4096

/**
 * A lookup of the sizes of the pictures in the first of `paths` (seen from `base`) that exists,
 * read on the first call and kept. A name the folder does not list is never turned into a path.
 * When no folder exists, the server logs one warning and every picture stays unsized. A picture
 * that cannot be read stays unsized with one warning, and a scan with any such failure (or one
 * that cannot list the folder, which leaves all pictures unsized) is not kept: the next call scans
 * again. The lookup never rejects, so a post page still renders.
 */
export function shotSizes(
  paths: readonly string[],
  base: string,
): () => Promise<(name: string) => PictureSize | undefined> {
  let sizes: Promise<{ found: Map<string, PictureSize>; clean: boolean }> | undefined

  async function read(): Promise<{ found: Map<string, PictureSize>; clean: boolean }> {
    const found = new Map<string, PictureSize>()
    let clean = true
    const warn = (what: string, error: unknown) => {
      clean = false
      console.warn(`${what}: ${error instanceof Error ? error.message : error}`)
    }
    try {
      for (const path of paths) {
        const dir = fromFileUrl(new URL(path, base))
        if (!await runtimeFileSystem.exists(dir)) continue
        for (const entry of await runtimeFileSystem.readDir(dir)) {
          if (!entry.isFile || !FILE_NAME.test(entry.name)) continue
          try {
            const head = await runtimeFileSystem.readBytes?.(`${dir}${entry.name}`, {
              offset: 0,
              length: HEAD_BYTES,
            })
            const size = head && imageSize(head)
            if (size) found.set(entry.name, size)
          } catch (error) {
            warn(`apps/mpa/static/shots/${entry.name} is unreadable, left unsized`, error)
          }
        }
        return { found, clean }
      }
    } catch (error) {
      warn(`apps/mpa/static/shots/ cannot be scanned, pictures stay unsized`, error)
      return { found: new Map(), clean }
    }
    console.warn(`apps/mpa/static/shots/ is missing: a post's pictures stay unsized`)
    return { found, clean }
  }

  return async () => {
    const scan = sizes ??= read()
    const { found, clean } = await scan
    if (!clean && sizes === scan) sizes = undefined
    return (name) => found.get(name)
  }
}

/** The sizes of `apps/mpa/static/shots/`, seen from the source and from the build's chunks. */
export const postShotSizes = shotSizes([`./static/shots/`, `../../client/shots/`], import.meta.url)
