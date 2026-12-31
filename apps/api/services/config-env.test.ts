/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { createEnvReader } from "@spy4x/server/config"
import { isSpaOn, readApiEnv, vapidKeysPath, wholeNumber } from "./config-env.ts"

const REQUIRED_ENV: Record<string, string> = {
  ENV: "dev",
  AUTH_COOKIE_SECRET: "test-only-cookie-secret-0123456789abcdef",
  AUTH_PEPPER: "test-only-pepper-0123456789abcdef",
  DEV_EMAIL: "dev@example.test",
  RATE_LIMITER_WINDOW_MS: "1000",
  RATE_LIMITER_STRICT_LIMIT: "10",
  RATE_LIMITER_LIMIT: "10",
  RATE_LIMITER_OTP_WINDOW_MS: "1000",
  RATE_LIMITER_OTP_LIMIT: "10",
  DOMAIN: "app.localhost",
  KV_HOSTNAME: "kv",
  KV_PORT: "6379",
  S3_ENDPOINT: "http://app-garage:3900",
  S3_PUBLIC_ENDPOINT: "http://app.localhost",
  S3_REGION: "garage",
  S3_BUCKET: "app-files",
  S3_ACCESS_KEY_ID: "GK000000000000000000000000",
  S3_SECRET_ACCESS_KEY: "test-only-secret",
}

/** The file store's settings: the API refuses to start without any one of them. */
const S3_NAMES = [
  "S3_ENDPOINT",
  "S3_PUBLIC_ENDPOINT",
  "S3_REGION",
  "S3_BUCKET",
  "S3_ACCESS_KEY_ID",
  "S3_SECRET_ACCESS_KEY",
]

Deno.test("the API environment is refused without KV_PASSWORD, and the error names it", () => {
  expect(() => readApiEnv(createEnvReader(REQUIRED_ENV))).toThrow(`KV_PASSWORD`)
})

Deno.test("the API environment is refused when KV_PASSWORD is blank", () => {
  expect(() => readApiEnv(createEnvReader({ ...REQUIRED_ENV, KV_PASSWORD: `` }))).toThrow(
    `KV_PASSWORD`,
  )
})

Deno.test("the API environment carries KV_PASSWORD through", () => {
  const env = readApiEnv(createEnvReader({ ...REQUIRED_ENV, KV_PASSWORD: `a-test-password` }))
  expect(env.KV_PASSWORD).toBe(`a-test-password`)
})

Deno.test("the API environment starts without ERROR_REPORT_DSN and carries it through when set", () => {
  const withKv = { ...REQUIRED_ENV, KV_PASSWORD: `kv-secret` }

  expect(readApiEnv(createEnvReader(withKv)).ERROR_REPORT_DSN).toBeUndefined()
  expect(readApiEnv(createEnvReader({ ...withKv, ERROR_REPORT_DSN: `` })).ERROR_REPORT_DSN)
    .toBeUndefined()
  expect(
    readApiEnv(createEnvReader({ ...withKv, ERROR_REPORT_DSN: `https://k@e.example/1` }))
      .ERROR_REPORT_DSN,
  ).toBe(`https://k@e.example/1`)
})

Deno.test("the API environment starts without any sign-in provider and carries one through when set", () => {
  const withKv = { ...REQUIRED_ENV, KV_PASSWORD: `kv-secret` }

  const none = readApiEnv(createEnvReader(withKv))
  expect([none.GOOGLE_CLIENT_ID, none.GOOGLE_CLIENT_SECRET]).toEqual([undefined, undefined])
  expect([none.GITHUB_CLIENT_ID, none.GITHUB_CLIENT_SECRET]).toEqual([undefined, undefined])
  const set = readApiEnv(createEnvReader({
    ...withKv,
    GOOGLE_CLIENT_ID: `g-id`,
    GOOGLE_CLIENT_SECRET: `g-secret`,
    GITHUB_CLIENT_ID: `h-id`,
    GITHUB_CLIENT_SECRET: `h-secret`,
  }))
  expect([set.GOOGLE_CLIENT_ID, set.GOOGLE_CLIENT_SECRET]).toEqual([`g-id`, `g-secret`])
  expect([set.GITHUB_CLIENT_ID, set.GITHUB_CLIENT_SECRET]).toEqual([`h-id`, `h-secret`])
})

const FINGERPRINT =
  `32:A2:FC:74:D7:31:10:58:59:E5:A8:5D:F1:6D:95:F1:02:D8:5B:22:09:9B:80:64:C5:D8:91:5C:61:DA:D1:E0`

Deno.test("the API environment starts without the Android app and carries it through when set", () => {
  const withKv = { ...REQUIRED_ENV, KV_PASSWORD: `kv-secret` }

  expect(readApiEnv(createEnvReader(withKv)).android).toBeNull()
  const set = readApiEnv(createEnvReader({
    ...withKv,
    ANDROID_APP_ID: `com.example.app`,
    ANDROID_CERT_FINGERPRINTS: FINGERPRINT,
  }))
  expect(set.android).toEqual({ id: `com.example.app`, fingerprints: [FINGERPRINT] })
})

