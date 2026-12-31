import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { encodeBase64Url } from "@std/encoding"
import { createKvStore, type RateLimitStore } from "@spy4x/platform/rate-limit"
import { HONEYPOT_FIELD_NAME } from "@spy4x/platform/universal/honeypot"
import type { SubscriberStore } from "@spy4x/server/subscribers"
import { createMemorySubscriberStore } from "@spy4x/server/subscribers/memory"
import { SUBSCRIBE_TICKET_MIN_AGE_MS, type SubscriberList } from "@domain/subscribers"
import { BOT_CHECK_FIELD, BOT_CHECK_FIELD_CODE, type Language } from "@domain/identity"
import {
  type TurnstileCheck as BotCheck,
  TurnstileResult as BotCheckResult,
} from "@spy4x/server/http/turnstile"
import { BOT_CHECK_OFF, TEST_BOT_CHECK_TOKEN, testBotCheck } from "../_testing/bot-check.ts"
import {
  createFormTickets,
  createListCrypto,
  createRecipientLimitKey,
  SUBSCRIBE_TICKET_TTL_MS,
  type SubscribersSetup,
} from "@server/subscribers/subscribers.ts"
import {
  API_URL,
  crossSiteHeaders,
  mountRoute,
  sameOriginWithoutCookieHeaders,
  WEB_APP_URL,
} from "../_testing/mutation-requests.ts"
import {
  createSubscriberRateLimits,
  SUBSCRIBE_MAILS_PER_RECIPIENT,
  SUBSCRIBE_MAILS_PER_TICKET,
  SUBSCRIBE_MAILS_SITE_WIDE,
} from "../middlewares/subscriber-rate-limits.ts"
import {
  createSubscribersRoute,
  SUBSCRIBE_INVALID_ADDRESS,
  SUBSCRIBE_MAX_BYTES,
  SUBSCRIBE_UNKNOWN_LIST,
} from "./subscribers.ts"
import { apiError } from "../_testing/api-error.ts"
import { recordingAdds } from "../_testing/recording-adds.ts"

/** A throwaway secret for these tests only. */
const SETUP: SubscribersSetup = {
  secret: `route-test-subscribers-secret-0123456789abcdef`,
  previousSecrets: [],
}

/**
 * A new in-process store each call, standing in for one limiter's share of Valkey. Each read
 * adds the limiter's `name` to `spent`.
 */
function memoryStore(name: string, spent: string[] = []): RateLimitStore {
  const entries = new Map<string, unknown>()
  return createKvStore({
    backend: {
      get: (key) => Promise.resolve(void spent.push(name)).then(() => entries.get(key)),
      set: (key, value) => Promise.resolve(void entries.set(key, value)),
      delete: (key) => Promise.resolve(void entries.delete(key)),
    },
  })
}

/** The route's clock in every test: a fixed instant, moved by a test that needs time to pass. */
const START = Date.UTC(2026, 11, 7, 12)

/** The limiters a subscribe spends after the IP's: none of them may move for a refused ticket. */
const MAIL_BUDGETS = [
  `ratelimit-subscribe-recipient`,
  `ratelimit-subscribe-site`,
  `ratelimit-subscribe-ticket`,
]

/** A ticket signed with `setup` as if issued `ageMs` before {@link START}. */
async function ticketAged(ageMs: number, setup = SETUP): Promise<string> {
  const issuedAt = START - ageMs
  return await (await createFormTickets(setup, () => issuedAt)).issue()
}

interface Built {
  app: ReturnType<typeof mountRoute>
  store: SubscriberStore
  confirmMails: [SubscriberList, string, Language | null][]
  welcomeMails: [SubscriberList, string, Language | null][]
  /** Every language kept for a subscriber, with its list and address. */
  remembered: [SubscriberList, string, Language][]
  logged: string[]
  /** The name of every limiter read, once per read. */
  spent: string[]
  /** The route's clock; a test sets `at` to move it. */
  clock: { at: number }
}

