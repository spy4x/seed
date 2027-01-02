import { FORM_ACTIONS } from "@ui/shell/progressive.tsx"
import { readIndexNowKey } from "@domain/blog"
import { securityPagePath } from "@domain/identity"
import {
  contactHref,
  contactValueProblem,
  normalizeContactValue,
} from "@spy4x/platform/universal/contact"
import { isDemoMode } from "@server/auth/demo-accounts.ts"
import { readNotesSetup } from "@server/notes/setup.ts"

/** What the MPA needs to know about its surroundings. */
export interface MpaConfig {
  /** Where the MPA reaches the API from the server, such as `http://app-api:8000`. Never a browser URL. */
  apiUrl: string
  /**
   * The origin the browser sees the MPA at, such as `https://www.example.com`, from `MPA_DOMAIN`.
   * The MPA refuses a post from any other origin.
   */
  webAppOrigin: string
  /**
   * The origin the API accepts posts from, such as `https://app.example.com`: the value the API
   * derives from `ENV` and `DOMAIN`, where the SPA is served.
   */
  apiOrigin: string
  /**
   * The origin of a demo on a host of its own, such as `https://demo.example.com`, from
   * `DEMO_ORIGIN`: every "try it" link goes to its `/try`. `undefined` keeps them on the app.
   */
  demoOrigin?: string
  /**
   * Only a literal GUEST_MODE=false makes this false. Guest accounts are off on the app then, and
   * also while {@link inviteOnly}.
   */
  guestMode?: boolean
  /**
   * Whether only invited people may make an account: true only for `SIGN_UP=invite`, as the SPA
   * reads it. The website then asks visitors to sign in, and turns guest accounts off with the API.
   */
  inviteOnly?: boolean
  /** Where page views and events go, or `undefined` when the website runs without analytics. */
  analytics?: AnalyticsConfig
  /**
   * The site's IndexNow key from `INDEXNOW_KEY` (docs/blog.md), served at `/<key>.txt` so the search
   * engines can check the worker's pings. `undefined` serves no key file. The key is public.
   */
  indexNowKey?: string
  /**
   * Where to report a security problem, from `SECURITY_CONTACT`: a `mailto:` or `https:` address,
   * published in `/.well-known/security.txt`. `undefined` serves no such file.
   */
  securityContact?: string
  /**
   * The path of the page that says how data is protected, such as `/security`, from
   * `SECURITY_PAGE`: the security.txt names it as its policy. `undefined` without such a page.
   */
  securityPage?: string
  /**
   * The admin app's origin, such as `https://admin.example.com`, while the public demo is on
   * (`DEMO_MODE=true` and `ADMIN_DOMAIN` set): the `/admin` page then publishes the demo's admin
   * account (docs/demo.md). `undefined` outside the demo.
   */
  demoAdminOrigin?: string
  /**
   * Whether the notes example is on, from `NOTES` as the API reads it (`readNotesSetup`). The API
   * reference (`/docs/api`) documents the notes endpoints, so `false` takes that page off the
   * site. Missing counts as on.
   */
  notes?: boolean
  /**
   * Whether `/pricing`, `/features` and the site's search name the referral reward: on when
   * `BILLING_REFERRALS` is `true` and billing is on, as the API reads them (`readBillingSetup`).
   * Missing counts as off.
   */
  referrals?: boolean
  /**
   * The bot check's public Turnstile site key, from `TURNSTILE_SITE_KEY` (docs/bot-check.md): the
   * subscribe form shows Cloudflare's widget, and the policy allows its script and frame.
   * `undefined` leaves the check off.
   */
  botCheckSiteKey?: string
}

/**
 * A self-hosted Umami (`docs/analytics.md`): its origin, which serves `/script.js` and takes the
 * events, and the website's id there. The id is public: it is written into every page.
 */
export interface AnalyticsConfig {
  origin: string
  websiteId: string
}

/** Who `robots.txt` lets in, and where no crawler goes. */
export interface RobotsPolicy {
  /**
   * Crawlers named in a group of their own, each allowed everything but {@link disallow}. A
   * crawler obeys only the group that names it, so each group repeats the disallowed paths.
   */
  allowBots: readonly string[]
  /** Paths no crawler fetches, such as the one-time links a newsletter mails. */
  disallow: readonly string[]
}

/**
 * The website's crawler policy: every crawler is let in, and the AI search bots are named so the
 * choice is plain to read. `Google-Extended` is never blocked: it also decides whether Gemini may
 * use the site in its answers. A product built on Seed changes this to choose differently.
 */
// Seed's own site: see docs/start-a-product.md
export const ROBOTS_POLICY: RobotsPolicy = {
  allowBots: [`OAI-SearchBot`, `PerplexityBot`, `Claude-SearchBot`, `Bingbot`],
  disallow: [FORM_ACTIONS.subscribeConfirm, FORM_ACTIONS.unsubscribe],
}

/**
 * Reads the configuration from the environment: `ENV`, `DOMAIN` (as the API reads them), `API_URL`
 * and `MPA_DOMAIN`, the optional pair `MPA_UMAMI_ORIGIN` and `MPA_UMAMI_WEBSITE_ID`, and the
 * optional `INDEXNOW_KEY` and `DEMO_ORIGIN`, `DEMO_MODE` with `ADMIN_DOMAIN`, `NOTES` and
 * `TURNSTILE_SITE_KEY`, `SIGN_UP`, `BILLING_PROVIDER` and `BILLING_REFERRALS`, `SECURITY_CONTACT`
 * and `SECURITY_PAGE`. Throws when either of those two is malformed, when a required one is
 * missing, when `MPA_DOMAIN` carries a scheme (it would become the host `https`), when only one of
 * the Umami pair is set, when the IndexNow key is malformed, or when `DEMO_ORIGIN`
 * is not a bare `https:` origin, so a misconfigured MPA refuses to start. A bad billing value only
 * leaves the referral reward unnamed: the API is the one that refuses it.
 */
