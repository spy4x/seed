import { type Context, Hono } from "hono"
import type { MiddlewareHandler } from "hono"
import type { ContentfulStatusCode } from "hono/utils/http-status"
import { isUuid } from "@spy4x/platform/universal/uuid"
import { PayloadTooLargeError, readBoundedBody, readContentLength } from "@spy4x/net/bounded-body"
import { bearerTokenFromHeaders } from "@spy4x/server/http/bearer-auth"
import { JSON_BODY_WRONG_TYPE, readJsonBody } from "@spy4x/server/http/bounded-body"
import { matchesContentType, SNIFF_BYTES } from "@spy4x/server/storage"
import {
  BLOG_SLUG_MAX_LENGTH,
  BLOG_SLUG_PATTERN,
  BlogVideoError,
  type BlogVideoErrorCode,
  POST_VIDEO_ASSETS,
  type PostVideoAsset,
  postVideoKindOf,
} from "@domain/blog"
import type { APIContext } from "../../_types.ts"
import type { PostVideoAssetFile } from "../../services/blog-video-approval.ts"
import type { BlogVideos, BlogVideoTarget } from "../../services/blog-videos.ts"
import type { LiveBlogUploadToken } from "../../services/blog-upload-tokens.ts"
import { requestOf } from "../../services/api-tokens.ts"
import {
  codeForStatus,
  errorResponse,
  unhandledErrorResponse,
} from "../../services/error-response.ts"
import { refuseWithoutToken } from "../token-api.ts"

/** The context of an upload request: the upload token that `authenticate` accepted. */
export interface BlogUploadContext {
  Variables: APIContext["Variables"] & { uploadToken: LiveBlogUploadToken }
}

/** The largest body an upload route takes: a type and a size. */
export const BLOG_VIDEO_BODY_MAX_BYTES = 1024

/**
 * The largest body of a draft's text: a 5,000-character description and 100 chapters, with room
 * for multi-byte characters.
 */
export const BLOG_VIDEO_DRAFT_BODY_MAX_BYTES = 64 * 1024

/**
 * The largest body of a cut's review: 60,000 words of at most 100 characters in JSON are about
 * 3.5 MiB at worst; a real hour of talk is a few hundred KB.
 */
export const BLOG_VIDEO_REVIEW_BODY_MAX_BYTES = 4 * 1024 * 1024

/** What the upload routes need. */
export interface BlogVideosRouteDependencies {
  /** The live upload token a request presents, or `null`. Reads the database on every call. */
  authenticate(c: Context, presented: string | undefined): Promise<LiveBlogUploadToken | null>
  videos: BlogVideos
  /** Spent per client address only by a request without a live upload token. */
  limitByIp: MiddlewareHandler
  /** Spent per token by every request it makes. */
  limitByToken: MiddlewareHandler
}

/** Each refusal's status. */
export const BLOG_VIDEO_STATUS: Record<BlogVideoErrorCode, ContentfulStatusCode> = {
  INVALID_REQUEST: 400,
  PASSWORD_INVALID: 400,
  TOKEN_INVALID: 401,
  POST_NOT_FOUND: 404,
  UPLOAD_NOT_FOUND: 404,
  VIDEO_NOT_FOUND: 404,
  TOKEN_NOT_FOUND: 404,
  PARTS_MISSING: 409,
  VIDEO_NOT_DRAFT: 409,
  VIDEO_NOT_APPROVED: 409,
  VIDEO_CUT_CHANGED: 409,
  VIDEO_CHANGES_REQUESTED: 409,
  VIDEO_NO_REVIEW: 409,
  VIDEO_ALREADY_SENT: 409,
  TOKEN_ALREADY_REVOKED: 409,
  FILE_TOO_LARGE: 413,
  FILE_TYPE: 415,
  FILE_CONTENT: 422,
}

