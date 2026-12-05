import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { isNativeApp } from "./native-app.ts"

/** An iPhone's webview, as WKWebView reports it before the app appends anything. */
const IPHONE =
  `Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148`

/** An Android phone's Chrome, as its webview reports it before the app appends anything. */
const ANDROID =
  `Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36`

describe("isNativeApp", () => {
  it("knows the iOS app's webview by the marker at the end of its user agent", () => {
    expect(isNativeApp(`${IPHONE} SeedApp-iOS`)).toBe(true)
  })

  it("knows the Android app's webview by the marker at the end of its user agent", () => {
    expect(isNativeApp(`${ANDROID} SeedApp-Android`)).toBe(true)
  })

  it("takes iPhone Safari for the website", () => {
    expect(isNativeApp(`${IPHONE} Safari/604.1`)).toBe(false)
  })

  it("takes Android Chrome for the website", () => {
    expect(isNativeApp(ANDROID)).toBe(false)
  })

  it("takes desktop Chrome for the website", () => {
    expect(isNativeApp(`Mozilla/5.0 (X11; Linux x86_64) Chrome/131.0 Safari/537.36`)).toBe(false)
  })

  it("takes an empty user agent for the website", () => {
    expect(isNativeApp(``)).toBe(false)
  })
})
