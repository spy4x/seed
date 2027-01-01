import { type Context, Hono, type MiddlewareHandler } from "hono"
import type postgres from "postgres"
import { isUuid } from "@spy4x/platform/universal/uuid"
import { PayloadTooLargeError, readBoundedBody, readContentLength } from "@spy4x/net/bounded-body"
import { matchesContentType, SNIFF_BYTES } from "@spy4x/server/storage"
import {
  BLOG_IMAGE_MAX_BYTES,
  BLOG_IMAGE_TYPES,
  BLOG_IMAGE_WIDEST_FILE,
  BlogImageError,
  type BlogImageErrorCode,
} from "@domain/blog"
import { addBlogImage, type BlogImageFile, readBlogImageFile } from "@server/blog/blog-images.ts"
import type { BlogActor } from "@server/blog/postgres-blog-repository.ts"
import type { ServerFiles } from "@server/files/files.ts"
import type { APIContext } from "../../_types.ts"
import type { OpenUploads } from "../../middlewares/open-uploads.ts"
import { codeForStatus, errorResponse } from "../../services/error-response.ts"

/** What the image routes call. */
export interface AdminBlogImages {
  /** Stores and queues a new image; `false` when the id is one already (a retry). */
  add(input: { id: string; bytes: Uint8Array; contentType: string }, actor: BlogActor): Promise<
    boolean
  >
  /** The widest width made so far, or `null`. */
  widest(id: string): Promise<BlogImageFile | null>
}

const STATUS: Record<BlogImageErrorCode, 400 | 404 | 409 | 413 | 415> = {
  INVALID_REQUEST: 400,
  PHOTO_CONTENT: 400,
  PHOTO_NOT_FOUND: 404,
  ID_ALREADY_EXISTS: 409,
  PHOTO_TOO_LARGE: 413,
  PHOTO_TYPE: 415,
}

const TOO_LARGE = `An image can be up to ${BLOG_IMAGE_MAX_BYTES / 1024 / 1024} MB.`

/**
 * The editor's image routes (docs/blog.md, "Images in a post"), mounted at `/api/admin` with the
 * blog's, behind the operator gate and the same-origin guard. The public demo's admin is refused
 * `POST` by the demo guard, like every blog write.
 *
 * - `POST /blog/images?id=<uuid>` takes the raw bytes of a JPEG, PNG, WebP or HEIC image up to
 *   20 MB, with its type as `content-type`; the bytes must be that type. It stores the image,
 *   queues its widths and answers 201 `{ id }`. The same id again answers the same, storing
 *   nothing. With files off it answers 409 `FILES_OFF`.
 * - `GET /blog/images/:id` answers the widest width made so far, for the Preview tab; 404 until
 *   the first exists.
 */
export function createAdminBlogImageRoutes(
  { limit, uploads, images }: {
    limit: MiddlewareHandler
    uploads: OpenUploads
    images: AdminBlogImages
  },
): Hono<APIContext> {
  const route = new Hono<APIContext>()
  route.onError((error, c) => {
    if (!(error instanceof BlogImageError)) throw error
    const status = STATUS[error.code]
    return errorResponse(c, codeForStatus(status), {
      message: error.message,
      reason: error.code,
      status,
    })
  })
  return route
    .post(`/blog/images`, limit, uploads.limit, async (c) => {
      const id = c.req.query(`id`) ?? ``
      if (!isUuid(id)) {
        throw new BlogImageError(`INVALID_REQUEST`, `Name the image with a UUID in "id".`)
      }
      const contentType = imageTypeOf(c)
      if ((readContentLength(c.req.raw.headers) ?? 0) > BLOG_IMAGE_MAX_BYTES) {
        throw new BlogImageError(`PHOTO_TOO_LARGE`, TOO_LARGE)
      }
      let bytes: Uint8Array
      try {
        bytes = await readBoundedBody(c.req.raw, {
          maxBytes: BLOG_IMAGE_MAX_BYTES,
          deadlineMs: uploads.deadlineMs,
        })
      } catch (error) {
        if (error instanceof PayloadTooLargeError) {
          throw new BlogImageError(`PHOTO_TOO_LARGE`, TOO_LARGE)
        }
        throw new BlogImageError(`INVALID_REQUEST`, `The image did not arrive whole. Try again.`)
      }
      if (bytes.length === 0 || !matchesContentType(bytes.subarray(0, SNIFF_BYTES), contentType)) {
        throw new BlogImageError(`PHOTO_CONTENT`, `This file is not the image its type says.`)
      }
      const actor = { userId: c.get(`auth`)!.user.id, requestId: c.get(`requestId`) ?? null }
      await images.add({ id: id.toLowerCase(), bytes, contentType }, actor)
      return c.json({ id: id.toLowerCase() }, 201)
    })
    .get(`/blog/images/:id`, limit, async (c) => {
      const id = c.req.param(`id`)
      const file = isUuid(id) ? await images.widest(id.toLowerCase()) : null
      if (!file) throw new BlogImageError(`PHOTO_NOT_FOUND`, `This image is not ready yet.`)
      return new Response(file.bytes as Uint8Array<ArrayBuffer>, {
        headers: {
          "content-type": file.contentType,
          "x-content-type-options": `nosniff`,
          "content-security-policy": `sandbox; default-src 'none'`,
          // The widest grows while the worker makes the wider widths.
          "cache-control": file.final ? `private, max-age=86400` : `no-store`,
        },
      })
    })
}

/** The type of the image in the request, or `PHOTO_TYPE`, the catalog's photos' reason. */
function imageTypeOf(c: Context<APIContext>): string {
  const type = (c.req.header(`content-type`) ?? ``).split(`;`)[0].trim().toLowerCase()
  if (!(BLOG_IMAGE_TYPES as readonly string[]).includes(type)) {
    throw new BlogImageError(`PHOTO_TYPE`, `An image is a JPEG, PNG, WebP or HEIC file.`)
  }
  return type
}

/** {@link AdminBlogImages} over the app's database and file store. */
export function createAdminBlogImages(
  sql: postgres.Sql,
  files: Pick<ServerFiles, `put` | `read` | `delete`>,
): AdminBlogImages {
  return {
    add: (input, actor) => addBlogImage(sql, files, input, actor),
    widest: (id) => readBlogImageFile(sql, files.read, id, BLOG_IMAGE_WIDEST_FILE),
  }
}
