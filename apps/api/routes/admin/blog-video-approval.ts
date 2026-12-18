import { type Context, Hono } from "hono"
import type { MiddlewareHandler } from "hono"
import { isUuid } from "@spy4x/platform/universal/uuid"
import { PayloadTooLargeError, readBoundedBody, readContentLength } from "@spy4x/net/bounded-body"
import { parseRange } from "@spy4x/server/http/range"
import { matchesContentType, SNIFF_BYTES } from "@spy4x/server/storage"
import {
  BlogVideoError,
  POST_VIDEO_ASSETS,
  type PostVideoAsset,
  type PostVideoKind,
  postVideoKindOf,
} from "@domain/blog"
import type { BlogActor } from "@server/blog/postgres-blog-repository.ts"
import { FilesOffError } from "@server/files/files.ts"
import type { APIContext } from "../../_types.ts"
import type { BlogVideoApproval, PostVideoAssetFile } from "../../services/blog-video-approval.ts"
import {
  BLOG_VIDEO_BODY_MAX_BYTES,
  BLOG_VIDEO_DRAFT_BODY_MAX_BYTES,
  blogVideoErrorResponse,
  readVideoBody,
} from "./blog-videos.ts"

/** The most bytes one answer of the file route holds, so no request puts a whole video in memory. */
export const BLOG_VIDEO_CHUNK_MAX_BYTES = 4 * 1024 * 1024

/** What the approval routes need. */
export interface BlogVideoApprovalRouteDependencies {
  /** The normal per-user budget every operator route spends. */
  limit: MiddlewareHandler<APIContext>
  approval: BlogVideoApproval
}

/**
 * The operator's routes of a post's video and Short (docs/blog.md, "Approval"), mounted inside
 * the operator area, behind its session gate: an upload token opens none of them.
 *
 * - `GET /blog/posts/:id/videos` → `{ videos }`: each cut with its text, publish time and sends.
 * - `PUT /blog/posts/:id/videos/:kind` writes a draft's `{ title, description, chapters,
 *   publishAt? }` → `{ video }`; an approved or published cut answers 409 `VIDEO_NOT_DRAFT`.
 * - `GET …/:kind/file` answers the cut's bytes for the screen's player: 206 with `Content-Range`
 *   and at most {@link BLOG_VIDEO_CHUNK_MAX_BYTES} bytes per answer, 416 for a range past the end.
 *   No `Range`, a malformed one and several ranges all count as `bytes=0-`. 404 `POST_NOT_FOUND`,
 *   404 `VIDEO_NOT_FOUND` (also for a file the store lost), 409 `FILES_OFF`.
 * - `POST …/:kind/approve` approves `{ cutVersion, publishAt? }` and queues its sends; another
 *   cut answers 409 `VIDEO_CUT_CHANGED`.
 * - `POST …/:kind/withdraw` makes it a draft again; 409 `VIDEO_ALREADY_SENT` once a channel sent it.
 * - `PUT …/:kind/captions` (raw WebVTT, `text/vtt`, at most 1 MiB) and `PUT …/:kind/thumbnail`
 *   (raw `image/jpeg` or `image/png`, at most 2,000,000 bytes) replace the cut's file → `{ video }`;
 *   an approved cut becomes a draft again. Refusals: 415 `FILE_TYPE`, 413 `FILE_TOO_LARGE`, 422
 *   `FILE_CONTENT`, 409 `VIDEO_ALREADY_SENT`, 409 `FILES_OFF`.
 *
 * `:kind` is `video` or `short`.
 */
export function createBlogVideoApprovalRoutes(
  { limit, approval }: BlogVideoApprovalRouteDependencies,
): Hono<APIContext> {
  const one = `/blog/posts/:id/videos/:kind`
  return new Hono<APIContext>()
    .onError((error, c) => {
      if (error instanceof BlogVideoError || error instanceof FilesOffError) {
        return blogVideoErrorResponse(c, error)
      }
      throw error
    })
    .get(`/blog/posts/:id/videos`, limit, async (c) => {
      c.header(`Cache-Control`, `no-store`)
      return c.json(await approval.list(postIdOf(c)))
    })
    .get(`${one}/file`, limit, async (c) => {
      const header = c.req.header(`range`) ?? null
      const slice = await approval.readFile(postIdOf(c), kindOf(c), (size) => {
        const asked = parseRange(header, size)
        if (asked === `unsatisfiable`) return null
        const { start, end } = asked ?? { start: 0, end: size - 1 }
        return { start, end: Math.min(end, start + BLOG_VIDEO_CHUNK_MAX_BYTES - 1) }
      })
      const headers = {
        "accept-ranges": `bytes`,
        "content-type": slice.contentType,
        "x-content-type-options": `nosniff`,
        "content-security-policy": `sandbox; default-src 'none'`,
        "cache-control": `no-store`,
      }
      if (slice.range === null) {
        return new Response(null, {
          status: 416,
          headers: { ...headers, "content-range": `bytes */${slice.size}` },
        })
      }
      return new Response(slice.bytes as Uint8Array<ArrayBuffer>, {
        status: 206,
        headers: {
          ...headers,
          "content-length": String(slice.bytes.length),
          "content-range": `bytes ${slice.range.start}-${slice.range.end}/${slice.size}`,
        },
      })
    })
    .put(one, limit, async (c) => {
      const body = await readVideoBody(c, BLOG_VIDEO_DRAFT_BODY_MAX_BYTES)
      return c.json(await approval.editDraft(postIdOf(c), kindOf(c), body, actorOf(c)))
    })
    .post(`${one}/approve`, limit, async (c) => {
      const body = await readVideoBody(c, BLOG_VIDEO_BODY_MAX_BYTES)
      return c.json(await approval.approve(postIdOf(c), kindOf(c), body, actorOf(c)))
    })
    .post(`${one}/withdraw`, limit, async (c) => {
      return c.json(await approval.withdraw(postIdOf(c), kindOf(c), actorOf(c)))
    })
    .put(`${one}/:asset{captions|thumbnail}`, limit, async (c) => {
      const postId = postIdOf(c)
      const kind = kindOf(c)
      const asset = c.req.param(`asset`) as PostVideoAsset
      const file = await readAsset(c, asset)
      return c.json(await approval.replaceAsset(postId, kind, asset, file, actorOf(c)))
    })
}

/**
 * The raw body of a captions or thumbnail upload, checked against `POST_VIDEO_ASSETS[asset]`:
 * `FILE_TYPE` for another declared type, `FILE_TOO_LARGE` over the cap (before reading anything
 * when `Content-Length` says so), and `FILE_CONTENT` for an empty body or bytes that are not the
 * declared type.
 */
async function readAsset(
  c: Context<APIContext>,
  asset: PostVideoAsset,
): Promise<PostVideoAssetFile> {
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

/** The post id of the path; an id that is no UUID is no post. */
function postIdOf(c: Context<APIContext>): string {
  const id = c.req.param(`id`) ?? ``
  if (!isUuid(id)) throw new BlogVideoError(`POST_NOT_FOUND`, `This post does not exist.`)
  return id.toLowerCase()
}

function kindOf(c: Context<APIContext>): PostVideoKind {
  const kind = postVideoKindOf(c.req.param(`kind`) ?? ``)
  if (kind === null) throw new BlogVideoError(`INVALID_REQUEST`, `Kind must be video or short`)
  return kind
}

function actorOf(c: Context<APIContext>): BlogActor {
  return { userId: c.get(`auth`)!.user.id, requestId: c.get(`requestId`) ?? null }
}
