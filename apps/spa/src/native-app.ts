/**
 * The iOS app (apps/ios) and the Android app (apps/android) open this SPA in a webview whose user
 * agent ends with a marker. Inside either the SPA sells nothing (docs/ios.md, docs/android.md): no
 * price, plan choice or link to the Billing tab. It also shows no install card and offers no push.
 *
 * @module
 */

/** What apps/ios/capacitor.config.json appends to the webview's user agent. */
export const IOS_APP_MARKER = `SeedApp-iOS`

/** What apps/android/capacitor.config.json appends to the webview's user agent. */
export const ANDROID_APP_MARKER = `SeedApp-Android`

/** Whether `userAgent` is the webview of the iOS or the Android app. */
export function isNativeApp(userAgent: string): boolean {
  return userAgent.includes(IOS_APP_MARKER) || userAgent.includes(ANDROID_APP_MARKER)
}

// Read once: the user agent does not change while the page is open.
let selling = !isNativeApp(globalThis.navigator?.userAgent ?? ``)

/** Whether the SPA may sell: off inside the native apps. The one read of the marker for the views. */
export function sellingOn(): boolean {
  return selling
}

/** Sets {@link sellingOn}, for tests; `undefined` reads the user agent again. */
export function configureSelling(on?: boolean): void {
  selling = on ?? !isNativeApp(globalThis.navigator?.userAgent ?? ``)
}
