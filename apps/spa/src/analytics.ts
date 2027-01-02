import { sendUmamiEvent } from "@spy4x/integrations/umami"

/** The product events the app sends (docs/analytics.md, "The app's events"). */
export type ProductEvent =
  | "signed-up"
  | "first-note"
  | "invited-member"
  | "trial-started"
  | "upgraded"

/** Where the events go: the Umami origin and the website id of the app. Empty is off. */
export interface AnalyticsConfig {
  origin?: string
  websiteId?: string
}

let target: Required<AnalyticsConfig> | null = null
let fetcher: typeof fetch | undefined

/** Turns the events on when both the origin and the website id are set, and off otherwise. */
export function configureAnalytics(config: AnalyticsConfig, fetchImpl?: typeof fetch): void {
  const { origin = ``, websiteId = `` } = config
  target = null
  if (origin !== `` && websiteId !== ``) {
    // The website accepts an address with a path and keeps its origin; so does the app.
    try {
      target = { origin: new URL(origin).origin, websiteId }
    } catch {
      // An address that cannot be parsed is off.
    }
  }
  fetcher = fetchImpl
}

/**
 * Sends one event to Umami and does not wait for it: a failure is ignored, so a blocked or down
 * Umami never touches the app. The address is always `/`, because the real one can hold an
 * invitation token or an id, and nothing else leaves: no data, title, referrer or screen, and no
 * cookie or storage. With no configuration, or a browser that sends Do Not Track, it makes no
 * request.
 */
export function track(name: ProductEvent): void {
  if (target === null || globalThis.navigator?.doNotTrack === `1`) return
  void sendUmamiEvent({
    baseUrl: target.origin,
    websiteId: target.websiteId,
    name,
    url: `/`,
    hostname: location.hostname,
    language: navigator.language,
    fetch: fetcher,
  })
}
