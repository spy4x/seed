import { type } from "arktype"
import { loadRuntimeConfig as loadConfigFile } from "@spy4x/platform/browser/runtime-config"
import { CHANGES_WINDOW_MAX, DEFAULT_OFFLINE_WINDOW } from "@domain/groups"

/**
 * What the SPA reads from `/config.json` before it renders. The container writes the file at
 * start-up from `apps/spa/public-env.allow`, so one built image serves any environment. Every key
 * is optional: a missing one means "the default". A key not named here is dropped.
 *
 * `realtime` and `offline` switch the WebSocket module and the local-data module off when they are
 * `false` (`apps/spa/src/modules.ts`, ADR 003); both run by default. `notes` turns the notes
 * example off in the same way, with the API's `NOTES=false` (docs/start-a-product.md). `files` is
 * `false` with the API's `FILES=false`, read exactly as the API reads it (docs/files.md, "Without files"): the app draws no control
 * that uploads a file or asks for a data export. `searchInsights` is `false` with the API's
 * `SEARCH_INSIGHTS=false`, read as `isSearchInsightsOn` reads it (docs/search-insights.md): the
 * palette sends no search events. `demo` is `true` only while
 * the public demo is on (docs/demo.md); any other value leaves it off. `demoSignUpUrl` is the
 * real product's sign-up page (`DEMO_SIGN_UP_URL`, which the API validates). `guest` is `false` only
 * when guest accounts are off (docs/guests.md); "Try it now" shows otherwise. `signUp` is the
 * API's `SIGN_UP` (docs/deploy.md, "Who may sign up"): `invite` exactly, as the API reads it, means
 * only invited people sign up and no guests; any other value, or none, means `open`. `site` is the
 * public website's host (`MPA_DOMAIN`), which sign-up links to.
 * `offlineWindow` is how many of a group's newest notes a device keeps (`SPA_OFFLINE_WINDOW`,
 * docs/offline-data.md): `0` keeps every note, a positive integer up to the server's cap sets the
 * window, and empty or invalid values use `DEFAULT_OFFLINE_WINDOW` (with a warning if invalid).
 */
const RuntimeConfigSchema = type({
  "env?": "string",
  "billingProvider?": "string",
  "referrals?": type("unknown").pipe((value): boolean => String(value) === "true"),
  "errorReportDsn?": "string",
  "realtime?": moduleSwitch("realtime"),
  "offline?": moduleSwitch("offline"),
  "notes?": moduleSwitch("notes"),
  // Read as the API's `isFilesOn` reads `FILES`, which compose copies here: off only for `false`.
  "files?": type("unknown").pipe((value): boolean => String(value).trim() !== "false"),
  // Read as the API's `isSearchInsightsOn` reads `SEARCH_INSIGHTS`: off only for `false`.
  "searchInsights?": type("unknown").pipe((value): boolean => String(value).trim() !== "false"),
  "demo?": type("unknown").pipe((value): boolean => String(value) === "true"),
  "demoSignUpUrl?": "string",
  "guest?": type("unknown").pipe((value): boolean => String(value).toLowerCase() !== "false"),
  // The API accepts `invite` only in lower case and refuses to start on anything but it and `open`.
  "signUp?": type("unknown").pipe((value): SignUpMode => value === `invite` ? `invite` : `open`),
  "site?": "string",
  // The website's page on how data is protected (`SECURITY_PAGE`); `AuthView` checks the path.
  "securityPage?": "string",
  "offlineWindow?": offlineWindow(),
  // Cloudflare Turnstile's public site key (docs/bot-check.md); unset or blank is off.
  "turnstileSiteKey?": "string",
  // The Umami the app's events go to, and its website id (docs/analytics.md); either empty is off.
  "umamiOrigin?": "string",
  "umamiWebsiteId?": "string",
}).onUndeclaredKey("delete")

/** Who may make an account on this server: anyone, or only a person with an invitation. */
export type SignUpMode = `open` | `invite`

/**
 * One module switch, read as a boolean. The container writes every value as text, so off is
 * `false` or `0` and on is `true` or `1`, as a JSON value or as text in any letter case. Any other
 * value is refused with a console warning and the module runs, as with no value. It never fails
 * the schema: a mistyped switch must not also drop the rest of the file, the error tracker's
 * address included.
 */
function moduleSwitch(key: string) {
  return type("unknown").pipe((value): boolean => {
    const text = String(value).toLowerCase()
    if (text === "false" || text === "0") return false
    if (text !== "true" && text !== "1") {
      console.warn(
        `Runtime config: "${key}" must be true, false, 1 or 0, so it is ignored and the module runs.`,
      )
    }
    return true
  })
}

/**
 * The device's window of notes, read as a number. The container writes text; `0` keeps every note,
 * empty or invalid values use {@link DEFAULT_OFFLINE_WINDOW}. It never fails the schema.
 */
function offlineWindow() {
  return type("unknown").pipe((value): number => {
    const text = String(value).trim()
    if (text === "0") return 0
    if (text === "") return DEFAULT_OFFLINE_WINDOW
    const count = /^[1-9]\d*$/.test(text) ? Number(text) : NaN
    if (count >= 1 && count <= CHANGES_WINDOW_MAX) return count
    console.warn(
      `Runtime config: "offlineWindow" must be 0 or 1 to ${CHANGES_WINDOW_MAX}, so it is ignored and the default (${DEFAULT_OFFLINE_WINDOW}) is used.`,
    )
    return DEFAULT_OFFLINE_WINDOW
  })
}

export type RuntimeConfig = typeof RuntimeConfigSchema.infer

/** Used when the file is missing or invalid: no error tracker, no environment label. */
export const DEFAULT_RUNTIME_CONFIG: RuntimeConfig = {}

/**
 * Whether this server sells plans, matching the API's `readBillingSetup`: development alone
 * defaults to the fake provider.
 */
export function billingOn(config: Pick<RuntimeConfig, `billingProvider` | `env`>): boolean {
  const provider = config.billingProvider || (config.env === `dev` ? `fake` : `off`)
  return provider === `stripe` || provider === `fake`
}

/**
 * Fetches and validates `/config.json` with `loadRuntimeConfig` of `@spy4x/platform/browser/runtime-config`: the
 * request skips the browser's HTTP cache, and a missing, unreachable or invalid file gives the
 * defaults (and a console warning) rather than a blank page.
 */
export async function loadRuntimeConfig(fetcher?: typeof fetch): Promise<RuntimeConfig> {
  const config = await loadConfigFile(RuntimeConfigSchema, {
    defaults: DEFAULT_RUNTIME_CONFIG,
    fetcher,
  })
  if (config.referrals && !billingOn(config)) {
    return { ...config, referrals: false }
  }
  return config
}