function buildApp(
  {
    setup = SETUP,
    strictLimit = 1_000,
    store = createMemorySubscriberStore(),
    botCheck = BOT_CHECK_OFF,
  }: {
    setup?: SubscribersSetup | null
    strictLimit?: number
    store?: SubscriberStore
    botCheck?: BotCheck
  } = {},
): Built {
  const confirmMails: Built["confirmMails"] = []
  const welcomeMails: Built["welcomeMails"] = []
  const remembered: Built["remembered"] = []
  const logged: string[] = []
  const spent: string[] = []
  const clock = { at: START }
  const line = (...args: unknown[]) => void logged.push(args.map(String).join(` `))
  const route = createSubscribersRoute({
    setup,
    store: (list, language) =>
      recordingAdds(store, (email) => welcomeMails.push([list, email, language])),
    webAppUrl: WEB_APP_URL,
    rateLimits: createSubscriberRateLimits({
      windowMs: 60_000,
      strictLimit,
      store: (name) => memoryStore(name, spent),
      recipientKey: async (email) => await (await createRecipientLimitKey(SETUP))(email),
    }),
    now: () => clock.at,
    requestConfirmMail: (list, email, language) =>
      Promise.resolve(void confirmMails.push([list, email, language])),
    rememberLanguage: (list, email, language) =>
      Promise.resolve(void remembered.push([list, email, language])),
    log: { error: line, warn: line },
    botCheck,
  })
  return {
    app: mountRoute(`/subscribers`, route, null),
    store,
    confirmMails,
    welcomeMails,
    remembered,
    logged,
    spent,
    clock,
  }
}

/**
 * Posts `body` as a form does: an object gets the empty honeypot field and a fresh ticket a
 * minute old, unless it names its own (`ticket: undefined` posts none).
 */
async function subscribe(
  app: Built["app"],
  body: unknown,
  headers = sameOriginWithoutCookieHeaders,
) {
  return app.request(`${API_URL}/subscribers`, {
    method: `POST`,
    headers: { ...headers },
    body: typeof body === `string`
      ? body
      : JSON.stringify({ ...EMPTY_HONEYPOT, ticket: await ticketAged(60_000), ...body as object }),
  })
}

/** Lists `email` on `news` the way a confirm does, and returns its unsubscribe token. */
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
  return await crypto.unsubscribeToken(email, key)
}

const EMPTY_HONEYPOT = { [HONEYPOT_FIELD_NAME]: `` }

const linkQuery = (token: string) => `list=news&token=${encodeURIComponent(token)}`

