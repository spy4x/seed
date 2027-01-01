import { Hono } from "hono"
import type { MiddlewareHandler } from "hono"
import { type } from "arktype"
import { hasUnstorableTextCharacters } from "@spy4x/platform/universal/text"
import { readJsonBody } from "@spy4x/server/http/bounded-body"
import {
  BLOG_COMMENT_BODY_MAX_BYTES,
  blogCommentCreateSchema,
  blogSlugProblem,
  type CreatedBlogComment,
} from "@domain/blog"
import type { SignIn } from "@api/services/sign-in.ts"
import type { APIContext } from "../_types.ts"
import type { MutationGuards } from "../middlewares/mutation-guards.ts"
import { errorResponse, validationResponse } from "../services/error-response.ts"
import { BLOG_POST_NOT_FOUND } from "./blog.ts"

/** What the comment-writing route calls. `index.ts` passes the app's singletons; tests pass fakes. */
export interface BlogCommentsRouteDependencies {
  auth: Pick<SignIn["auth"], "isAuthenticated2FA">
  mutationGuards: MutationGuards
  /** {@link BLOG_COMMENTS_PER_USER} comments per person and window (`createBlogCommentRateLimit`). */
  limit: MiddlewareHandler<APIContext>
  /** Stores a waiting comment on the live post at `slug`; `null` when no live post has it. */
  create(slug: string, userId: number, body: string): Promise<CreatedBlogComment | null>
}

/**
 * Writing a comment, mounted at `/api/blog/posts/:slug/comments`, next to the public blog's
 * `GET` of the same path. Unlike the rest of the blog it needs a session, with its second factor
 * when the account has one.
 *
 * - `POST /` takes `{ body }`, 1 to 2000 characters after trimming, and answers 201
 *   `{ comment }`: the comment in its `pending` state. It shows to nobody until an operator
 *   approves it.
 *
 * Refused with: 401 without a session, 403 across sites, 403 to a guest account (the app's guest
 * middleware, `GUEST_LIMITED_PATHS.comment`), 429 past the rate limit, 404 when no live post has
 * the slug (the answer of the public blog), 415 for a body not declared as JSON, 413 over the byte
 * cap, 400 for a body that is not JSON or not `{ body }`.
 */
export function createBlogCommentsRoute(
  dependencies: BlogCommentsRouteDependencies,
): Hono<APIContext> {
  return new Hono<APIContext>()
    .use(dependencies.auth.isAuthenticated2FA)
    .use(dependencies.mutationGuards.signedIn)
    .use(dependencies.limit)
    .post(`/`, async (c) => {
      const slug = c.req.param(`slug`) ?? ``
      if (blogSlugProblem(slug) !== null) {
        return errorResponse(c, `not_found`, { message: BLOG_POST_NOT_FOUND })
      }
      const input = blogCommentCreateSchema(
        await readJsonBody(c, {
          maxBytes: BLOG_COMMENT_BODY_MAX_BYTES,
          requireJsonContentType: true,
        }),
      )
      if (input instanceof type.errors) return validationResponse(c, input)
      if (hasUnstorableTextCharacters(input.body)) {
        return errorResponse(c, `bad_request`, {
          message: `Remove the broken or invisible character.`,
          reason: `validation`,
          fields: { body: { code: `unstorableCharacters` } },
        })
      }
      const comment = await dependencies.create(slug, c.get(`auth`)!.user.id, input.body)
      if (!comment) return errorResponse(c, `not_found`, { message: BLOG_POST_NOT_FOUND })
      return c.json({ comment }, 201)
    })
}
