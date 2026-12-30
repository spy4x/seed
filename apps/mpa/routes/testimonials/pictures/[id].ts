import { HttpError } from "@spy4x/preact-server"
import { isUuid } from "@spy4x/platform/universal/uuid"
import { PICTURE_TYPES } from "@domain/identity"
import { define } from "../../../utils.ts"

/**
 * A quoted person's picture (`/testimonials/pictures/<id>`), from the API's
 * `/api/testimonials/pictures/:pictureId`, which answers only while a listed quote shows it. The
 * website serves it from its own host, as its pages load images from nowhere else, and never lets
 * it be stored, so a withdrawn picture is not kept.
 */
export const handler = define.handlers({
  async GET(ctx) {
    const id = (ctx.params.id ?? ``).toLowerCase()
    if (!isUuid(id)) throw new HttpError(404)
    const answer = await ctx.state.api.file(`/api/testimonials/pictures/${id}`)
    if (answer.status === 404) throw new HttpError(404)
    // Only an image type leaves, so nothing the API answers can be served as a page of this site.
    const type = answer.type ?? ``
    if (answer.bytes === null || !(PICTURE_TYPES as readonly string[]).includes(type)) {
      throw new HttpError(answer.status === 429 ? 429 : 502)
    }
    return new Response(answer.bytes as Uint8Array<ArrayBuffer>, {
      headers: {
        "content-type": type,
        "x-content-type-options": `nosniff`,
        "cache-control": `no-store`,
      },
    })
  },
})