/**
 * A refused video or upload token request in the one error body; anything else as the API answers
 * an unexpected error, files off included (`FILES_OFF`, 409).
 */
export function blogVideoErrorResponse(c: Context, error: unknown): Response {
  if (!(error instanceof BlogVideoError)) return unhandledErrorResponse(c, error)
  const status = BLOG_VIDEO_STATUS[error.code]
  return errorResponse(c, codeForStatus(status), {
    message: error.message,
    reason: error.code,
    status,
    fields: error.fields,
    details: error.details,
  })
}

/**
 * The upload routes of a post's video and Short, mounted at `/api/admin/blog` before the operator
 * area's session gate, so they answer first: they take only an upload token, sent as
 * `Authorization: Bearer tpu_…`, and a session cookie opens none of them. An upload token opens
 * nothing else: every other path here falls through to the session gate. The admin host gate in
 * front of the whole API keeps them on the admin host.
 *
 * - `POST /posts/:postId/videos/:kind/uploads` starts one: `{ contentType, size }` → 201
 *   `{ uploadId, partSize, partCount }`.
 * - `GET …/uploads/:uploadId/parts` lists the stored parts and signs a `PUT` URL for each other.
 * - `POST …/uploads/:uploadId/complete` joins and checks the parts → `{ video }`.
 * - `DELETE …/uploads/:uploadId` drops the upload → 204.
 * - `GET /posts/by-slug/:slug/videos` finds a post by its slug for `video:send` → `{ postId,
 *   videos, uploads }`: its cuts, and only the uploads in progress this token started.
 * - `GET /posts/:postId/videos/:kind/edit-list` answers the change requested to the cut, for
 *   `video:cut` → `{ cutVersion, recordingSeconds, editList }`; nothing requested (the Short never
 *   has any) is 404 `VIDEO_NOT_FOUND`. It is not named `changes`: these routes answer first, and
 *   `…/changes` is the operator's.
 * - `PUT /posts/:postId/videos/:kind/draft` writes a draft cut's `{ title, description, chapters }`
 *   → `{ video }`; an approved or published cut answers 409 `VIDEO_NOT_DRAFT`.
 * - `PUT /posts/:postId/videos/:kind/review` writes what `video:cut` knows about the long video's
 *   cut, `{ cutVersion, review }` (at most 4 MiB), → `{ video }`, in any status. The Short has none
 *   (400 `INVALID_REQUEST`); no cut is 404 `VIDEO_NOT_FOUND`; another current cut is 409
 *   `VIDEO_CUT_CHANGED`.
 * - `PUT /posts/:postId/videos/:kind/cut-captions?cutVersion=<n>` stores the cut's WebVTT as the
 *   raw body (`text/vtt`, at most 1 MiB) → `{ video }`, only while cut `n` is a draft: an approved
 *   or published cut answers 409 `VIDEO_NOT_DRAFT`, so the token never demotes an approval. It is
 *   not named `captions`: these routes answer first and would take over the operator's upload.
 * - `PUT …/videos/:kind/thumbnail-candidates/:name?cutVersion=<n>` stores one of the long cut's
 *   six candidates (`thumb-1` … `thumb-3`, each also `-text`) as the raw body (`image/jpeg` or
 *   `image/png`, at most 2,000,000 bytes) → `{ video }`, in any status; a rerun replaces the
 *   candidate. The Short has none and another name is 400 `INVALID_REQUEST`.
 *   Both file routes answer 400 `INVALID_REQUEST` for a `cutVersion` that is no positive integer,
 *   404 `VIDEO_NOT_FOUND`, 409 `VIDEO_CUT_CHANGED`, 415 `FILE_TYPE`, 413 `FILE_TOO_LARGE`, 422
 *   `FILE_CONTENT` and 409 `FILES_OFF`.
 *
 * `:kind` is `video` or `short`. A request without a live upload token gets 401 `TOKEN_INVALID`
 * and spends its address's budget; a live token spends only its own.
 */
