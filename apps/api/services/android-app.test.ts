/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { apkKeyHashOrigin, assetLinks, passkeyOrigins, readAndroidApp } from "./android-app.ts"

/** The fingerprint in the webauthn-in-webview demo, as `keytool` prints it. */
const FINGERPRINT =
  `32:A2:FC:74:D7:31:10:58:59:E5:A8:5D:F1:6D:95:F1:02:D8:5B:22:09:9B:80:64:C5:D8:91:5C:61:DA:D1:E0`
/** The same 32 bytes in unpadded base64url, worked out with `basenc --base64url` by hand. */
const FINGERPRINT_BASE64URL = `MqL8dNcxEFhZ5ahd8W2V8QLYWyIJm4BkxdiRXGHa0eA`
const ORIGIN = `android:apk-key-hash:${FINGERPRINT_BASE64URL}`
const DEBUG =
  `AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99`

Deno.test("a fingerprint becomes the app's passkey origin, in unpadded base64url", () => {
  expect(apkKeyHashOrigin(FINGERPRINT)).toBe(ORIGIN)
})

Deno.test("passkeys accept the web app's origin, and the app's for each fingerprint when it is set", () => {
  expect(passkeyOrigins(`https://app.example.com`, null)).toEqual([`https://app.example.com`])
  expect(
    passkeyOrigins(`https://app.example.com`, {
      id: `com.example.app`,
      fingerprints: [FINGERPRINT],
    }),
  ).toEqual([`https://app.example.com`, ORIGIN])
})

Deno.test("the Android app is off when neither variable is set, or both are empty", () => {
  expect(readAndroidApp({})).toBeNull()
  expect(readAndroidApp({ ANDROID_APP_ID: ``, ANDROID_CERT_FINGERPRINTS: `` })).toBeNull()
})

Deno.test("an app id without fingerprints stops the API, naming the missing variable", () => {
  expect(() => readAndroidApp({ ANDROID_APP_ID: `com.example.app` })).toThrow(
    `ANDROID_CERT_FINGERPRINTS`,
  )
})

Deno.test("fingerprints without an app id stop the API, naming the missing variable", () => {
  expect(() => readAndroidApp({ ANDROID_CERT_FINGERPRINTS: FINGERPRINT })).toThrow(
    `ANDROID_APP_ID`,
  )
})

Deno.test("fingerprints in any case, with or without colons, read as uppercase colon-separated hex", () => {
  const app = readAndroidApp({
    ANDROID_APP_ID: `com.example.app`,
    ANDROID_CERT_FINGERPRINTS: `${FINGERPRINT.toLowerCase()}, ${DEBUG.replaceAll(`:`, ``)}`,
  })
  expect(app).toEqual({ id: `com.example.app`, fingerprints: [FINGERPRINT, DEBUG] })
})

Deno.test("the statement list delegates passkey sign-in and the site's links to the app for every fingerprint", () => {
  expect(assetLinks({ id: `com.example.app`, fingerprints: [FINGERPRINT, DEBUG] })).toEqual([
    {
      relation: [
        `delegate_permission/common.get_login_creds`,
        `delegate_permission/common.handle_all_urls`,
      ],
      target: {
        namespace: `android_app`,
        package_name: `com.example.app`,
        sha256_cert_fingerprints: [FINGERPRINT, DEBUG],
      },
    },
  ])
})