Deno.test("the API environment is refused with only one of the two Android variables set", () => {
  const withKv = { ...REQUIRED_ENV, KV_PASSWORD: `kv-secret` }

  expect(() => readApiEnv(createEnvReader({ ...withKv, ANDROID_APP_ID: `com.example.app` })))
    .toThrow(`ANDROID_CERT_FINGERPRINTS must be set when ANDROID_APP_ID is`)
})

Deno.test("the API environment refuses an Android app id not in reverse-domain form, and says the form", () => {
  const withKv = {
    ...REQUIRED_ENV,
    KV_PASSWORD: `kv-secret`,
    ANDROID_CERT_FINGERPRINTS: FINGERPRINT,
  }

  for (const id of [`app`, `com.example.`, `1com.example`, `com.example app`]) {
    expect(() => readApiEnv(createEnvReader({ ...withKv, ANDROID_APP_ID: id })), id).toThrow(
      `ANDROID_APP_ID must be the app id in reverse-domain form, such as com.example.app`,
    )
  }
})

Deno.test("the API environment refuses a fingerprint that is not 32 bytes of hex, and says the form", () => {
  const withKv = { ...REQUIRED_ENV, KV_PASSWORD: `kv-secret`, ANDROID_APP_ID: `com.example.app` }
  const malformed = [
    FINGERPRINT.slice(0, -3), // 31 bytes
    `${FINGERPRINT}:00`, // 33 bytes
    FINGERPRINT.replace(`32`, `G2`), // not hex
    FINGERPRINT.replaceAll(`:`, ``).slice(0, -2), // 31 bytes without colons
    `${FINGERPRINT},`, // an empty entry
  ]
  for (const value of malformed) {
    expect(
      () => readApiEnv(createEnvReader({ ...withKv, ANDROID_CERT_FINGERPRINTS: value })),
      value,
    ).toThrow(`ANDROID_CERT_FINGERPRINTS must be SHA-256 certificate fingerprints`)
  }
})

Deno.test("the API environment is refused without each file store setting, and names it", () => {
  const withKv: Record<string, string> = { ...REQUIRED_ENV, KV_PASSWORD: `kv-secret` }

  for (const name of S3_NAMES) {
    const { [name]: _, ...without } = withKv
    expect(() => readApiEnv(createEnvReader(without)), name).toThrow(name)
    expect(() => readApiEnv(createEnvReader({ ...withKv, [name]: `` })), name).toThrow(name)
  }
})

Deno.test("the API environment refuses a file store endpoint that is not a URL", () => {
  const withKv = { ...REQUIRED_ENV, KV_PASSWORD: `kv-secret` }

  expect(() => readApiEnv(createEnvReader({ ...withKv, S3_ENDPOINT: `garage:3900` })))
    .toThrow(`S3_ENDPOINT`)
  expect(() => readApiEnv(createEnvReader({ ...withKv, S3_PUBLIC_ENDPOINT: `localhost` })))
    .toThrow(`S3_PUBLIC_ENDPOINT`)
  expect(readApiEnv(createEnvReader(withKv)).files?.bucket).toBe(`app-files`)
})

Deno.test("the API environment carries the six file store settings through as files", () => {
  const env = readApiEnv(createEnvReader({ ...REQUIRED_ENV, KV_PASSWORD: `kv-secret` }))
  expect(env.files).toEqual({
    endpoint: `http://app-garage:3900`,
    publicEndpoint: `http://app.localhost`,
    region: `garage`,
    bucket: `app-files`,
    accessKeyId: `GK000000000000000000000000`,
    secretAccessKey: `test-only-secret`,
  })
})

Deno.test("with FILES=false the API starts without any file store setting, and files is null", () => {
  const withKv: Record<string, string> = { ...REQUIRED_ENV, KV_PASSWORD: `kv-secret` }
  const none = Object.fromEntries(
    Object.entries(withKv).filter(([name]) => !S3_NAMES.includes(name)),
  )

  expect(readApiEnv(createEnvReader({ ...none, FILES: `false` })).files).toBeNull()
  const blank = Object.fromEntries(S3_NAMES.map((name) => [name, ``]))
  expect(readApiEnv(createEnvReader({ ...none, ...blank, FILES: `false` })).files).toBeNull()
  // Off, a setting left over from before is not read, so a bad one cannot stop the start.
  expect(readApiEnv(createEnvReader({ ...withKv, S3_ENDPOINT: `garage`, FILES: `false` })).files)
    .toBeNull()
})

