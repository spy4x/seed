import { Hono, type MiddlewareHandler } from "hono"
import { isUuid } from "@spy4x/platform/universal/uuid"
import type { FeedbackFields } from "@domain/feedback"
import type { ShownPicture } from "@server/auth/profile-pictures.ts"
import { errorResponse } from "../services/error-response.ts"
import { PICTURE_NOT_FOUND, pictureBody } from "./pictures.ts"

/**
 * Public testimonials, mounted at `/api/testimonials`. Read approved quotes afresh so withdrawing
 * approval takes effect on the next request: `GET /pictures/:pictureId` answers the bytes of a
 * picture only while a listed quote shows it, and the same 404 for every other case.
 */
export function createPublicTestimonialsRoute(
  list: () => Promise<Pick<FeedbackFields, `message` | `quoteName` | `quotePictureId`>[]>,
  limit: MiddlewareHandler,
  pictures: {
    picture: (pictureId: string) => Promise<ShownPicture | null>
    readFile: (key: string) => Promise<Uint8Array | null>
  },
): Hono {
  return new Hono().get(`/`, limit, async (c) => {
    const rows = await list()
    c.header(`Cache-Control`, `no-store`)
    return c.json(rows.map(({ message, quoteName, quotePictureId }) => ({
      message,
      quoteName,
      quotePictureId,
    })))
  }).get(`/pictures/:pictureId`, limit, async (c) => {
    // Lowered first: `isUuid` refuses upper case.
    const id = c.req.param(`pictureId`).toLowerCase()
    const shown = isUuid(id) && (await list()).some((row) => row.quotePictureId === id)
    const picture = shown ? await pictures.picture(id) : null
    const bytes = picture && await pictures.readFile(picture.objectKey)
    if (!picture || !bytes) {
      c.header(`Cache-Control`, `no-store`)
      return errorResponse(c, `not_found`, { message: PICTURE_NOT_FOUND })
    }
    const response = pictureBody(picture, bytes)
    response.headers.set(`cache-control`, `no-store`)
    return response
  })
}
