import { HttpError } from "@spy4x/preact-server"
import { blogSlugProblem } from "@domain/blog"
import { define } from "../../../utils.ts"

/**
 * The thumbnail poster for a published blog post video (`/blog/video-thumbnails/<slug>`),
 * proxied from the API's `/api/blog/posts/:slug/video-thumbnail` so the website serves it from
 * its own host with `nosniff` and no YouTube request before play.
 */
export const handler = define.handlers({
  async GET(ctx) {
    const slug = ctx.params.slug ?? ``
    if (blogSlugProblem(slug) !== null) throw new HttpError(404)
    const answer = await ctx.state.api.file(
      `/api/blog/posts/${encodeURIComponent(slug)}/video-thumbnail`,
    )
    if (answer.status === 404) throw new HttpError(404)
    if (answer.bytes === null || !/^image\/(jpeg|png)$/.test(answer.type ?? ``)) {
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
