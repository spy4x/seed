import type { Context } from "hono"
import { clientIp } from "@spy4x/platform/rate-limit"
import { type RateLimitContext, serveRemoteAddr } from "@spy4x/platform/rate-limit/hono"

/**
 * The client's address, read as the per-IP rate limits read it: the `X-Real-IP` header the proxy
 * sets, else the connection's peer. `requireProxyForForwardedHeaders` (`app.ts`) refuses a request
 * whose header comes from anyone but the proxy, though only after the request log wrote its line.
 * Always a canonical IP address (or the
 * transport's own peer name), so it is safe in a log line. A request with no peer address (none
 * on Node or Bun, as on Deno) counts as `0.0.0.0`, so such requests share one rate-limit bucket;
 * with the API on TCP this does not happen.
 */
export function requestClientIp(c: Context): string {
  // `c.env` is what `serve` (`@spy4x/platform/server/serve`) hands Hono, the same object the
  // per-IP limits read.
  const remoteAddr = serveRemoteAddr({ req: c.req.raw, env: c.env } as RateLimitContext)
  return clientIp(c.req.raw, remoteAddr, `x-real-ip`)
}
