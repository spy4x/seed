import { type Context, Hono } from "hono"
import type { MiddlewareHandler } from "hono"
import { isUuid } from "@spy4x/platform/universal/uuid"
import { parseRange } from "@spy4x/server/http/range"
import {
  BlogVideoError,
  type PostVideoAsset,
  type PostVideoKind,
  postVideoKindOf,
} from "@domain/blog"
import type { BlogActor } from "@server/blog/postgres-blog-repository.ts"
import { FilesOffError } from "@server/files/files.ts"
import type { APIContext } from "../../_types.ts"
import type { BlogVideoApproval } from "../../services/blog-video-approval.ts"
import {
  BLOG_VIDEO_BODY_MAX_BYTES,
  BLOG_VIDEO_DRAFT_BODY_MAX_BYTES,
  BLOG_VIDEO_REVIEW_BODY_MAX_BYTES,
  blogVideoErrorResponse,
  readAsset,
  readVideoBody,
} from "./blog-videos.ts"

/** The most bytes one answer of the file route holds, so no request puts a whole video in memory. */
export const BLOG_VIDEO_CHUNK_MAX_BYTES = 4 * 1024 * 1024

/** What every answer carrying a stored file's bytes says: no sniffing, no script, no cache. */
const STORED_FILE_HEADERS = {
  "x-content-type-options": `nosniff`,
  "content-security-policy": `sandbox; default-src 'none'`,
  "cache-control": `no-store`,
}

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
 * - `GET /blog/posts/:id/videos` → `{ videos }`: each cut with its text, review, requested
 *   change, publish time and sends.
 * - `PUT /blog/posts/:id/videos/:kind` writes a draft's `{ title, description, chapters,
 *   publishAt? }` → `{ video }`; an approved or published cut answers 409 `VIDEO_NOT_DRAFT`.
 * - `GET …/:kind/file` answers the cut's bytes for the screen's player: 206 with `Content-Range`
 *   and at most {@link BLOG_VIDEO_CHUNK_MAX_BYTES} bytes per answer, 416 for a range past the end.
 *   No `Range`, a malformed one and several ranges all count as `bytes=0-`. 404 `POST_NOT_FOUND`,
 *   404 `VIDEO_NOT_FOUND` (also for a file the store lost), 409 `FILES_OFF`.
 * - `GET …/:kind/thumbnail-candidates/:name` → the whole image of one of the long cut's
 *   candidates, with the file route's headers. 400 `INVALID_REQUEST` (an unknown name, or the
 *   Short), 404 `POST_NOT_FOUND`, 404 `VIDEO_NOT_FOUND` (no cut, no such candidate, or a file the
 *   store lost), 409 `FILES_OFF`.
 * - `POST …/:kind/thumbnail-candidates/:name/choose` with `{ cutVersion }` makes it the thumbnail
 *   → `{ video }`; an approved cut becomes a draft again, and choosing the chosen one changes
 *   nothing. The same refusals, and 409 `VIDEO_CUT_CHANGED` or `VIDEO_ALREADY_SENT`.
 * - `POST …/:kind/approve` approves `{ cutVersion, publishAt? }` and queues its sends; another
 *   cut answers 409 `VIDEO_CUT_CHANGED`; while changes to the post's video are requested, either
 *   kind answers 409 `VIDEO_CHANGES_REQUESTED`.
 * - `PUT …/:kind/changes` keeps `{ cutVersion, cuts, short }` (at most 4 MiB) on the long video as
 *   the edit list of its next cut → `{ video }`. 400 `INVALID_REQUEST` for a list `video:cut` would
 *   refuse, 409 `VIDEO_NOT_DRAFT`, 409 `VIDEO_CUT_CHANGED`, 409 `VIDEO_NO_REVIEW` (always for a
 *   Short). A new cut of either kind clears it.
 * - `DELETE …/:kind/changes` cancels the request → `{ video }`, also when there is none.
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
        ...STORED_FILE_HEADERS,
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
    .get(`${one}/thumbnail-candidates/:name`, limit, async (c) => {
      const image = await approval.readThumbnailCandidate(
        postIdOf(c),
        kindOf(c),
        c.req.param(`name`),
      )
      return new Response(image.bytes as Uint8Array<ArrayBuffer>, {
        headers: {
          ...STORED_FILE_HEADERS,
          "content-type": image.contentType,
        },
      })
    })
    .post(`${one}/thumbnail-candidates/:name/choose`, limit, async (c) => {
      const body = await readVideoBody(c, BLOG_VIDEO_BODY_MAX_BYTES)
      const name = c.req.param(`name`)
      return c.json(
        await approval.chooseThumbnail(postIdOf(c), kindOf(c), name, body, actorOf(c)),
      )
    })
    .put(one, limit, async (c) => {
      const body = await readVideoBody(c, BLOG_VIDEO_DRAFT_BODY_MAX_BYTES)
      return c.json(await approval.editDraft(postIdOf(c), kindOf(c), body, actorOf(c)))
    })
    .post(`${one}/approve`, limit, async (c) => {
      const body = await readVideoBody(c, BLOG_VIDEO_BODY_MAX_BYTES)
      return c.json(await approval.approve(postIdOf(c), kindOf(c), body, actorOf(c)))
    })
    .put(`${one}/changes`, limit, async (c) => {
      const body = await readVideoBody(c, BLOG_VIDEO_REVIEW_BODY_MAX_BYTES)
      return c.json(await approval.requestChanges(postIdOf(c), kindOf(c), body, actorOf(c)))
    })
    .delete(`${one}/changes`, limit, async (c) => {
      return c.json(await approval.cancelChanges(postIdOf(c), kindOf(c), actorOf(c)))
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
