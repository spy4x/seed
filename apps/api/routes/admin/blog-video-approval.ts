import { type Context, Hono } from "hono"
import type { MiddlewareHandler } from "hono"
import { isUuid } from "@spy4x/platform/universal/uuid"
import { BlogVideoError, type PostVideoKind, postVideoKindOf } from "@domain/blog"
import type { BlogActor } from "@server/blog/postgres-blog-repository.ts"
import type { APIContext } from "../../_types.ts"
import type { BlogVideoApproval } from "../../services/blog-video-approval.ts"
import {
  BLOG_VIDEO_BODY_MAX_BYTES,
  BLOG_VIDEO_DRAFT_BODY_MAX_BYTES,
  blogVideoErrorResponse,
  readVideoBody,
} from "./blog-videos.ts"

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
 * - `POST …/:kind/approve` approves `{ cutVersion, publishAt? }` and queues its sends; another
 *   cut answers 409 `VIDEO_CUT_CHANGED`.
 * - `POST …/:kind/withdraw` makes it a draft again; 409 `VIDEO_ALREADY_SENT` once a channel sent it.
 *
 * `:kind` is `video` or `short`.
 */
export function createBlogVideoApprovalRoutes(
  { limit, approval }: BlogVideoApprovalRouteDependencies,
): Hono<APIContext> {
  const one = `/blog/posts/:id/videos/:kind`
  return new Hono<APIContext>()
    .onError((error, c) => {
      if (error instanceof BlogVideoError) return blogVideoErrorResponse(c, error)
      throw error
    })
    .get(`/blog/posts/:id/videos`, limit, async (c) => {
      c.header(`Cache-Control`, `no-store`)
      return c.json(await approval.list(postIdOf(c)))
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
