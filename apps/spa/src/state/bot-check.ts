/**
 * The app's bot check (docs/bot-check.md): Cloudflare Turnstile on the forms that mail a typed
 * address, on when `/config.json` carries a site key. Each form draws the library's `Turnstile`
 * with {@link botCheckProps}; the request it makes adds {@link spendBotCheck} to its body, which
 * resets the widget, since Cloudflare accepts each token once. A refusal of the token shows on the
 * widget's own problem line ({@link refuseBotCheck}), never under a field.
 *
 * @module
 */
import { signal } from "@preact/signals"
import type { TurnstileProps } from "@spy4x/preact-ui/turnstile"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { BOT_CHECK_FIELD, type BotCheckAction } from "@domain/identity"
import {
  type ErrorAnswer,
  fieldMessage,
  type KeyedMessage,
  messageText,
} from "@ui/shell/message.ts"
import { themeStore } from "./theme.ts"

/** The site key; empty while the bot check is off. */
const siteKey = signal(``)
/** The token of the widget shown now; empty until it passes. One form at a time shows one. */
let token = ``
/** Counts the spent tokens: each change resets the widget, which then runs again. */
const spent = signal(0)
/** The server's refusal of the last token, shown on the widget of the form that sent it. */
const refusal = signal<{ action: BotCheckAction; message: KeyedMessage } | null>(null)

/** Turns the bot check on when `key` is set; `main.tsx` calls it once, before the first render. */
export function startBotCheck(key: string | undefined): void {
  siteKey.value = key?.trim() ?? ``
  token = ``
  refusal.value = null
}

/**
 * The widget of the form whose requests the server checks as `action`, in the app's theme and
 * language: `null` while the bot check is off. A new token clears the refusal it shows.
 */
export function botCheckProps(
  action: BotCheckAction,
  t: Translator<string>,
): TurnstileProps | null {
  if (!siteKey.value) return null
  const refused = refusal.value?.action === action ? refusal.value.message : null
  return {
    siteKey: siteKey.value,
    action,
    theme: themeStore.actual.value,
    language: t.language,
    resetKey: spent.value,
    error: messageText(t, refused) ?? undefined,
    onToken(value) {
      token = value ?? ``
      if (value) refusal.value = null
    },
  }
}

/**
 * The bot-check field for the body of a request that mails a typed address: the token, spent at
 * once, so the next request waits for a new one. `{}` while the bot check is off.
 */
export function spendBotCheck(): Record<string, string> {
  if (!siteKey.peek()) return {}
  const field = { [BOT_CHECK_FIELD]: token }
  token = ``
  spent.value++
  return field
}

/**
 * Shows the server's refusal of the token on the widget of `action`'s form, and answers whether
 * `answer` was one, so the form shows nothing of its own for it.
 */
export function refuseBotCheck(action: BotCheckAction, answer: ErrorAnswer | undefined): boolean {
  const field = answer?.fields?.[BOT_CHECK_FIELD]
  if (!field) return false
  refusal.value = { action, message: fieldMessage(field) }
  return true
}
