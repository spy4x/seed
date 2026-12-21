import { runtimeFileSystem } from "@spy4x/platform/server/runtime-fs"
import { serveFile } from "@spy4x/server/static"
import { fromFileUrl } from "@std/path"

/** A folder of videos: where it may be, relative to the caller's module, and its name for the log. */
export interface VideoFolder {
  name: string
  paths: readonly string[]
}

/**
 * A week in caches, then a check against the file's ETag, so a re-recorded video reaches visitors
 * within days without a new name.
 */
const CACHE_CONTROL = `public, max-age=604800, must-revalidate`

/**
 * Serves `files` (a file name and its folder; any other name gets `undefined`). Each folder is
 * looked for, among its `paths` resolved against `base`, on the first request for one of its
 * files. A product that deletes a folder still gets a website: that folder's files answer
 * `undefined` (a 404), and the server logs one warning for it.
 */
export function videoFiles(
  files: Readonly<Record<string, VideoFolder>>,
  base: string,
): (req: Request, name: string) => Promise<Response | undefined> {
  const found = new Map<VideoFolder, Promise<URL | undefined>>()

  async function locate(folder: VideoFolder): Promise<URL | undefined> {
    for (const path of folder.paths) {
      const url = new URL(path, base)
      if ((await runtimeFileSystem.stat?.(fromFileUrl(url)))?.isDirectory) return url
    }
    console.warn(`${folder.name} is missing: its videos answer 404`)
  }

  return async (req, name) => {
    const folder = Object.hasOwn(files, name) ? files[name] : undefined
    if (!folder) return
    if (!found.has(folder)) found.set(folder, locate(folder))
    const dir = await found.get(folder)
    if (!dir) return
    return await serveFile(req, fromFileUrl(new URL(name, dir)), { cacheControl: CACHE_CONTROL })
  }
}
