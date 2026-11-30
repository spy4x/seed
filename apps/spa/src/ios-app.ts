/**
 * The iOS app (apps/ios) opens this SPA in a webview whose user agent ends with a marker. Inside it
 * the SPA sells nothing (docs/ios.md): no price, plan choice or link to the Billing tab.
 *
 * @module
 */

/** What apps/ios/capacitor.config.json appends to the webview's user agent. */
export const IOS_APP_MARKER = `SeedApp-iOS`

/** Whether `userAgent` is the iOS app's webview. */
export function isIosApp(userAgent: string): boolean {
  return userAgent.includes(IOS_APP_MARKER)
}

// Read once: the user agent does not change while the page is open.
let selling = !isIosApp(globalThis.navigator?.userAgent ?? ``)

/** Whether the SPA may sell: off inside the iOS app. The one read of the marker for the views. */
export function sellingOn(): boolean {
  return selling
}

/** Sets {@link sellingOn}, for tests; `undefined` reads the user agent again. */
export function configureSelling(on?: boolean): void {
  selling = on ?? !isIosApp(globalThis.navigator?.userAgent ?? ``)
}
