import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { encodeBase64Url } from "@std/encoding"
import { createKvStore, type RateLimitStore } from "@spy4x/platform/rate-limit"
import type { SubscriberStore } from "@spy4x/server/subscribers"
import { createMemorySubscriberStore } from "@spy4x/server/subscribers/memory"
import {
  createListCrypto,
  createRecipientLimitKey,
  type SubscribersSetup,
} from "@server/subscribers/subscribers.ts"
import { createWeeklyDigestTokens } from "@server/notifications/weekly-digest.ts"
import { BOT_CHECK_OFF } from "../_testing/bot-check.ts"
import { API_URL, mountRoute, WEB_APP_URL } from "../_testing/mutation-requests.ts"
import { createSubscriberRateLimits } from "../middlewares/subscriber-rate-limits.ts"
import { createSubscribersRoute } from "./subscribers.ts"
import { createWeeklyDigestRoute } from "./weekly-digest.ts"

/** A throwaway secret for these tests only. */
const SETUP: SubscribersSetup = {
  secret: `unsubscribe-limit-test-secret-0123456789abcdef`, // gitleaks:allow
  previousSecrets: [],
}

/** A new in-process store each call, standing in for one limiter's share of Valkey. */
function memoryStore(): RateLimitStore {
  const entries = new Map<string, unknown>()
  return createKvStore({
    backend: {
      get: (key) => Promise.resolve(entries.get(key)),
      set: (key, value) => Promise.resolve(void entries.set(key, value)),
      delete: (key) => Promise.resolve(void entries.delete(key)),
    },
  })
}

/** The subscriber limits with a budget of `strictLimit` token links per address. */
const limits = (strictLimit: number) =>
  createSubscriberRateLimits({
    windowMs: 60_000,
    strictLimit,
    store: memoryStore,
    recipientKey: async (email) => await (await createRecipientLimitKey(SETUP))(email),
  })

/** A mail client's one-click POST (RFC 8058): no session, no browser header. */
const oneClick = {
  method: `POST`,
  body: `List-Unsubscribe=One-Click`,
  headers: { "content-type": `application/x-www-form-urlencoded` },
}

/** Posts one request after another, so each sees what the ones before it spent. */
async function postAll(app: ReturnType<typeof mountRoute>, urls: string[]) {
  const responses: Response[] = []
  for (const url of urls) responses.push(await app.request(url, oneClick))
  return responses
}

const statusesOf = (responses: Response[]) => responses.map((response) => response.status)

function newsletter(strictLimit: number, store: SubscriberStore = createMemorySubscriberStore()) {
  const route = createSubscribersRoute({
    setup: SETUP,
    store: () => store,
    webAppUrl: WEB_APP_URL,
    rateLimits: limits(strictLimit),
    requestConfirmMail: () => Promise.resolve(),
    requestWelcomeMail: () => Promise.resolve(),
    rememberLanguage: () => Promise.resolve(),
    log: { error: () => {}, warn: () => {} },
    botCheck: BOT_CHECK_OFF,
  })
  return { app: mountRoute(`/subscribers`, route, null), store }
}

/** Lists `email` on `news` and returns its one-click unsubscribe URL. */
async function listed(store: SubscriberStore, email: string): Promise<string> {
  const crypto = await createListCrypto(SETUP, `news`)
  const key = await crypto.subscriberKey(email)
  await store.add({
    email,
    key,
    mark: await crypto.unsubscribeMark(email),
    issuedAt: Date.now(),
    at: new Date(),
  })
  return newsletterUrl(await crypto.unsubscribeToken(email, key))
}

const newsletterUrl = (token: string, list = `news`) =>
  `${API_URL}/subscribers/unsubscribe?${new URLSearchParams({ list, token })}`

function digest(strictLimit: number) {
  const digests = new Set([1, 2, 3, 4, 5])
  const route = createWeeklyDigestRoute({
    tokens: createWeeklyDigestTokens(SETUP),
    webAppUrl: WEB_APP_URL,
    tokenByIp: limits(strictLimit).tokenByIp,
    turnOff: (userId) => Promise.resolve(void digests.delete(userId)),
  })
  return { app: mountRoute(`/weekly-digest`, route, null), digests }
}

const digestUrl = (token: string) =>
  `${API_URL}/weekly-digest/unsubscribe?${new URLSearchParams({ token })}`
const digestLink = async (userId: number) =>
  digestUrl(await createWeeklyDigestTokens(SETUP).sign(userId))

/** `url` with the last character of its token changed, so no secret signed it. */
const forge = (url: string) => `${url.slice(0, -1)}${url.endsWith(`A`) ? `B` : `A`}`

