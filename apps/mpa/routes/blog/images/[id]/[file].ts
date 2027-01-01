import { BLOG_IMAGE_FILE_PATTERN } from "@domain/blog"
import { imageProxyHandler } from "../../../../image-proxy.ts"

/**
 * One width of an image uploaded from the blog editor (`/blog/images/<id>/<file>`), from the API's
 * `/api/blog/images/:id/:file`: `widest.webp`, the address a post's body names, or an exact width
 * such as `960.webp`. The website serves it from its own host, as it does a catalog photo: the
 * API's answers may be read by its own origin only. The bytes, their type and the API's cache rule
 * pass on; anything the API does not answer with an image is the 404 page, or the error page for an
 * API that cannot be reached.
 */
export const handler = imageProxyHandler({
  filePattern: BLOG_IMAGE_FILE_PATTERN,
  apiPrefix: `/api/blog/images`,
})
