import type { Hono } from "hono"
import type { APIContext } from "../_types.ts"
import type { AuthRateLimits } from "../middlewares/auth-rate-limits.ts"
import type { MutationGuards } from "../middlewares/mutation-guards.ts"
import {
  type ApiTokens,
  type ApiTokensOptions,
  createApiTokens,
  passwordCheckedWrite,
} from "../services/api-tokens.ts"
import { createAppCredentials } from "../services/app-credentials.ts"
import type { SignIn } from "../services/sign-in.ts"
import { createApiTokensRoute } from "./api-tokens.ts"
import { createAppCredentialsRoute } from "./app-credentials.ts"

/** What a person's token and app credentials routes need from `index.ts`. */
export interface ApiTokensMount {
  tokenOptions: ApiTokensOptions
  auth: SignIn["auth"]
  mutationGuards: MutationGuards
  rateLimits: Pick<AuthRateLimits, "normal" | "strictByUser">
}

/**
 * Mounts the signed-in person's API tokens (`/tokens`) and app credentials (`/app-credentials`),
 * whose creates check the same password under the same limits, and returns the tokens' service.
 */
export function mountApiTokens(app: Hono<APIContext>, options: ApiTokensMount): ApiTokens {
  const { tokenOptions, auth, mutationGuards, rateLimits } = options
  const tokens = createApiTokens(tokenOptions)
  const guards = {
    auth,
    mutationGuards,
    limit: rateLimits.normal,
    passwordLimit: rateLimits.strictByUser,
  }
  app.route("/tokens", createApiTokensRoute({ ...guards, tokens }))
  const checkedWrite = passwordCheckedWrite(tokenOptions)
  const credentials = createAppCredentials({ db: tokenOptions.db, checkedWrite })
  app.route("/app-credentials", createAppCredentialsRoute({ ...guards, credentials }))
  return tokens
}
