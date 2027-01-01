import type { Hono } from "hono"
import type { Sql } from "@spy4x/server/db"
import type { RedisKvStore } from "@spy4x/server/kv"
import { enqueueEmailCodeMail } from "@server/jobs/email-code-mail.ts"
import type { APIContext } from "../_types.ts"
import type { AuthRateLimits } from "../middlewares/auth-rate-limits.ts"
import type { MutationGuards } from "../middlewares/mutation-guards.ts"
import type { requestTrace } from "@server/http/request-trace.ts"
import type { SignIn } from "../services/sign-in.ts"
import { createAppHandOffStore } from "../services/oauth-app-hand-off.ts"
import { createTotpFailures } from "@server/auth/totp-failures.ts"
import { createEmailCodeFailures } from "../services/email-code-failures.ts"
import { createPasswordFailures } from "../services/password-failures.ts"
import { createPasswordFingerprint, createSignInDevice } from "../services/sign-in-device.ts"
import { createViewAsRoutes } from "./view-as.ts"
import { createOAuthRoute } from "./auth-oauth.ts"
import { createPasskeyRoute } from "./auth-passkeys.ts"
import { createGuestRoute } from "./auth-guest.ts"
import { type AuthRouteDependencies, createAuthRoute } from "./auth.ts"

/** What the `/auth` route cluster needs from `index.ts`. */
export interface AuthRoutesMount {
  signIn: SignIn
  sql: Sql
  kv: RedisKvStore
  mutationGuards: MutationGuards
  rateLimits: AuthRateLimits
  emit: AuthRouteDependencies["emit"]
  logError: (message: string, error: unknown) => void
  webAppUrl: string
  adminAppUrl: string | null
  spa: boolean
  isDev: boolean
  authCookieSecret: string
  demo: AuthRouteDependencies["demo"]
  botCheck: AuthRouteDependencies["botCheck"]
  mail: AuthRouteDependencies["mail"]
  getTrace: typeof requestTrace
}

/**
 * Mounts the `/auth` routes in order: view-as, OAuth, passkeys and guest run before
 * `createAuthRoute`, whose session middleware would otherwise answer for their public paths too.
 * Returns the operator half of view-as and the shared TOTP lockout counter.
 */
export function mountAuthRoutes(app: Hono<APIContext>, options: AuthRoutesMount) {
  const { signIn, sql, kv, mutationGuards, rateLimits, emit, logError, webAppUrl } = options
  // Before the auth routes: their session middleware would answer for the public paths here too.
  const viewAs = createViewAsRoutes({
    signIn,
    kv,
    limit: rateLimits.normal,
    webAppUrl,
    adminAppUrl: options.adminAppUrl,
    spa: options.spa,
  })
  app.route("/auth", viewAs.auth)
  app.route(
    "/auth",
    createOAuthRoute({
      signIn,
      emit,
      mutationGuards,
      rateLimits,
      origin: webAppUrl,
      logError,
      appHandOff: createAppHandOffStore(kv),
    }),
  )
  app.route("/auth", createPasskeyRoute({ signIn, mutationGuards, rateLimits }))
  app.route("/auth", createGuestRoute({ signIn, mutationGuards, rateLimits }))
  const totpFailures = createTotpFailures({ sql })
  app.route(
    "/auth",
    createAuthRoute({
      signIn,
      emit,
      mutationGuards,
      rateLimits,
      totpFailures,
      passwordFailures: createPasswordFailures({ sql }),
      // The same secret and `Secure` rule as the session cookie (`services/auth.ts`).
      signInDevice: createSignInDevice({
        cookieSecret: options.authCookieSecret,
        secureCookie: !options.isDev,
        passwordFingerprint: createPasswordFingerprint(sql),
      }),
      emailCodeFailures: createEmailCodeFailures({ sql }),
      requestEmailCode: (userId, email) =>
        enqueueEmailCodeMail(sql, userId, email, options.getTrace()),
      demo: options.demo,
      botCheck: options.botCheck,
      mail: options.mail,
    }),
  )
  return { viewAsAdmin: viewAs.admin, totpFailures }
}
