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
  const dialog = document.querySelector<HTMLDialogElement>(`dialog[open]`)
  // `Modal` never hears of a native close: the page would stay locked and the dialog could not open
  // again. Its own close button tells it. The palette has none and does hear a native close.
  const closeButton = dialog?.querySelector<HTMLElement>(`:scope > header > button`)
  if (closeButton) closeButton.click()
  else dialog?.close()
  toasts.error({ body: languages.translator.peek().t(`Reason.VIEW_ONLY`), dataE2E: `view-only` })
  return true
}
