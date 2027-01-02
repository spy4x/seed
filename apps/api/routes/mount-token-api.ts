import type { Hono } from "hono"
import { countApiCall } from "@server/api-tokens/api-call-counts.ts"
import { createClientMetadataFetcher } from "@spy4x/server/mcp-oauth"
import type { APIContext } from "../_types.ts"
import type { ApiTokens } from "../services/api-tokens.ts"
import { createMcpGrants } from "../services/mcp-grants.ts"
import { tokenApiResources } from "../services/token-api.ts"
import { createMcpOAuth, type McpOAuthOptions } from "./mcp-oauth.ts"
import { createTokenApiRoute, type TokenApiDependencies } from "./token-api.ts"

/** The hosts an app may publish its client address on (docs/mcp.md), in lower case. */
const TRUSTED_HOSTS = ["claude.ai"]

/** What the token API and the authorization server need from `index.ts`. */
export interface TokenApiMount
  extends
    Omit<McpOAuthOptions, "clients" | "trustedHosts" | "tokens">,
    Pick<TokenApiDependencies, "commandBus" | "queryBus" | "limitByIp" | "limitByToken"> {
  openReads: TokenApiDependencies["openReads"]
  tokens: ApiTokens
  reportError: TokenApiDependencies["reportError"]
}

/**
 * Mounts the only routes that accept a token, which accept nothing else (`/v1/mcp` takes a personal
 * token or an OAuth grant), and the authorization server that hands out those grants, at the app
 * host's root: the proxies put `/api` in front (`@platform/oauth-paths.ts`). On whatever `NOTES`
 * says: the resource list leaves the notes' routes out while they are off.
 */
export function mountTokenApi(app: Hono<APIContext>, options: TokenApiMount): void {
  const { sql, tokens, webAppUrl } = options
  const oauth = createMcpOAuth({
    ...options,
    clients: createClientMetadataFetcher({ trustedHosts: TRUSTED_HOSTS }),
    trustedHosts: TRUSTED_HOSTS,
  })
  app.route("/", oauth.app)
  app.route(
    "/v1",
    createTokenApiRoute({
      commandBus: options.commandBus,
      queryBus: options.queryBus,
      limitByIp: options.limitByIp,
      limitByToken: options.limitByToken,
      openReads: options.openReads,
      reportError: options.reportError,
      authenticate: (c, presented) => tokens.authenticate(c, presented),
      authenticateGrant: createMcpGrants({ sql, tokens, webAppUrl }),
      auditRefusal: (c, tokenId, reason) => tokens.auditRefusal(c, tokenId, reason),
      countCall: (_c, groupId) => countApiCall(sql, groupId),
      resourceMetadataUrl: oauth.resourceMetadataUrl,
    }, tokenApiResources),
  )
}
