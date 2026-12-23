import type { ErrorReporter } from "@spy4x/platform"
import { createTokenApiResources } from "../features/token-api-resources.ts"
import type { TokenRateLimits } from "../middlewares/token-rate-limits.ts"
import type { TokenApiDependencies } from "../routes/token-api.ts"
import { activityCursor } from "./activity-cursor.ts"
import { config } from "./config.ts"
import { groupFileRateLimits } from "./group-file-rate-limits.ts"
import { log } from "./log.ts"
import { noteListCursor } from "./note-list-cursor.ts"
import { fillTokenMessages } from "./session-gate.ts"

/** The token API's resources for this server's settings: `index.ts` mounts their routes. */
export const tokenApiResources = createTokenApiResources({
  notes: config.notes,
  filesOn: config.files !== null,
  noteListCursor,
  activityCursor,
  exportByUser: groupFileRateLimits.exportByUser,
})

// The buses' gate lets a token send only the messages of the same list.
fillTokenMessages(tokenApiResources)

/** Both MCP servers share rate limits and report tool failures even when HTTP answers 200. */
export function createMcpOptions(
  limits: TokenRateLimits,
  errorReporter: ErrorReporter,
): Pick<TokenApiDependencies, `limitByIp` | `limitByToken` | `reportError`> {
  return {
    limitByIp: limits.failuresByIp,
    limitByToken: limits.byToken,
    reportError(c, error) {
      log(`error: the token API answered ${c.req.method} ${c.req.path} despite an error`, error)
      void errorReporter.report(error, {
        tags: { request_id: c.get("requestId") ?? "" },
        request: { method: c.req.method, path: c.req.path },
      })
    },
  }
}
