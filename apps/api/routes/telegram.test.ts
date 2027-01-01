import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { TelegramConversationStore, TelegramUpdate } from "@spy4x/integrations/telegram"
import { Hono, type MiddlewareHandler } from "hono"
import type { TelegramLinkCodeResponse } from "@domain/identity"
import { SecondFactorStatus } from "@spy4x/server/sign-in"
import { GUEST_REFUSAL_CODE, UserMFAStatus } from "@domain/identity"
import { TelegramReceive } from "@server/telegram/setup.ts"
import { GUEST_LIMITED_PATHS, refuseGuests } from "../middlewares/guest-limits.ts"
import type { APIContext } from "../_types.ts"
import { buildAuthData } from "../_testing/fake-auth.ts"
import {
  API_URL,
  crossSiteHeaders,
  sameOriginHeaders,
  testMutationGuards,
  testSessionGuards,
} from "../_testing/mutation-requests.ts"
import type { ICacheStorage } from "@spy4x/platform/cache"
import { createCacheService } from "../services/cache-service.ts"
import type { AppDbBase } from "../services/db-base.ts"
import { createTelegramRuntime } from "../services/telegram.ts"
import { fakeTelegramOptions, textUpdate } from "../telegram/fake-telegram.ts"
import { createTelegramRoute, createTelegramWebhookRoute, TELEGRAM_OFF } from "./telegram.ts"
import { apiError } from "../_testing/api-error.ts"

const SECRET = `w`.repeat(40)
const passThrough: MiddlewareHandler<APIContext> = async (_c, next) => await next()

function memoryStore(): TelegramConversationStore {
  const map = new Map<string, string>()
  return {
    get: (key) => Promise.resolve(map.get(key) ?? null),
    set: (key, value) => {
      map.set(key, value)
      return Promise.resolve()
    },
    del: (key) => {
      map.delete(key)
      return Promise.resolve()
    },
  }
}

/** The webhook over a real runtime and a fake Telegram; `/help` needs no database. */
function webhook(
  receive = TelegramReceive.Webhook,
  {
    store = memoryStore(),
    log = () => {},
  }: {
    store?: TelegramConversationStore
    log?: (message: string, detail?: unknown) => void
  } = {},
) {
  const telegram = fakeTelegramOptions()
  const runtime = createTelegramRuntime({
    setup: {
      token: `123:fake`,
      username: `seed_bot`,
      receive,
      webhookSecret: receive === TelegramReceive.Webhook ? SECRET : null,
      apiBaseUrl: undefined,
    },
    db: {} as AppDbBase,
    store,
    webAppUrl: `https://app.example.com`,
    product: { commands: [] },
    log,
    clientOptions: telegram.options,
  })
  const app = new Hono<APIContext>().route(
    `/webhooks/telegram`,
    createTelegramWebhookRoute(runtime.webhook),
  )
  const post = (secret: string | null, update: TelegramUpdate = textUpdate(`/help`)) =>
    app.request(`http://local/webhooks/telegram`, {
      method: `POST`,
      headers: secret === null ? {} : { "x-telegram-bot-api-secret-token": secret },
      body: JSON.stringify(update),
    })
  return { post, sent: telegram.sent }
}

