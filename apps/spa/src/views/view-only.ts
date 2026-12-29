import { languages } from "../i18n.ts"
import { sessionState } from "../state/session.ts"
import { toasts } from "../state/toasts.ts"

/**
 * Guards a choice that shows at once and reports no failure of its own (theme, language, zone).
 * In a support view it says the view is read-only and returns `true`: the caller changes nothing.
 * It closes the open dialog or palette first, which would cover the message and hide it from a
 * screen reader.
 */
export function refusedInView(): boolean {
  if (!sessionState.peek().viewAs) return false
  document.querySelector<HTMLDialogElement>(`dialog[open]`)?.close()
  toasts.error({ body: languages.translator.peek().t(`Reason.VIEW_ONLY`), dataE2E: `view-only` })
  return true
}
