import { createToastStore } from "@spy4x/preact-signals/toast"
import { languages } from "../i18n.ts"

/**
 * The app's one toast list. `App` renders it through `Toastr`; any view pushes with `.success()`.
 * Each toast's title ("Success", "Error") is read in the language shown when it appears.
 */
export const toasts = createToastStore({ translator: () => languages.translator.peek() })

/** The `data-e2e` of the warning that offline edits were lost, the only sign of that loss. */
export const LOST_EDITS_TOAST = `offline-queue-refused`

/** Removes the last session's toasts. The lost-edits warning stays until someone closes it. */
export function clearSessionToasts(): void {
  for (const { id, dataE2E } of toasts.list.peek()) {
    if (dataE2E !== LOST_EDITS_TOAST) toasts.remove(id)
  }
}