export function createBlogVideosRoute(
  dependencies: BlogVideosRouteDependencies,
): Hono<BlogUploadContext> {
  const uploads = `/posts/:postId/videos/:kind/uploads`
  const gate: MiddlewareHandler<BlogUploadContext> = async (c, next) => {
    const token = await dependencies.authenticate(c, bearerTokenFromHeaders(c.req.raw.headers))
    if (!token) {
      return await refuseWithoutToken(
        c as never,
        dependencies.limitByIp,
        () => {
          c.header(`WWW-Authenticate`, `Bearer realm="blog-uploads"`)
          return blogVideoErrorResponse(
            c,
            new BlogVideoError(`TOKEN_INVALID`, `The upload token is missing, revoked or expired`),
          )
        },
      )
    }
    c.set(`uploadToken`, token)
    return await dependencies.limitByToken(c, next)
  }
  return new Hono<BlogUploadContext>()
    .onError((error, c) => blogVideoErrorResponse(c, error))
    .get(`/posts/by-slug/:slug/videos`, gate, async (c) => {
      const slug = c.req.param(`slug`) ?? ``
      if (slug.length > BLOG_SLUG_MAX_LENGTH || !BLOG_SLUG_PATTERN.test(slug)) {
        throw new BlogVideoError(`POST_NOT_FOUND`, `This post does not exist.`)
      }
      c.header(`Cache-Control`, `no-store`)
      return c.json(await dependencies.videos.sendState(slug, c.get(`uploadToken`).id))
    })
    .get(`/posts/:postId/videos/:kind/edit-list`, gate, async (c) => {
      c.header(`Cache-Control`, `no-store`)
      return c.json(await dependencies.videos.requestedEditList(targetOf(c)))
    })
    .put(`/posts/:postId/videos/:kind/draft`, gate, async (c) => {
      const body = await readVideoBody(c, BLOG_VIDEO_DRAFT_BODY_MAX_BYTES)
      return c.json(await dependencies.videos.writeDraftText(targetOf(c), body))
    })
    .put(`/posts/:postId/videos/:kind/review`, gate, async (c) => {
      const body = await readVideoBody(c, BLOG_VIDEO_REVIEW_BODY_MAX_BYTES)
      return c.json(await dependencies.videos.writeReview(targetOf(c), body))
    })
    .put(`/posts/:postId/videos/:kind/cut-captions`, gate, async (c) => {
      const target = targetOf(c)
      const cutVersion = cutVersionOf(c)
      const file = await readAsset(c, `captions`)
      return c.json(await dependencies.videos.writeCaptions(target, cutVersion, file))
    })
    .put(`/posts/:postId/videos/:kind/thumbnail-candidates/:name`, gate, async (c) => {
      const target = targetOf(c)
      const cutVersion = cutVersionOf(c)
      const file = await readAsset(c, `thumbnail`)
      return c.json(
        await dependencies.videos.writeThumbnailCandidate(
          target,
          c.req.param(`name`) ?? ``,
          cutVersion,
          file,
        ),
      )
    })
    .post(uploads, gate, async (c) => {
      const started = await dependencies.videos.start(targetOf(c), await readVideoBody(c))
      return c.json(started, 201)
    })
    .get(`${uploads}/:uploadId/parts`, gate, async (c) => {
      c.header(`Cache-Control`, `no-store`)
      return c.json(await dependencies.videos.parts(targetOf(c), uploadIdOf(c)))
    })
    .post(`${uploads}/:uploadId/complete`, gate, async (c) => {
      return c.json(await dependencies.videos.complete(targetOf(c), uploadIdOf(c), requestOf(c)))
    })
    .delete(`${uploads}/:uploadId`, gate, async (c) => {
      await dependencies.videos.abort(targetOf(c), uploadIdOf(c))
      return c.body(null, 204)
    })
}