Deno.test("without FILES=false a missing file store setting still stops the API, naming each", () => {
  const withKv: Record<string, string> = { ...REQUIRED_ENV, KV_PASSWORD: `kv-secret` }
  const none = Object.fromEntries(
    Object.entries(withKv).filter(([name]) => !S3_NAMES.includes(name)),
  )
  for (const files of [undefined, ``, `true`, `no`]) {
    const env = files === undefined ? none : { ...none, FILES: files }
    expect(() => readApiEnv(createEnvReader(env)), String(files)).toThrow(
      [...S3_NAMES].sort().join(`, `),
    )
  }
})

Deno.test("the SPA is off only when the environment sets SPA=false", () => {
  const env = (extra: Record<string, string>) =>
    readApiEnv(createEnvReader({ ...REQUIRED_ENV, KV_PASSWORD: "test-only", ...extra }))
  expect(isSpaOn(env({ SPA: "false" }))).toBe(false)
  for (const value of [undefined, "", "true", "False", "0"]) {
    expect({ value, on: isSpaOn(env(value === undefined ? {} : { SPA: value })) })
      .toEqual({ value, on: true })
  }
})

Deno.test("SIGN_UP=maybe stops the API at start, and the error names SIGN_UP", () => {
  const env = { ...REQUIRED_ENV, KV_PASSWORD: `a-test-password`, SIGN_UP: `maybe` }
  expect(() => readApiEnv(createEnvReader(env))).toThrow(`SIGN_UP`)
})

Deno.test("SIGN_UP takes open and invite, and unset or empty leaves it unset", () => {
  const env = { ...REQUIRED_ENV, KV_PASSWORD: `a-test-password` }
  expect(readApiEnv(createEnvReader({ ...env, SIGN_UP: `invite` })).SIGN_UP).toBe(`invite`)
  expect(readApiEnv(createEnvReader({ ...env, SIGN_UP: `open` })).SIGN_UP).toBe(`open`)
  expect(readApiEnv(createEnvReader({ ...env, SIGN_UP: `` })).SIGN_UP).toBe(undefined)
  expect(readApiEnv(createEnvReader(env)).SIGN_UP).toBe(undefined)
})

Deno.test("DEMO_SIGN_UP_URL that is no http(s) address stops the API at start", () => {
  const env = { ...REQUIRED_ENV, KV_PASSWORD: `a-test-password` }
  for (const DEMO_SIGN_UP_URL of [`app.example.com`, `javascript:alert(1)`, `https://[`, ` `]) {
    expect(() => readApiEnv(createEnvReader({ ...env, DEMO_SIGN_UP_URL })), DEMO_SIGN_UP_URL)
      .toThrow(`DEMO_SIGN_UP_URL`)
  }
})

Deno.test("DEMO_SIGN_UP_URL takes an http(s) address, and empty is absent", () => {
  const env = { ...REQUIRED_ENV, KV_PASSWORD: `a-test-password` }
  for (const url of [`https://app.example.com/sign-up`, `http://app.localhost/sign-up`]) {
    expect(readApiEnv(createEnvReader({ ...env, DEMO_SIGN_UP_URL: url })).DEMO_SIGN_UP_URL).toBe(
      url,
    )
  }
  expect(readApiEnv(createEnvReader({ ...env, DEMO_SIGN_UP_URL: `` })).DEMO_SIGN_UP_URL)
    .toBeFalsy()
})

Deno.test("the API reads web push keys from ./vapid.json unless VAPID_KEYS_PATH names a file", () => {
  const env = (extra: Record<string, string>) =>
    readApiEnv(createEnvReader({ ...REQUIRED_ENV, KV_PASSWORD: `test-only`, ...extra }))
  expect(vapidKeysPath(env({}))).toBe(`./vapid.json`)
  expect(vapidKeysPath(env({ VAPID_KEYS_PATH: `` }))).toBe(`./vapid.json`)
  expect(vapidKeysPath(env({ VAPID_KEYS_PATH: `/tmp/run/vapid.json` }))).toBe(`/tmp/run/vapid.json`)
})

Deno.test("a whole-number setting falls back when unset, empty or blank", () => {
  for (const value of [undefined, ``, `  `]) {
    expect({ value, read: wholeNumber(`LIMIT`, value, 7) }).toEqual({ value, read: 7 })
  }
})

Deno.test("a whole-number setting reads 0 and positive whole numbers", () => {
  expect(wholeNumber(`LIMIT`, `0`, 7)).toBe(0)
  expect(wholeNumber(`LIMIT`, `12`, 7)).toBe(12)
})

Deno.test("a whole-number setting refuses a negative, a fraction, a word or an unsafe number", () => {
  for (const value of [`-1`, `1.5`, `abc`, `9007199254740992`]) {
    expect(() => wholeNumber(`LIMIT`, value, 7), value).toThrow(
      `LIMIT must be a whole number, 0 or more`,
    )
  }
})
