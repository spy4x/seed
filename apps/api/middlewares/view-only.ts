import type { MiddlewareHandler } from "hono"
import type { APIContext } from "../_types.ts"
import { viewOnlyResponse } from "../services/error-response.ts"

/** The methods that only read, which a "view as" session may send. */
const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"])

/** Sign-out, the one write a "view as" session may send: it ends the view. */
const SIGN_OUT = "/api/auth/sign-out"

/** The calls (`POST /api/call/<name>`): the command bus refuses their commands (`refuseViewOnly`). */
const CALLS = "/api/call/"

/**
 * Refuses with 403 `VIEW_ONLY` every request of a read-only "view as" session that is not a
 * read, before any route. Deny by default: mounted once in front of every route, it holds for a
 * write route whatever guard that route mounts, and for one added later.
 */
export const refuseViewWrites: MiddlewareHandler<APIContext> = async (c, next) => {
  const { method, path } = c.req
  if (
    c.get("auth")?.viewAs && !READ_METHODS.has(method) && path !== SIGN_OUT &&
    !path.startsWith(CALLS)
  ) {
    return viewOnlyResponse(c)
  }
  await next()
}
