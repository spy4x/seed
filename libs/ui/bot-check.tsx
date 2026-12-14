/**
 * The bot check (Cloudflare Turnstile, docs/bot-check.md) on every form that mails an address
 * nobody has confirmed yet: sign-up, the sign-in code, forgot password and the newsletter. It sits
 * beside the honeypot (`./honeypot.tsx`). Off, with no site key, it draws nothing and the forms
 * work as before.
 *
 * A page provides `BotCheckContext`. The website server-renders a `.cf-turnstile` box and
 * Cloudflare's script, which fills the box when it loads and adds the `cf-turnstile-response`
 * field to its form. A failed or expired widget there shows Cloudflare's own message. The app passes `render`, which draws the widget after each client-side navigation and
 * keeps its token for the request (`apps/spa/src/state/bot-check.ts`).
 *
 * @module
 */
import { createContext, type JSX } from "preact"
import { useContext, useEffect, useRef, useState } from "preact/hooks"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { type BotCheckAction, TURNSTILE_SCRIPT } from "@domain/identity"
import { useAppText } from "./i18n.ts"

/** What went wrong with a drawn widget: it could not load or run, or its token expired. */
export type BotCheckProblem = `failed` | `expired`

/** One widget the app is asked to draw. */
export interface BotCheckWidget {
  /** The form it guards: the API accepts its token on that form's route only. */
  action: BotCheckAction
  /** Called with a problem to show, or `null` once the check passes. */
  onProblem: (problem: BotCheckProblem | null) => void
}

/** The bot check of a page whose site key is set. */
export interface BotCheckSetup {
  /** The public Turnstile site key. */
  siteKey: string
  /**
   * Draws the widget into `box` and returns what removes it. Without it, the component loads
   * Cloudflare's script, which fills the box.
   */
  render?: (box: HTMLElement, widget: BotCheckWidget) => () => void
}

/** `null`, the default, is a page with the bot check off. */
export const BotCheckContext = createContext<BotCheckSetup | null>(null)

/** The words for each problem: what happened, then what to do. */
const PROBLEM_KEYS: Record<BotCheckProblem, string> = {
  failed: `BotCheck.failed`,
  expired: `BotCheck.expired`,
}

/**
 * Cloudflare's widget for the form `action`, in a labelled group that keeps its 65 px from the
 * first frame, so the submit button does not move when it appears. A problem shows under it as an
 * alert. Its words come from the app's catalog, or from `text` on a screen the website renders
 * too, whose catalog is the site's: both hold the `BotCheck.*` keys.
 */
export function BotCheck(
  { action, text }: { action: BotCheckAction; text?: Translator<string> },
): JSX.Element | null {
  const setup = useContext(BotCheckContext)
  const app = useAppText()
  const t = text ?? app
  const box = useRef<HTMLDivElement>(null)
  const [problem, setProblem] = useState<BotCheckProblem | null>(null)
  const render = setup?.render
  useEffect(() => {
    if (!render || !box.current) return
    return render(box.current, { action, onProblem: setProblem })
  }, [render, action])
  if (!setup) return null
  return (
    <div class="flex flex-col gap-2" data-e2e="bot-check">
      <div
        ref={box}
        role="group"
        aria-label={t.t(`BotCheck.label`)}
        class={render ? `min-h-[65px]` : `cf-turnstile min-h-[65px]`}
        data-sitekey={render ? undefined : setup.siteKey}
        data-action={render ? undefined : action}
        data-size={render ? undefined : `flexible`}
      />
      {!render && <script src={TURNSTILE_SCRIPT} async defer />}
      {problem && (
        <p role="alert" class="text-sm text-danger" data-e2e="bot-check-problem">
          {t.t(PROBLEM_KEYS[problem])}
        </p>
      )}
    </div>
  )
}
