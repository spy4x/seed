/**
 * The Android app's passkeys and app links (docs/android.md, "Passkeys"). The app's WebView signs
 * passkey ceremonies with the origin `android:apk-key-hash:<SHA-256 of the signing certificate>`,
 * and the phone lets it use this site's passkeys, and open the site's links in the app, only when
 * the site's `/.well-known/assetlinks.json` names the app. Both come from two optional variables:
 * `ANDROID_APP_ID` and `ANDROID_CERT_FINGERPRINTS`.
 *
 * @module
 */
import { type } from "arktype"
import { encodeBase64Url } from "@std/encoding/base64url"

/** The Android app whose WebView may use this site's passkeys. */
export interface AndroidApp {
  /** The app id in reverse-domain form, such as `com.example.app`. */
  id: string
  /** SHA-256 signing certificate fingerprints, uppercase colon-separated hex. */
  fingerprints: string[]
}

/** An app id: two or more dot-separated parts, each a letter followed by letters, digits or `_`. */
const appId = type(/^[a-zA-Z]\w*(\.[a-zA-Z]\w*)+$/)
const HEX_FINGERPRINT = `(?:[0-9a-fA-F]{2}(?::[0-9a-fA-F]{2}){31}|[0-9a-fA-F]{64})`
/** Fingerprints as `keytool` and Play Console print them, comma-separated; colons optional. */
const fingerprints = type(new RegExp(`^${HEX_FINGERPRINT}(?:\\s*,\\s*${HEX_FINGERPRINT})*$`))

/**
 * The Android app from the environment, or `null` when both variables are unset or empty. Throws
 * a sentence naming the variable and its form when only one is set or one is malformed, so the API
 * refuses to start. The message never quotes the value.
 */
export function readAndroidApp(
  env: { ANDROID_APP_ID?: string; ANDROID_CERT_FINGERPRINTS?: string },
): AndroidApp | null {
  const id = env.ANDROID_APP_ID?.trim() ?? ``
  const list = env.ANDROID_CERT_FINGERPRINTS?.trim() ?? ``
  if (id === `` && list === ``) return null
  if (list === ``) {
    throw new Error(`ANDROID_CERT_FINGERPRINTS must be set when ANDROID_APP_ID is: both or neither`)
  }
  if (id === ``) {
    throw new Error(`ANDROID_APP_ID must be set when ANDROID_CERT_FINGERPRINTS is: both or neither`)
  }
  if (appId(id) instanceof type.errors) {
    throw new Error(
      `ANDROID_APP_ID must be the app id in reverse-domain form, such as com.example.app`,
    )
  }
  if (fingerprints(list) instanceof type.errors) {
    throw new Error(
      `ANDROID_CERT_FINGERPRINTS must be SHA-256 certificate fingerprints, comma-separated, ` +
        `each 32 bytes of hex with or without colons, as keytool and Play Console print them`,
    )
  }
  return {
    id,
    fingerprints: list.split(`,`).map((entry) =>
      entry.trim().replaceAll(`:`, ``).toUpperCase().match(/../g)!.join(`:`)
    ),
  }
}

/** The passkey origin of an app signed with the certificate of `fingerprint`. */
export function apkKeyHashOrigin(fingerprint: string): string {
  const bytes = Uint8Array.from(
    fingerprint.replaceAll(`:`, ``).match(/../g)!,
    (pair) => parseInt(pair, 16),
  )
  return `android:apk-key-hash:${encodeBase64Url(bytes)}`
}

/** The origins a passkey ceremony may come from: the web app's, then the app's, if any. */
export function passkeyOrigins(webAppUrl: string, app: AndroidApp | null): string[] {
  return [new URL(webAppUrl).origin, ...(app?.fingerprints.map(apkKeyHashOrigin) ?? [])]
}

/**
 * The Digital Asset Links statements that let `app` use this site's passkeys and open this site's
 * links as verified app links, such as the `/app-sign-in` link provider sign-in ends on.
 */
export function assetLinks(app: AndroidApp) {
  return [{
    relation: [
      `delegate_permission/common.get_login_creds`,
      `delegate_permission/common.handle_all_urls`,
    ],
    target: {
      namespace: `android_app`,
      package_name: app.id,
      sha256_cert_fingerprints: app.fingerprints,
    },
  }]
}
