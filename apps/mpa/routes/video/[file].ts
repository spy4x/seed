import { HttpError } from "@spy4x/preact-server"
import { LOOP_FILES } from "../../loops.ts"
import { define } from "../../utils.ts"
import { videoFiles, type VideoFolder } from "../../video-files.ts"

/**
 * `apps/mpa/media/video/`: the admin panel video and the feature loops. Its paths are seen from
 * where this module runs: the source (`routes/video/`), or the build, which bundles it into
 * `dist/server/assets/`.
 */
const SITE: VideoFolder = {
  name: `apps/mpa/media/video/`,
  paths: [`../../media/video/`, `../../../media/video/`],
}

/**
 * `media/demo/` at the repository root: the README's demo video, which the home page plays too.
 * Its one copy stays there (`.dockerignore` lets in only its two files).
 */
const DEMO: VideoFolder = {
  name: `media/demo/`,
  paths: [`../../../../media/demo/`, `../../../../../media/demo/`],
}

/** The files this route serves, by name, and their folder; any other name is a 404. */
export const VIDEO_FILES: Readonly<Record<string, VideoFolder>> = Object.fromEntries([
  ...[`admin-panel.webm`, `admin-panel.mp4`, ...LOOP_FILES].map((name) => [name, SITE]),
  ...[`demo.webm`, `demo.mp4`].map((name) => [name, DEMO]),
])

const serve = videoFiles(VIDEO_FILES, import.meta.url)

/**
 * The website's videos. The server's static files (`@spy4x/preact-server`) ignore `Range`, and
 * Safari plays a video only from a server that answers byte ranges with 206; `serveFile` does, with
 * `ETag` and `If-None-Match`.
 */
export const handler = define.handlers({
  async GET(ctx) {
    const response = await serve(ctx.req, ctx.params.file)
    if (!response) throw new HttpError(404)
    return response
  },
})