describe(`the Telegram webhook`, () => {
  it(`handles an update that carries the secret, and the bot answers in the chat`, async () => {
    const { post, sent } = webhook()

    const response = await post(SECRET)

    expect(response.status).toBe(200)
    expect(sent()).toHaveLength(1)
  })

  it(`refuses an update without the secret or with a wrong one, and handles neither`, async () => {
    const { post, sent } = webhook()

    expect((await post(null)).status).toBe(401)
    expect((await post(`${SECRET.slice(1)}x`)).status).toBe(401)
    expect(sent()).toEqual([])
  })

  it(`is not found while the bot is off or polls`, async () => {
    const off = new Hono<APIContext>().route(`/w`, createTelegramWebhookRoute(null))
    const response = await off.request(`http://local/w`, { method: `POST`, body: `{}` })
    expect(response.status).toBe(404)
    expect((await apiError(response)).message).toBe(TELEGRAM_OFF)

    const { post, sent } = webhook(TelegramReceive.Polling)
    expect((await post(SECRET)).status).toBe(404)
    expect(sent()).toEqual([])
  })

  it(`runs a sequentially delivered duplicate update_id only once`, async () => {
    const { post, sent } = webhook()
    const update = textUpdate(`/help`)

    expect((await post(SECRET, update)).status).toBe(200)
    expect((await post(SECRET, update)).status).toBe(200)
    expect(sent()).toHaveLength(1)
  })

  it(`runs a concurrently delivered duplicate update_id only once`, async () => {
    const releases: Array<() => void> = []
    let markGetStarted: (() => void) | undefined
    const getStarted = new Promise<void>((resolve) => {
      markGetStarted = resolve
    })
    const slowStore: TelegramConversationStore = {
      get: () => {
        markGetStarted?.()
        return new Promise((resolve) => {
          releases.push(() => resolve(null))
        })
      },
      set: () => Promise.resolve(),
      del: () => Promise.resolve(),
    }
    const { post, sent } = webhook(TelegramReceive.Webhook, { store: slowStore })
    const update = textUpdate(`/help`)

    const first = post(SECRET, update)
    const second = post(SECRET, update)
    await getStarted
    // Yield once so the second request also enters onUpdate before releasing pending get() calls.
    await new Promise((resolve) => setTimeout(resolve, 10))
    for (const release of releases) release()
    const [r1, r2] = await Promise.all([first, second])

    expect(r1.status).toBe(200)
    expect(r2.status).toBe(200)
    expect(sent()).toHaveLength(1)
  })

  it(`drops a duplicate update_id across a runtime restart using the shared store`, async () => {
    const shared = memoryStore()
    const first = webhook(TelegramReceive.Webhook, { store: shared })
    const update = textUpdate(`/help`)
    expect((await first.post(SECRET, update)).status).toBe(200)
    expect(first.sent()).toHaveLength(1)

    const second = webhook(TelegramReceive.Webhook, { store: shared })
    expect((await second.post(SECRET, update)).status).toBe(200)
    expect(second.sent()).toHaveLength(0)
  })

  it(`keeps duplicate update_id keys when cache failOpen resets the api: namespace`, async () => {
    const backing = new Map<string, string>()
    const scoped = (prefix: string): ICacheStorage => ({
      get: (key) => Promise.resolve(backing.get(`${prefix}:${key}`) ?? null),
      set: (key, value) => {
        backing.set(`${prefix}:${key}`, value)
        return Promise.resolve()
      },
      del: (key) => {
        backing.delete(`${prefix}:${key}`)
        return Promise.resolve()
      },
      reset: () => {
        for (const key of [...backing.keys()]) {
          if (key.startsWith(`${prefix}:`)) backing.delete(key)
        }
        return Promise.resolve()
      },
    })
    const cacheService = createCacheService(scoped(`api`), () => {})
    // Mirrors TELEGRAM_KV_PREFIX in apps/api/services/cache.ts (not imported to avoid top-level connect).
    const telegramStore = scoped(`api-telegram`)
    backing.set(`api:user_1`, JSON.stringify({ id: 1 }))

    const first = webhook(TelegramReceive.Webhook, { store: telegramStore })
    const update = textUpdate(`/help`)
    expect((await first.post(SECRET, update)).status).toBe(200)
    expect(first.sent()).toHaveLength(1)

    // `failOpen` starts untrusted and calls `reset()` on the first cache read after restart.
    expect(await cacheService.get(`user_1`)).toBeNull()
    expect(backing.has(`api:user_1`)).toBe(false)
    expect(backing.has(`api-telegram:telegram:update:${update.update_id}`)).toBe(true)

    const second = webhook(TelegramReceive.Webhook, { store: telegramStore })
    expect((await second.post(SECRET, update)).status).toBe(200)
    expect(second.sent()).toHaveLength(0)
  })

  it(`deduplicates in-process and logs store errors when the store fails`, async () => {
    const logs: string[] = []
    const brokenStore: TelegramConversationStore = {
      get: () => Promise.reject(new Error(`Valkey down`)),
      set: () => Promise.reject(new Error(`Valkey down`)),
      del: () => Promise.reject(new Error(`Valkey down`)),
    }
    const { post, sent } = webhook(TelegramReceive.Webhook, {
      store: brokenStore,
      log: (message) => logs.push(message),
    })
    const update = textUpdate(`/help`)

    expect((await post(SECRET, update)).status).toBe(200)
    expect((await post(SECRET, update)).status).toBe(200)
    expect(sent()).toHaveLength(1)
    expect(logs.some((message) => message.includes(`warn:`))).toBe(true)
  })

  it(`runs distinct update_ids`, async () => {
    const { post, sent } = webhook()

    expect((await post(SECRET, textUpdate(`/help`))).status).toBe(200)
    expect((await post(SECRET, textUpdate(`/help`))).status).toBe(200)
    expect(sent()).toHaveLength(2)
  })
})

