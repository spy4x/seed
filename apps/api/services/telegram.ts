/**
 * The Telegram bot in the API (docs/telegram.md): the link codes the app hands out, the
 * links the bot makes and ends, each with its audit row, and the bot's start-up (the webhook or
 * polling, and the command menu). Off without `TELEGRAM_BOT_TOKEN`: `createTelegramRuntime` is
 * never called, and the routes answer that the bot is off.
 *
 * @module
 */

import type { Context } from "hono"
import {
  createTelegramWebhookHandler,
  pollTelegramUpdates,
  TelegramClient,
  type TelegramClientOptions,
  type TelegramConversationStore,
} from "@spy4x/integrations/telegram"
import {
  AuthAuditEventType,
  type TelegramLinkCodeResponse,
  telegramStartUrl,
  type TelegramStatusResponse,
} from "@domain/identity"
import {
  consumeTelegramConfirmToken,
  consumeTelegramLinkCode,
  issueTelegramConfirmToken,
  issueTelegramLinkCode,
  TelegramLinkOutcome,
} from "@server/auth/telegram.ts"
import { TelegramReceive, type TelegramSetup } from "@server/telegram/setup.ts"
import type { AppDbBase } from "@server/db/db-base.ts"
import { auditRow } from "./sign-in.ts"
import {
  createSeedBot,
  failOpenStore,
  menuCommands,
  type TelegramLinkService,
} from "../telegram/bot.ts"
import type { TelegramProduct } from "../telegram/extension.ts"

/** The `identifier` of a link's audit row: the Telegram account, never a name or a chat. */
export function telegramIdentifier(telegramUserId: number | string): string {
  return `telegram:${telegramUserId}`
}

/** The links the bot makes and ends, each with its audit row in the same transaction. */
export function createTelegramLinkService(
  { db, now = () => new Date() }: { db: AppDbBase; now?: () => Date },
): TelegramLinkService {
  return {
    account: (telegramUserId) => db.telegram.account(telegramUserId),

    prepare: (code, telegramUserId) =>
      db.begin(async (tx) => {
        const userId = await consumeTelegramLinkCode(
          tx.authStore,
          code,
          now(),
          (id) => tx.lockUser(id),
        )
        if (userId === null) return null
        const label = await tx.telegram.describe(userId)
        if (label === null) return null
        const token = await issueTelegramConfirmToken(tx.authStore, userId, telegramUserId, now())
        return { ...label, token }
      }),

    spend: async (code) => {
      await consumeTelegramLinkCode(db.authStore, code, now())
    },

    link: (token, telegramUserId) =>
      db.begin(async (tx) => {
        const userId = await consumeTelegramConfirmToken(
          tx.authStore,
          token,
          telegramUserId,
          now(),
          (id) => tx.lockUser(id),
        )
        if (userId === null) return `stale`
        const { outcome, released } = await tx.telegram.link(userId, telegramUserId)
        // The Telegram account this one replaces, or one an account awaiting deletion let go.
        for (const gone of released) {
          await tx.authAudit.insert({
            userId: gone.userId,
            eventType: AuthAuditEventType.TELEGRAM_UNLINKED,
            identifier: telegramIdentifier(gone.telegramUserId),
            ip: null,
            userAgent: null,
          })
        }
        if (outcome === TelegramLinkOutcome.Linked) {
          await tx.authAudit.insert({
            userId,
            eventType: AuthAuditEventType.TELEGRAM_LINKED,
            identifier: telegramIdentifier(telegramUserId),
            ip: null,
            userAgent: null,
          })
        }
        if (outcome === TelegramLinkOutcome.Linked) return `linked`
        if (outcome === TelegramLinkOutcome.AlreadyLinked) return `already`
        if (outcome === TelegramLinkOutcome.Taken) return `taken`
        return `stale`
      }),

    unlink: (telegramUserId) =>
      db.begin(async (tx) => {
        const userId = await tx.telegram.unlinkTelegramUser(telegramUserId)
        if (userId === null) return false
        await tx.authAudit.insert({
          userId,
          eventType: AuthAuditEventType.TELEGRAM_UNLINKED,
          identifier: telegramIdentifier(telegramUserId),
          ip: null,
          userAgent: null,
        })
        return true
      }),
  }
}

/** What the app's Telegram settings call. */
export interface TelegramAccounts {
  status(userId: number): Promise<TelegramStatusResponse>
  /** A new link code, or `null` while the bot is off. */
  issueCode(userId: number): Promise<TelegramLinkCodeResponse | null>
  /** Unlinks the person's Telegram account, with its audit row; `false` when none was linked. */
  unlink(c: Context, userId: number): Promise<boolean>
}

