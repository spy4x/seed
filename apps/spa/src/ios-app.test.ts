import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { isIosApp } from "./ios-app.ts"

/** An iPhone's webview, as WKWebView reports it before the app appends anything. */
const IPHONE =
  `Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148`

describe("isIosApp", () => {
  it("knows the iOS app's webview by the marker at the end of its user agent", () => {
    expect(isIosApp(`${IPHONE} SeedApp-iOS`)).toBe(true)
  })

  it("takes any other browser, iPhone Safari included, for the website", () => {
    expect(isIosApp(`${IPHONE} Safari/604.1`)).toBe(false)
    expect(isIosApp(`Mozilla/5.0 (X11; Linux x86_64) Chrome/131.0 Safari/537.36`)).toBe(false)
    expect(isIosApp(``)).toBe(false)
  })
})
