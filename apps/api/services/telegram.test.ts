import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { TelegramConversationStore } from "@spy4x/integrations/telegram"
import { TelegramReceive } from "@server/telegram/setup.ts"
import type { AppDbBase } from "@server/db/db-base.ts"
import { createTelegramRuntime, MAX_SEEN_UPDATES } from "./telegram.ts"
import {
  type FakeTelegramAnswer,
  fakeTelegramOptions,
  textUpdate,
} from "../telegram/fake-telegram.ts"

const SECRET = `w`.repeat(40)

function makeStore(): TelegramConversationStore {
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

function makeRuntime(
  answer: FakeTelegramAnswer,
  {
    sleep,
    log = () => {},
    store = makeStore(),
  }: {
    sleep?: (ms: number, signal: AbortSignal) => Promise<void>
    log?: (message: string, detail?: unknown) => void
    store?: TelegramConversationStore
  } = {},
) {
  const telegram = fakeTelegramOptions(answer)
  const runtime = createTelegramRuntime({
    setup: {
      token: `123:fake`,
      username: `seed_bot`,
      receive: TelegramReceive.Webhook,
      webhookSecret: SECRET,
      apiBaseUrl: undefined,
    },
    db: {} as AppDbBase,
    store,
    webAppUrl: `https://app.example.com`,
    product: { commands: [] },
    log,
    clientOptions: telegram.options,
    ...(sleep ? { sleep } : {}),
  })
  return { runtime, ...telegram }
}

describe(`webhook setup retry`, () => {
  it(`retries with exponential backoff when setWebhook fails once with 500`, async () => {
    const logs: string[] = []
    const delays: number[] = []
    let webhookAttempts = 0
    const { runtime } = makeRuntime(
      (call) => {
        if (call.method === `setWebhook`) {
          webhookAttempts++
          if (webhookAttempts === 1) {
            return { status: 500, body: { ok: false, description: `Internal Server Error` } }
          }
        }
        return { status: 200, body: { ok: true, result: true } }
      },
      {
        log: (message) => logs.push(message),
        sleep: (ms) => {
          delays.push(ms)
          return Promise.resolve()
        },
      },
    )

    await runtime.start(new AbortController().signal)

    expect(webhookAttempts).toBe(2)
    expect(delays).toEqual([1_000])
    expect(logs.some((message) => message.includes(`the Telegram webhook was not set`))).toBe(true)
  })

  it(`retries when setWebhook fails with 400 (DNS/TLS not ready) then succeeds`, async () => {
    const delays: number[] = []
    let webhookAttempts = 0
    const { runtime } = makeRuntime(
      (call) => {
        if (call.method === `setWebhook`) {
          webhookAttempts++
          if (webhookAttempts <= 2) {
            return {
              status: 400,
              body: { ok: false, error_code: 400, description: `Bad Request: bad webhook` },
            }
          }
        }
        return { status: 200, body: { ok: true, result: true } }
      },
      {
        sleep: (ms) => {
          delays.push(ms)
          return Promise.resolve()
        },
      },
    )

    await runtime.start(new AbortController().signal)

    expect(webhookAttempts).toBe(3)
    expect(delays).toEqual([1_000, 2_000])
  })

  it(`logs and stops retrying immediately when setWebhook fails with 401`, async () => {
    const logs: string[] = []
    const delays: number[] = []
    let webhookAttempts = 0
    const { runtime } = makeRuntime(
      (call) => {
        if (call.method === `setWebhook`) {
          webhookAttempts++
          return {
            status: 401,
            body: { ok: false, error_code: 401, description: `Unauthorized` },
          }
        }
        return { status: 200, body: { ok: true, result: true } }
      },
      {
        log: (message) => logs.push(message),
        sleep: (ms) => {
          delays.push(ms)
          return Promise.resolve()
        },
      },
    )

    await runtime.start(new AbortController().signal)

    expect(webhookAttempts).toBe(1)
    expect(delays).toEqual([])
    expect(logs.some((message) => message.includes(`Unauthorized`))).toBe(true)
  })

  it(`stops cleanly with no leaked timer when aborted during backoff sleep`, async () => {
    const controller = new AbortController()
    let webhookAttempts = 0
    const { runtime } = makeRuntime(
      (call) => {
        if (call.method === `setWebhook`) {
          webhookAttempts++
          return { status: 500, body: { ok: false, description: `Unavailable` } }
        }
        return { status: 200, body: { ok: true, result: true } }
      },
    )

    const startPromise = runtime.start(controller.signal)
    await new Promise((resolve) => setTimeout(resolve, 20))
    controller.abort()
    await startPromise

    expect(webhookAttempts).toBe(1)
  })
})

describe(`bounded in-process update dedup`, () => {
  it(`evicts the oldest update_id once the cap is exceeded`, async () => {
    const emptyStore: TelegramConversationStore = {
      get: () => Promise.resolve(null),
      set: () => Promise.resolve(),
      del: () => Promise.resolve(),
    }
    const { runtime, sent } = makeRuntime(
      () => ({ status: 200, body: { ok: true, result: true } }),
      { store: emptyStore },
    )
    const send = (updateId: number) =>
      runtime.webhook!(
        new Request(`http://local/webhooks/telegram`, {
          method: `POST`,
          headers: { "x-telegram-bot-api-secret-token": SECRET },
          body: JSON.stringify({ ...textUpdate(`/help`), update_id: updateId }),
        }),
      )

    for (let id = 1; id <= MAX_SEEN_UPDATES + 1; id++) {
      await send(id)
    }
    const before = sent().length
    expect(before).toBe(MAX_SEEN_UPDATES + 1)

    // Oldest id (1) was evicted so it runs again when the store does not have it.
    await send(1)
    expect(sent().length).toBe(before + 1)

    // Most recent id is still in the bounded set so it is dropped.
    await send(MAX_SEEN_UPDATES + 1)
    expect(sent().length).toBe(before + 1)
  })
})
