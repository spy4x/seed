import { readBuildEnvVar } from "@spy4x/platform/browser/build-env"
// Preact DevTools bridge import must be FIRST for correct detection
if (readBuildEnvVar(import.meta.env, "ENV", { prefix: "VITE_", optional: true }) === "dev") {
  import("preact/debug").then(() => console.log("Preact DevTools bridge loaded"))
}
import { render } from "preact"
import "./app.css"
import { App } from "./app.tsx"
import { ErrorBoundary } from "@spy4x/preact-ui/error-boundary"
import { reportCaughtError, startErrorReporting } from "@platform/error-reporting.ts"
import { configureAnalytics } from "./analytics.ts"
import { billingOn, DEFAULT_RUNTIME_CONFIG, loadRuntimeConfig } from "./runtime-config.ts"
import { install } from "./install.ts"
import { configureModules } from "./modules.ts"
import { themeStore } from "./state/theme.ts"
import { startBotCheck } from "./state/bot-check.ts"
import { readSentCode } from "./state/sign-in-code.ts"
import {
  billingMode,
  configUnavailable,
  demoMode,
  demoSignUpUrl,
  devBuild,
  guestMode,
  guestsOffered,
  securityPage,
  signUpMode,
  siteOrigin,
  siteOriginOf,
} from "./state/demo.ts"
import { kept, languages } from "./i18n.ts"
import { firstLanguage, pickLanguage } from "@platform/i18n.ts"
import { LANGUAGES } from "@domain/identity"

// Resume expiry even when the tab reloads on another page.
readSentCode()

// Follows the system light/dark setting until the person picks one in the account menu.
// `index.html` paints the stored choice before this runs.
themeStore.attach()

// The browser can offer the install dialog before the app renders, so listening starts here.
install.watch()

// Settings that differ per environment come from `/config.json`, written when the container
// starts, so one image serves any of them. The service worker keeps a copy for an offline start.
const config = await loadRuntimeConfig()

// Which optional modules run: the socket and the device copy, both on unless the file says no.
configureModules(config)
configUnavailable.value = config === DEFAULT_RUNTIME_CONFIG
demoMode.value = config.demo === true
demoSignUpUrl.value = config.demoSignUpUrl ?? null
devBuild.value = import.meta.env.DEV === true
signUpMode.value = config.signUp ?? `open`
guestMode.value = guestsOffered(config)
siteOrigin.value = siteOriginOf(config.site, config.env)
billingMode.value = billingOn(config)
securityPage.value = config.securityPage ?? null
// Cloudflare Turnstile on the forms that mail a typed address, when a site key is set.
startBotCheck(config.turnstileSiteKey)

// Without a DSN this does nothing and the page makes no request to any tracker. The release is the
// commit the image was built from (apps/spa/dockerfile.prod), which names the uploaded source maps.
startErrorReporting(
  {
    ERROR_REPORT_DSN: config.errorReportDsn,
    ENV: config.env,
    RELEASE: readBuildEnvVar(import.meta.env, `RELEASE`, { prefix: `VITE_`, optional: true }),
  },
  globalThis,
  () => location.href,
)

// Product events (docs/analytics.md): off unless the config names an Umami and its website id.
configureAnalytics({ origin: config.umamiOrigin, websiteId: config.umamiWebsiteId })

// The first frame is already in the person's language: the one this device keeps (which a link's
// `?lang=` may just have set, `state/page-language.ts`), else the browser's. The stored preference
// takes over once the person's preferences are read (`state/page-language.ts`). A language that
// cannot load (offline, not cached) leaves English, and one that stalls is waited for a few seconds
// only: the page renders in English and the language switches in when it arrives.
await firstLanguage(
  languages.use(pickLanguage(LANGUAGES, null, kept.read(), navigator.languages)),
)

render(
  <ErrorBoundary onError={reportCaughtError} dataE2E="render-error">
    <App />
  </ErrorBoundary>,
  document.getElementById("app") as HTMLElement,
)
