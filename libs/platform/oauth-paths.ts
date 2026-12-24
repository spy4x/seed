/**
 * The addresses on the app's own host where an app that connects over OAuth looks for the
 * authorization server. They belong to the API, which answers under `/api`, so whatever serves the
 * host sends them there with that prefix: Traefik (`infra/compose/compose.shared.yml`) and the
 * browser tests' proxies.
 */

/** The discovery files. A client may ask for one with the resource's own path below it. */
export const OAUTH_DISCOVERY_PATHS: readonly string[] = [
  "/.well-known/oauth-authorization-server",
  "/.well-known/oauth-protected-resource",
]

/** The page where a person approves an app. An app sends people there with its request in the query. */
export const AUTHORIZE_PATH = "/authorize"

/** The endpoints, each matched exactly. */
export const OAUTH_ENDPOINT_PATHS: readonly string[] = [AUTHORIZE_PATH, "/token", "/revoke"]

/** Whether `path`, without a query, is one of the OAuth addresses. */
export function isOAuthPath(path: string): boolean {
  return OAUTH_ENDPOINT_PATHS.includes(path) ||
    OAUTH_DISCOVERY_PATHS.some((base) => path === base || path.startsWith(`${base}/`))
}

/**
 * The path the API gets for a request to `target` (a path with an optional query) on the app's
 * host, query kept: the same one under `/api`, an OAuth one with `/api` in front. Null when the
 * request is not the API's.
 */
export function apiRequestTarget(target: string): string | null {
  const [path] = target.split("?", 1)
  if (path === "/api" || path.startsWith("/api/")) return target
  return isOAuthPath(path) ? `/api${target}` : null
}
