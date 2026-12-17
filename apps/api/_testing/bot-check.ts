import { createTurnstileCheck, type TurnstileCheck } from "@spy4x/server/http/turnstile"

/** The token Cloudflare's testing site keys hand every widget. */
export const TEST_BOT_CHECK_TOKEN = `XXXX.DUMMY.TOKEN.XXXX`

/**
 * What siteverify answered Cloudflare's published testing secrets, recorded from the live
 * endpoint: `1x…AA` passes every token, `2x…AA` fails every one.
 */
const ANSWERS = {
  pass: {
    success: true,
    "error-codes": [],
    hostname: `example.com`,
    metadata: { result_with_testing_key: true },
  },
  fail: {
    success: false,
    "error-codes": [`invalid-input-response`],
    metadata: { result_with_testing_key: true },
  },
}

/**
 * A bot check that is on, with Cloudflare faked offline: `pass` and `fail` answer as the testing
 * secrets do, `down` cannot be reached, and `{ action }` answers as a live key does for a token
 * solved on `app.example.com` in the form that names `action`. `asked` records each request's form
 * fields.
 */
export function testBotCheck(cloudflare: `pass` | `fail` | `down` | { action: string }): {
  botCheck: TurnstileCheck
  asked: Record<string, string>[]
} {
  const asked: Record<string, string>[] = []
  const fetch = (_input: RequestInfo | URL, init?: RequestInit) => {
    asked.push(Object.fromEntries(init?.body as URLSearchParams))
    if (cloudflare === `down`) return Promise.reject(new TypeError(`network down`))
    const answer = typeof cloudflare === `string`
      ? ANSWERS[cloudflare]
      : { success: true, "error-codes": [], hostname: `app.example.com`, ...cloudflare }
    return Promise.resolve(Response.json(answer))
  }
  const botCheck = createTurnstileCheck({
    setup: { siteKey: `1x00000000000000000000AA`, secretKey: `test-secret` },
    hostnames: [`app.example.com`],
    fetch,
    // `down` is expected here; the library's log of it would only clutter the test output.
    onError: () => {},
  })
  return { botCheck, asked }
}

/** The bot check with its keys unset, as every product has it until it sets them. */
export const BOT_CHECK_OFF: TurnstileCheck = createTurnstileCheck({ setup: null, hostnames: [] })
