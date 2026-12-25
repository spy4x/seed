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
export interface ApiTokensMount
  extends Pick<ApiTokensOptions, "db" | "key" | "mayAuditRefusal" | "logError"> {
  signIn: Pick<SignIn, "auth" | "hasPassword" | "verifyPassword" | "countPasswordCheck">
  mutationGuards: MutationGuards
  rateLimits: Pick<AuthRateLimits, "normal" | "strictByUser">
}

/**
 * Mounts the signed-in person's API tokens (`/tokens`) and app credentials (`/app-credentials`),
 * whose creates check the same password under the same limits, and returns the tokens' service.
 */
export function mountApiTokens(app: Hono<APIContext>, options: ApiTokensMount): ApiTokens {
  const { db, signIn, mutationGuards, rateLimits } = options
  const passwordChecks: Pick<ApiTokensOptions, "db" | "checkPassword" | "countPasswordCheck"> = {
    db,
    checkPassword: async (tx, userId, password) =>
      (await signIn.hasPassword(userId, tx))
        ? await signIn.verifyPassword(userId, password, tx)
        : null,
    countPasswordCheck: signIn.countPasswordCheck,
  }
  const tokens = createApiTokens({
    ...passwordChecks,
    key: options.key,
    mayAuditRefusal: options.mayAuditRefusal,
    logError: options.logError,
  })
  const guards = {
    auth: signIn.auth,
    mutationGuards,
    limit: rateLimits.normal,
    passwordLimit: rateLimits.strictByUser,
  }
  app.route("/tokens", createApiTokensRoute({ ...guards, tokens }))
  const checkedWrite = passwordCheckedWrite(passwordChecks)
  const credentials = createAppCredentials({ db, checkedWrite })
  app.route("/app-credentials", createAppCredentialsRoute({ ...guards, credentials }))
  return tokens
}
