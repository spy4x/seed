import type { Context, Env } from "hono"
import { clientIp, clientIpBucket, UNKNOWN_CLIENT_IP } from "@spy4x/platform/rate-limit"
import {
  type KeyResolver,
  type RateLimitContext,
  serveRemoteAddr,
} from "@spy4x/platform/rate-limit/hono"
import { type RequestInfo, requestInfoFromContext } from "@spy4x/platform/request-info"
import { CLOUDFLARE_IP_RANGES } from "@spy4x/net/ip"

/**
 * The visitor's address, and the only place that decides it: the limits, the request log, the
 * sessions and the audit rows all read it here (`tests/layer-boundary.test.ts`).
 *
 * It is the `X-Real-IP` the proxy sets, else `remoteAddr`, the connection's peer. When that address
 * is Cloudflare's, it is the visitor Cloudflare names in `CF-Connecting-IP`. `X-Forwarded-For` is
 * never read, and a header that is not an IP address counts as absent. This holds while Traefik's
 * `forwardedHeaders.trustedIPs` is empty, as Seed ships it, so that Traefik writes `X-Real-IP`
 * itself on every request.
 *
 * `requireProxyForForwardedHeaders` (`app.ts`) refuses a request whose headers come from anyone but
 * the proxy, though only after the request log wrote its line. The answer is always a canonical IP
 * address (or the transport's own peer name), so it is safe in a log line. A request with no peer
 * address (none on Node or Bun, as on Deno) counts as `0.0.0.0`, so such requests share one
 * rate-limit bucket; with the API on TCP this does not happen.
 */
export function visitorIp(req: Request, remoteAddr?: string): string {
  return clientIp(req, {
    remoteAddr: clientIp(req, { remoteAddr, trustedProxy: `x-real-ip` }),
    trustedProxy: `cf-connecting-ip`,
    trustedProxies: CLOUDFLARE_IP_RANGES,
  })
}

/** The {@link visitorIp} of a Hono request. */
export function requestClientIp(c: Context): string {
  // `c.env` is what `serve` (`@spy4x/platform/server/serve`) hands Hono, the same object the
  // per-IP limits read.
  return visitorIp(
    c.req.raw,
    serveRemoteAddr({ req: c.req.raw, env: c.env } as RateLimitContext),
  )
}

/**
 * What an audit row or an event records of a request: its id, the visitor's address
 * ({@link visitorIp}; left out when unknown) and the browser.
 */
export function visitorRequestInfo<E extends Env>(c: Context<E>): RequestInfo {
  const ip = requestClientIp(c)
  return { ...requestInfoFromContext(c), ip: ip === UNKNOWN_CLIENT_IP ? undefined : ip }
}

/**
 * The budget a request spends: `user:<id>` for the id `userId` answers, else the visitor's,
 * `ip:<address>` ({@link visitorIp}; IPv6 by its /64). An empty id counts as none.
 */
export function userThenVisitor<E extends Env>(
  userId: (req: Request, context: RateLimitContext<E>) => string | undefined,
): KeyResolver<E> {
  return (req, context) => {
    const id = userId(req, context)
    return id ? `user:${id}` : `ip:${clientIpBucket(visitorIp(req, serveRemoteAddr(context)))}`
  }
}
