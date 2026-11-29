import { Hono } from "hono"
import type { MiddlewareHandler } from "hono"
import { isUuid } from "@spy4x/platform/universal/uuid"
import { BlogVideoError, parseBlogUploadTokenCreate } from "@domain/blog"
import type { APIContext } from "../../_types.ts"
import type { BlogUploadTokens } from "../../services/blog-upload-tokens.ts"
import { readFeatureJson } from "../../services/json-body.ts"
import { PasswordLockedError, passwordLockedMessage } from "../../services/password-locked.ts"
import { errorResponse } from "../../services/error-response.ts"
import { blogVideoErrorResponse } from "./blog-videos.ts"

/** What the upload token routes need. */
export interface AdminBlogUploadTokensRouteDependencies {
  limit: MiddlewareHandler<APIContext>
  /** The stricter limit of a step that checks the password. */
  passwordLimit: MiddlewareHandler<APIContext>
  tokens: Pick<BlogUploadTokens, `list` | `create` | `revoke`>
}

/**
 * The operator's upload tokens (docs/blog.md, "Videos"), a module of the operator area, so behind
 * its session gate, second factor and demo guard:
 *
 * - `GET /blog/upload-tokens` lists every live token, never a secret or a hash.
 * - `POST /blog/upload-tokens` creates one: `{ name, expiresInDays, password }` → 201
 *   `{ token, secret }`, the only answer that ever carries the secret.
 * - `DELETE /blog/upload-tokens/:id` revokes one → 204.
 */
export function createAdminBlogUploadTokensRoute(
  dependencies: AdminBlogUploadTokensRouteDependencies,
): Hono<APIContext> {
  return new Hono<APIContext>()
    .onError((error, c) => {
      // Too many wrong passwords at the signed-in steps: the lock they all share runs.
      if (error instanceof PasswordLockedError) {
        c.header(`Retry-After`, String(Math.ceil(error.retryAfterMs / 1000)))
        return errorResponse(c, `rate_limited`, {
          message: passwordLockedMessage(error.retryAfterMs),
          reason: `PASSWORD_LOCKED`,
        })
      }
      return blogVideoErrorResponse(c, error)
    })
    .get(`/blog/upload-tokens`, dependencies.limit, async (c) => {
      return c.json({ tokens: await dependencies.tokens.list() })
    })
    .post(`/blog/upload-tokens`, dependencies.limit, dependencies.passwordLimit, async (c) => {
      const body = await readFeatureJson(
        c,
        (message) => new BlogVideoError(`INVALID_REQUEST`, message),
      )
      const request = parseBlogUploadTokenCreate(body)
      const created = await dependencies.tokens.create(c, c.get(`auth`)!.user.id, request)
      c.header(`Cache-Control`, `no-store`)
      return c.json(created, 201)
    })
    .delete(`/blog/upload-tokens/:id`, dependencies.limit, async (c) => {
      const id = c.req.param(`id`)
      if (!isUuid(id)) throw new BlogVideoError(`TOKEN_NOT_FOUND`, `Upload token not found`)
      await dependencies.tokens.revoke(c, c.get(`auth`)!.user.id, id.toLowerCase())
      return c.body(null, 204)
    })
}