describe(`POST /api/subscribers`, () => {
  it(`answers a listed and a new address alike and queues the same confirm mail for each`, async () => {
    const { app, store, confirmMails } = buildApp()
    await listed(store, `known@example.com`)

    const known = await subscribe(app, { email: `known@example.com`, list: `news` })
    const fresh = await subscribe(app, { email: `New@Example.com`, list: `news` })

    expect([known.status, fresh.status]).toEqual([202, 202])
    expect(await known.text()).toBe(await fresh.text())
    expect(confirmMails).toEqual([
      [`news`, `known@example.com`, null],
      [`news`, `new@example.com`, null],
    ])
  })

  it(`queues the confirm mail in the language of the page that asked`, async () => {
    const { app, confirmMails } = buildApp()

    const response = await subscribe(app, {
      email: `ada@example.com`,
      list: `news`,
      language: `de`,
    })

    expect(response.status).toBe(202)
    expect(confirmMails).toEqual([[`news`, `ada@example.com`, `de`]])
  })

  it(`refuses a language the apps do not ship, queueing nothing`, async () => {
    const { app, confirmMails } = buildApp()

    const response = await subscribe(app, {
      email: `ada@example.com`,
      list: `news`,
      language: `xx`,
    })

    expect(response.status).toBe(400)
    expect(confirmMails).toEqual([])
  })

  it(`refuses an address with a display name and a list it does not have, queueing nothing`, async () => {
    const { app, confirmMails } = buildApp()

    const named = await subscribe(app, { email: `"Ada" <ada@example.com>`, list: `news` })
    const unknown = await subscribe(app, { email: `ada@example.com`, list: `admin` })

    expect(named.status).toBe(400)
    expect((await apiError(named)).message).toBe(SUBSCRIBE_INVALID_ADDRESS)
    expect(unknown.status).toBe(400)
    expect((await apiError(unknown)).message).toBe(SUBSCRIBE_UNKNOWN_LIST)
    expect(confirmMails).toEqual([])
  })

  it(`answers 429 once one IP has spent its budget`, async () => {
    const { app } = buildApp({ strictLimit: 2 })
    const headers = { ...sameOriginWithoutCookieHeaders, "x-real-ip": `192.0.2.1` }
    const statuses = []
    for (let attempt = 0; attempt < 3; attempt++) {
      const body = { email: `person${attempt}@example.com`, list: `news` }
      statuses.push((await subscribe(app, body, headers)).status)
    }
    expect(statuses).toEqual([202, 202, 429])
  })

  it(`stops mailing one address after its hourly budget but answers the same 202, headers and body`, async () => {
    const { app, confirmMails } = buildApp()
    const answers = []
    for (let attempt = 0; attempt <= SUBSCRIBE_MAILS_PER_RECIPIENT; attempt++) {
      // A fresh IP each time, so only the address's budget can run out.
      const headers = { ...sameOriginWithoutCookieHeaders, "x-real-ip": `192.0.2.${attempt + 1}` }
      const response = await subscribe(app, { email: `ada@example.com`, list: `news` }, headers)
      answers.push({
        status: response.status,
        headers: [...response.headers],
        body: await response.text(),
      })
    }
    // The answer over the budget is the normal 202, byte for byte, headers included.
    for (const answer of answers) expect(answer).toEqual(answers[0])
    expect(answers[0].status).toBe(202)
    expect(confirmMails.length).toBe(SUBSCRIBE_MAILS_PER_RECIPIENT)
  })

  it(`refuses a post without the honeypot field or with it filled, queueing nothing`, async () => {
    const { app, confirmMails } = buildApp()

    const missing = await subscribe(app, JSON.stringify({ email: `ada@example.com`, list: `news` }))
    const filled = await subscribe(app, {
      email: `ada@example.com`,
      list: `news`,
      [HONEYPOT_FIELD_NAME]: `http://spam.example`,
    })

    expect([missing.status, filled.status]).toEqual([400, 400])
    expect(confirmMails).toEqual([])
  })

  it(`stops sending confirm mails once the site has sent its hourly share, answering the same 202`, async () => {
    const { app, confirmMails } = buildApp()
    const statuses = []
    for (let attempt = 0; attempt <= SUBSCRIBE_MAILS_SITE_WIDE; attempt++) {
      // A fresh address from a fresh IP each time, as the bots post: no other budget runs out.
      const headers = { ...sameOriginWithoutCookieHeaders, "x-real-ip": `192.0.2.${attempt + 1}` }
      const body = { email: `stranger${attempt}@example.com`, list: `news` }
      statuses.push((await subscribe(app, body, headers)).status)
    }

    expect(statuses.every((status) => status === 202)).toBe(true)
    expect(confirmMails.length).toBe(SUBSCRIBE_MAILS_SITE_WIDE)
    expect(confirmMails.map(([, email]) => email)).not.toContain(
      `stranger${SUBSCRIBE_MAILS_SITE_WIDE}@example.com`,
    )
  })

  it(`spends none of the site's hourly share on an address over its own budget`, async () => {
    const { app, confirmMails } = buildApp()
    // One address asks as often as the whole site may mail, then as many strangers ask once each.
    const emails = [
      ...Array.from({ length: SUBSCRIBE_MAILS_SITE_WIDE }, () => `ada@example.com`),
      ...Array.from({ length: SUBSCRIBE_MAILS_SITE_WIDE }, (_, n) => `stranger${n}@example.com`),
    ]
    for (const [attempt, email] of emails.entries()) {
      const headers = { ...sameOriginWithoutCookieHeaders, "x-real-ip": `192.0.2.${attempt + 1}` }
      await subscribe(app, { email, list: `news` }, headers)
    }

    const toStrangers = confirmMails.filter(([, email]) => email !== `ada@example.com`)
    expect(toStrangers.length).toBe(SUBSCRIBE_MAILS_SITE_WIDE - SUBSCRIBE_MAILS_PER_RECIPIENT)
  })

  it(`warns in the log, without an address, when the site's last confirm mail of the hour is queued`, async () => {
    const { app, confirmMails, logged } = buildApp()
    const logAfter: number[] = []
    for (let attempt = 0; attempt < SUBSCRIBE_MAILS_SITE_WIDE; attempt++) {
      const headers = { ...sameOriginWithoutCookieHeaders, "x-real-ip": `192.0.2.${attempt + 1}` }
      await subscribe(app, { email: `stranger${attempt}@example.com`, list: `news` }, headers)
      logAfter.push(logged.length)
    }

    expect(confirmMails.length).toBe(SUBSCRIBE_MAILS_SITE_WIDE)
    // Silent until the last slot, then one line.
    expect(logAfter.slice(0, -1).every((count) => count === 0)).toBe(true)
    expect(logged.length).toBe(1)
    expect(logged[0]).toContain(`site-wide`)
    expect(logged[0]).not.toContain(`@`)
  })

  it(`queues nothing and logs no second warning for the requests after the site's budget is spent`, async () => {
    const { app, confirmMails, logged } = buildApp()
    const extra = 5
    for (let attempt = 0; attempt < SUBSCRIBE_MAILS_SITE_WIDE + extra; attempt++) {
      const headers = { ...sameOriginWithoutCookieHeaders, "x-real-ip": `192.0.2.${attempt + 1}` }
      const response = await subscribe(
        app,
        { email: `stranger${attempt}@example.com`, list: `news` },
        headers,
      )
      expect(response.status).toBe(202)
    }

    expect(confirmMails.length).toBe(SUBSCRIBE_MAILS_SITE_WIDE)
    expect(logged.length).toBe(1)
  })

  it(`refuses a body over 4 KiB and a cross-site post`, async () => {
    const { app, confirmMails } = buildApp()
    const big = JSON.stringify({ email: `ada@example.com`, list: `news` }) +
      ` `.repeat(SUBSCRIBE_MAX_BYTES)

    expect((await subscribe(app, big)).status).toBe(413)
    const crossSite = await subscribe(app, { email: `ada@example.com`, list: `news` }, {
      ...crossSiteHeaders,
    })
    expect(crossSite.status).toBe(403)
    expect(confirmMails).toEqual([])
  })

  it(`refuses a post without Origin and Sec-Fetch-Site, which only one-click may send`, async () => {
    const { app, confirmMails } = buildApp()

    const response = await subscribe(app, { email: `ada@example.com`, list: `news` }, {
      "content-type": `application/json`,
    })

    expect(response.status).toBe(403)
    expect(confirmMails).toEqual([])
  })

  it(`answers 503 on every subscribe, confirm and unsubscribe route when subscriptions are off`, async () => {
    const { app, confirmMails } = buildApp({ setup: null })
    expect((await subscribe(app, { email: `ada@example.com`, list: `news` })).status).toBe(503)
    expect((await app.request(`${API_URL}/subscribers/ticket`)).status).toBe(503)
    expect((await app.request(`${API_URL}/subscribers/confirm?list=news&token=t`)).status).toBe(503)
    expect((await app.request(`${API_URL}/subscribers/unsubscribe?list=news`)).status).toBe(503)
    expect(confirmMails).toEqual([])
  })

  it(`tells the website whether subscriptions are on, however often it asks`, async () => {
    const { app } = buildApp({ strictLimit: 1 })
    for (let asked = 0; asked < 3; asked++) {
      const on = await app.request(`${API_URL}/subscribers`)
      expect(on.status).toBe(200)
      expect(on.headers.get(`cache-control`)).toBe(`no-store`)
      expect(await on.json()).toEqual({ enabled: true })
    }

    const off = await buildApp({ setup: null }).app.request(`${API_URL}/subscribers`)
    expect(off.status).toBe(200)
    expect(off.headers.get(`cache-control`)).toBe(`no-store`)
    expect(await off.json()).toEqual({ enabled: false })
  })
})

