/// <reference lib="deno.ns" />
/**
 * Holds the iOS app (`apps/ios`, docs/ios.md) and the Android app (`apps/android`,
 * docs/android.md) to the decisions that make them work. They are the same product, so both open
 * the same address under the same id and name. WKWebView runs service workers only on App-Bound
 * Domains, so the host the iOS app opens must be one (`WKAppBoundDomains` in Info.plist) and
 * Capacitor must turn the restriction on, or the app has no offline at all. `localhost` is listed
 * too: Capacitor serves the fallback page from it. The SPA hides prices and checkout when the user
 * agent carries either app's marker, because the App Store and Google Play refuse an app that sells
 * a digital subscription outside their own in-app billing.
 */

import { expect } from "@std/expect"
import { APP_SIGN_IN_PAGE } from "@domain/identity"
import { ANDROID_APP_MARKER, IOS_APP_MARKER } from "../apps/spa/src/native-app.ts"

/** The part of a Capacitor config these tests read. */
interface CapacitorConfig {
  appId: string
  appName: string
  server: { url: string }
  ios?: { limitsNavigationsToAppBoundDomains?: boolean; appendUserAgent?: string }
  android?: { appendUserAgent?: string }
}

const read = (path: string) => Deno.readTextFile(new URL(`../${path}`, import.meta.url))
const config = async (app: string): Promise<CapacitorConfig> =>
  JSON.parse(await read(`apps/${app}/capacitor.config.json`))

/** The strings of the `<array>` that follows `<key>{key}</key>` in a property list. */
const plistArray = (plist: string, key: string): string[] => {
  const array = plist.match(new RegExp(`<key>${key}</key>\\s*<array>([\\s\\S]*?)</array>`))
  if (!array) throw new Error(`Info.plist has no array under ${key}`)
  return [...array[1].matchAll(/<string>([^<]*)<\/string>/g)].map((m) => m[1].trim())
}

const INFO_PLIST = `apps/ios/ios/App/App/Info.plist`

Deno.test("the iOS and Android apps open the same address under the same id and name", async () => {
  const [ios, android] = await Promise.all([config(`ios`), config(`android`)])
  expect(ios.appId).toBe(android.appId)
  expect(ios.appName).toBe(android.appName)
  expect(ios.server.url).toBe(android.server.url)
})

Deno.test("the host the iOS app opens is an App-Bound Domain, so its service worker runs", async () => {
  const { server } = await config(`ios`)
  const domains = plistArray(await read(INFO_PLIST), `WKAppBoundDomains`)
  expect(domains).toContain(new URL(server.url).host)
  // Capacitor serves the fallback page (`server.errorPath`) from localhost.
  expect(domains).toContain(`localhost`)
  // WebKit takes at most ten.
  expect(domains.length).toBeLessThanOrEqual(10)
})

Deno.test("the iOS app turns on the App-Bound Domain restriction", async () => {
  const { ios } = await config(`ios`)
  expect(ios?.limitsNavigationsToAppBoundDomains).toBe(true)
})

Deno.test("the iOS app marks its user agent, so the SPA can hide prices and checkout", async () => {
  const { ios } = await config(`ios`)
  expect(ios?.appendUserAgent).toBe(IOS_APP_MARKER)
})

Deno.test("the Android app marks its user agent, so the SPA can hide prices and checkout", async () => {
  const { android } = await config(`android`)
  expect(android?.appendUserAgent).toBe(ANDROID_APP_MARKER)
})

Deno.test("the Android app claims the sign-in return link on the host it opens, verified", async () => {
  const { server } = await config(`android`)
  const manifest = await read(`apps/android/android/app/src/main/AndroidManifest.xml`)
  const filters = [...manifest.matchAll(/<intent-filter([^>]*)>([\s\S]*?)<\/intent-filter>/g)]
  const link = filters.find(([, , body]) => body.includes(`android:path="${APP_SIGN_IN_PAGE}"`))
  if (!link) {
    throw new Error(
      `AndroidManifest.xml has no intent-filter for ${APP_SIGN_IN_PAGE}: add one to MainActivity (docs/android.md, "Sign-in with Google or GitHub")`,
    )
  }
  const [, attributes, body] = link
  // Without verification Android asks which app opens the link, or opens the browser.
  expect(attributes).toContain(`android:autoVerify="true"`)
  expect(body).toContain(`android:scheme="https"`)
  expect(body).toContain(`android:host="${new URL(server.url).host}"`)
  for (const name of [`action.VIEW`, `category.DEFAULT`, `category.BROWSABLE`]) {
    expect(body).toContain(`android:name="android.intent.${name}"`)
  }
})