function expectLimited(response: Response) {
  expect(response.status).toBe(429)
  expect(Number(response.headers.get(`retry-after`))).toBeGreaterThan(0)
  expect(response.headers.get(`cache-control`)).toBe(`no-store`)
}

describe(`the per-address budget of unsubscribe posts`, () => {
  it(`lets many newsletter links from one address through, then limits forged ones`, async () => {
    const { app, store } = newsletter(2)
    const links = []
    for (let i = 1; i <= 5; i++) links.push(await listed(store, `reader${i}@example.com`))

    expect(statusesOf(await postAll(app, links))).toEqual([200, 200, 200, 200, 200])
    expect(await store.count()).toBe(0)

    const forged = await postAll(app, Array(3).fill(forge(links[0])))
    expect(statusesOf(forged)).toEqual([404, 404, 429])
    expectLimited(forged[2])
  })

  it(`lets many digest links from one address through, then limits forged ones`, async () => {
    const { app, digests } = digest(2)
    const links = await Promise.all([1, 2, 3, 4, 5].map(digestLink))

    // The first link twice: a repeat click is a valid link too.
    const posted = await postAll(app, [...links, links[0]])
    expect(statusesOf(posted)).toEqual([200, 200, 200, 200, 200, 200])
    expect(digests.size).toBe(0)

    const forged = await postAll(app, Array(3).fill(forge(links[0])))
    expect(statusesOf(forged)).toEqual([404, 404, 429])
    expectLimited(forged[2])
  })

  it(`takes a newsletter link from an address whose budget forged links spent`, async () => {
    const { app, store } = newsletter(2)
    const link = await listed(store, `ada@example.com`)

    expect(statusesOf(await postAll(app, Array(3).fill(forge(link))))).toEqual([404, 404, 429])
    expect(statusesOf(await postAll(app, [link]))).toEqual([200])
    expect(await store.count()).toBe(0)
  })

  it(`takes a digest link from an address whose budget forged links spent`, async () => {
    const { app, digests } = digest(2)
    const link = await digestLink(1)

    expect(statusesOf(await postAll(app, Array(3).fill(forge(link))))).toEqual([404, 404, 429])
    expect(statusesOf(await postAll(app, [link]))).toEqual([200])
    expect(digests.has(1)).toBe(false)
  })

  const legacy = `${encodeBase64Url(JSON.stringify({ version: 1, payload: {} }))}.AAAA`
  const refused: [string, () => Promise<string>][] = [
    [`a missing token`, () => Promise.resolve(`${API_URL}/subscribers/unsubscribe?list=news`)],
    [`an oversize token`, () => Promise.resolve(newsletterUrl(`A`.repeat(5_000)))],
    [`an unknown list`, () => Promise.resolve(newsletterUrl(`x.y`, `nope`))],
    [`a legacy version 1 token`, () => Promise.resolve(newsletterUrl(legacy))],
  ]
  for (const [name, url] of refused) {
    it(`charges ${name} on a newsletter post`, async () => {
      const { app } = newsletter(1)
      const link = await url()

      const responses = await postAll(app, [link, link])
      expect(statusesOf(responses)).toEqual([404, 429])
      expectLimited(responses[1])
    })
  }

  it(`charges a second click on a newsletter link whose address is gone`, async () => {
    const { app, store } = newsletter(1)
    const link = await listed(store, `ada@example.com`)

    expect(statusesOf(await postAll(app, [link, link, link]))).toEqual([200, 404, 429])
  })

  it(`charges a missing token on a digest post`, async () => {
    const { app } = digest(1)
    const url = `${API_URL}/weekly-digest/unsubscribe`

    const responses = await postAll(app, [url, url])
    expect(statusesOf(responses)).toEqual([404, 429])
    expectLimited(responses[1])
  })

  it(`does not charge a newsletter post that failed on the store`, async () => {
    const store = createMemorySubscriberStore()
    const link = await listed(store, `ada@example.com`)
    store.remove = () => Promise.reject(new Error(`store down`))
    const { app } = newsletter(1, store)

    expect(statusesOf(await postAll(app, [link, link]))).toEqual([500, 500])
    expect(statusesOf(await postAll(app, [forge(link)]))).toEqual([404])
  })

  it(`still limits the newsletter's preview of a valid link`, async () => {
    const { app, store } = newsletter(1)
    const preview = (await listed(store, `ada@example.com`))
      .replace(`/unsubscribe?`, `/unsubscribe/preview?`)

    expect((await app.request(preview)).status).toBe(200)
    expect((await app.request(preview)).status).toBe(429)
  })
})