describe(`POST /api/subscribers with the bot check on`, () => {
  const ada = { email: `ada@example.com`, list: `news` }
  const fromClient = { ...sameOriginWithoutCookieHeaders, "x-real-ip": `192.0.2.7` }

  it(`queues the confirm mail for a token Cloudflare passes, sending the client's address`, async () => {
    const { botCheck, asked } = testBotCheck(`pass`)
    const { app, confirmMails } = buildApp({ botCheck })

    const response = await subscribe(
      app,
      { ...ada, [BOT_CHECK_FIELD]: TEST_BOT_CHECK_TOKEN },
      fromClient,
    )

    expect(response.status).toBe(202)
    expect(confirmMails).toEqual([[`news`, `ada@example.com`, null]])
    expect(asked).toEqual([{
      secret: `test-secret`,
      response: TEST_BOT_CHECK_TOKEN,
      remoteip: `192.0.2.7`,
    }])
  })

  it(`refuses a body without a token as a bad field, queueing nothing`, async () => {
    const { botCheck, asked } = testBotCheck(`pass`)
    const { app, confirmMails } = buildApp({ botCheck })

    const response = await subscribe(app, ada)

    expect(response.status).toBe(400)
    const error = await apiError(response)
    expect(error.reason).toBe(`validation`)
    expect(error.fields).toEqual({ [BOT_CHECK_FIELD]: { code: BOT_CHECK_FIELD_CODE } })
    expect(confirmMails).toEqual([])
    expect(asked).toEqual([])
  })

  it(`refuses a token Cloudflare fails with the same answer, queueing nothing`, async () => {
    const { botCheck } = testBotCheck(`fail`)
    const { app, confirmMails } = buildApp({ botCheck })

    const response = await subscribe(app, { ...ada, [BOT_CHECK_FIELD]: TEST_BOT_CHECK_TOKEN })

    expect(response.status).toBe(400)
    expect((await apiError(response)).fields).toEqual({
      [BOT_CHECK_FIELD]: { code: BOT_CHECK_FIELD_CODE },
    })
    expect(confirmMails).toEqual([])
  })

  it(`answers 503 and queues nothing while Cloudflare cannot be reached`, async () => {
    const { botCheck } = testBotCheck(`down`)
    const { app, confirmMails } = buildApp({ botCheck })

    const response = await subscribe(app, { ...ada, [BOT_CHECK_FIELD]: TEST_BOT_CHECK_TOKEN })

    expect(response.status).toBe(503)
    expect((await apiError(response)).reason).toBe(`BOT_CHECK_UNAVAILABLE`)
    expect(confirmMails).toEqual([])
  })

  it(`spends no mail budget of the address on a refused token`, async () => {
    let cloudflarePasses = false
    const botCheck = {
      enabled: true,
      verify: () =>
        Promise.resolve(cloudflarePasses ? BotCheckResult.Passed : BotCheckResult.Refused),
    }
    const { app, confirmMails } = buildApp({ botCheck })
    for (let attempt = 0; attempt <= SUBSCRIBE_MAILS_PER_RECIPIENT; attempt++) {
      await subscribe(app, ada)
    }

    cloudflarePasses = true
    const response = await subscribe(app, { ...ada, [BOT_CHECK_FIELD]: TEST_BOT_CHECK_TOKEN })

    expect(response.status).toBe(202)
    expect(confirmMails).toEqual([[`news`, `ada@example.com`, null]])
  })
})

