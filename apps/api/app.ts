import { Hono, type MiddlewareHandler } from "hono"
import {
  applyBaseMiddleware,
  type BaseMiddlewareOptions,
} from "@spy4x/server/request-log/base-middleware"
import { securityHeaders } from "@spy4x/server/http/security-headers"
import { requireBoundUser } from "./middlewares/bound-user.ts"
import { createAdminHostGate, ignoresSession } from "./middlewares/admin-host.ts"
import { type IsProxyPeer, requireProxyForForwardedHeaders } from "@spy4x/server/http/trusted-proxy"
import { serveRemoteAddr } from "@spy4x/platform/rate-limit/hono"
import { getContext } from "hono/context-storage"
import type { APIContext } from "./_types.ts"
import { requestClientIp } from "@server/http/client-ip.ts"
import {
  errorResponse,
  libraryRefusals,
  unhandledErrorResponse,
} from "./services/error-response.ts"

/**
 * Adds the client's address (`ip=…`, read as the per-IP rate limits read it) to each line the
 * request log writes, so abuse can be traced to a network. The log keeps its retention. An
 * address named by a peer that is not the proxy still shows on its line: the request is refused
 * (403) after the log has started it.
 */
function withClientIp(write: (...data: unknown[]) => void): (...data: unknown[]) => void {
  return (...data) => {
    let ip: string | undefined
    try {
      ip = requestClientIp(getContext())
    } catch {
      // Outside a request: nothing to add.
    }
    write(...data, ...(ip === undefined ? [] : [`ip=${ip}`]))
  }
}

/**
 * Drops a client's `X-Request-Id` before the base middleware reads it, so every request id is one
 * the server made (a version 7 UUID): a caller cannot give many requests, or the mails they cause,
 * one id of its choosing. An incoming request's headers are read-only, so the request gets a copy of
 * them; it stays the same object, because a WebSocket opens only on the request `serve` handed in.
 */
const dropClientRequestId: MiddlewareHandler = async (c, next) => {
  if (c.req.raw.headers.has(`x-request-id`)) {
    const headers = new Headers(c.req.raw.headers)
    headers.delete(`x-request-id`)
    Object.defineProperty(c.req.raw, `headers`, { value: headers })
  }
  await next()
}

/**
 * The API's app before any route is mounted: the base path, the security headers, the request log
 * and session parser, and the one check every route stands behind (`requireBoundUser`): a request
 * whose page names another user than the session's is refused, whatever it asks for (ADR 003). It
 * is here, and not in each route, so a new route cannot forget it.
 *
 * A request that names its client in `X-Real-IP` or a like header is refused unless it comes from
 * a trusted proxy (`isProxyPeer`), so a container beside the API cannot pick the address the rate
 * limits count it under (`requireProxyForForwardedHeaders`).
 *
 * The admin host gate stands there too: the admin app's host reaches the operator area and its
 * own sign-in only, and no other host reaches the operator area (`createAdminHostGate`). Without
 * the SPA (`spa: false`) no host but the admin host reaches the account routes but sign-out or the
 * token API either, and there the session parser does not run but for sign-out
 * (`ignoresSession`): a session from before the switch is none, never marked as used or renewed.
 *
 * The security headers go first, so no middleware can answer in front of them: they are on a
 * route's answer, on the refusal of the page-user check, on the 404 of an unknown address and on
 * the 500 of an error. The API answers JSON, so the policy is the library's strictest, with
 * nothing added; its one page, `/authorize`, brings its own (docs/security-headers.md).
 *
 * The 404 of an unknown address and the answer to an error no route handled use the API's one
 * error body too (docs/api-errors.md), and so does every refusal of a shared library's middleware
 * (`libraryRefusals`), so a client never meets a second error shape.
 */
export async function createApiApp(
  options: BaseMiddlewareOptions & {
    adminHost?: string | null
    /** Whether the SPA runs (`SPA`); `false` closes its account routes. */
    spa?: boolean
    /** On the public demo only: whether the user is its shared admin account (docs/demo.md). */
    isPublicDemoAdmin?: (userId: number) => Promise<boolean>
    isProxyPeer: IsProxyPeer
  },
): Promise<Hono<APIContext>> {
  const { adminHost = null, spa = true, isPublicDemoAdmin, isProxyPeer, ...base } = options
  const app = new Hono<APIContext>().basePath("/api")
  app.use("*", await securityHeaders())
  app.use("*", libraryRefusals)
  app.use("*", dropClientRequestId)
  const { parseAuth } = base
  applyBaseMiddleware(app, {
    ...base,
    write: withClientIp(base.write),
    parseAuth: parseAuth && (async (c, next) => {
      if (!ignoresSession(c.req, adminHost, spa)) return await parseAuth(c, next)
      c.set(`auth`, null)
      await next()
    }),
  })
  // After the base middleware, which sets a plain-text handler of its own.
  app.onError((error, c) => unhandledErrorResponse(c, error))
  app.notFound((c) => errorResponse(c, `not_found`, { message: `Not found` }))
  app.use(
    "*",
    requireProxyForForwardedHeaders<APIContext>(isProxyPeer, { remoteAddr: serveRemoteAddr }),
  )
  app.use("*", createAdminHostGate(adminHost, { spa, isPublicDemoAdmin }))
  app.use("*", requireBoundUser)
  return app
}
