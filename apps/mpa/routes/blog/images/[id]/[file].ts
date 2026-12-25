import { HttpError } from "@spy4x/preact-server"
import { isUuid } from "@spy4x/platform/universal/uuid"
import { BLOG_IMAGE_FILE_PATTERN } from "@domain/blog"
import { define } from "../../../../utils.ts"

/**
 * One width of an image uploaded from the blog editor (`/blog/images/<id>/<file>`), from the API's
 * `/api/blog/images/:id/:file`: `widest.webp`, the address a post's body names, or an exact width
 * such as `960.webp`. The website serves it from its own host, as it does a catalog photo: the
 * API's answers may be read by its own origin only. The bytes, their type and the API's cache rule
 * pass on; anything the API does not answer with an image is the 404 page, or the error page for an
 * API that cannot be reached.
 */
export const handler = define.handlers({
  async GET(ctx) {
    const id = ctx.params.id ?? ``
    const file = ctx.params.file ?? ``
    if (!isUuid(id) || !BLOG_IMAGE_FILE_PATTERN.test(file)) throw new HttpError(404)
    const answer = await ctx.state.api.file(`/api/blog/images/${id.toLowerCase()}/${file}`)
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