describe(`the subscribe form's ticket`, () => {
  const ada = { email: `ada@example.com`, list: `news` }

  /** Posts `ticket` for Ada and says what it cost: the answer, the mails and the budgets read. */
  async function post(ticket: string | undefined) {
    const built = buildApp()
    const response = await subscribe(built.app, { ...ada, ticket })
    return {
      status: response.status,
      reason: (await response.json()).error?.reason,
      mails: built.confirmMails.length,
      budgetsSpent: built.spent.filter((name) => MAIL_BUDGETS.includes(name)),
    }
  }
  const refused = { status: 400, reason: `SUBSCRIBE_TICKET_REFUSED`, mails: 0, budgetsSpent: [] }

  it(`refuses a post without a ticket and mails nothing, spending no mail budget`, async () => {
    expect(await post(undefined)).toEqual(refused)
  })

  it(`refuses a malformed ticket and one signed with another secret and mails nothing`, async () => {
    const foreign = await ticketAged(60_000, {
      secret: `another-subscribers-secret-0123456789abcdef`,
      previousSecrets: [],
    })
    expect(await post(`not-a-ticket`)).toEqual(refused)
    expect(await post(foreign)).toEqual(refused)
  })

  it(`refuses a ticket longer than 512 characters with 400 before checking its signature`, async () => {
    const built = buildApp()
    const response = await subscribe(built.app, { ...ada, ticket: `x`.repeat(513) })
    expect(response.status).toBe(400)
    expect(built.confirmMails).toHaveLength(0)
    expect(built.spent.filter((name) => MAIL_BUDGETS.includes(name))).toEqual([])
  })

  it(`refuses a ticket expired, from the future or only a second old and mails nothing`, async () => {
    expect(await post(await ticketAged(SUBSCRIBE_TICKET_TTL_MS + 1_000))).toEqual(refused)
    expect(await post(await ticketAged(-10_000))).toEqual(refused)
    expect(await post(await ticketAged(1_000))).toEqual(refused)
  })

  it(`refuses a listed and an unlisted address alike for the same ticket`, async () => {
    const { app, store } = buildApp()
    await listed(store, ada.email)
    const ticket = await ticketAged(1_000)
    const [known, unknown] = await Promise.all([ada.email, `bob@example.com`].map(async (email) => {
      const response = await subscribe(app, { ...ada, email, ticket })
      const { reason, message } = await apiError(response)
      return { status: response.status, reason, message }
    }))
    expect(known.status).toBe(400)
    expect(unknown).toEqual(known)
  })

  it(`queues the confirm mail for a ticket at least two seconds old`, async () => {
    const answer = await post(await ticketAged(SUBSCRIBE_TICKET_MIN_AGE_MS))
    expect({ status: answer.status, mails: answer.mails }).toEqual({ status: 202, mails: 1 })
  })

  it(`gives tickets issued in the same millisecond three mails each across IPs`, async () => {
    const { app, clock, confirmMails } = buildApp()
    const issuer = await createFormTickets(SETUP, () => clock.at)
    const tickets = await Promise.all([issuer.issue(), issuer.issue()])
    expect(new Set(tickets).size).toBe(2)

    clock.at += 2_000
    for (const [index, ticket] of tickets.entries()) {
      const before = confirmMails.length
      for (let use = 0; use <= SUBSCRIBE_MAILS_PER_TICKET; use++) {
        const headers = { ...sameOriginWithoutCookieHeaders, "x-real-ip": `192.0.2.${use + 1}` }
        const body = { email: `person${index}-${use}@example.com`, list: `news`, ticket }
        expect((await subscribe(app, body, headers)).status).toBe(use < 3 ? 202 : 400)
        expect(confirmMails.length - before).toBe(Math.min(use + 1, 3))
      }
    }
  })

  it(`hands out an uncached ticket that a post accepts two seconds later, and not before`, async () => {
    const { app, clock, confirmMails } = buildApp()
    const answer = await app.request(`${API_URL}/subscribers/ticket`)
    expect(answer.status).toBe(200)
    expect(answer.headers.get(`cache-control`)).toBe(`no-store`)
    const { ticket } = await answer.json()
    expect(typeof ticket).toBe(`string`)

    await subscribe(app, { ...ada, ticket })
    expect(confirmMails.length).toBe(0)
    clock.at += SUBSCRIBE_TICKET_MIN_AGE_MS
    await subscribe(app, { ...ada, ticket })
    expect(confirmMails.length).toBe(1)
  })
})

