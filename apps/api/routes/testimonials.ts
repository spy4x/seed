import { Hono, type MiddlewareHandler } from "hono"
import type { FeedbackFields } from "@domain/feedback"

/** Read approved quotes afresh so withdrawing approval takes effect on the next request. */
export function createPublicTestimonialsRoute(
  list: () => Promise<Pick<FeedbackFields, `message` | `quoteName` | `quotePictureId`>[]>,
  limit: MiddlewareHandler,
): Hono {
  return new Hono().get(`/`, limit, async (c) => {
    const rows = await list()
    c.header(`Cache-Control`, `no-store`)
    return c.json(rows.map(({ message, quoteName, quotePictureId }) => ({
      message,
      quoteName,
      quotePictureId,
    })))
  })
}
