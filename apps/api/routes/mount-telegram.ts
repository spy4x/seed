import type { Hono } from "hono"
import { telegramOffNote, type TelegramSetup } from "@server/telegram/setup.ts"
import type { TelegramProduct } from "../telegram/extension.ts"
import type { APIContext } from "../_types.ts"
import type { AppDbBase } from "../services/db-base.ts"
import type { AuthRateLimits } from "../middlewares/auth-rate-limits.ts"
import type { MutationGuards } from "../middlewares/mutation-guards.ts"
import type { SignIn } from "../services/sign-in.ts"
import { connectTelegramKv } from "../services/cache.ts"
import { createTelegramAccounts, createTelegramRuntime } from "../services/telegram.ts"
import { createTelegramRoute, createTelegramWebhookRoute } from "./telegram.ts"

/** What the Telegram bot routes and polling lifecycle need from `index.ts`. */
export interface TelegramRoutesMount {
  setup: TelegramSetup | null
  db: AppDbBase
  webAppUrl: string
  product: TelegramProduct
  auth: SignIn["auth"]
  mutationGuards: MutationGuards
  rateLimits: Pick<AuthRateLimits, "normal" | "strictByUser">
  log: (message: string, detail?: unknown) => void
}

/**
 * Mounts `/telegram` and `/webhooks/telegram`, and starts polling when Telegram is configured.
 * Off without `TELEGRAM_BOT_TOKEN`, nothing calls Telegram; polling failures are fail-open.
 */
export async function mountTelegramRoutes(
  app: Hono<APIContext>,
  options: TelegramRoutesMount,
): Promise<void> {
  const { setup, db, log } = options
  // The Telegram bot (docs/telegram.md): off without TELEGRAM_BOT_TOKEN, and then nothing here
  // calls Telegram. A setting that cannot work stops the API now, not at the first message.
  const telegramNote = telegramOffNote(setup)
  if (telegramNote) log(telegramNote)
  const telegram = setup
    ? createTelegramRuntime({
      setup,
      db,
      store: await connectTelegramKv(),
      webAppUrl: options.webAppUrl,
      product: options.product,
      log,
    })
    : null
  app.route(
    "/telegram",
    createTelegramRoute({
      auth: options.auth,
      mutationGuards: options.mutationGuards,
      limit: options.rateLimits.normal,
      codeLimit: options.rateLimits.strictByUser,
      telegram: createTelegramAccounts({ db, botUsername: setup?.username ?? null }),
    }),
  )
  // No session and no origin check: Telegram calls it, and its secret header is the only proof.
  app.route("/webhooks/telegram", createTelegramWebhookRoute(telegram?.webhook ?? null))
  // Fail-open: a Telegram that is down never holds the API back. Polling runs until the process ends.
  if (telegram) {
    telegram.start(new AbortController().signal).catch((error) =>
      log("error: the Telegram bot did not start", error)
    )
  }
}
