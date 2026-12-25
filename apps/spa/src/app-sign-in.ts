/**
 * Google and GitHub sign-in inside the Android app (apps/android, docs/android.md). Google refuses
 * a sign-in in a webview, so the app opens the provider in a Custom Tab with a PKCE challenge
 * (RFC 7636). The API ends that flow on the app link `/app-sign-in?code=…` instead of setting
 * cookies in the phone's browser, Android hands the link back to the app, and the app's page
 * trades the code and its verifier for the session (`POST /api/auth/app-sign-in`).
 *
 * The SPA reaches the native plugins through the bridge Capacitor injects into the page
 * (`window.Capacitor`), so it bundles none of Capacitor's npm packages. The verifier lives in
 * `localStorage`, not `sessionStorage`: Android may end the app's process while the Custom Tab is
 * open, and the link then starts a new one.
 *
 * @module
 */
import { encodeBase64Url } from "@std/encoding"
import { randomBase64Url } from "@spy4x/platform/tokens"
import {
  APP_SIGN_IN_PAGE,
  type AppSignIn,
  type AppSignInResponse,
  OAUTH_NOTICE_PARAM,
  type OAuthProviderId,
} from "@domain/identity"
import { authFailureKey, providerStartPath } from "@ui/auth/auth-screen.tsx"
import type { Message } from "@ui/shell/message.ts"
import { checkedNext, type Navigate, SCREEN_PATHS } from "@ui/shell/progressive.tsx"
import { apiFetch } from "./state/api.ts"

/** Where the verifier of the sign-in in flight waits, in `localStorage`. */
const APP_SIGN_IN_VERIFIER_KEY = `app-sign-in:verifier`

/**
 * The app link this page load already followed, in `sessionStorage`. Android reports the link that
 * started the app on every load of the page, and also hands it to the listener.
 */
const APP_SIGN_IN_OPENED_KEY = `app-sign-in:opened`

/** The part of Capacitor's native bridge this module uses. */
interface NativeBridge {
  isPluginAvailable(name: string): boolean
  nativePromise(plugin: string, method: string, options?: Record<string, unknown>): Promise<unknown>
  addListener(plugin: string, event: string, callback: (event: { url?: unknown }) => void): unknown
}

const bridge = () => (globalThis as { Capacitor?: Partial<NativeBridge> }).Capacitor

/**
 * Whether provider sign-in goes through the app: inside the Android app, whose bridge has the
 * Browser and App plugins. The iOS app has no Browser plugin and an ordinary browser no bridge, so
 * both keep the plain links.
 */
export function appSignInAvailable(): boolean {
  const native = bridge()
  return typeof native?.isPluginAvailable === `function` &&
    native.isPluginAvailable(`Browser`) && native.isPluginAvailable(`App`)
}

/**
 * Starts a sign-in with `provider` from the app: keeps a fresh verifier on the device and opens
 * the API's start route, with the verifier's S256 challenge as `app`, in a Custom Tab.
 */
export async function startAppSignIn(
  provider: OAuthProviderId,
  next: string | null,
): Promise<void> {
  const verifier = randomBase64Url(32)
  localStorage.setItem(APP_SIGN_IN_VERIFIER_KEY, verifier)
  const digest = await crypto.subtle.digest(`SHA-256`, new TextEncoder().encode(verifier))
  const url = new URL(providerStartPath(provider, next), location.origin)
  url.searchParams.set(`app`, encodeBase64Url(new Uint8Array(digest)))
  await (bridge() as NativeBridge).nativePromise(`Browser`, `open`, { url: url.href })
}

/**
 * Follows the app's sign-in link with `navigate` whenever Android hands it to the app: to the
 * running app, or as the link that started it after Android ended its process (the bridge does not
 * load that link itself). A link to another origin or page is ignored. Call once, at start.
 */
export function listenForAppLinks(navigate: Navigate): void {
  const native = bridge() as NativeBridge
  const follow = (link: unknown) => {
    if (typeof link !== `string` || !URL.canParse(link)) return
    const url = new URL(link)
    if (url.origin !== location.origin || url.pathname !== APP_SIGN_IN_PAGE) return
    if (sessionStorage.getItem(APP_SIGN_IN_OPENED_KEY) === link) return
    sessionStorage.setItem(APP_SIGN_IN_OPENED_KEY, link)
    // Android brings the app forward over the tab already; closing it may be refused.
    native.nativePromise(`Browser`, `close`).catch(() => {})
    navigate(url.pathname + url.search)
  }
  native.addListener(`App`, `appUrlOpen`, (event) => follow(event.url))
  void native.nativePromise(`App`, `getLaunchUrl`)
    .then((launch) => follow((launch as { url?: unknown } | undefined)?.url))
}

/** Why the last app sign-in failed, for the sign-in page to show once. */
let refusal: Message | null = null

/** The message of the app sign-in that failed last, once; `null` when none is waiting. */
export function takeAppSignInRefusal(): Message | null {
  const message = refusal
  refusal = null
  return message
}

/** Where an app sign-in ends: `load` opens `page` with a full load, so the app starts signed in. */
export interface AppSignInEnd {
  page: string
  load: boolean
}

/**
 * Trades the app link's `code` and the kept verifier for the session. The verifier is used once,
 * whatever the answer. Success loads the page the API names (checked again); a refusal or a
 * dropped connection opens sign-in, which shows why; no code or verifier opens sign-in's notice
 * that the sign-in did not work, without asking the API.
 */
export async function finishAppSignIn(code: string | null): Promise<AppSignInEnd> {
  const verifier = localStorage.getItem(APP_SIGN_IN_VERIFIER_KEY)
  localStorage.removeItem(APP_SIGN_IN_VERIFIER_KEY)
  if (!code || !verifier) {
    return { page: `${SCREEN_PATHS.signIn}?${OAUTH_NOTICE_PARAM}=failed`, load: false }
  }
  try {
    const answer = await apiFetch<AppSignInResponse>(`/api/auth/app-sign-in`, {
      method: `POST`,
      body: JSON.stringify({ code, verifier } satisfies AppSignIn),
    })
    if (answer.ok) return { page: checkedNext(answer.data.next, SCREEN_PATHS.home), load: true }
    refusal = { error: answer.error }
  } catch {
    refusal = { key: authFailureKey(`sign-in`) }
  }
  return { page: SCREEN_PATHS.signIn, load: false }
}
