import { ATTACHMENT_UPLOAD_BUDGET } from "@domain/attachments"
import { OPERATION_BUDGET, type OperationBudget } from "../middlewares/operation-rate-limits.ts"
import { processEnv } from "@spy4x/platform/server/process"
import { isSpaOn, readApiEnv, wholeNumber } from "./config-env.ts"
import { vapidKeysPath } from "@server/push/web-push-service.ts"
import { isDemoMode } from "@server/auth/demo-accounts.ts"
import type { SignUpMode } from "./sign-up-gate.ts"
import { readNotesSetup } from "@server/notes/setup.ts"
import { isSearchInsightsOn } from "@server/search-insights/settings.ts"

const env = readApiEnv(processEnv)
// loadConfig names a failing variable but not the rule it broke, so these say it outright.
if (env.AUTH_COOKIE_SECRET.length < 32) {
  throw new Error("AUTH_COOKIE_SECRET must be at least 32 characters (openssl rand -hex 32)")
}
if (env.AUTH_PEPPER.length < 32) {
  throw new Error("AUTH_PEPPER must be at least 32 characters (openssl rand -hex 32)")
}

export class Config {
  env = env.ENV
  authCookieSecret = env.AUTH_COOKIE_SECRET
  authPepper = env.AUTH_PEPPER
  devEmail = env.DEV_EMAIL
  vapidKeysPath = vapidKeysPath(env)
  errorReportDsn = env.ERROR_REPORT_DSN
  /** The client id and secret of each sign-in provider; one without both is off. */
  oauth = {
    google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET },
    github: { clientId: env.GITHUB_CLIENT_ID, clientSecret: env.GITHUB_CLIENT_SECRET },
  }
  authSessionDurationMin = 60 * 24 * 30 * 2 // 2 months
  /** Who may make an account: anyone, or only people a member invited (`SIGN_UP`). */
  signUp: SignUpMode = env.SIGN_UP ?? `open`
  /**
   * "Try it now": one click into the app as a guest. On unless `GUEST_MODE=false`; `createSignIn`
   * turns it off where sign-up is by invitation, since a guest is an account nobody invited.
   */
  guestMode = env.GUEST_MODE !== "false"
  /** Whether the SPA runs (`isSpaOn`); `false` closes its account routes. */
  spa = isSpaOn(env)
  /** The notes example: on unless `NOTES=false` (`readNotesSetup`); off, nothing serves notes. */
  notes = readNotesSetup(processEnv)
  /** Whether the palette's searches are counted: on unless `SEARCH_INSIGHTS=false`. */
  searchInsights = isSearchInsightsOn(processEnv)
  /** What one person may upload to attachments and pictures per hour (docs/files.md, "Upload budget"). */
  attachmentUploadBudget = {
    files: wholeNumber(
      "ATTACHMENT_UPLOAD_FILES_PER_HOUR",
      env.ATTACHMENT_UPLOAD_FILES_PER_HOUR,
      ATTACHMENT_UPLOAD_BUDGET.files,
    ),
    bytes: wholeNumber(
      "ATTACHMENT_UPLOAD_BYTES_PER_HOUR",
      env.ATTACHMENT_UPLOAD_BYTES_PER_HOUR,
      ATTACHMENT_UPLOAD_BUDGET.bytes,
    ),
  }
  /** Operations one person, or one address for guests, may call per minute. */
  operationBudget: OperationBudget = {
    commands: wholeNumber(
      "OPERATION_COMMANDS_PER_MINUTE",
      env.OPERATION_COMMANDS_PER_MINUTE,
      OPERATION_BUDGET.commands,
    ),
    queries: wholeNumber(
      "OPERATION_QUERIES_PER_MINUTE",
      env.OPERATION_QUERIES_PER_MINUTE,
      OPERATION_BUDGET.queries,
    ),
    guestCommands: wholeNumber(
      "GUEST_OPERATION_COMMANDS_PER_MINUTE",
      env.GUEST_OPERATION_COMMANDS_PER_MINUTE,
      OPERATION_BUDGET.guestCommands,
    ),
    guestQueries: wholeNumber(
      "GUEST_OPERATION_QUERIES_PER_MINUTE",
      env.GUEST_OPERATION_QUERIES_PER_MINUTE,
      OPERATION_BUDGET.guestQueries,
    ),
  }
  rateLimiter = {
    windowMs: env.RATE_LIMITER_WINDOW_MS,
    strictLimit: env.RATE_LIMITER_STRICT_LIMIT,
    limit: env.RATE_LIMITER_LIMIT,
    otpWindowMs: env.RATE_LIMITER_OTP_WINDOW_MS,
    otpLimit: env.RATE_LIMITER_OTP_LIMIT,
  }

  // Web App Configuration
  domain = env.DOMAIN
  webAppUrl = `http${this.isDev ? "" : "s"}://${this.domain}`
  /** The admin app's host, or `null` when it is not deployed and the operator area is off. */
  adminDomain = env.ADMIN_DOMAIN || null
  /** Whether the public demo is on (docs/demo.md): its public admin account then works. */
  demo = isDemoMode({ DEMO_MODE: env.DEMO_MODE })
  /** `LARGE_IMPORTS`, read by `largeImportsOn`. */
  largeImports = env.LARGE_IMPORTS
  adminAppUrl = this.adminDomain ? `http${this.isDev ? "" : "s"}://${this.adminDomain}` : null
  /** The proxies allowed to name the client in `X-Real-IP` (`@spy4x/server/http/trusted-proxy`). */
  proxyHosts = (env.PROXY_HOSTS ?? "").split(",").map((host) => host.trim()).filter(Boolean)
  /** The release this process was built from, for the operator area's System page. */
  build = { version: env.APP_VERSION || null, commit: env.APP_COMMIT || null }

  /** The Android app that may use this site's passkeys (docs/android.md, "Passkeys"), or `null`. */
  androidApp = env.android

  /** The file store's address, bucket and key (docs/files.md); `null` with `FILES=false`. */
  files = env.files

  kv = {
    hostname: env.KV_HOSTNAME,
    port: env.KV_PORT,
    password: env.KV_PASSWORD,
  }

  get isDev() {
    return this.env === "dev"
  }
  get isProd() {
    return this.env === "prod"
  }
}

export const config = new Config()