/** The app's side of linking: the bot's username is `null` while the bot is off. */
export function createTelegramAccounts(
  { db, botUsername, now = () => new Date() }: {
    db: AppDbBase
    botUsername: string | null
    now?: () => Date
  },
): TelegramAccounts {
  return {
    async status(userId) {
      const link = await db.telegram.find(userId)
      return {
        enabled: botUsername !== null,
        botUsername,
        linkedAt: link?.linkedAt.toISOString() ?? null,
      }
    },

    async issueCode(userId) {
      if (botUsername === null) return null
      const { code, expiresAt } = await db.begin(async (tx) => {
        await tx.telegram.dropCodes(userId)
        return await issueTelegramLinkCode(tx.authStore, userId, now())
      })
      return { code, expiresAt: expiresAt.toISOString(), url: telegramStartUrl(botUsername, code) }
    },

    unlink: (c, userId) =>
      db.begin(async (tx) => {
        const telegramUserId = await tx.telegram.unlink(userId)
        if (telegramUserId === null) return false
        await tx.authAudit.insert(
          auditRow(
            c,
            userId,
            AuthAuditEventType.TELEGRAM_UNLINKED,
            telegramIdentifier(telegramUserId),
          ),
        )
        return true
      }),
  }
}

/** Maximum number of update ids kept in memory for deduplication. */
export const MAX_SEEN_UPDATES = 10_000
const UPDATE_DEDUP_TTL_SEC = 86_400
const UPDATE_DEDUP_PREFIX = `telegram:update:`
const WEBHOOK_RETRY_INITIAL_MS = 1_000
const WEBHOOK_RETRY_MAX_MS = 60_000

function abortableSleep(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve()
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timer)
      resolve()
    }
    const timer = setTimeout(() => {
      signal.removeEventListener(`abort`, onAbort)
      resolve()
    }, ms)
    signal.addEventListener(`abort`, onAbort, { once: true })
  })
}

/** What {@link createTelegramRuntime} takes. */
export interface TelegramRuntimeDeps {
  setup: TelegramSetup
  db: AppDbBase
  /** Valkey, where conversations and seen update ids live. */
  store: TelegramConversationStore
  webAppUrl: string
  product: TelegramProduct
  log: (message: string, detail?: unknown) => void
  /** Tests pass a fake Telegram here. */
  clientOptions?: TelegramClientOptions
  /** Tests replace the webhook retry sleep here. */
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>
}

/** The running bot: the webhook's handler, and the start-up the API runs once. */
export interface TelegramRuntime {
  client: TelegramClient
  /** `null` while the bot polls instead. */
  webhook: ((request: Request) => Promise<Response>) | null
  /**
   * Sets the command menu, then registers the webhook at `<webAppUrl>/api/webhooks/telegram` or,
   * when polling, removes any webhook and polls until `signal` aborts. A failed call is logged and
   * never stops the API: the bot is not worth an outage.
   */
  start(signal: AbortSignal): Promise<void>
}

/** The bot over the app's database and Valkey. */
export function createTelegramRuntime(deps: TelegramRuntimeDeps): TelegramRuntime {
  const { setup, log, sleep = abortableSleep } = deps
  const client = new TelegramClient(
    { token: setup.token, apiBaseUrl: setup.apiBaseUrl },
    deps.clientOptions,
  )
  const bot = createSeedBot({
    client,
    username: setup.username,
    store: deps.store,
    webAppUrl: deps.webAppUrl,
    links: createTelegramLinkService({ db: deps.db }),
    product: deps.product,
    log,
  })
  const safeStore = failOpenStore(deps.store, log)
  const seen = new Set<number>()
  const onUpdate = async (update: Parameters<typeof bot.handleUpdate>[0]) => {
    const id = update.update_id
    if (seen.has(id)) return
    if (seen.size >= MAX_SEEN_UPDATES) {
      const oldest = seen.values().next().value
      if (oldest !== undefined) seen.delete(oldest)
    }
    seen.add(id)
    const key = `${UPDATE_DEDUP_PREFIX}${id}`
    if ((await safeStore.get(key)) !== null) return
    await safeStore.set(key, `1`, UPDATE_DEDUP_TTL_SEC)
    await bot.handleUpdate(update)
  }
  const onError = (error: unknown) => log(`error: a Telegram update failed`, error)
  const webhook = setup.receive === TelegramReceive.Webhook && setup.webhookSecret
    ? createTelegramWebhookHandler({ secretToken: setup.webhookSecret, onUpdate, onError })
    : null

  return {
    client,
    webhook,
    async start(signal) {
      const commands = await client.setMyCommands({ commands: menuCommands(deps.product) })
      if (!commands.ok) log(`warn: the Telegram command menu was not set: ${commands.message}`)
      if (webhook) {
        const url = new URL(`/api/webhooks/telegram`, deps.webAppUrl).href
        let delayMs = WEBHOOK_RETRY_INITIAL_MS
        while (true) {
          const set = await client.call<true>(
            `setWebhook`,
            {
              url,
              secret_token: setup.webhookSecret!,
              allowed_updates: [`message`, `callback_query`],
            },
            { signal },
          )
          if (set.ok) return
          log(`error: the Telegram webhook was not set: ${set.message}`)
          if (signal.aborted || set.code === `aborted` || set.status === 401) return
          await sleep(delayMs, signal)
          if (signal.aborted) return
          delayMs = Math.min(delayMs * 2, WEBHOOK_RETRY_MAX_MS)
        }
      }
      const removed = await client.deleteWebhook()
      if (!removed.ok) log(`warn: the Telegram webhook was not removed: ${removed.message}`)
      await pollTelegramUpdates({
        client,
        onUpdate,
        onError,
        signal,
        allowedUpdates: [`message`, `callback_query`],
      })
    },
  }
}
