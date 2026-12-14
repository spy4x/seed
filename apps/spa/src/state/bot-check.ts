/**
 * The app's bot check (docs/bot-check.md): Cloudflare Turnstile on the forms that mail a typed
 * address, on when `/config.json` carries a site key. Each form's `<BotCheck>` (`@ui/bot-check.tsx`)
 * asks `setup.render` for its widget; the request that form makes adds `spendBotCheck()` to its
 * body, which resets the widget, since Cloudflare accepts each token once.
 *
 * @module
 */
import { BOT_CHECK_FIELD, TURNSTILE_SCRIPT } from "@domain/identity"
import type { BotCheckSetup } from "@ui/bot-check.tsx"

/** The part of Cloudflare's `turnstile` global the app calls. */
export interface Turnstile {
  render(box: HTMLElement, options: Record<string, unknown>): string | null | undefined
  reset(widgetId: string): void
  remove(widgetId: string): void
}

/** What `createBotCheck` needs: the site key, a loader for the script, and the app's theme. */
export interface BotCheckOptions {
  siteKey: string | undefined
  load: () => Promise<Turnstile>
  theme: () => `light` | `dark`
}

/** The app's bot check: the screens' `setup`, and the field and reset its requests use. */
export interface AppBotCheck {
  /** `null` while the bot check is off. */
  setup: BotCheckSetup | null
  /** The token field for a request body: `{}` while off, else the token, `""` before it passes. */
  field(): Record<string, string>
  /** Spends the token: the widget runs again for the next request. */
  reset(): void
}

/**
 * The bot check for `siteKey`. One form at a time shows a widget, so the store keeps one token:
 * the last widget drawn's.
 */
export function createBotCheck({ siteKey, load, theme }: BotCheckOptions): AppBotCheck {
  const key = siteKey?.trim()
  if (!key) return { setup: null, field: () => ({}), reset: () => {} }
  let current: { turnstile: Turnstile; id: string } | null = null
  let token = ``
  return {
    setup: {
      siteKey: key,
      render(box, { action, onProblem }) {
        let gone = false
        let mine: { turnstile: Turnstile; id: string } | null = null
        load().then((turnstile) => {
          if (gone) return
          // A new widget's token replaces the last one's, even when it passes during `render`.
          token = ``
          const id = turnstile.render(box, {
            sitekey: key,
            action,
            theme: theme(),
            size: `flexible`,
            callback: (value: string) => {
              token = value
              onProblem(null)
            },
            "expired-callback": () => {
              token = ``
              onProblem(`expired`)
            },
            "timeout-callback": () => {
              token = ``
              onProblem(`expired`)
            },
            "error-callback": () => {
              token = ``
              onProblem(`failed`)
            },
          })
          if (!id) return onProblem(`failed`)
          mine = current = { turnstile, id }
        }, () => {
          if (!gone) onProblem(`failed`)
        })
        return () => {
          gone = true
          if (!mine) return
          mine.turnstile.remove(mine.id)
          if (current === mine) {
            current = null
            token = ``
          }
        }
      },
    },
    field: () => ({ [BOT_CHECK_FIELD]: token }),
    reset() {
      token = ``
      current?.turnstile.reset(current.id)
    },
  }
}

let started = createBotCheck({ siteKey: undefined, load: loadTurnstile, theme: () => `light` })

/** The app's bot check: off until `main.tsx` starts it with the site key from `/config.json`. */
export const botCheck: AppBotCheck = {
  get setup() {
    return started.setup
  },
  field: () => started.field(),
  reset: () => started.reset(),
}

/**
 * The bot-check field for the body of a request that mails a typed address: the token, spent at
 * once, so the next request waits for a new one. `{}` while the bot check is off.
 */
export function spendBotCheck(): Record<string, string> {
  const field = botCheck.field()
  botCheck.reset()
  return field
}

/** Turns the app's bot check on when `options.siteKey` is set; called once, before the first render. */
export function startBotCheck(options: BotCheckOptions): void {
  started = createBotCheck(options)
}

let loading: Promise<Turnstile> | null = null

/**
 * Loads Cloudflare's script once and hands over its `turnstile` global. A script that cannot load
 * is tried again on the next form.
 */
export function loadTurnstile(): Promise<Turnstile> {
  loading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement(`script`)
    // Explicit mode: the app draws each widget when its form appears.
    script.src = `${TURNSTILE_SCRIPT}?render=explicit`
    script.async = true
    script.onload = () => {
      const turnstile = (globalThis as { turnstile?: Turnstile }).turnstile
      if (turnstile) resolve(turnstile)
      else reject(new Error(`Cloudflare's script loaded without its turnstile global.`))
    }
    script.onerror = () => reject(new Error(`Cloudflare's Turnstile script did not load.`))
    document.head.append(script)
  }).catch((error) => {
    loading = null
    throw error
  })
  return loading
}
