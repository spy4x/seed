import type { Page } from "@playwright/test"

/**
 * Waits until the stand-in tracker ran. `/analytics.js` asks for it only after the page has loaded,
 * and holds the events made before: act or read after this, or the read races the tracker.
 */
export async function trackerRan(page: Page): Promise<void> {
  await page.waitForFunction(() => "umami" in globalThis)
}
