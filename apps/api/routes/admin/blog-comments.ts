import { type Context, Hono, type MiddlewareHandler } from "hono"
import { type } from "arktype"
import type postgres from "postgres"
import { createKeysetCursorCodec, KeysetCursorError } from "@spy4x/platform/keyset-cursor"
import { isUuid } from "@spy4x/platform/universal/uuid"
import {
  ADMIN_BLOG_COMMENTS_DEFAULT_LIMIT,
  ADMIN_BLOG_COMMENTS_MAX_LIMIT,
  type AdminBlogComment,
  type BlogCommentStatus,
  blogCommentStatusSchema,
} from "@domain/blog"
import {
  type BlogCommentActor,
  type BlogCommentPage,
  type BlogCommentPageKey,
  PostgresBlogComments,
} from "@server/blog/postgres-comments.ts"
import type { APIContext } from "../../_types.ts"
import { errorResponse, validationResponse } from "../../services/error-response.ts"

/** What the comment moderation routes call. Who may call it is the route's business. */
export interface AdminBlogCommentsService {
  list(
    status: BlogCommentStatus,
    limit: number,
    after: BlogCommentPageKey | null,
  ): Promise<BlogCommentPage>
  /** The comment after the move, or `null` when there is none with that id. */
  moderate(
    id: string,
    to: `approved` | `removed`,
    actor: BlogCommentActor,
  ): Promise<AdminBlogComment | null>
}

/** What the comment moderation routes need. */
export interface AdminBlogCommentsRouteDependencies {
  /** The normal per-user budget the session routes spend too. */
  limit: MiddlewareHandler<APIContext>
  comments: AdminBlogCommentsService
  /** Signs the paging cursor. */
  cursorSecret: string
}

/** The answer for a cursor altered, or issued to another operator or for another status. */
export const ADMIN_BLOG_COMMENTS_BAD_CURSOR =
  `This page of comments is no longer valid. Start again from the first page.`

/** The longest cursor the list accepts; a real one is far shorter. */
const CURSOR_MAX_LENGTH = 1024

/** The page key a cursor carries; anything else in it is refused. */
const pageKey = type({
  "+": `reject`,
  at: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/,
  id: `string.uuid`,
})

/** The answer for an id that names no comment. */
export const BLOG_COMMENT_NOT_FOUND = `This comment does not exist.`

/**
 * The operator's comment queue, mounted at `/api/admin` behind the gate in `+routes.ts`: only an
 * operator with a full session reaches it, every `POST` passed the same-origin guard, and the
 * public demo's admin account may read but not moderate (`demo-guard.ts`, the whole blog).
 *
 * - `GET /blog/comments?status=&limit=&cursor=` is one page of one status: `pending` (the
 *   default, oldest first), `approved` or `removed` (newest first), up to `limit` (1 to 100,
 *   default 50): `{ comments, next }`. Each comment names its post and its author, with the
 *   address. `next` is the cursor of the following page, or `null` on the last. A cursor works
 *   only for the operator and the status it was issued with (400 otherwise).
 * - `POST /blog/comments/:id/approve` and `POST /blog/comments/:id/remove` answer `{ comment }`,
 *   the comment after the move, with an audit row on the operator. Repeating one changes nothing
 *   and answers the same; an operator may also approve a removed comment or remove an approved
 *   one. An unknown id is 404.
 *
 * A bad `status` or `limit` is 400 with the fields it names.
 */
export function createAdminBlogCommentsRoutes(
  { limit, comments, cursorSecret }: AdminBlogCommentsRouteDependencies,
): Hono<APIContext> {
  // Made on first use: the routes are built before any request, with no secret in some tests.
  const makeCodec = () =>
    createKeysetCursorCodec({
      secret: cursorSecret,
      purpose: `admin.blog-comments`,
      scope: [`operatorId`, `status`],
      pageKey,
    })
  let codec: ReturnType<typeof makeCodec> | undefined
  const cursors = () => codec ??= makeCodec()
  const moderate = (to: `approved` | `removed`) => async (c: Context<APIContext>) => {
    const id = c.req.param(`id`) ?? ``
    const actor = { userId: c.get(`auth`)!.user.id, requestId: c.get(`requestId`) ?? null }
    const comment = isUuid(id) ? await comments.moderate(id.toLowerCase(), to, actor) : null
    if (!comment) return errorResponse(c, `not_found`, { message: BLOG_COMMENT_NOT_FOUND })
    return c.json({ comment })
  }
  return new Hono<APIContext>()
    .get(`/blog/comments`, limit, async (c) => {
      const query = type({
        status: blogCommentStatusSchema,
        limit: `1 <= number.integer <= ${ADMIN_BLOG_COMMENTS_MAX_LIMIT}`,
      })({
        status: c.req.query(`status`) ?? `pending`,
        limit: Number(c.req.query(`limit`) ?? ADMIN_BLOG_COMMENTS_DEFAULT_LIMIT),
      })
      if (query instanceof type.errors) return validationResponse(c, query)
      const scope = { operatorId: c.get(`auth`)!.user.id, status: query.status }
      const raw = c.req.query(`cursor`)
      let after: BlogCommentPageKey | null = null
      if (raw) {
        const refused = () =>
          errorResponse(c, `bad_request`, { message: ADMIN_BLOG_COMMENTS_BAD_CURSOR })
        if (raw.length > CURSOR_MAX_LENGTH) return refused()
        try {
          after = await (await cursors()).decode(raw, scope)
        } catch (error) {
          if (error instanceof KeysetCursorError) return refused()
          throw error
        }
      }
      const page = await comments.list(query.status, query.limit, after)
      return c.json({
        comments: page.comments,
        next: page.next ? await (await cursors()).encode(page.next, scope) : null,
      })
    })
    .post(`/blog/comments/:id/approve`, limit, moderate(`approved`))
    .post(`/blog/comments/:id/remove`, limit, moderate(`removed`))
}

/** The service over the app's database. */
export function createAdminBlogComments(sql: postgres.Sql): AdminBlogCommentsService {
  const repository = new PostgresBlogComments(sql)
  return {
    list: (status, limit, after) => repository.list(status, limit, after),
    moderate: (id, to, actor) => repository.moderate(id, to, actor),
  }
}
