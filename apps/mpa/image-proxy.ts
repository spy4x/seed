import { HttpError } from "@spy4x/preact-server"
import { isUuid } from "@spy4x/platform/universal/uuid"
import { define } from "./utils.ts"

/** Options for proxying validated image files from the API through the MPA host. */
export interface ImageProxyOptions {
  filePattern: RegExp
  apiPrefix: `/api/${string}`
}

/**
 * Creates a GET handler that proxies an image from `${apiPrefix}/<id>/<file>` on the API.
 * Rejects non-UUID ids and filenames outside `filePattern` before calling the API, only passes
 * through `image/avif` or `image/webp` bytes (429 stays 429; anything else becomes 502), and
 * always sets `x-content-type-options: nosniff`.
 */
export function imageProxyHandler({ filePattern, apiPrefix }: ImageProxyOptions) {
  return define.handlers({
    async GET(ctx) {
      const id = ctx.params.id ?? ``
      const file = ctx.params.file ?? ``
      if (!isUuid(id) || !filePattern.test(file)) throw new HttpError(404)
      const answer = await ctx.state.api.file(`${apiPrefix}/${id.toLowerCase()}/${file}`)
      if (answer.status === 404) throw new HttpError(404)
      // Only an image type leaves, so nothing the API answers can be served as a page of this site.
      if (answer.bytes === null || !/^image\/(avif|webp)$/.test(answer.type ?? ``)) {
        throw new HttpError(answer.status === 429 ? 429 : 502)
      }
      return new Response(answer.bytes as Uint8Array<ArrayBuffer>, {
        headers: {
          "content-type": answer.type!,
          "x-content-type-options": `nosniff`,
          ...(answer.cacheControl ? { "cache-control": answer.cacheControl } : {}),
        },
      })
    },
  })
}