/** The post, kind and token of the request. A post id that is no UUID is no post. */
function targetOf(c: Context<BlogUploadContext>): BlogVideoTarget {
  const postId = c.req.param(`postId`) ?? ``
  if (!isUuid(postId)) throw new BlogVideoError(`POST_NOT_FOUND`, `This post does not exist.`)
  const kind = postVideoKindOf(c.req.param(`kind`) ?? ``)
  if (kind === null) throw new BlogVideoError(`INVALID_REQUEST`, `Kind must be video or short`)
  return { postId: postId.toLowerCase(), kind, tokenId: c.get(`uploadToken`).id }
}

function uploadIdOf(c: Context<BlogUploadContext>): string {
  const uploadId = c.req.param(`uploadId`) ?? ``
  // The column's width: anything longer is no upload the server started.
  if (uploadId.length === 0 || uploadId.length > 1024) {
    throw new BlogVideoError(`UPLOAD_NOT_FOUND`, `This upload is not open`)
  }
  return uploadId
}

/**
 * The raw body of a captions or thumbnail upload, checked against `POST_VIDEO_ASSETS[asset]`:
 * `FILE_TYPE` for another declared type, `FILE_TOO_LARGE` over the cap (before reading anything
 * when `Content-Length` says so), and `FILE_CONTENT` for an empty body or bytes that are not the
 * declared type.
 */
export async function readAsset(c: Context, asset: PostVideoAsset): Promise<PostVideoAssetFile> {
  const rule = POST_VIDEO_ASSETS[asset]
  const contentType = (c.req.header(`content-type`) ?? ``).split(`;`)[0].trim().toLowerCase()
  if (!rule.types.includes(contentType)) {
    throw new BlogVideoError(`FILE_TYPE`, `The ${asset} must be ${rule.types.join(` or `)}.`)
  }
  const tooLarge = () =>
    new BlogVideoError(`FILE_TOO_LARGE`, `The ${asset} may be at most ${rule.maxBytes} bytes.`)
  if ((readContentLength(c.req.raw.headers) ?? 0) > rule.maxBytes) throw tooLarge()
  let bytes: Uint8Array
  try {
    bytes = await readBoundedBody(c.req.raw, { maxBytes: rule.maxBytes })
  } catch (error) {
    if (error instanceof PayloadTooLargeError) throw tooLarge()
    throw new BlogVideoError(`INVALID_REQUEST`, `The file did not arrive whole. Try again.`)
  }
  if (bytes.length === 0 || !matchesContentType(bytes.subarray(0, SNIFF_BYTES), contentType)) {
    throw new BlogVideoError(`FILE_CONTENT`, `This file is not the ${contentType} its type says.`)
  }
  return { bytes, contentType }
}

/** The `cutVersion` query of a file route: a positive integer an INT4 column holds. */
function cutVersionOf(c: Context): number {
  const asked = c.req.query(`cutVersion`) ?? ``
  const cutVersion = /^\d{1,10}$/.test(asked) ? Number(asked) : 0
  if (cutVersion < 1 || cutVersion > 2147483647) {
    throw new BlogVideoError(`INVALID_REQUEST`, `cutVersion must be a positive integer`)
  }
  return cutVersion
}

/** The JSON body of a video route, at most `maxBytes`, or `INVALID_REQUEST`. */
export async function readVideoBody(
  c: Context,
  maxBytes = BLOG_VIDEO_BODY_MAX_BYTES,
): Promise<unknown> {
  let refused: BlogVideoError | undefined
  const invalid = (message: string) => new BlogVideoError(`INVALID_REQUEST`, message)
  try {
    return await readJsonBody(c, {
      maxBytes,
      requireJsonContentType: true,
      toError: ({ status }) =>
        refused = invalid(status === 415 ? JSON_BODY_WRONG_TYPE : `Request body must be JSON`),
    })
  } catch (_error) {
    throw refused ?? invalid(`Request body must be JSON`)
  }
}