export function readMpaConfig(env: { get(name: string): string | undefined }): MpaConfig {
  const required = (name: string): string => {
    const value = env.get(name)
    if (!value) throw new Error(`${name} is required: the MPA cannot start without it`)
    return value
  }
  const scheme = required("ENV") === "dev" ? "http" : "https"
  if (required("MPA_DOMAIN").includes("://")) {
    throw new Error("MPA_DOMAIN must be a host such as www.example.com, without a scheme")
  }
  const apiOrigin = new URL(`${scheme}://${required("DOMAIN")}`).origin
  return {
    apiUrl: new URL(required("API_URL")).origin,
    webAppOrigin: new URL(`${scheme}://${required("MPA_DOMAIN")}`).origin,
    apiOrigin,
    analytics: readAnalytics(env),
    indexNowKey: readIndexNowKey(env) ?? undefined,
    securityContact: readSecurityContact(env.get("SECURITY_CONTACT")),
    securityPage: readSecurityPage(env.get("SECURITY_PAGE")),
    demoAdminOrigin: isDemoMode({ DEMO_MODE: env.get("DEMO_MODE") }) && env.get("ADMIN_DOMAIN")
      ? new URL(`${scheme}://${env.get("ADMIN_DOMAIN")}`).origin
      : undefined,
    demoOrigin: readDemoOrigin(env.get("DEMO_ORIGIN")),
    guestMode: env.get("GUEST_MODE") !== "false",
    inviteOnly: env.get("SIGN_UP") === "invite",
    notes: readNotesSetup(env).on,
    botCheckSiteKey: env.get("TURNSTILE_SITE_KEY")?.trim() || undefined,
    referrals: readReferrals(env),
  }
}

/**
 * Whether `BILLING_REFERRALS` and `BILLING_PROVIDER` turn referrals on: `false` for a value of either
 * that the API refuses. Missing Stripe keys stop the API only; the website never receives them.
 */
function readReferrals(env: { get(name: string): string | undefined }): boolean {
  const dev = env.get("ENV") === `dev`
  const provider = env.get("BILLING_PROVIDER") || (dev ? `fake` : `off`)
  return env.get("BILLING_REFERRALS") === `true` &&
    (provider === `stripe` || (provider === `fake` && dev))
}

/**
 * `SECURITY_CONTACT` as the security.txt `Contact` address: an email address as `mailto:`, or an
 * `https:` address. `undefined` when the setting is blank. Spaces around it are dropped; whitespace
 * or a control character inside would add a line to the file, so it is refused with everything else.
 */
function readSecurityContact(setting = ""): string | undefined {
  const value = setting.trim()
  if (!value) return undefined
  if (!/[\s\p{Cc}\p{Cf}\\]/u.test(value)) {
    if (/^https:\/\//i.test(value)) {
      const url = URL.parse(value)
      if (url && !url.username && !url.password) return url.href
    } else {
      const address = normalizeContactValue(`email`, value)
      if (contactValueProblem(`email`, address) === null) return contactHref(`email`, address)
    }
  }
  throw new Error(
    `SECURITY_CONTACT must be an email address or an https:// address without a user name, ` +
      `such as security@example.com or https://example.com/report`,
  )
}

/** `SECURITY_PAGE` as a path on the website, or `undefined` when the setting is blank. */
function readSecurityPage(value = ""): string | undefined {
  if (!value.trim()) return undefined
  const path = securityPagePath(value)
  if (path === null) {
    throw new Error(`SECURITY_PAGE must be a path on the website, such as /security`)
  }
  return path
}

/** An `https:` origin and nothing more, or `undefined` when the setting is empty. */
function readDemoOrigin(value = ""): string | undefined {
  if (!value) return undefined
  const url = URL.parse(value)
  if (url?.protocol !== `https:` || `${url.origin}/` !== url.href) {
    throw new Error(`DEMO_ORIGIN must be an origin such as https://demo.example.com`)
  }
  return url.origin
}

/** Both Umami values, or neither: one alone is a mistake, not a choice to turn analytics off. */
function readAnalytics(
  env: { get(name: string): string | undefined },
): AnalyticsConfig | undefined {
  const origin = env.get("MPA_UMAMI_ORIGIN") ?? ""
  const websiteId = env.get("MPA_UMAMI_WEBSITE_ID") ?? ""
  if (!origin && !websiteId) return undefined
  if (!origin || !websiteId) {
    throw new Error("MPA_UMAMI_ORIGIN and MPA_UMAMI_WEBSITE_ID are set together or not at all")
  }
  const url = URL.parse(origin)
  if (url?.protocol !== "https:" && url?.protocol !== "http:") {
    throw new Error("MPA_UMAMI_ORIGIN must be an address such as https://stats.example.com")
  }
  if (/[;,]/.test(url.origin)) {
    throw new Error("MPA_UMAMI_ORIGIN must not contain a semicolon or comma in its origin")
  }
  return { origin: url.origin, websiteId }
}
