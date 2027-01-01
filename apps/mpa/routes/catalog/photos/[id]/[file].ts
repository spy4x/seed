import { imageProxyHandler } from "../../../../image-proxy.ts"

/** A stored width's file name, as the API names them: `960.webp`, `480.avif`. */
const WIDTH_FILE = /^[1-9][0-9]{0,4}\.(avif|webp)$/

/**
 * One width of a published catalog photo (`/catalog/photos/<id>/<file>`), from the API's
 * `/api/catalog/photos/:id/:file`. The website serves it from its own host: the API's answers may
 * be read by its own origin only, and the website's pages load images from theirs. The bytes,
 * their type and the API's cache rule pass on; anything the API does not answer with a photo is
 * the 404 page, or the error page for an API that cannot be reached.
 */
export const handler = imageProxyHandler({
  filePattern: WIDTH_FILE,
  apiPrefix: `/api/catalog/photos`,
})
