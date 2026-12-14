import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import {
  BotCheckResult,
  createBotCheck,
  readBotCheckSetup,
  TURNSTILE_VERIFY_URL,
  withFrameSources,
} from "./bot-check.ts"
import { TURNSTILE_ORIGIN } from "@domain/identity"

const SETUP = { siteKey: `site-key`, secretKey: `secret-key` }
const HOSTNAMES = [`app.example.com`, `www.example.com`]

/** A fake siteverify that answers `body` and records what it was sent. */
function cloudflare(body: unknown, status = 200) {
  const sent: { url: string; form: URLSearchParams }[] = []
  const fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    sent.push({ url: String(input), form: new URLSearchParams(String(init?.body)) })
    return new Response(JSON.stringify(body), { status })
  }
  return { sent, fetch: fetch as typeof globalThis.fetch }
}

const passed = (extra: Record<string, unknown> = {}) => ({
  success: true,
  hostname: `app.example.com`,
  action: `subscribe`,
  "error-codes": [],
  ...extra,
})

describe(`readBotCheckSetup`, () => {
  const env = (values: Record<string, string>) => ({ get: (name: string) => values[name] })

  it(`is off when neither key is set`, () => {
    expect(readBotCheckSetup(env({}))).toBeNull()
  })

  it(`reads both keys`, () => {
    expect(readBotCheckSetup(env({ TURNSTILE_SITE_KEY: ` s `, TURNSTILE_SECRET_KEY: ` k ` })))
      .toEqual({ siteKey: `s`, secretKey: `k` })
  })

  it(`refuses to start with only one key, naming both`, () => {
    expect(() => readBotCheckSetup(env({ TURNSTILE_SITE_KEY: `s` }))).toThrow(
      /TURNSTILE_SITE_KEY.*TURNSTILE_SECRET_KEY/,
    )
    expect(() => readBotCheckSetup(env({ TURNSTILE_SECRET_KEY: `k` }))).toThrow(
      /TURNSTILE_SITE_KEY.*TURNSTILE_SECRET_KEY/,
    )
  })
})

describe(`createBotCheck`, () => {
  it(`passes every request without asking Cloudflare while the keys are unset`, async () => {
    const fake = cloudflare(passed())
    const check = createBotCheck({ setup: null, hostnames: HOSTNAMES, fetch: fake.fetch })
    expect(check.enabled).toBe(false)
    expect(await check.verify(undefined, `subscribe`, undefined)).toBe(BotCheckResult.Passed)
    expect(fake.sent).toHaveLength(0)
  })

  it(`sends the secret, the token and the client's address to siteverify`, async () => {
    const fake = cloudflare(passed())
    const check = createBotCheck({ setup: SETUP, hostnames: HOSTNAMES, fetch: fake.fetch })
    expect(check.enabled).toBe(true)
    expect(await check.verify(`token`, `subscribe`, `192.0.2.1`)).toBe(BotCheckResult.Passed)
    expect(fake.sent).toHaveLength(1)
    expect(fake.sent[0].url).toBe(TURNSTILE_VERIFY_URL)
    expect(Object.fromEntries(fake.sent[0].form)).toEqual({
      secret: `secret-key`,
      response: `token`,
      remoteip: `192.0.2.1`,
    })
  })

  it(`refuses a missing or empty token without asking Cloudflare`, async () => {
    const fake = cloudflare(passed())
    const check = createBotCheck({ setup: SETUP, hostnames: HOSTNAMES, fetch: fake.fetch })
    expect(await check.verify(undefined, `subscribe`, undefined)).toBe(BotCheckResult.Refused)
    expect(await check.verify(``, `subscribe`, undefined)).toBe(BotCheckResult.Refused)
    expect(fake.sent).toHaveLength(0)
  })

  it(`refuses a token Cloudflare calls invalid`, async () => {
    const fake = cloudflare({ success: false, "error-codes": [`invalid-input-response`] })
    const check = createBotCheck({ setup: SETUP, hostnames: HOSTNAMES, fetch: fake.fetch })
    expect(await check.verify(`token`, `subscribe`, undefined)).toBe(BotCheckResult.Refused)
  })

  it(`refuses a token solved on another site`, async () => {
    const fake = cloudflare(passed({ hostname: `evil.example.net` }))
    const check = createBotCheck({ setup: SETUP, hostnames: HOSTNAMES, fetch: fake.fetch })
    expect(await check.verify(`token`, `subscribe`, undefined)).toBe(BotCheckResult.Refused)
  })

  it(`refuses a token solved on another form`, async () => {
    const fake = cloudflare(passed({ action: `sign-up` }))
    const check = createBotCheck({ setup: SETUP, hostnames: HOSTNAMES, fetch: fake.fetch })
    expect(await check.verify(`token`, `subscribe`, undefined)).toBe(BotCheckResult.Refused)
  })

  it(`accepts Cloudflare's testing keys, which answer no action and example.com`, async () => {
    const fake = cloudflare({
      success: true,
      hostname: `example.com`,
      metadata: { result_with_testing_key: true },
    })
    const check = createBotCheck({ setup: SETUP, hostnames: HOSTNAMES, fetch: fake.fetch })
    expect(await check.verify(`token`, `subscribe`, undefined)).toBe(BotCheckResult.Passed)
  })

  it(`is unavailable when Cloudflare answers with an error status`, async () => {
    const fake = cloudflare({}, 502)
    const check = createBotCheck({ setup: SETUP, hostnames: HOSTNAMES, fetch: fake.fetch })
    expect(await check.verify(`token`, `subscribe`, undefined)).toBe(BotCheckResult.Unavailable)
  })

  it(`is unavailable when Cloudflare cannot be reached`, async () => {
    const fetch = (() => Promise.reject(new TypeError(`network down`))) as typeof globalThis.fetch
    const check = createBotCheck({ setup: SETUP, hostnames: HOSTNAMES, fetch })
    expect(await check.verify(`token`, `subscribe`, undefined)).toBe(BotCheckResult.Unavailable)
  })

  it(`is unavailable when Cloudflare does not answer before the deadline`, async () => {
    const fetch = ((_: RequestInfo | URL, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener(`abort`, () => reject(init.signal?.reason))
      })) as typeof globalThis.fetch
    const check = createBotCheck({ setup: SETUP, hostnames: HOSTNAMES, fetch, timeoutMs: 10 })
    expect(await check.verify(`token`, `subscribe`, undefined)).toBe(BotCheckResult.Unavailable)
  })
})

describe(`withFrameSources`, () => {
  it(`lets the policy frame Cloudflare's widget, leaving the other headers alone`, () => {
    const headers: [string, string][] = [
      [`Content-Security-Policy`, `default-src 'self'; script-src 'self' ${TURNSTILE_ORIGIN}`],
      [`X-Frame-Options`, `DENY`],
    ]

    expect(withFrameSources(headers, [TURNSTILE_ORIGIN])).toEqual([
      [
        `Content-Security-Policy`,
        `default-src 'self'; script-src 'self' ${TURNSTILE_ORIGIN}; frame-src 'self' ${TURNSTILE_ORIGIN}`,
      ],
      [`X-Frame-Options`, `DENY`],
    ])
  })

  it(`refuses a policy that already names frame-src, rather than write it twice`, () => {
    expect(() => withFrameSources([[`content-security-policy`, `frame-src 'none'`]], [`x`]))
      .toThrow(`frame-src`)
  })
})