describe(`confirming a subscription`, () => {
  const confirm = (app: Built["app"], body: unknown) =>
    app.request(`${API_URL}/subscribers/confirm`, {
      method: `POST`,
      headers: { ...sameOriginWithoutCookieHeaders },
      body: JSON.stringify(body),
    })

  it(`previews the link without storing anything, and never lets it be cached`, async () => {
    const { app, store } = buildApp()
    const token = await (await createListCrypto(SETUP, `news`)).confirmToken(`ada@example.com`)

    const response = await app.request(`${API_URL}/subscribers/confirm?${linkQuery(token)}`)

    expect(response.status).toBe(200)
    expect(response.headers.get(`cache-control`)).toBe(`no-store`)
    expect(await response.json()).toEqual({ state: `confirm`, email: `ada@example.com` })
    expect(await store.count()).toBe(0)
  })

  it(`adds the address and queues one welcome mail, however often the link is used`, async () => {
    const { app, store, welcomeMails } = buildApp()
    const token = await (await createListCrypto(SETUP, `news`)).confirmToken(`ada@example.com`)

    const first = await confirm(app, { list: `news`, token })
    const again = await confirm(app, { list: `news`, token })

    expect(first.headers.get(`cache-control`)).toBe(`no-store`)
    expect(await first.json()).toEqual({ state: `done` })
    expect(await again.json()).toEqual({ state: `done` })
    expect((await store.list()).map((row) => row.email)).toEqual([`ada@example.com`])
    expect(welcomeMails).toEqual([[`news`, `ada@example.com`, null]])
  })

  it(`keeps the language of the page the address confirmed on, and welcomes it in that language`, async () => {
    const { app, welcomeMails, remembered } = buildApp()
    const token = await (await createListCrypto(SETUP, `news`)).confirmToken(`ada@example.com`)

    const response = await confirm(app, { list: `news`, token, language: `es` })

    expect(await response.json()).toEqual({ state: `done` })
    expect(welcomeMails).toEqual([[`news`, `ada@example.com`, `es`]])
    expect(remembered).toEqual([[`news`, `ada@example.com`, `es`]])
  })

  it(`refuses a cross-site post and one without browser headers, storing nothing`, async () => {
    const { app, store } = buildApp()
    const token = await (await createListCrypto(SETUP, `news`)).confirmToken(`ada@example.com`)
    const post = (headers: Record<string, string>) =>
      app.request(`${API_URL}/subscribers/confirm`, {
        method: `POST`,
        headers,
        body: JSON.stringify({ list: `news`, token }),
      })

    const crossSite = await post({ ...crossSiteHeaders })
    const headerless = await post({ "content-type": `application/json` })

    expect([crossSite.status, headerless.status]).toEqual([403, 403])
    expect(await store.count()).toBe(0)
  })

  it(`refuses a forged token and stores nothing`, async () => {
    const { app, store } = buildApp()
    const other = { secret: `another-subscribers-secret-0123456789abcdef`, previousSecrets: [] }
    const forged = await (await createListCrypto(other, `news`)).confirmToken(`ada@example.com`)

    const response = await confirm(app, { list: `news`, token: forged })

    expect(response.status).toBe(400)
    expect(await apiError(response)).toMatchObject({ code: `bad_request`, reason: `invalid` })
    expect(await store.count()).toBe(0)
  })

  // The library redacts the address before it logs; the last line only guards that it still does.
  it(`passes a store failure to the app's log`, async () => {
    const broken = createMemorySubscriberStore()
    broken.add = () => Promise.reject(new Error(`cannot write ada@example.com`))
    const { app, logged } = buildApp({ store: broken })
    const token = await (await createListCrypto(SETUP, `news`)).confirmToken(`ada@example.com`)

    const response = await confirm(app, { list: `news`, token })

    expect(response.status).toBe(500)
    expect(logged.length).toBeGreaterThan(0)
    expect(logged.join(`\n`)).not.toContain(`ada@example.com`)
  })
})

