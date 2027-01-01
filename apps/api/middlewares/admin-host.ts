import type { MiddlewareHandler } from "hono"
import type { APIContext } from "../_types.ts"
import { errorResponse } from "../services/error-response.ts"
import { isOAuthPath } from "@platform/oauth-paths.ts"

/** The operator area's routes, under the API's base path. */
export const ADMIN_API_PREFIX = "/api/admin"

/**
 * The only routes besides the operator area that the admin app's host reaches: who is signed in
 * and their address (the account cell shows it when they have no name), sign-in with a password,
 * its authenticator code, sign-out, and the public demo's admin account for the sign-in page.
 * Everything else the product does (sign-up, Google and GitHub, notes, groups) stays on the web
 * app's host.
 */
export const ADMIN_HOST_AUTH_PATHS: readonly string[] = [
  "/api/auth/me",
  "/api/auth/email",
  "/api/auth/password/check",
  "/api/auth/totp/check",
  "/api/auth/sign-out",
  "/api/auth/demo",
]

/** Sign-up, sign-in and every other account route of the web app, under the API's base path. */
export const AUTH_API_PREFIX = "/api/auth"

/**
 * The answer to the public demo's admin account (docs/demo.md) outside the admin host: at
 * sign-in on the web app, and to its session cookie replayed to any other host.
 */
export const DEMO_ADMIN_ELSEWHERE = `This account signs in to the admin panel only`

/** Sign-out, the one account route the web app's host keeps without the SPA. */
const SIGN_OUT_PATH = `/api/auth/sign-out`

/** Opening a view replaces the app session. Never renew or clear a prior cookie on this request. */
export const VIEW_AS_PATH = "/api/auth/view-as"

/** The API that takes personal tokens, REST and MCP, under the API's base path. */
const TOKEN_API_PREFIX = `/api/v1`

/** Whether `path` is the operator area or a route under it. */
export function isAdminApiPath(path: string): boolean {
  return path === ADMIN_API_PREFIX || path.startsWith(`${ADMIN_API_PREFIX}/`)
}

/** Whether `path` is one of the web app's account routes. */
function isAuthApiPath(path: string): boolean {
  return path === AUTH_API_PREFIX || path.startsWith(`${AUTH_API_PREFIX}/`)
}

/** Whether `path` is the token API or a route under it. */
function isTokenApiPath(path: string): boolean {
  return path === TOKEN_API_PREFIX || path.startsWith(`${TOKEN_API_PREFIX}/`)
}

/** Whether `path` is where an OAuth path of the app's host reaches the API, under its base path. */
function isOAuthApiPath(path: string): boolean {
  return path.startsWith(`/api/`) && isOAuthPath(path.slice(`/api`.length))
}

/**
 * The path as the gate checks it: the decoded one the router matches (`/api/%61dmin` is the
 * operator area too), with repeated slashes collapsed and in lower case.
 */
function gatePath(path: string): string {
  return path.replace(/\/{2,}/g, `/`).toLowerCase()
}

/**
 * Whether the request's session counts as none: when opening a view and, without the SPA,
 * on every host but the admin host, on every path but sign-out. `createApiApp` then skips
 * reading the session, so a session from before the switch is neither marked as used nor,
 * for a guest, renewed there. Sign-out still reads it, so it can end.
 */
export function ignoresSession(
  request: { url: string; path: string },
  adminHost: string | null,
  spa: boolean,
): boolean {
  const path = gatePath(request.path)
  return path === VIEW_AS_PATH ||
    !spa && !isAdminHost(request.url, adminHost) && path !== SIGN_OUT_PATH
}

/**
 * Keeps the admin app and the web app apart on the API they share. The admin app runs on
 * its own host (`ADMIN_DOMAIN`), so its session cookie is that host's alone. This gate makes the
 * API hold the same line:
 *
 * - On the admin host, only the operator area and {@link ADMIN_HOST_AUTH_PATHS} answer; every
 *   other path is 404.
 * - On any other host, the operator area is 404: a session of the web app, or a script on its
 *   page, never reaches it.
 * - With no admin host configured, the operator area is 404 everywhere.
 * - Without the SPA (`spa: false`, `SPA=false`), every account route under `/api/auth` but
 *   sign-out is 404 on every host but the admin host: sign-up, sign-in codes, Google and GitHub,
 *   guests and passkeys. Nobody can make or enter an account there, and the admin host keeps its
 *   own sign-in. The token API under `/api/v1`, REST and MCP, is 404 there too, so a token made
 *   before the switch stops working; an operator still lists and revokes it in the admin panel.
 *   So are the OAuth paths (`isOAuthPath`), which would lead an app to that API.
 *   A session made before the switch is no session there ({@link ignoresSession}).
 *
 * - On the public demo (`isPublicDemoAdmin` given), a session of its shared admin account answers
 *   401 on every host but the admin host. Its cookie is the admin host's alone in a browser, but a
 *   script can send it anywhere, and on the web app's host it would change the shared password or
 *   second factor, or delete the account and so reset the whole demo.
 *
 * The path is the one the router matches, with its percent-escapes decoded, so an escaped letter
 * (`/api/%61dmin`) cannot reach a route the gate did not check. The gate checks it with repeated
 * slashes collapsed and in lower case, so `/api//admin` or `/API/auth` stays closed should the
 * router ever match such a spelling; what the router matches does not change. The host is the
 * request's own, as the proxy passed it on (see {@link isAdminHost}). The role check in the
 * operator area's
 * route still decides who may use it; this gate only decides from where.
 */
export function createAdminHostGate(
  adminHost: string | null,
  { spa = true, isPublicDemoAdmin }: {
    spa?: boolean
    /** On the public demo only: whether the user is its shared admin account. */
    isPublicDemoAdmin?: (userId: number) => Promise<boolean>
  } = {},
): MiddlewareHandler<APIContext> {
  return async (c, next) => {
    const path = gatePath(c.req.path)
    const onAdminHost = isAdminHost(c.req.url, adminHost)
    const allowed = onAdminHost
      ? isAdminApiPath(path) || ADMIN_HOST_AUTH_PATHS.includes(path)
      : !isAdminApiPath(path) &&
        (spa || path === SIGN_OUT_PATH ||
          !isAuthApiPath(path) && !isTokenApiPath(path) && !isOAuthApiPath(path))
    if (!allowed) return errorResponse(c, `not_found`, { message: "Not found" })
    const userId = c.get(`auth`)?.user.id
    if (!onAdminHost && userId !== undefined && await isPublicDemoAdmin?.(userId)) {
      return errorResponse(c, `unauthorized`, {
        message: DEMO_ADMIN_ELSEWHERE,
        reason: `DEMO_ADMIN_ELSEWHERE`,
      })
    }
    await next()
  }
}

/**
 * Whether the request came to the admin app's host. Behind the TLS-terminating proxy the API sees
 * `http://`, so a Host header of `admin.example.com:443` keeps its port in the URL: the default
 * ports (`:80`, `:443`) are dropped from both sides, and any other port must match exactly.
 */
export function isAdminHost(url: string, adminHost: string | null): boolean {
  return adminHost !== null &&
    withoutDefaultPort(new URL(url).host) === withoutDefaultPort(adminHost)
}

/** `host` in lower case without a `:80` or `:443` port. */
function withoutDefaultPort(host: string): string {
  return host.toLowerCase().replace(/:(80|443)$/, ``)
}
