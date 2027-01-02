import type { MiddlewareHandler } from "hono"
import { type Clock, createStoreLimiter, type RateLimitStore } from "@spy4x/platform/rate-limit"
import {
  createRateLimitMiddleware,
  type RateLimitContext,
  serveRemoteAddr,
} from "@spy4x/platform/rate-limit/hono"
import { BLOG_COMMENT_RATE_WINDOW_MS, BLOG_COMMENTS_PER_USER } from "@domain/blog"
import type { APIContext } from "../_types.ts"
import { userThenVisitor } from "@server/http/client-ip.ts"
import type { AppAuthState } from "../services/sign-in.ts"

export interface BlogCommentRateLimitSettings {
  /** Builds the store of the limiter; `name` is its key prefix. See `AuthRateLimitSettings.store`. */
  store: (name: string) => RateLimitStore
  /** Injected by tests. */
  clock?: Clock
}

/**
 * The limit of writing comments: {@link BLOG_COMMENTS_PER_USER} per signed-in person and
 * {@link BLOG_COMMENT_RATE_WINDOW_MS}, every attempt counted, the refused ones too. It answers 429
 * with `Retry-After`. Like the invitation limits it refuses the request when its store fails
 * (Hono answers 500): it stands between a spammer and the operator's queue.
 */
export function createBlogCommentRateLimit(
  settings: BlogCommentRateLimitSettings,
): MiddlewareHandler<APIContext> {
  const limiter = createStoreLimiter(settings.store(`ratelimit-blog-comment`), {
    windowMs: BLOG_COMMENT_RATE_WINDOW_MS,
    limit: BLOG_COMMENTS_PER_USER,
    clock: settings.clock,
  })
  const userId = (_: Request, context: RateLimitContext<APIContext>) =>
    (context.get?.(`auth`) as AppAuthState | null | undefined)?.user.id?.toString()
  return createRateLimitMiddleware(limiter, {
    remoteAddr: serveRemoteAddr,
    keyResolver: userThenVisitor<APIContext>(userId),
    keyPrefix: `blog-comment:`,
  })
}