describe(`unsubscribing`, () => {
  const unsubscribeUrl = (token: string) => `${API_URL}/subscribers/unsubscribe?${linkQuery(token)}`

  it(`sends a person who opens the mail's link to the unsubscribe page, uncached`, async () => {
    const { app, store } = buildApp()
    const token = await listed(store, `ada@example.com`)

    const response = await app.request(unsubscribeUrl(token))

    expect(response.status).toBe(303)
    expect(response.headers.get(`cache-control`)).toBe(`no-store`)
    const location = new URL(response.headers.get(`location`)!)
    expect(`${location.origin}${location.pathname}`).toBe(`${WEB_APP_URL}/unsubscribe`)
    expect(location.searchParams.get(`token`)).toBe(token)
    expect(await store.count()).toBe(1)
  })

  it(`sends that person to the website's unsubscribe page when the website is deployed`, async () => {
    const { app, store } = buildApp({ setup: { ...SETUP, siteUrl: `https://www.example.com` } })
    const token = await listed(store, `ada@example.com`)

    const response = await app.request(unsubscribeUrl(token))

    expect(response.status).toBe(303)
    const location = new URL(response.headers.get(`location`)!)
    expect(`${location.origin}${location.pathname}`).toBe(`https://www.example.com/unsubscribe`)
    expect(location.searchParams.get(`list`)).toBe(`news`)
    expect(location.searchParams.get(`token`)).toBe(token)
  })

  it(`previews whom the link names for the page`, async () => {
    const { app, store } = buildApp()
    const token = await listed(store, `ada@example.com`)

    const response = await app.request(
      `${API_URL}/subscribers/unsubscribe/preview?${linkQuery(token)}`,
    )

    expect(response.headers.get(`cache-control`)).toBe(`no-store`)
    expect(await response.json()).toEqual({ state: `confirm`, email: `ada@example.com` })
  })

  it(`takes a mail client's one-click POST, which carries no browser header`, async () => {
    const { app, store } = buildApp()
    const token = await listed(store, `ada@example.com`)

    const response = await app.request(unsubscribeUrl(token), {
      method: `POST`,
      headers: { "content-type": `application/x-www-form-urlencoded` },
      body: `List-Unsubscribe=One-Click`,
    })

    expect(response.status).toBe(200)
    expect(response.headers.get(`cache-control`)).toBe(`no-store`)
    expect(await response.json()).toEqual({ state: `done` })
    expect(await store.count()).toBe(0)
  })

  it(`refuses a cross-site browser POST and keeps the subscriber`, async () => {
    const { app, store } = buildApp()
    const token = await listed(store, `ada@example.com`)

    const response = await app.request(unsubscribeUrl(token), {
      method: `POST`,
      headers: {
        "content-type": `application/x-www-form-urlencoded`,
        origin: `https://attacker.example`,
        "sec-fetch-site": `cross-site`,
      },
      body: `List-Unsubscribe=One-Click`,
    })

    expect(response.status).toBe(403)
    expect(await store.count()).toBe(1)
  })

  it(`takes the page's form post, whose token is in the body`, async () => {
    const { app, store } = buildApp()
    const token = await listed(store, `ada@example.com`)

    const response = await app.request(`${API_URL}/subscribers/unsubscribe?list=news`, {
      method: `POST`,
      headers: {
        ...sameOriginWithoutCookieHeaders,
        "content-type": `application/x-www-form-urlencoded`,
      },
      body: new URLSearchParams({ token }).toString(),
    })

    expect(await response.json()).toEqual({ state: `done` })
    expect(await store.count()).toBe(0)
  })

  it(`refuses a legacy unsigned token on the preview and the POST without reading the list`, async () => {
    const store = createMemorySubscriberStore()
    await listed(store, `ada@example.com`)
    let listReads = 0
    const list = store.list.bind(store)
    store.list = () => (listReads++, list())
    const { app } = buildApp({ store })
    const legacy = `${encodeBase64Url(JSON.stringify({ version: 1, payload: {} }))}.AAAA`

    const preview = await app.request(
      `${API_URL}/subscribers/unsubscribe/preview?${linkQuery(legacy)}`,
    )
    const post = await app.request(unsubscribeUrl(legacy), {
      method: `POST`,
      headers: { "content-type": `application/x-www-form-urlencoded` },
      body: `List-Unsubscribe=One-Click`,
    })

    expect([preview.status, post.status]).toEqual([404, 404])
    expect(await apiError(preview)).toMatchObject({ code: `not_found`, reason: `not-recognised` })
    expect(await apiError(post)).toMatchObject({ code: `not_found`, reason: `not-recognised` })
    expect(listReads).toBe(0)
    expect(await store.count()).toBe(1)
  })

  it(`answers a link whose address is gone the same as a forged one`, async () => {
    const { app, store } = buildApp()
    const token = await listed(store, `ada@example.com`)
    const post = () =>
      app.request(unsubscribeUrl(token), {
        method: `POST`,
        headers: { "content-type": `application/x-www-form-urlencoded` },
        body: `List-Unsubscribe=One-Click`,
      })
    await post()

    const gone = await post()
    const forged = await app.request(unsubscribeUrl(`${token}x`), { method: `POST` })

    expect([gone.status, forged.status]).toEqual([404, 404])
    expect(await gone.json()).toEqual(await forged.json())
  })
})