const CODE: TelegramLinkCodeResponse = {
  code: `7_${`c`.repeat(32)}`,
  expiresAt: `2026-12-04T10:10:00.000Z`,
  url: `https://t.me/seed_bot?start=7_${`c`.repeat(32)}`,
}

function settings(enabled: boolean, auth = buildAuthData({ user: { id: 7 } })) {
  const calls: unknown[][] = []
  const route = createTelegramRoute({
    auth: testSessionGuards(),
    mutationGuards: testMutationGuards,
    limit: passThrough,
    codeLimit: async (_c, next) => (calls.push([`codeLimit`]), await next()),
    telegram: {
      status: () =>
        Promise.resolve({ enabled, botUsername: enabled ? `seed_bot` : null, linkedAt: null }),
      issueCode: (
        userId,
      ) => (calls.push([`issueCode`, userId]), Promise.resolve(enabled ? CODE : null)),
      unlink: (_c, userId) => (calls.push([`unlink`, userId]), Promise.resolve(true)),
    },
  })
  // Mounted as `index.ts` mounts it: the guest refusal on the paths it lists, then the route.
  const app = new Hono<APIContext>().basePath(`/api`)
  app.use(`*`, async (c, next) => {
    c.set(`requestId`, `req-test-1`)
    c.set(`auth`, auth)
    await next()
  })
  app.on(`POST`, [...GUEST_LIMITED_PATHS.telegram], refuseGuests(`telegram`))
  app.route(`/telegram`, route)
  return { app, calls }
}

describe(`the person's Telegram routes`, () => {
  it(`hand out a link code that is never cached, after the stricter budget`, async () => {
    const { app, calls } = settings(true)

    const response = await app.request(`${API_URL}/telegram/code`, {
      method: `POST`,
      headers: sameOriginHeaders,
    })

    expect(response.status).toBe(200)
    expect(response.headers.get(`cache-control`)).toBe(`no-store`)
    expect(await response.json()).toEqual(CODE)
    expect(calls).toEqual([[`codeLimit`], [`issueCode`, 7]])
  })

  it(`answer that the bot is off instead of a code while its token is unset`, async () => {
    const { app } = settings(false)

    const response = await app.request(`${API_URL}/telegram/code`, {
      method: `POST`,
      headers: sameOriginHeaders,
    })

    expect(response.status).toBe(404)
    expect((await apiError(response)).message).toBe(TELEGRAM_OFF)
  })

  it(`refuse a code to a session that has not passed its second factor`, async () => {
    const { app, calls } = settings(
      true,
      buildAuthData({
        user: { id: 7, mfa: UserMFAStatus.CONFIGURED },
        session: { secondFactor: SecondFactorStatus.Pending },
      }),
    )

    const response = await app.request(`${API_URL}/telegram/code`, {
      method: `POST`,
      headers: sameOriginHeaders,
    })

    expect(response.status).toBe(401)
    expect(calls).toEqual([])
  })

  it(`refuse a code to a guest, with the typed guest refusal`, async () => {
    const { app, calls } = settings(
      true,
      buildAuthData({ user: { id: 7, guestSince: new Date(`2026-12-01T00:00:00Z`) } }),
    )

    const response = await app.request(`${API_URL}/telegram/code`, {
      method: `POST`,
      headers: sameOriginHeaders,
    })

    expect(response.status).toBe(403)
    expect(await apiError(response)).toMatchObject({
      reason: GUEST_REFUSAL_CODE,
      details: { action: `telegram` },
    })
    expect(calls).toEqual([])
  })

  it(`refuse a code or an unlink a cross-site page asks for`, async () => {
    const { app, calls } = settings(true)

    for (const method of [`POST`, `DELETE`]) {
      const path = method === `POST` ? `/telegram/code` : `/telegram`
      const response = await app.request(`${API_URL}${path}`, { method, headers: crossSiteHeaders })
      expect(response.status).toBe(403)
    }
    expect(calls.filter(([name]) => name !== `codeLimit`)).toEqual([])
  })
})
